import { Agent } from "@mastra/core/agent";
import type { Bot } from "@/lib/shared/types";
import { modelChain, selectModelId } from "./model-routing";
import { createMockPlan, PlanSpecSchema, type Planner, type PlannerInput } from "./planner";

export function createModelPlanner(bot: Bot): Planner {
  return {
    async plan(input: PlannerInput): Promise<unknown> {
      const model = selectModelId(bot.model, "general");
      if (!modelChain(model).length) {
        return createMockPlan(input.goal, input.agents);
      }

      const agent = new Agent({
        id: `planner-${bot.id}`,
        name: `${bot.name} planner`,
        instructions: "You are the Chief of Staff planner for a general-purpose business workforce. Break the user's goal into a small executable task graph. Assign only listed agents and only capabilities they have. Use dependencies only when one task needs another task's output. Do not assume any particular industry. Return a plan that can be checked by code.",
        model: modelChain(model),
      });
      const response = await agent.generate([
        { role: "user", content: JSON.stringify({ goal: input.goal, agents: input.agents, correctionFeedback: input.feedback ?? [] }) },
      ], { structuredOutput: { schema: PlanSpecSchema } });
      return response.object;
    },
  };
}
