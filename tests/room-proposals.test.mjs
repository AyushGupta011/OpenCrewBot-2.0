import assert from "node:assert/strict";
import { test } from "node:test";
import { proposeRoom } from "../src/lib/server/room-proposals.ts";

const agents = [
  { id: "r", name: "Researcher", title: "Market research", description: "Research competitors", capabilities: ["market research", "competitor analysis"] },
  { id: "a", name: "Analyst", title: "Data analysis", description: "Analyze datasets", capabilities: ["data analysis", "statistics"] },
  { id: "p", name: "Planner", title: "Planning", description: "Plan projects", capabilities: ["planning", "coordination"] },
];

test("natural-language room proposal chooses matching capabilities and produces a concise name", () => {
  const result = proposeRoom("Prepare a customer feedback analysis with market research and a final report", agents);
  assert.deepEqual(new Set(result.memberIds), new Set(["r", "a"]));
  assert.equal(result.name, "customer feedback analysis");
  assert.equal(result.leadId, "r");
});

test("explicit room request names are retained", () => {
  const result = proposeRoom("Create a quarterly planning room for launch coordination", agents);
  assert.equal(result.name, "quarterly planning");
  assert.ok(result.memberIds.includes("p"));
});
