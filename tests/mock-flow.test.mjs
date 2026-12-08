import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { TaskScheduler } from "../src/lib/server/task-engine-core.ts";
import { createMockPlan } from "../src/lib/server/planner.ts";

const providerKeys = ["NEBIUS_API_KEY", "TAVILY_API_KEY", "TYPESAFE_API_KEY", "BROWSERBASE_API_KEY", "COMPOSIO_API_KEY"];

test("full mock flow works with all provider keys absent: planning, parallel work, approval, memory and labelled output", async (t) => {
  const previous = Object.fromEntries(providerKeys.map((key) => [key, process.env[key]]));
  for (const key of providerKeys) delete process.env[key];
  const dataDir = mkdtempSync(join(tmpdir(), "opencrewbot-mock-flow-"));
  process.env.OPENCREWBOT_DATA_DIR = dataDir;
  t.after(() => {
    for (const key of providerKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    delete process.env.OPENCREWBOT_DATA_DIR;
    rmSync(dataDir, { recursive: true, force: true });
  });

  const { appendMemory, memoryPath } = await import("../src/lib/server/memory-files.ts");
  const plan = createMockPlan("Improve an unfamiliar small business process", [{ id: "generalist", name: "Generalist", capabilities: [] }]);
  assert.equal(plan.tasks.length, 2);
  assert.equal(plan.tasks.every((row) => row.dependencies.length === 0), true);

  const now = new Date(0).toISOString();
  const tasks = new Map(plan.tasks.map((draft) => [draft.id, {
    id: draft.id, planId: "plan-mock", assignedAgent: draft.assignedAgent, description: draft.description,
    requiredCapabilities: draft.requiredCapabilities, expectedOutput: draft.expectedOutput, dependencies: [],
    status: "pending", approvalRequired: draft.approvalRequired, startedAt: null, completedAt: null,
    output: null, error: null, retryCount: 0, timeoutMs: 2000, retryAfter: null, createdAt: now, updatedAt: now,
  }]));
  const planRow = { id: "plan-mock", instruction: "Improve an unfamiliar small business process", status: "running", output: null, error: null, createdAt: now, updatedAt: now };
  const events = [];
  const store = {
    async listRunningPlans() { return planRow.status === "running" ? [planRow] : []; },
    async listTasks(planId) { return [...tasks.values()].filter((row) => row.planId === planId); },
    async listTasksByStatus(status) { return [...tasks.values()].filter((row) => row.status === status); },
    async getTask(id) { return tasks.get(id) ?? null; },
    async getPlan() { return planRow; },
    async changeTask(id, from, to, patch, eventType) {
      const row = tasks.get(id);
      if (!row || !from.includes(row.status)) return null;
      Object.assign(row, patch, { status: to });
      events.push(eventType);
      return row;
    },
    async changePlan(_id, from, to, patch = {}) {
      if (!from.includes(planRow.status)) return null;
      Object.assign(planRow, patch, { status: to });
      return planRow;
    },
  };

  let active = 0;
  let peak = 0;
  const scheduler = new TaskScheduler(store, async (task) => {
    active += 1;
    peak = Math.max(peak, active);
    appendMemory("mock-agent", `Completed: ${task.description}`);
    await new Promise((resolve) => setTimeout(resolve, 40));
    active -= 1;
    return `[MOCK] Completed without an external provider: ${task.description}`;
  }, undefined, { concurrency: 2, retryBackoffMs: 0, pollIntervalMs: 25 });

  scheduler.start();
  await waitFor(() => tasks.get("mock_review").status === "awaiting_approval");
  assert.equal(tasks.get("mock_prepare").status, "running");
  await scheduler.approveTask("mock_review", true);
  await waitFor(() => planRow.status === "succeeded");
  scheduler.stop();

  assert.equal(peak, 2);
  assert.equal(events.includes("task_approved"), true);
  assert.match(planRow.output, /\[MOCK\]/);
  assert.match(planRow.output, /Completed without an external provider/);
  const memory = readFileSync(memoryPath("mock-agent"), "utf8");
  assert.match(memory, /Completed: Prepare a first pass/);
  assert.match(memory, /Completed: Review the working result/);
});

async function waitFor(condition, timeoutMs = 2500) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for mock flow state.");
}
