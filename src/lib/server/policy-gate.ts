import type { ToolsInput } from "@mastra/core/agent";
import type { ToolCategory } from "@mastra/core/agent-controller";
import type { Bot } from "@/lib/shared/types";
import { appendPolicyAudit, getPolicyApproval, reservePolicyAction, updatePolicyApprovalResult } from "./db";

export class PolicyDeniedError extends Error {
  constructor(message: string) { super(message); this.name = "PolicyDeniedError"; }
}

export function classifyToolCategory(toolName: string): ToolCategory | null {
  if (["web_search", "read_page", "crawl_site", "ask_user", "collaboration_message"].includes(toolName)) return "read";
  if (["load_skill", "analyze_spreadsheet"].includes(toolName)) return "read";
  if (toolName === "execute_typescript") return "execute";
  if (toolName.startsWith("COMPOSIO_")) return /SEARCH_TOOLS|GET_TOOL_SCHEMAS/.test(toolName) ? "read" : "mcp";
  if (toolName.startsWith("mcp_")) {
    const action = toolName.split("_").slice(2).join("_");
    return /^(get|list|search|read|fetch|find|view|show|describe|lookup|query)(_|$)/.test(action) ? "read" : "mcp";
  }
  if (toolName.startsWith("memory_")) return "edit";
  if (toolName.startsWith("browser_")) return /snapshot|screenshot|scroll|wait|tabs|close|get_|read|extract|console/.test(toolName) ? "read" : "execute";
  return "other";
}

function hostsIn(args: unknown): string[] {
  if (!args || typeof args !== "object") return [];
  const row = args as Record<string, unknown>;
  const values = [row.url, ...(Array.isArray(row.urls) ? row.urls : [])].filter((value): value is string => typeof value === "string");
  return values.flatMap((value) => { try { return [new URL(value).hostname.toLowerCase().replace(/^www\./, "")]; } catch { return []; } });
}

export function actionPreview(toolName: string, args: unknown): string {
  const redact = (value: unknown, key = "", depth = 0): unknown => {
    if (/token|secret|password|api.?key|authorization|credential/i.test(key)) return "[redacted]";
    if (depth > 8) return "[nested input omitted]";
    if (Array.isArray(value)) return value.map((item) => redact(item, "", depth + 1));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, redact(child, childKey, depth + 1)]));
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
    return `[${typeof value}]`;
  };
  return `${toolName}: ${JSON.stringify(redact(args ?? {}))}`;
}

function domainAllowed(host: string, allowed: string[]): boolean {
  return allowed.some((domain) => {
    const normalized = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/^www\./, "");
    return Boolean(normalized) && (host === normalized || host.endsWith(`.${normalized}`));
  });
}

export interface PolicyGateInput {
  bot: Bot; toolName: string; args: unknown; toolCallId?: string; conversationId?: string;
  execute: () => Promise<unknown>;
}

export async function executeThroughPolicyGate(input: PolicyGateInput): Promise<unknown> {
  const { bot, toolName, args } = input;
  const category = classifyToolCategory(toolName);
  const preview = actionPreview(toolName, args);
  const level = bot.policy?.level ?? (bot.approval === "full" ? "full" : "ask");
  const targets = hostsIn(args);
  let decision: "allow" | "deny" = "allow";
  let reason = "Allowed by agent policy.";
  if (level === "ask" && category !== "read") {
    const approval = input.toolCallId ? await getPolicyApproval(input.toolCallId) : null;
    if (approval?.status !== "approved") { decision = "deny"; reason = "A matching human approval is required before this action can execute."; }
  } else if (level === "controlled") {
    const policy = bot.policy;
    if (toolName.startsWith("browser_")) { decision = "deny"; reason = "Browser tools cannot be used with Controlled Access because the active page cannot be constrained to the allowed domain."; }
    else if (!policy.allowedTools.includes(toolName)) { decision = "deny"; reason = "This tool is not in the agent's controlled-access allowlist."; }
    if (decision === "allow" && policy.allowedDomains.length && toolName === "web_search") {
      const row = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
      const requested = Array.isArray(row.includeDomains) ? row.includeDomains : Array.isArray(row.include_domains) ? row.include_domains : [];
      if (!requested.length || requested.some((domain) => typeof domain !== "string" || !domainAllowed(domain.toLowerCase(), policy.allowedDomains))) { decision = "deny"; reason = "Web search must specify only domains in the controlled-access allowlist."; }
    }
    if (decision === "allow" && policy.allowedDomains.length && ["read_page", "crawl_site"].includes(toolName) && (!targets.length || targets.some((host) => !domainAllowed(host, policy.allowedDomains)))) { decision = "deny"; reason = "The target domain is outside the agent's controlled-access allowlist."; }
    if (decision === "allow" && targets.length && policy.allowedDomains.length && targets.some((host) => !domainAllowed(host, policy.allowedDomains))) { decision = "deny"; reason = "The target domain is outside the agent's controlled-access allowlist."; }
    if (decision === "allow" && policy.maxActionsPerDay > 0 && !await reservePolicyAction(bot.id, new Date(Date.now() - 86_400_000).toISOString(), policy.maxActionsPerDay)) { decision = "deny"; reason = "The agent has reached its 24-hour action limit."; }
  }
  if (decision === "deny") {
    await appendPolicyAudit({ approvalId: input.toolCallId, botId: bot.id, conversationId: input.conversationId, toolName, decision, result: "rejected", details: { reason, preview } });
    throw new PolicyDeniedError(reason);
  }
  await appendPolicyAudit({ approvalId: input.toolCallId, botId: bot.id, conversationId: input.conversationId, toolName, decision, result: "authorized", details: { preview } });
  try {
    const result = await input.execute();
    await appendPolicyAudit({ approvalId: input.toolCallId, botId: bot.id, conversationId: input.conversationId, toolName, decision, result: "executed", details: { preview } });
    if (input.toolCallId) await updatePolicyApprovalResult(input.toolCallId, true);
    return result;
  } catch (error) {
    await appendPolicyAudit({ approvalId: input.toolCallId, botId: bot.id, conversationId: input.conversationId, toolName, decision, result: "failed", details: { preview, reason: "The tool returned an error; its message was not copied to the audit log." } });
    if (input.toolCallId) await updatePolicyApprovalResult(input.toolCallId, false);
    throw error;
  }
}

export function gateTools(tools: ToolsInput, bot: Bot): ToolsInput {
  const wrapped: Record<string, unknown> = {};
  for (const [toolName, candidate] of Object.entries(tools)) {
    if (!candidate || typeof candidate !== "object" || typeof (candidate as { execute?: unknown }).execute !== "function") {
      wrapped[toolName] = candidate;
      continue;
    }
    const tool = candidate as { execute: (args: unknown, context: unknown) => Promise<unknown>; [key: string]: unknown };
    wrapped[toolName] = {
      ...tool,
      execute: async (args: unknown, rawContext: unknown) => {
        const context = (rawContext && typeof rawContext === "object" ? rawContext : {}) as { agent?: { toolCallId?: string; threadId?: string }; toolCallId?: string };
        const toolCallId = context.agent?.toolCallId ?? context.toolCallId;
        const conversationId = context.agent?.threadId;
        return executeThroughPolicyGate({ bot, toolName, args, toolCallId, conversationId, execute: () => tool.execute(args, rawContext) });
      },
    };
  }
  return wrapped as ToolsInput;
}
