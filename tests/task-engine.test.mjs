import assert from "node:assert/strict";
import { test } from "node:test";
import { TaskScheduler } from "../src/lib/server/task-engine-core.ts";

function makeStore(initialTasks, initialPlanStatus = "running") {
  const tasks = new Map(initialTasks.map((task) => [task.id, structuredClone(task)]));
  const plans = new Map([["plan-1", { id: "plan-1", instruction: "test", status: initialPlanStatus, output: null, error: null, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() }]]);
  const events = [];
  return {
    tasks,
    plans,
    events,
    async listRunningPlans() { return [...plans.values()].filter((plan) => plan.status === "running"); },
    async listTasks(planId) { return [...tasks.values()].filter((task) => task.planId === planId); },
    async listTasksByStatus(status) { return [...tasks.values()].filter((task) => task.status === status); },
    async getTask(id) { return tasks.get(id) ?? null; },
    async getPlan(id) { return plans.get(id) ?? null; },
    async changeTask(id, from, to, patch, eventType, details = {}) {
      const task = tasks.get(id);
      if (!task || !from.includes(task.status)) return null;
      const previous = task.status;
      Object.assign(task, patch, { status: to });
      events.push({ taskId: id, from: previous, to, eventType, details });
      return task;
    },
    async changePlan(id, from, to, patch = {}) {
      const plan = plans.get(id);
      if (!plan || !from.includes(plan.status)) return null;
      Object.assign(plan, patch, { status: to });
      return plan;
    },
  };
}

function task(id, extra = {}) {
  return {
    id,
    planId: "plan-1",
    assignedAgent: "agent-1",
    description: id,
    dependencies: [],
    status: "pending",
    approvalRequired: false,
    startedAt: null,
    completedAt: null,
    output: null,
    error: null,
    retryCount: 0,
    timeoutMs: 1000,
    retryAfter: null,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    ...extra,
  };
}

async function waitFor(condition, timeoutMs = 2000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for scheduler state.");
}

test("runs a dependency only after its prerequisite succeeds and passes output downstream", async () => {
  const store = makeStore([task("a"), task("b", { dependencies: ["a"] })]);
  const received = [];
  const scheduler = new TaskScheduler(store, async (row, upstream) => {
    received.push({ id: row.id, upstream });
    return "output-" + row.id;
  }, undefined, { retryBackoffMs: 0, pollIntervalMs: 25 });
  scheduler.start();
  await waitFor(() => store.plans.get("plan-1").status === "succeeded");
  scheduler.stop();
  assert.deepEqual(received.map((row) => row.id), ["a", "b"]);
  assert.deepEqual(received[1].upstream, { a: "output-a" });
});

test("runs ready tasks in parallel up to the configured cap", async () => {
  const store = makeStore([task("a"), task("b"), task("c"), task("d")]);
  let active = 0;
  let highest = 0;
  const scheduler = new TaskScheduler(store, async () => {
    active += 1;
    highest = Math.max(highest, active);
    await new Promise((resolve) => setTimeout(resolve, 30));
    active -= 1;
    return "ok";
  }, undefined, { concurrency: 2, retryBackoffMs: 0, pollIntervalMs: 25 });
  scheduler.start();
  await waitFor(() => store.plans.get("plan-1").status === "succeeded");
  scheduler.stop();
  assert.equal(highest, 2);
});

test("retries failures with backoff and records attempts", async () => {
  const store = makeStore([task("a")]);
  let attempts = 0;
  const scheduler = new TaskScheduler(store, async () => {
    attempts += 1;
    if (attempts < 3) throw new Error("temporary");
    return "recovered";
  }, undefined, { maxRetries: 2, retryBackoffMs: 0, pollIntervalMs: 25 });
  scheduler.start();
  await waitFor(() => store.plans.get("plan-1").status === "succeeded");
  scheduler.stop();
  assert.equal(attempts, 3);
  assert.equal(store.tasks.get("a").retryCount, 2);
  assert.equal(store.events.filter((event) => event.eventType === "retry_scheduled").length, 2);
});

test("times out an execution and marks the final status timed_out", async () => {
  const store = makeStore([task("a", { timeoutMs: 25 })]);
  const scheduler = new TaskScheduler(store, async (_row, _upstream, signal) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  }), undefined, { maxRetries: 0, pollIntervalMs: 25 });
  scheduler.start();
  await waitFor(() => store.tasks.get("a").status === "timed_out");
  scheduler.stop();
  assert.match(store.tasks.get("a").error, /timeout/i);
});

test("cancels an active task without allowing a late completion to overwrite it", async () => {
  const store = makeStore([task("a")]);
  let cancelled = 0;
  const scheduler = new TaskScheduler(store, async (_row, _upstream, signal) => new Promise((resolve) => {
    signal.addEventListener("abort", () => resolve("late output"), { once: true });
  }), async () => { cancelled += 1; }, { pollIntervalMs: 25 });
  scheduler.start();
  await waitFor(() => store.tasks.get("a").status === "running");
  await scheduler.cancelTask("a");
  await waitFor(() => scheduler.activeCount === 0);
  scheduler.stop();
  assert.equal(store.tasks.get("a").status, "cancelled");
  assert.equal(store.tasks.get("a").output, null);
  assert.equal(cancelled, 1);
});

test("recovery marks running tasks interrupted without replaying their executor", async () => {
  const store = makeStore([task("a", { status: "running" })]);
  let calls = 0;
  const scheduler = new TaskScheduler(store, async () => { calls += 1; return "unexpected"; }, undefined, { pollIntervalMs: 25 });
  await scheduler.recover();
  assert.equal(calls, 0);
  assert.equal(store.tasks.get("a").status, "interrupted");
  assert.match(store.tasks.get("a").error, /server restart/i);
  assert.equal(store.events[0].eventType, "task_interrupted");
  assert.equal(store.plans.get("plan-1").status, "failed");
});

test("a user can explicitly resume an interrupted task", async () => {
  const store = makeStore([task("a", { status: "running" })]);
  let calls = 0;
  const scheduler = new TaskScheduler(store, async () => { calls += 1; return "explicit retry"; }, undefined, { pollIntervalMs: 25, retryBackoffMs: 0 });
  await scheduler.recover();
  assert.equal(calls, 0);
  await scheduler.resumePlan("plan-1");
  await waitFor(() => store.plans.get("plan-1").status === "succeeded");
  scheduler.stop();
  assert.equal(calls, 1);
  assert.equal(store.tasks.get("a").status, "succeeded");
  assert.equal(store.events.some((event) => event.eventType === "task_resumed_by_user"), true);
});

test("cancels a whole plan and all tasks that have not finished", async () => {
  const store = makeStore([task("a"), task("b")]);
  const scheduler = new TaskScheduler(store, async () => "should not run", undefined, { pollIntervalMs: 25 });
  const plan = await scheduler.cancelPlan("plan-1");
  assert.equal(plan.status, "cancelled");
  assert.equal(store.tasks.get("a").status, "cancelled");
  assert.equal(store.tasks.get("b").status, "cancelled");
});

test("asks the recovery planner to reassign an exhausted task and retries it with the alternate agent", async () => {
  const store = makeStore([task("a")]);
  const assignedAgents = [];
  const scheduler = new TaskScheduler(store, async (row) => {
    assignedAgents.push(row.assignedAgent);
    if (row.assignedAgent === "agent-1") throw new Error("primary unavailable");
    return "alternate completed the task";
  }, undefined, { maxRetries: 1, retryBackoffMs: 0, pollIntervalMs: 25, failureRecoveryPlanner: async ({ task: row }) => ({ action: "reassign", assignedAgent: "agent-2", reason: `agent-2 can cover ${row.description}` }) });
  scheduler.start();
  await waitFor(() => store.plans.get("plan-1").status === "succeeded");
  scheduler.stop();
  assert.deepEqual(assignedAgents, ["agent-1", "agent-1", "agent-2"]);
  assert.equal(store.events.some((event) => event.eventType === "task_reassigned_after_failure"), true);
  assert.equal(store.tasks.get("a").output, "alternate completed the task");
});

test("continues downstream work with a partial result and includes the failure reason in the final deliverable", async () => {
  const store = makeStore([task("a"), task("b", { dependencies: ["a"] })]);
  const upstreamForB = [];
  const scheduler = new TaskScheduler(store, async (row, upstream) => {
    if (row.id === "a") throw new Error("source service timed out");
    upstreamForB.push(upstream.a);
    return "completed using available partial context";
  }, undefined, { maxRetries: 1, retryBackoffMs: 0, pollIntervalMs: 25, failureRecoveryPlanner: async () => ({ action: "partial", reason: "Keep the dependent analysis and report the gap." }) });
  scheduler.start();
  await waitFor(() => store.plans.get("plan-1").status === "failed");
  scheduler.stop();
  assert.equal(store.tasks.get("b").status, "succeeded");
  assert.match(upstreamForB[0], /source service timed out/i);
  assert.match(store.plans.get("plan-1").output, /FAILED \(failed\): Partial continuation: source service timed out/i);
  assert.match(store.plans.get("plan-1").output, /completed using available partial context/i);
});
