// The tools a bot gets, from its settings. Names are short snake_case words
// because open models pick tools by name more reliably that way.
import type { ToolsInput } from "@mastra/core/agent";
import { createTool, createCodeMode } from "@mastra/core/tools";
import { createTavilyCrawlTool, createTavilyExtractTool } from "@mastra/tavily";
import { tavily } from "@tavily/core";
import { QuickJsCodeModeTransport } from "@mastra/quickjs";
import { z } from "zod";
import type { Bot, Source } from "@/lib/shared/types";
import type { CollaborationKind } from "@/lib/shared/types";
import { randomUUID } from "node:crypto";
import { editMemory } from "./memory-files";
import { publish } from "./bus";
import { keys } from "./config";
import { mcpServerNames } from "./connectors";
import { classifyToolCategory, gateTools } from "./policy-gate";
import { appendScopedMemory, type MemoryScope } from "./scoped-memory";
import { loadSkill } from "./skills";
import { analyzeSpreadsheet } from "./data-analysis";
import { appendCollaborationMessage, getRoom, listCollaborationMessages } from "./db";
import { modelChain, selectModelId } from "./model-routing";

export const CODE_MODE_TOOL = "execute_typescript";

function memoryTools(botId: string): ToolsInput {
  return {
    memory_add: createTool({
      id: "memory_add",
      description:
        "Save one durable fact to your MEMORY.md (a preference, a decision, something about the person or your ongoing work). One short line per call.",
      inputSchema: z.object({
        note: z.string().min(1).describe("The fact, as one short sentence."),
        section: z.string().optional().describe("Optional heading to file it under, e.g. 'About the person' or 'Projects'."),
        scope: z.enum(["agent", "room", "project", "preferences", "decisions", "task"]).default("agent").describe("Where the fact belongs. Use room only in a room conversation."),
        why: z.string().optional().describe("Why this matters and the source message or task."),
      }),
      execute: async ({ note, section, scope, why }, context) => {
        const threadId = (context as { agent?: { threadId?: string } } | undefined)?.agent?.threadId ?? "";
        let scopeId = "default";
        if (scope === "agent") scopeId = botId;
        if (scope === "room") {
          if (!threadId.startsWith("room:")) throw new Error("Room memory can only be written from that room's conversation.");
          scopeId = threadId.split(":")[1];
        }
        if (scope === "task") {
          if (!threadId.startsWith("task:")) throw new Error("Task memory can only be written during a task run.");
          scopeId = threadId.split(":")[1];
        }
        await appendScopedMemory(scope as MemoryScope, scopeId, section ? `## ${section}\n${note}` : note, why || `Current conversation ${threadId || "direct chat"}`);
        publish({ type: "memory-changed", botId });
        return { saved: true, scope };
      },
    }),
    memory_edit: createTool({
      id: "memory_edit",
      description:
        "Fix or remove a line in your MEMORY.md. `find` must match the current text exactly once; use an empty `replace` to delete it.",
      inputSchema: z.object({ find: z.string().min(1), replace: z.string() }),
      execute: async ({ find, replace }) => {
        const result = editMemory(botId, find, replace);
        if (result.ok) {
          const { appendMemoryEvent } = await import("./db");
          await appendMemoryEvent({ scope: "agent", scopeId: botId, action: "edited", what: "Agent edited its individual memory file", why: `memory_edit matched ${find.length} characters and replaced them.` });
          publish({ type: "memory-changed", botId });
        }
        return result;
      },
    }),
  };
}

function webTools(): ToolsInput {
  const apiKey = process.env.TAVILY_API_KEY;
  const client = tavily({ apiKey, clientName: "opencrewbot" });
  return {
    web_search: createTool({
      id: "web_search",
      description: "Search the web using Tavily. Returns relevant results with content snippets and optional answer summaries.",
      inputSchema: z.object({
        query: z.string().describe("The search query"),
        searchDepth: z.enum(["basic", "advanced", "fast", "ultra-fast"]).optional(),
        maxResults: z.number().min(1).max(20).optional(),
        includeAnswer: z.boolean().optional(),
        includeImages: z.boolean().optional(),
        includeImageDescriptions: z.boolean().optional(),
        includeRawContent: z.enum(["markdown", "text"]).optional(),
        includeDomains: z.array(z.string()).optional(),
        excludeDomains: z.array(z.string()).optional(),
        timeRange: z.enum(["day", "week", "month", "year"]).optional(),
      }),
      execute: async ({ query, ...options }) => client.search(query, options),
    }),
    read_page: createTavilyExtractTool({ apiKey }),
    crawl_site: createTavilyCrawlTool({ apiKey }),
  };
}

export interface BotToolset {
  tools: ToolsInput;
  /** Extra prompt text the tools need (Code Mode's function stubs). */
  instructions: string[];
  /** What the bot can do, in words, for its own system prompt. */
  capabilities: string[];
}

export function buildTools(bot: Bot): BotToolset {
  const tools: ToolsInput = {};
  const instructions: string[] = [];
  const capabilities: string[] = [];

  tools.load_skill = createTool({
    id: "load_skill",
    description: "Load the full instructions for one listed capability. The system prompt contains only the short skill index; load a skill before applying its specialized process.",
    inputSchema: z.object({ slug: z.string().min(1).max(64).describe("The slug shown in the skill index.") }),
    execute: async ({ slug }) => ({ skill: loadSkill(slug) }),
  });
  tools.analyze_spreadsheet = createTool({
    id: "analyze_spreadsheet",
    description: "Compute row counts, numeric statistics and group aggregations from a supplied CSV or XLSX file. These are computed from file cells, not estimated. Return the chart-ready grouping values.",
    inputSchema: z.object({ fileName: z.string().min(1).max(120), contentBase64: z.string().min(1).max(7_000_000), groupBy: z.string().optional(), valueColumn: z.string().optional() }),
    execute: async (input) => ({ mode: "LIVE", ...(await analyzeSpreadsheet(input)) }),
  });
  tools.collaboration_message = createTool({
    id: "collaboration_message",
    description: "In a room only, exchange a typed intermediate message with the room team: delegate, ask, share_research, challenge, verify, or intermediate_output. This stays inside the local room and is added to its collaboration history.",
    inputSchema: z.object({ kind: z.enum(["delegate", "ask", "share_research", "challenge", "verify", "intermediate_output"]), content: z.string().trim().min(1).max(12_000), toAgentId: z.string().optional(), depth: z.number().int().min(0).max(2).default(0) }),
    execute: async ({ kind, content, toAgentId, depth }, context) => {
      const rawContext = context as { agent?: { threadId?: string }; requestContext?: { get(key: string): unknown } } | undefined;
      const threadId = rawContext?.agent?.threadId ?? "";
      if (!threadId.startsWith("room:")) throw new Error("Typed collaboration messages are available only inside a room.");
      const roomId = threadId.split(":")[1];
      const room = await getRoom(roomId);
      if (!room) throw new Error("The room no longer exists.");
      if (toAgentId && !room.memberIds.includes(toAgentId)) throw new Error("The recipient must be a member of this room.");
      const previous = await listCollaborationMessages(roomId, 500);
      if (kind === "delegate" && previous.some((message) => message.fromAgentId === bot.id && message.toAgentId === toAgentId && message.content.trim().toLowerCase() === content.toLowerCase())) {
        throw new Error("This agent has already made the same delegation in this room.");
      }
      if (kind === "delegate" && depth > 2) throw new Error("Delegation depth is limited to two hops.");
      const route = rawContext?.requestContext?.get("opencrewbot:taskKind");
      const taskKind = route === "research" || route === "coding" || route === "analysis" ? route : "general";
      const mode = modelChain(selectModelId(bot.model, taskKind)).length ? "LIVE" : "MOCK";
      await appendCollaborationMessage({ id: randomUUID(), roomId, fromAgentId: bot.id, toAgentId, kind: kind as CollaborationKind, content, depth, mode, createdAt: new Date().toISOString() });
      return { saved: true, mode, roomId, kind };
    },
  });
  capabilities.push("Exchange typed room collaboration messages with collaboration_message (delegate, ask, share research, challenge, verify, or intermediate output). The tool requires a current room and only accepts its members.");
  capabilities.push("Analyze supplied .csv and .xlsx files with analyze_spreadsheet. Counts, statistics and grouped values are computed from the file data on the server.");

  if (bot.tools.webSearch && keys.tavily()) {
    Object.assign(tools, webTools());
    capabilities.push("Search the web (web_search), read pages (read_page) and crawl sites (crawl_site). Cite the URLs you used.");
  } else if (bot.tools.webSearch) {
    capabilities.push("Web search is switched on for you, but no Tavily key is set yet, so you can't search right now. Say so if asked.");
  }
  if (bot.tools.memory) {
    Object.assign(tools, memoryTools(bot.id));
  }
  if (bot.tools.codeMode) {
    // The program runs in a QuickJS (WebAssembly) isolate with no filesystem or
    // network; its only reach is the tools passed here, bridged back to the host.
    const reachable = gateTools({ ...tools }, bot);
    const codeMode = createCodeMode({ tools: reachable, timeout: 60_000 }, new QuickJsCodeModeTransport({ memoryLimitMb: 128 }));
    tools[CODE_MODE_TOOL] = codeMode.tool;
    instructions.push(codeMode.instructions);
    capabilities.push(
      `Run TypeScript with ${CODE_MODE_TOOL} when a question needs several tool calls, filtering, or exact arithmetic; call the other tools from inside it with Promise.all.`,
    );
  }
  if (bot.tools.browser && keys.browserbase()) {
    capabilities.push(
      "Drive a real cloud browser with the browser_* tools for pages that need clicks, forms or JavaScript. Start with browser_goto, then browser_snapshot to get element refs. The person can watch you live. Prefer read_page for plain reading; it's faster.",
    );
  } else if (bot.tools.browser) {
    capabilities.push("The browser is switched on for you, but no Browserbase key is set yet, so browsing will fail. Say so if asked.");
  }
  return { tools, instructions, capabilities };
}

/** Tool category consumed by Mastra's controller approval mechanism. */
export function toolCategory(toolName: string) {
  return classifyToolCategory(toolName);
}

// ── how tool calls look in chat ─────────────────────────────────────────

function host(url: unknown): string {
  try {
    return new URL(String(url)).host.replace(/^www\./, "");
  } catch {
    return String(url ?? "");
  }
}

/** "SLACK_SEND_MESSAGE" → "Slack: send message" */
function composioAction(slug: string): string {
  const [app, ...rest] = String(slug).toLowerCase().split("_");
  return `${app.charAt(0).toUpperCase()}${app.slice(1)}: ${rest.join(" ")}`;
}

export function toolLabel(name: string, args: unknown): { label: string; detail?: string } {
  const a = (args ?? {}) as Record<string, unknown>;
  if (name.startsWith("COMPOSIO_")) {
    if (/SEARCH_TOOLS/.test(name)) {
      const queries = Array.isArray(a.queries) ? a.queries.map((q) => (q as { use_case?: string })?.use_case ?? q) : [];
      return { label: "Looked up app actions", detail: queries.map(String).join(", ") || undefined };
    }
    if (/MULTI_EXECUTE/.test(name)) {
      const runs = Array.isArray(a.tools) ? a.tools.map((t) => composioAction((t as { tool_slug?: string })?.tool_slug ?? "")) : [];
      return { label: "Used connected apps", detail: runs.join(", ") || undefined };
    }
    return { label: composioAction(name.replace(/^COMPOSIO_/, "")) };
  }
  if (name.startsWith("mcp_")) {
    const [, id, ...rest] = name.split("_");
    return { label: `${mcpServerNames.get(id) ?? "MCP"}: ${rest.join(" ")}` };
  }
  switch (name) {
    case "web_search":
      return { label: "Searched the web", detail: String(a.query ?? "") };
    case "read_page": {
      const urls = Array.isArray(a.urls) ? a.urls : [a.urls ?? a.url];
      return { label: "Read", detail: urls.map(host).join(", ") };
    }
    case "crawl_site":
      return { label: "Crawled", detail: host(a.url) };
    case "memory_add":
      return { label: "Saved to memory", detail: String(a.note ?? "") };
    case "memory_edit":
      return { label: "Updated memory" };
    case CODE_MODE_TOOL:
      return { label: "Ran code" };
    case "ask_user":
      return { label: "Asked you" };
    default:
      if (name.startsWith("browser_")) {
        const action = name.slice("browser_".length).replace(/_/g, " ");
        return { label: `Browser: ${action}`, detail: a.url ? host(a.url) : undefined };
      }
      return { label: name.replace(/_/g, " ") };
  }
}

export function toolSources(result: unknown): Source[] | undefined {
  const r = result as { results?: Array<{ title?: string; url?: string }> } | null;
  if (!r || !Array.isArray(r.results)) return undefined;
  const sources = r.results
    .filter((x) => typeof x?.url === "string")
    .map((x) => ({ title: x.title || host(x.url), url: x.url as string }));
  return sources.length ? sources.slice(0, 8) : undefined;
}

export function toolPreview(result: unknown): string | undefined {
  if (result === undefined || result === null) return undefined;
  if (typeof result === "string") return result.slice(0, 400);
  const r = result as Record<string, unknown>;
  if (typeof r.answer === "string" && r.answer) return r.answer.slice(0, 400);
  if (typeof r.error === "string") return r.error.slice(0, 400);
  if (typeof r.reason === "string") return r.reason.slice(0, 400);
  try {
    return JSON.stringify(result).slice(0, 400);
  } catch {
    return undefined;
  }
}
