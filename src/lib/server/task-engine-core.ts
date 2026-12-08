import type { ExecutionPlan, ExecutionTask, PlanStatus, TaskStatus } from "../shared/types";

export type TaskRecord = ExecutionTask;
export type PlanRecord = ExecutionPlan;

export function synthesizePlanOutput(tasks: Pick<TaskRecord, "description" | "output" | "status" | "error">[]): string | null {
  const reportable = tasks.filter((task) => (task.status === "succeeded" && task.output?.trim()) || ["failed", "timed_out", "interrupted"].includes(task.status));
  if (!reportable.length) return null;
  return reportable.map((task) => `## ${task.description}\n${task.status === "succeeded" ? task.output!.trim() : `FAILED (${task.status}): ${task.error || "No failure reason was recorded."}${task.output?.trim() ? `\n${task.output.trim()}` : ""}`}`).join("\n\n");
}

export interface TaskStore {
  listRunningPlans(): Promise<PlanRecord[]>;
  listTasks(planId: string): Promise<TaskRecord[]>;
  listTasksByStatus(status: TaskStatus): Promise<TaskRecord[]>;
  getTask(taskId: string): Promise<TaskRecord | null>;
  getPlan(planId: string): Promise<PlanRecord | null>;
  changeTask(
    taskId: string,
    from: TaskStatus[],
    to: TaskStatus,
    patch: Partial<TaskRecord>,
    eventType: string,
    details?: Record<string, unknown>,
  ): Promise<TaskRecord | null>;
  changePlan(planId: string, from: PlanStatus[], to: PlanStatus, patch?: Partial<PlanRecord>): Promise<PlanRecord | null>;
}

export type TaskExecutor = (task: TaskRecord, upstream: Record<string, string>, signal: AbortSignal) => Promise<string>;
export type CancelExecution = (taskId: string) => Promise<void>;
export interface FailureRecoveryRequest { task: TaskRecord; plan: PlanRecord; tasks: TaskRecord[]; error: string }
export type FailureRecoveryDecision = { action: "reassign"; assignedAgent: string; reason: string } | { action: "partial"; reason: string };
export type FailureRecoveryPlanner = (request: FailureRecoveryRequest) => Promise<FailureRecoveryDecision>;

export interface TaskSchedulerOptions {
  concurrency?: number;
  maxRetries?: number;
  retryBackoffMs?: number;
  pollIntervalMs?: number;
  defaultTimeoutMs?: number;
  now?: () => number;
  failureRecoveryPlanner?: FailureRecoveryPlanner;
}

export class TaskTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super("Task exceeded its " + timeoutMs + " ms timeout.");
    this.name = "TaskTimeoutError";
  }
}

const TERMINAL = new Set<TaskStatus>(["succeeded", "failed", "cancelled", "timed_out", "interrupted"]);
const DEPENDENCY_FAILURES = new Set<TaskStatus>(["failed", "cancelled", "timed_out", "interrupted"]);

export class TaskScheduler {
  private active = new Map<string, { controller: AbortController; promise: Promise<void> }>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private closed = false;
  private readonly concurrency: number;
  private readonly maxRetries: number;
  private readonly retryBackoffMs: number;
  private readonly pollIntervalMs: number;
  private readonly defaultTimeoutMs: number;
  private readonly now: () => number;
  private readonly store: TaskStore;
  private readonly execute: TaskExecutor;
  private readonly cancelExecution: CancelExecution;
  private readonly failureRecoveryPlanner?: FailureRecoveryPlanner;

  constructor(store: TaskStore, execute: TaskExecutor, cancelExecution: CancelExecution = async () => {}, options: TaskSchedulerOptions = {}) {
    this.store = store;
    this.execute = execute;
    this.cancelExecution = cancelExecution;
    this.failureRecoveryPlanner = options.failureRecoveryPlanner;
    const concurrency = options.concurrency ?? 3;
    const maxRetries = options.maxRetries ?? 2;
    const retryBackoff = options.retryBackoffMs ?? 500;
    const pollInterval = options.pollIntervalMs ?? 250;
    const defaultTimeout = options.defaultTimeoutMs ?? 300_000;
    this.concurrency = Math.max(1, Math.floor(Number.isFinite(concurrency) ? concurrency : 3));
    this.maxRetries = Math.max(0, Math.floor(Number.isFinite(maxRetries) ? maxRetries : 2));
    this.retryBackoffMs = Math.max(0, Number.isFinite(retryBackoff) ? retryBackoff : 500);
    this.pollIntervalMs = Math.max(25, Number.isFinite(pollInterval) ? pollInterval : 250);
    this.defaultTimeoutMs = Math.max(1, Number.isFinite(defaultTimeout) ? defaultTimeout : 300_000);
    this.now = options.now ?? Date.now;
  }
  get activeCount(): number {
    return this.active.size;
  }

  start(): void {
    if (this.timer) return;
    this.closed = false;
    this.timer = setInterval(() => void this.tick(), this.pollIntervalMs);
    void this.tick();
  }

  stop(): void {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async recover(): Promise<void> {
    const running = await this.store.listTasksByStatus("running");
    for (const task of running) {
      await this.store.changeTask(
        task.id,
        ["running"],
        "interrupted",
        {
          error: "Interrupted by a server restart. Retry explicitly; this task was not replayed because a tool side effect may already have happened.",
          completedAt: new Date(this.now()).toISOString(),
          retryAfter: null,
        },
        "task_interrupted",
        { rule: "interrupted_without_automatic_replay" },
      );
    }
    await this.tick();
  }

  async approveTask(taskId: string, approve: boolean): Promise<TaskRecord | null> {
    const task = await this.store.getTask(taskId);
    if (!task || task.status !== "awaiting_approval") return null;
    const now = new Date(this.now()).toISOString();
    const changed = await this.store.changeTask(
      taskId,
      ["awaiting_approval"],
      approve ? "ready" : "cancelled",
      {
        approvalRequired: approve ? false : task.approvalRequired,
        error: approve ? null : "Task was rejected before execution.",
        completedAt: approve ? null : now,
        updatedAt: now,
      },
      approve ? "task_approved" : "task_rejected",
    );
    void this.tick();
    return changed;
  }

  async cancelTask(taskId: string): Promise<TaskRecord | null> {
    const task = await this.store.getTask(taskId);
    if (!task || TERMINAL.has(task.status)) return null;
    const active = this.active.get(taskId);
    active?.controller.abort();
    if (active) await this.cancelExecution(taskId).catch(() => {});
    const now = new Date(this.now()).toISOString();
    const changed = await this.store.changeTask(
      taskId,
      [task.status],
      "cancelled",
      { error: "Cancelled by the user.", completedAt: now, retryAfter: null, updatedAt: now },
      "task_cancelled",
    );
    void this.tick();
    return changed;
  }

  async cancelPlan(planId: string): Promise<PlanRecord | null> {
    const plan = await this.store.getPlan(planId);
    if (!plan || plan.status !== "running") return null;
    const tasks = await this.store.listTasks(planId);
    for (const task of tasks) {
      if (TERMINAL.has(task.status)) continue;
      const active = this.active.get(task.id);
      active?.controller.abort();
      if (active) await this.cancelExecution(task.id).catch(() => {});
      const now = new Date(this.now()).toISOString();
      await this.store.changeTask(
        task.id,
        [task.status],
        "cancelled",
        { error: "Plan cancelled by the user.", completedAt: now, retryAfter: null, updatedAt: now },
        "plan_cancelled_task",
        { planId },
      );
    }
    const changed = await this.store.changePlan(planId, ["running"], "cancelled", {
      error: "Cancelled by the user.",
      updatedAt: new Date(this.now()).toISOString(),
    });
    void this.tick();
    return changed;
  }

  async retryTask(taskId: string): Promise<TaskRecord | null> {
    const task = await this.store.getTask(taskId);
    if (!task || !DEPENDENCY_FAILURES.has(task.status)) return null;
    const plan = await this.store.getPlan(task.planId);
    if (!plan || plan.status === "succeeded") return null;
    if (plan.status !== "running") {
      await this.store.changePlan(plan.id, [plan.status], "running", { error: null, updatedAt: new Date(this.now()).toISOString() });
    }
    const changed = await this.store.changeTask(
      taskId,
      [task.status],
      "pending",
      { retryCount: 0, retryAfter: null, error: null, output: null, startedAt: null, completedAt: null, updatedAt: new Date(this.now()).toISOString() },
      "task_retry_requested",
    );
    void this.tick();
    return changed;
  }

  async resumePlan(planId: string): Promise<PlanRecord | null> {
    const plan = await this.store.getPlan(planId);
    if (!plan || plan.status === "succeeded" || plan.status === "cancelled") return null;
    const tasks = await this.store.listTasks(planId);
    const interrupted = tasks.filter((task) => task.status === "interrupted");
    if (!interrupted.length) return null;
    if (plan.status !== "running") {
      await this.store.changePlan(planId, [plan.status], "running", { error: null, output: null, updatedAt: new Date(this.now()).toISOString() });
    }
    const resetIds = new Set(interrupted.map((task) => task.id));
    for (const task of tasks) {
      const blockedByInterrupted = task.status === "cancelled" && task.error?.startsWith("Dependency did not succeed: ") &&
        resetIds.has(task.error.slice("Dependency did not succeed: ".length));
      if (task.status !== "interrupted" && !blockedByInterrupted) continue;
      await this.store.changeTask(
        task.id,
        [task.status],
        "pending",
        { retryCount: 0, retryAfter: null, error: null, output: null, startedAt: null, completedAt: null, updatedAt: new Date(this.now()).toISOString() },
        task.status === "interrupted" ? "task_resumed_by_user" : "task_unblocked_by_resume",
        { planId },
      );
    }
    void this.tick();
    return this.store.getPlan(planId);
  }

  async tick(): Promise<void> {
    if (this.closed || this.ticking) return;
    this.ticking = true;
    try {
      const plans = await this.store.listRunningPlans();
      for (const plan of plans) await this.refreshPlan(plan);

      const refreshedPlans = await this.store.listRunningPlans();
      const ready: TaskRecord[] = [];
      for (const plan of refreshedPlans) {
        for (const task of await this.store.listTasks(plan.id)) if (task.status === "ready" && !this.active.has(task.id)) ready.push(task);
      }
      ready.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const task of ready) {
        if (this.active.size >= this.concurrency) break;
        this.launch(task);
      }

      for (const plan of refreshedPlans) await this.finishPlanIfDone(plan.id);
    } catch {
      // A later tick retries transient storage or executor scheduling errors.
    } finally {
      this.ticking = false;
    }
  }

  private async refreshPlan(plan: PlanRecord): Promise<void> {
    const tasks = await this.store.listTasks(plan.id);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    for (const task of tasks) {
      if (task.status !== "pending") continue;
      if (task.retryAfter && Date.parse(task.retryAfter) > this.now()) continue;
      const dependencies = task.dependencies.map((id) => byId.get(id)).filter((row): row is TaskRecord => Boolean(row));
      const partial = (dependency: TaskRecord) => dependency.status === "failed" && dependency.error?.startsWith("Partial continuation:");
      const failedDependency = dependencies.find((dependency) => DEPENDENCY_FAILURES.has(dependency.status) && !partial(dependency));
      if (failedDependency) {
        const now = new Date(this.now()).toISOString();
        await this.store.changeTask(
          task.id,
          ["pending"],
          "cancelled",
          { error: "Dependency did not succeed: " + failedDependency.id, completedAt: now, updatedAt: now },
          "dependency_failed",
          { failedDependencyId: failedDependency.id },
        );
      } else if (dependencies.length === task.dependencies.length && dependencies.every((dependency) => dependency.status === "succeeded" || partial(dependency))) {
        const now = new Date(this.now()).toISOString();
        await this.store.changeTask(
          task.id,
          ["pending"],
          task.approvalRequired ? "awaiting_approval" : "ready",
          { updatedAt: now },
          task.approvalRequired ? "approval_required" : "dependencies_satisfied",
          { dependencyIds: task.dependencies },
        );
      }
    }
  }

  private launch(task: TaskRecord): void {
    const controller = new AbortController();
    const promise = this.runTask(task.id, controller).finally(() => {
      this.active.delete(task.id);
      void this.tick();
    });
    this.active.set(task.id, { controller, promise });
  }

  private async runTask(taskId: string, controller: AbortController): Promise<void> {
    const now = new Date(this.now()).toISOString();
    const task = await this.store.changeTask(
      taskId,
      ["ready"],
      "running",
      { startedAt: now, completedAt: null, output: null, error: null, retryAfter: null, updatedAt: now },
      "task_started",
    );
    if (!task) return;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const tasks = await this.store.listTasks(task.planId);
      const upstream: Record<string, string> = {};
      for (const dependencyId of task.dependencies) {
        const dependency = tasks.find((candidate) => candidate.id === dependencyId);
        if (dependency?.status === "succeeded" && dependency.output !== null) upstream[dependencyId] = dependency.output;
        else if (dependency?.status === "failed" && dependency.error?.startsWith("Partial continuation:")) upstream[dependencyId] = dependency.output ?? dependency.error;
      }
      const timeoutMs = task.timeoutMs || this.defaultTimeoutMs;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
          void this.cancelExecution(task.id).catch(() => {});
          reject(new TaskTimeoutError(timeoutMs));
        }, timeoutMs);
      });
      const output = await Promise.race([this.execute(task, upstream, controller.signal), timeout]);
      if (controller.signal.aborted) return;
      const current = await this.store.getTask(task.id);
      if (!current || current.status !== "running") return;
      await this.store.changeTask(
        task.id,
        ["running"],
        "succeeded",
        { output, error: null, completedAt: new Date(this.now()).toISOString(), updatedAt: new Date(this.now()).toISOString() },
        "task_succeeded",
      );
    } catch (error) {
      if (controller.signal.aborted && !timedOut) return;
      const current = await this.store.getTask(taskId);
      if (!current || current.status !== "running") return;
      const message = error instanceof Error ? error.message : String(error);
      const retryCount = current.retryCount + 1;
      const retry = retryCount <= this.maxRetries;
      const retryAfter = retry ? new Date(this.now() + this.retryBackoffMs * Math.pow(2, retryCount - 1)).toISOString() : null;
      const finalStatus: TaskStatus = timedOut ? "timed_out" : "failed";
      if (!retry && this.failureRecoveryPlanner) {
        const plan = await this.store.getPlan(current.planId);
        const tasks = await this.store.listTasks(current.planId);
        const alreadyReassigned = current.retryCount > this.maxRetries;
        const decision = alreadyReassigned || !plan
          ? { action: "partial" as const, reason: "The alternate agent also failed after its retries." }
          : await this.failureRecoveryPlanner({ task: current, plan: plan!, tasks, error: message }).catch(() => ({ action: "partial" as const, reason: "The planner could not choose a recovery action." }));
        if (decision.action === "reassign" && decision.assignedAgent !== current.assignedAgent) {
          await this.store.changeTask(taskId, ["running"], "pending", {
            assignedAgent: decision.assignedAgent,
            error: `Reassigned after retries: ${decision.reason}`,
            completedAt: null,
            retryAfter: null,
            updatedAt: new Date(this.now()).toISOString(),
          }, "task_reassigned_after_failure", { previousAgent: current.assignedAgent, assignedAgent: decision.assignedAgent, reason: decision.reason });
          return;
        }
        if (decision.action === "partial") {
          await this.store.changeTask(taskId, ["running"], "failed", {
            error: `Partial continuation: ${message}. ${decision.reason}`,
            output: `PARTIAL RESULT: task failed after ${retryCount} attempts. Reason: ${message}. Recovery: ${decision.reason}`,
            retryCount,
            completedAt: new Date(this.now()).toISOString(),
            retryAfter: null,
            updatedAt: new Date(this.now()).toISOString(),
          }, "task_failed_partial", { attempt: retryCount, reason: message, recovery: decision.reason });
          return;
        }
      }
      await this.store.changeTask(
        taskId,
        ["running"],
        retry ? "pending" : finalStatus,
        {
          retryCount,
          retryAfter,
          output: null,
          error: message,
          completedAt: retry ? null : new Date(this.now()).toISOString(),
          updatedAt: new Date(this.now()).toISOString(),
        },
        retry ? "retry_scheduled" : timedOut ? "task_timed_out" : "task_failed",
        { attempt: retryCount, maxRetries: this.maxRetries, retryAfter },
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async finishPlanIfDone(planId: string): Promise<void> {
    const plan = await this.store.getPlan(planId);
    if (!plan || plan.status !== "running") return;
    for (const id of this.active.keys()) {
      if ((await this.store.getTask(id))?.planId === planId) return;
    }
    const tasks = await this.store.listTasks(planId);
    if (!tasks.length || !tasks.every((task) => TERMINAL.has(task.status))) return;
    const status: PlanStatus = tasks.some((task) => task.status === "failed" || task.status === "timed_out" || task.status === "interrupted")
      ? "failed"
      : tasks.every((task) => task.status === "succeeded")
        ? "succeeded"
        : "cancelled";
    const summary = synthesizePlanOutput(tasks);
    await this.store.changePlan(planId, ["running"], status, {
      output: summary,
      error: status === "failed" ? tasks.find((task) => task.error)?.error ?? "One or more tasks failed." : null,
      updatedAt: new Date(this.now()).toISOString(),
    });
  }
}






