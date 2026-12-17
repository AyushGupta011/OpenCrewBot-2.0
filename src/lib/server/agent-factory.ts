import { Agent } from "@mastra/core/agent";
import { z } from "zod";
import type { BotTools } from "@/lib/shared/types";
import { defaultModelId, isModelConfigured, modelChain, resolveModelId, selectModelId } from "./model-routing";
import { listBots } from "./db";
import { InputError } from "./errors";
import { findModel } from "./models";

export const AgentSpecSchema = z.object({
  name: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(40),
  description: z.string().trim().min(1).max(200),
  instructions: z.string().trim().min(1).max(8000),
  capabilities: z.array(z.string().trim().min(1).max(80)).max(20),
  model: z.string().min(1).max(160),
  tools: z.object({
    webSearch: z.boolean(), memory: z.boolean(), codeMode: z.boolean(), browser: z.boolean(), askUser: z.boolean(),
  }),
  expectedOutputFormat: z.string().trim().min(1).max(1000),
  approval: z.enum(["ask", "full"]),
  policy: z.object({ level: z.enum(["ask", "controlled", "full"]), allowedTools: z.array(z.string().trim().min(1).max(100)).max(100), allowedDomains: z.array(z.string().trim().min(1).max(253)).max(100), maxActionsPerDay: z.number().int().min(0).max(100_000) }),
});

export type AgentSpec = z.infer<typeof AgentSpecSchema>;

export function chooseConfiguredAgentModel(requestedModel: string, plannerModel: string): string {
  if (isModelConfigured(requestedModel)) return requestedModel;
  return resolveModelId(plannerModel) ?? defaultModelId();
}

function mockSpec(instruction: string, model: string): AgentSpec {
  const summary = instruction.trim().slice(0, 180);
  return {
    name: "New agent",
    title: "Generalist",
    description: summary || "An agent configured from a user-provided description.",
    instructions: instruction.trim(),
    capabilities: [],
    model,
    tools: { webSearch: false, memory: true, codeMode: false, browser: false, askUser: true },
    expectedOutputFormat: "Answer with a concise result and state important uncertainty.",
    approval: "ask",
    policy: { level: "ask", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 },
  };
}

export async function draftAgentSpec(instruction: string): Promise<{ spec: AgentSpec; mock: boolean }> {
  const cleaned = instruction.trim();
  if (!cleaned || cleaned.length > 8_000) throw new InputError("Describe the agent in 1 to 8,000 characters.");
  const bots = await listBots();
  const model = bots[0]?.model ?? "MiniMaxAI/MiniMax-M3";
  if (!modelChain(selectModelId(model, "general")).length) return { spec: AgentSpecSchema.parse(mockSpec(cleaned, model)), mock: true };

  const planner = bots.find((bot) => /planning|chief of staff/i.test(bot.title)) ?? bots[0];
  if (!planner) throw new InputError("Create an existing agent before asking it to design another one.");
  const agent = new Agent({
    id: `agent-factory-${planner.id}`,
    name: "Agent factory",
    instructions: "Convert the user's description into a general-purpose agent specification. Use least privilege for tools, keep approval at ask unless the user explicitly describes a safe controlled need, and define capabilities that can be matched to work. Do not tailor the result to a named business unless the user asks.",
    model: modelChain(selectModelId(planner.model, "general")),
  });
  const response = await agent.generate(`Create a validated agent configuration from this request:\n${cleaned}`, { structuredOutput: { schema: AgentSpecSchema } });
  const parsed = AgentSpecSchema.safeParse(response.object);
  if (!parsed.success) throw new InputError("The model returned an invalid agent specification: " + parsed.error.issues.map((issue) => issue.message).join(" "));
  const availableModel = await findModel(parsed.data.model);
  const requestedModel = availableModel?.id ?? parsed.data.model;
  const spec: AgentSpec = { ...parsed.data, model: chooseConfiguredAgentModel(requestedModel, planner.model), approval: parsed.data.approval === "full" ? "ask" : parsed.data.approval };
  const tools: BotTools = { ...spec.tools };
  return { spec: { ...spec, tools }, mock: false };
}
