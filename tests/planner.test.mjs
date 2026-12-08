import assert from "node:assert/strict";
import { test } from "node:test";
import { PlanValidationError, planWithValidationRetry, validatePlanSpec } from "../src/lib/server/planner.ts";
import { synthesizePlanOutput } from "../src/lib/server/task-engine-core.ts";

const agents = [{ id: "research", name: "Research", capabilities: ["research", "writing"] }];
const validTask = (id, extra = {}) => ({
  id,
  description: `Complete ${id}`,
  requiredCapabilities: ["research"],
  assignedAgent: "research",
  dependencies: [],
  approvalRequired: false,
  expectedOutput: "A cited summary",
  ...extra,
});

test("planner schema rejects unknown agents, unresolved dependencies and cycles", () => {
  assert.throws(() => validatePlanSpec({ tasks: [validTask("a", { assignedAgent: "missing" })] }, agents), /unknown agent/i);
  assert.throws(() => validatePlanSpec({ tasks: [validTask("a", { dependencies: ["missing"] })] }, agents), /unresolved dependency/i);
  assert.throws(() => validatePlanSpec({ tasks: [validTask("a", { dependencies: ["b"] }), validTask("b", { dependencies: ["a"] })] }, agents), /cycle/i);
  assert.throws(() => validatePlanSpec({ tasks: [validTask("a", { requiredCapabilities: ["finance"] })] }, agents), /lacks required capability/i);
  assert.throws(() => validatePlanSpec({ tasks: Array.from({ length: 21 }, (_, i) => validTask(`t${i}`)) }, agents), /Too big|at most 20/i);
});

test("synthesis assembles only completed task outputs without inventing content", () => {
  const output = synthesizePlanOutput([
    { description: "Research", status: "succeeded", output: "Evidence A", error: null },
    { description: "Draft", status: "failed", output: null, error: "the assigned agent failed" },
  ]);
  assert.equal(output, "## Research\nEvidence A\n\n## Draft\nFAILED (failed): the assigned agent failed");
  assert.equal(synthesizePlanOutput([{ description: "Empty", status: "succeeded", output: null, error: null }]), null);
});

test("planner retries once with validation feedback before accepting corrected output", async () => {
  const feedback = [];
  let calls = 0;
  const result = await planWithValidationRetry({
    async plan(input) {
      calls += 1;
      feedback.push(input.feedback ?? []);
      return calls === 1
        ? { tasks: [validTask("a", { assignedAgent: "unknown" })] }
        : { tasks: [validTask("a")] };
    },
  }, "Research an unfamiliar topic", agents);
  assert.equal(calls, 2);
  assert.match(feedback[1][0], /unknown agent/i);
  assert.equal(result.tasks[0].id, "a");
});

test("planner fails visibly after one correction attempt", async () => {
  let calls = 0;
  await assert.rejects(() => planWithValidationRetry({
    async plan() { calls += 1; return { tasks: [] }; },
  }, "Plan something", agents), (error) => error instanceof PlanValidationError && /after one correction attempt/i.test(error.message));
  assert.equal(calls, 2);
});
