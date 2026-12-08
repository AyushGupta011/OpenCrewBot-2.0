import { InputError } from "./errors";
import { listBots } from "./db";
import { modelChain, selectModelId } from "./model-routing";
import { createModelPlanner } from "./planner-agent";
import { planWithValidationRetry, type PlannerAgent } from "./planner";

function capabilitiesFor(bot: Awaited<ReturnType<typeof listBots>>[number]): string[] {
  return [
    ...bot.capabilities,
    ...(bot.tools.webSearch ? ["web research"] : []),
    ...(bot.tools.memory ? ["memory"] : []),
    ...(bot.tools.codeMode ? ["code execution"] : []),
    ...(bot.tools.browser ? ["browser research"] : []),
  ].filter(Boolean);
}

export async function draftPlan(goal: string) {
  const cleanedGoal = goal.trim();
  if (!cleanedGoal || cleanedGoal.length > 20_000) throw new InputError("A plan instruction is required and must be under 20,000 characters.");
  const bots = await listBots();
  if (!bots.length) throw new InputError("Create an agent before drafting a plan.");
  const agents: PlannerAgent[] = bots.map((bot) => ({ id: bot.id, name: bot.name, capabilities: capabilitiesFor(bot) }));
  const plannerBot = bots.find((bot) => /planning|chief of staff/i.test(bot.title)) ?? bots[0];
  const plan = await planWithValidationRetry(createModelPlanner(plannerBot), cleanedGoal, agents);
  const memberIds = [...new Set(plan.tasks.map((task) => task.assignedAgent))];
  const roomProposal = {
    name: cleanedGoal.slice(0, 40), topic: cleanedGoal.slice(0, 120), emoji: "◎",
    memberIds, leadId: plannerBot.id, responder: "auto" as const, pinned: false,
  };
  const mode = modelChain(selectModelId(plannerBot.model, "general")).length ? "LIVE" : "MOCK";
  return { plan, mock: mode === "MOCK", plannerAgent: plannerBot.id, roomProposal };
}
