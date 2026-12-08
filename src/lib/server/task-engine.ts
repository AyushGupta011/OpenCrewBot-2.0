import { randomUUID } from "node:crypto";
import type { Bot, ChatMessage } from "@/lib/shared/types";
import { getBot } from "./db";
import * as db from "./db";
import { publish } from "./bus";
import { runTurn, stopConversation } from "./runtime";
import { InputError } from "./errors";
import { appendScopedMemory } from "./scoped-memory";
import { TaskScheduler, type PlanRecord, type TaskExecutor, type TaskRecord, type TaskStore } from "./task-engine-core";

export interface TaskDraft {
  key: string;
  assignedAgent: string;
  description: string;
  requiredCapabilities?: string[];
  expectedOutput?: string;
  dependencies?: string[];
  approvalRequired?: boolean;
  timeoutMs?: number;
}

export interface CreatePlanInput {
  instruction: string;
  tasks: TaskDraft[];
}

interface SchedulerSingleton {
  scheduler: TaskScheduler;
  initialization?: Promise<void>;
}

const globalState = globalThis as unknown as { __opencrewbotTaskScheduler?: SchedulerSingleton };

function broadcast(planId: string): void {
  publish({ type: "tasks-changed", planId });
}

const store: TaskStore = {
  listRunningPlans: db.listRunningPlans,
  listTasks: db.listTasks,
  listTasksByStatus: db.listTasksByStatus,
  getTask: db.getTask,
  getPlan: db.getPlan,
  async changeTask(...args) {
    const changed = await db.changeTask(...args);
    if (changed) broadcast(changed.planId);
    return changed;
  },
  async changePlan(...args) {
    const changed = await db.changePlan(...args);
    if (changed) broadcast(changed.id);
    return changed;
  },
};

function taskConversationId(taskId: string): string {
  return "task:" + taskId;
}

async function executeAgentTask(task: TaskRecord, upstream: Record<string, string>, signal: AbortSignal): Promise<string> {
  const bot: Bot | null = await getBot(task.assignedAgent);
  if (!bot) throw new InputError("Assigned agent no longer exists: " + task.assignedAgent);
  const plan = await db.getPlan(task.planId);
  const dependencies = Object.entries(upstream)
    .map(([id, output]) => "Dependency " + id + " output:\n" + output)
    .join("\n\n");
  const prompt = [
    "Complete this assigned task for a larger plan.",
    "Return the task result clearly. Do not claim tools or research ran unless they did.",
    plan ? "Plan instruction: " + plan.instruction : "",
    dependencies ? "Completed dependency outputs:\n" + dependencies : "",
    task.requiredCapabilities.length ? "Required capabilities: " + task.requiredCapabilities.join(", ") : "",
    "Task: " + task.description,
    task.expectedOutput ? "Expected output: " + task.expectedOutput : "",
  ].filter(Boolean).join("\n\n");
  const conversationId = taskConversationId(task.id);
  const stop = () => void stopConversation(conversationId);
  signal.addEventListener("abort", stop, { once: true });
  try {
    if (signal.aborted) throw new InputError("Task was cancelled before the agent started.");
    const testDelayMs = Number(process.env.OPENCREWBOT_TASK_TEST_DELAY_MS || 0);
    if (process.env.NODE_ENV === "development" && Number.isFinite(testDelayMs) && testDelayMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", abort);
          resolve();
        }, Math.min(testDelayMs, 60_000));
        const abort = () => {
          clearTimeout(timer);
          reject(new InputError("Task was cancelled during its development test delay."));
        };
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      });
    }
    const message: ChatMessage | null = await runTurn({ bot, conversationId, content: prompt });
    if (!message) throw new InputError("Task was cancelled before its agent turn started.");
    if (message.status !== "done") throw new InputError(message.error || "Agent turn ended with status " + message.status + ".");
    const output = message.parts.filter((part) => part.kind === "text").map((part) => part.kind === "text" ? part.text : "").join("\n").trim();
    const labelledOutput = `[${message.mode ?? "MOCK"}] ${output}`;
    await appendScopedMemory("task", task.id, labelledOutput, `Completed execution task ${task.id} in plan ${task.planId}.`);
    return labelledOutput;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

function createScheduler(): TaskScheduler {
  const concurrency = Number(process.env.OPENCREWBOT_TASK_CONCURRENCY || 3);
  const maxRetries = Number(process.env.OPENCREWBOT_TASK_MAX_RETRIES || 2);
  return new TaskScheduler(
    store,
    executeAgentTask as TaskExecutor,
    async (taskId) => stopConversation(taskConversationId(taskId)),
    {
      concurrency, maxRetries, retryBackoffMs: 750, pollIntervalMs: 250, defaultTimeoutMs: 300_000,
      failureRecoveryPlanner: async ({ task }) => {
        const bots = await db.listBots();
        const required = task.requiredCapabilities.map((capability) => capability.toLowerCase());
        const candidate = bots.find((bot) => bot.id !== task.assignedAgent && required.every((capability) => [
          ...bot.capabilities,
          bot.title,
          ...(bot.tools.webSearch ? ["web research"] : []),
          ...(bot.tools.memory ? ["memory"] : []),
          ...(bot.tools.codeMode ? ["code execution"] : []),
          ...(bot.tools.browser ? ["browser research"] : []),
        ].some((available) => available.toLowerCase() === capability)));
        return candidate
          ? { action: "reassign", assignedAgent: candidate.id, reason: `The task failed after automatic retries; ${candidate.name} has the required capabilities.` }
          : { action: "partial", reason: "No other configured agent has every required capability; downstream work may continue with this failure recorded." };
      },
    },
  );
}

function singleton(): SchedulerSingleton {
  globalState.__opencrewbotTaskScheduler ??= { scheduler: createScheduler() };
  return globalState.__opencrewbotTaskScheduler;
}

export async function startTaskScheduler(): Promise<void> {
  const state = singleton();
  state.initialization ??= (async () => {
    await state.scheduler.recover();
    state.scheduler.start();
  })();
  await state.initialization;
}

export function wakeTaskScheduler(): void {
  void singleton().scheduler.tick();
}

function validatePlan(input: CreatePlanInput, bots: Bot[]): void {
  if (!input.instruction?.trim()) throw new InputError("A plan needs an instruction.");
  if (input.instruction.length > 20_000) throw new InputError("Plan instructions are limited to 20,000 characters.");
  if (!Array.isArray(input.tasks) || input.tasks.length === 0 || input.tasks.length > 50) throw new InputError("A plan needs between 1 and 50 tasks.");
  const knownBots = new Set(bots.map((bot) => bot.id));
  const keys = new Set<string>();
  for (const [index, task] of input.tasks.entries()) {
    if (!task.key || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(task.key)) throw new InputError("Task " + (index + 1) + " needs a key using letters, numbers, '_' or '-'.");
    if (keys.has(task.key)) throw new InputError("Task keys must be unique: " + task.key);
    keys.add(task.key);
    if (!knownBots.has(task.assignedAgent)) throw new InputError("Unknown agent for task " + task.key + ".");
    const assigned = bots.find((bot) => bot.id === task.assignedAgent)!;
    const availableCapabilities = new Set([
      ...assigned.capabilities,
      assigned.title.toLowerCase(),
      ...(assigned.tools.webSearch ? ["web research"] : []),
      ...(assigned.tools.memory ? ["memory"] : []),
      ...(assigned.tools.codeMode ? ["code execution"] : []),
      ...(assigned.tools.browser ? ["browser research"] : []),
    ].map((capability) => capability.toLowerCase()));
    for (const required of task.requiredCapabilities ?? []) if (!availableCapabilities.has(required.toLowerCase())) throw new InputError("Agent " + assigned.name + " lacks capability " + required + " for task " + task.key + ".");
    if (!task.description?.trim() || task.description.length > 10_000) throw new InputError("Task " + task.key + " needs a description under 10,000 characters.");
    if (task.requiredCapabilities && (task.requiredCapabilities.length > 20 || task.requiredCapabilities.some((capability) => !capability.trim() || capability.length > 80))) throw new InputError("Task " + task.key + " has invalid required capabilities.");
    if (task.expectedOutput !== undefined && (!task.expectedOutput.trim() || task.expectedOutput.length > 2_000)) throw new InputError("Task " + task.key + " needs an expected output under 2,000 characters.");
    if (task.timeoutMs !== undefined && (!Number.isInteger(task.timeoutMs) || task.timeoutMs < 1_000 || task.timeoutMs > 86_400_000)) {
      throw new InputError("Task timeout must be between 1 second and 24 hours.");
    }
  }
  for (const task of input.tasks) {
    const dependencies = task.dependencies ?? [];
    if (new Set(dependencies).size !== dependencies.length) throw new InputError("Task " + task.key + " has duplicate dependencies.");
    for (const dependency of dependencies) {
      if (!keys.has(dependency)) throw new InputError("Task " + task.key + " references an unknown dependency: " + dependency);
      if (dependency === task.key) throw new InputError("Task " + task.key + " cannot depend on itself.");
    }
  }
  const byKey = new Map(input.tasks.map((task) => [task.key, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string) => {
    if (visiting.has(key)) throw new InputError("Task dependencies contain a cycle.");
    if (visited.has(key)) return;
    visiting.add(key);
    for (const dependency of byKey.get(key)?.dependencies ?? []) visit(dependency);
    visiting.delete(key);
    visited.add(key);
  };
  for (const key of byKey.keys()) visit(key);
}

export async function createPlan(input: CreatePlanInput): Promise<{ plan: PlanRecord; tasks: TaskRecord[] }> {
  const bots = await db.listBots();
  validatePlan(input, bots);
  const now = new Date().toISOString();
  const plan: PlanRecord = { id: randomUUID(), instruction: input.instruction.trim(), status: "running", output: null, error: null, createdAt: now, updatedAt: now };
  const ids = new Map(input.tasks.map((task) => [task.key, randomUUID()]));
  const tasks: TaskRecord[] = input.tasks.map((draft, index) => ({
    id: ids.get(draft.key)!,
    planId: plan.id,
    assignedAgent: draft.assignedAgent,
    description: draft.description.trim(),
    requiredCapabilities: draft.requiredCapabilities ?? [],
    expectedOutput: draft.expectedOutput ?? "",
    dependencies: (draft.dependencies ?? []).map((key) => ids.get(key)!),
    status: "pending",
    approvalRequired: Boolean(draft.approvalRequired),
    startedAt: null,
    completedAt: null,
    output: null,
    error: null,
    retryCount: 0,
    timeoutMs: draft.timeoutMs ?? 300_000,
    retryAfter: null,
    createdAt: new Date(Date.parse(now) + index).toISOString(),
    updatedAt: new Date(Date.parse(now) + index).toISOString(),
  }));
  await db.createPlanWithTasks(plan, tasks);
  broadcast(plan.id);
  wakeTaskScheduler();
  return { plan, tasks };
}

export async function getPlanDetails(id: string) {
  return db.getPlanDetails(id);
}

export async function getPlanList() {
  const plans = await db.listPlans();
  return Promise.all(plans.map(async (plan) => ({ ...plan, tasks: await db.listTasks(plan.id) })));
}

export async function cancelPlan(planId: string) {
  return singleton().scheduler.cancelPlan(planId);
}

export async function cancelTask(taskId: string) {
  return singleton().scheduler.cancelTask(taskId);
}

export async function retryTask(taskId: string) {
  return singleton().scheduler.retryTask(taskId);
}

export async function resumePlan(planId: string) {
  return singleton().scheduler.resumePlan(planId);
}

export async function approveTask(taskId: string, approve: boolean) {
  return singleton().scheduler.approveTask(taskId, approve);
}

export interface PendingTaskReplan {
  taskId: string;
  action: "keep" | "cancel" | "modify";
  description?: string;
}

/** Apply a user's new direction to unfinished tasks only. Running and completed work is immutable. */
export async function replanPendingTasks(planId: string, instruction: string, changes: PendingTaskReplan[]) {
  const cleanedInstruction = instruction.trim();
  if (!cleanedInstruction || cleanedInstruction.length > 20_000) throw new InputError("A replan instruction is required and must be under 20,000 characters.");
  if (!Array.isArray(changes) || changes.length > 50) throw new InputError("A replan can update at most 50 tasks.");
  const plan = await db.getPlan(planId);
  if (!plan || plan.status !== "running") throw new InputError("Only a running plan can be replanned.");
  if (new Set(changes.map((change) => change.taskId)).size !== changes.length) throw new InputError("A task can only appear once in a replan.");
  const tasks = await db.listTasks(planId);
  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  const now = new Date().toISOString();
  for (const change of changes) {
    const task = taskMap.get(change.taskId);
    if (!task) throw new InputError("A replan references a task outside this plan.");
    if (!(["pending", "ready", "awaiting_approval"] as const).includes(task.status as "pending" | "ready" | "awaiting_approval")) {
      throw new InputError("Only pending tasks can be kept, cancelled or modified.");
    }
    if (change.action === "cancel") {
      await store.changeTask(task.id, [task.status], "cancelled", { error: "Cancelled by a mid-run replan.", completedAt: now }, "task_replanned_cancelled", { instruction: cleanedInstruction });
      continue;
    }
    if (change.action === "modify") {
      const description = change.description?.trim();
      if (!description || description.length > 10_000) throw new InputError("Modified task descriptions must be between 1 and 10,000 characters.");
      await store.changeTask(task.id, [task.status], task.status, { description }, "task_replanned_modified", { instruction: cleanedInstruction, description });
      continue;
    }
    if (change.action !== "keep") throw new InputError("Unknown replan action.");
    await store.changeTask(task.id, [task.status], task.status, {}, "task_replanned_kept", { instruction: cleanedInstruction });
  }
  const updated = await db.changePlan(planId, ["running"], "running", { instruction: cleanedInstruction, updatedAt: now });
  if (updated) broadcast(planId);
  wakeTaskScheduler();
  return getPlanDetails(planId);
}




