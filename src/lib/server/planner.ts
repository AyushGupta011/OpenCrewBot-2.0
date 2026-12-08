import { z } from "zod";

export const PLAN_TASK_LIMIT = 20;

export const PlanTaskSchema = z.object({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  description: z.string().trim().min(1).max(10_000),
  requiredCapabilities: z.array(z.string().trim().min(1).max(80)).max(20),
  assignedAgent: z.string().min(1).max(100),
  dependencies: z.array(z.string().min(1).max(64)).max(PLAN_TASK_LIMIT),
  approvalRequired: z.boolean(),
  expectedOutput: z.string().trim().min(1).max(2_000),
});

export const PlanSpecSchema = z.object({
  tasks: z.array(PlanTaskSchema).min(1).max(PLAN_TASK_LIMIT),
});

export type PlanTaskSpec = z.infer<typeof PlanTaskSchema>;
export type PlanSpec = z.infer<typeof PlanSpecSchema>;

export function createMockPlan(goal: string, agents: PlannerAgent[]): PlanSpec {
  const agent = agents[0];
  if (!agent) throw new PlanValidationError(["No saved agents are available for the mock plan."]);
  const cleanGoal = goal.trim();
  return PlanSpecSchema.parse({ tasks: [
    { id: "mock_prepare", description: `Prepare a first pass for this goal: ${cleanGoal}`, requiredCapabilities: [], assignedAgent: agent.id, dependencies: [], approvalRequired: false, expectedOutput: "A clearly labelled MOCK working result without invented research." },
    { id: "mock_review", description: `Review the working result for this goal: ${cleanGoal}`, requiredCapabilities: [], assignedAgent: agent.id, dependencies: [], approvalRequired: true, expectedOutput: "A clearly labelled MOCK review of gaps and uncertainty." },
  ] });
}

export interface PlannerAgent {
  id: string;
  name: string;
  capabilities: string[];
}

export interface PlannerInput {
  goal: string;
  agents: PlannerAgent[];
  feedback?: string[];
}

export interface Planner {
  plan(input: PlannerInput): Promise<unknown>;
}

export class PlanValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(issues.join(" "));
    this.name = "PlanValidationError";
    this.issues = issues;
  }
}

export function validatePlanSpec(value: unknown, agents: PlannerAgent[]): PlanSpec {
  const parsed = PlanSpecSchema.safeParse(value);
  if (!parsed.success) {
    throw new PlanValidationError(parsed.error.issues.map((issue) => `${issue.path.join(".") || "plan"}: ${issue.message}`));
  }

  const agentMap = new Map(agents.map((agent) => [agent.id, new Set(agent.capabilities.map((capability) => capability.toLowerCase()))]));
  const taskIds = new Set(parsed.data.tasks.map((task) => task.id));
  const issues: string[] = [];
  if (taskIds.size !== parsed.data.tasks.length) issues.push("Task ids must be unique.");

  for (const task of parsed.data.tasks) {
    const capabilities = agentMap.get(task.assignedAgent);
    if (!capabilities) {
      issues.push(`Task ${task.id} references unknown agent ${task.assignedAgent}.`);
      continue;
    }
    for (const required of task.requiredCapabilities) {
      if (!capabilities.has(required.toLowerCase())) issues.push(`Agent ${task.assignedAgent} lacks required capability ${required} for task ${task.id}.`);
    }
    if (new Set(task.dependencies).size !== task.dependencies.length) issues.push(`Task ${task.id} has duplicate dependencies.`);
    for (const dependency of task.dependencies) {
      if (!taskIds.has(dependency)) issues.push(`Task ${task.id} references unresolved dependency ${dependency}.`);
      if (dependency === task.id) issues.push(`Task ${task.id} cannot depend on itself.`);
    }
  }

  const byId = new Map(parsed.data.tasks.map((task) => [task.id, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) {
      issues.push("Task dependencies contain a cycle.");
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id)?.dependencies ?? []) if (byId.has(dependency)) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of byId.keys()) visit(id);

  if (issues.length) throw new PlanValidationError([...new Set(issues)]);
  return parsed.data;
}

export async function planWithValidationRetry(planner: Planner, goal: string, agents: PlannerAgent[]): Promise<PlanSpec> {
  let feedback: string[] = [];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await planner.plan({ goal, agents, ...(feedback.length ? { feedback } : {}) });
    try {
      return validatePlanSpec(raw, agents);
    } catch (error) {
      if (!(error instanceof PlanValidationError)) throw error;
      feedback = error.issues;
      if (attempt === 1) throw new PlanValidationError(["Planner output remained invalid after one correction attempt.", ...feedback]);
    }
  }
  throw new PlanValidationError(["Planner did not return a valid plan."]);
}
