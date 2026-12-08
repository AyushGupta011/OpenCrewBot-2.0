import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("central gate prevents rejected side effects, enforces controlled domains and action caps, and audits approved execution", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "opencrewbot-policy-test-"));
  const oldDir = process.env.OPENCREWBOT_DATA_DIR;
  t.after(async () => { await (await db.db()).close(); if (oldDir === undefined) delete process.env.OPENCREWBOT_DATA_DIR; else process.env.OPENCREWBOT_DATA_DIR = oldDir; });
  process.env.OPENCREWBOT_DATA_DIR = dataDir;
  const policy = await import("../src/lib/server/policy-gate.ts");
  const db = await import("../src/lib/server/db.ts");
  const now = new Date().toISOString();
  const bot = { id: "policy-bot", name: "Policy bot", approval: "ask", policy: { level: "ask", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 } };
  let sideEffects = 0;
  const preview = policy.actionPreview("send_email", { to: ["person@example.test", "copy@example.test"], body: "Exact complete body text", headers: { Authorization: "fixture-secret" } });
  assert.match(preview, /Exact complete body text/);
  assert.match(preview, /copy@example.test/);
  assert.doesNotMatch(preview, /fixture-secret/);

  await assert.rejects(() => policy.executeThroughPolicyGate({ bot, toolName: "memory_add", args: { note: "must not happen" }, execute: async () => { sideEffects += 1; } }), policy.PolicyDeniedError);
  assert.equal(sideEffects, 0, "a rejected memory write must not execute");

  const controlled = { ...bot, policy: { level: "controlled", allowedTools: ["web_search"], allowedDomains: ["example.com"], maxActionsPerDay: 1 } };
  await assert.rejects(() => policy.executeThroughPolicyGate({ bot: controlled, toolName: "web_search", args: { includeDomains: ["outside.test"] }, execute: async () => { sideEffects += 1; } }), /domain/i);
  assert.equal(sideEffects, 0, "a disallowed domain must not execute");
  await policy.executeThroughPolicyGate({ bot: controlled, toolName: "web_search", args: { includeDomains: ["docs.example.com"] }, execute: async () => { sideEffects += 1; return "ok"; } });
  assert.equal(sideEffects, 1);
  await assert.rejects(() => policy.executeThroughPolicyGate({ bot: controlled, toolName: "web_search", args: { includeDomains: ["example.com"] }, execute: async () => { sideEffects += 1; } }), /24-hour action limit/i);
  assert.equal(sideEffects, 1, "an action past the configured limit must not execute");

  const concurrentBot = { ...controlled, id: "concurrent-policy-bot", policy: { ...controlled.policy, maxActionsPerDay: 1 } };
  const concurrent = await Promise.allSettled([1, 2].map(() => policy.executeThroughPolicyGate({ bot: concurrentBot, toolName: "web_search", args: { includeDomains: ["example.com"] }, execute: async () => { sideEffects += 1; } })));
  assert.equal(concurrent.filter((result) => result.status === "fulfilled").length, 1, "parallel actions cannot race past the per-day limit");
  assert.equal(sideEffects, 2);

  const wrapped = policy.gateTools({ dangerous_external_action: { execute: async () => { sideEffects += 1; return "executed"; } } }, bot);
  await assert.rejects(() => wrapped.dangerous_external_action.execute({}, {}), policy.PolicyDeniedError);
  assert.equal(sideEffects, 2, "calling the registered tool wrapper directly still passes through the policy gate");

  await db.createPolicyApproval({ toolCallId: "call-approved", conversationId: "dm:policy-bot", botId: bot.id, toolName: "memory_add", actionPreview: "memory_add: note [redacted]" });
  await db.resolvePolicyApproval("call-approved", true);
  await policy.executeThroughPolicyGate({ bot, toolName: "memory_add", args: { note: "approved note" }, toolCallId: "call-approved", conversationId: "dm:policy-bot", execute: async () => { sideEffects += 1; return "saved"; } });
  assert.equal(sideEffects, 3);
  assert.equal((await db.getPolicyApproval("call-approved")).status, "executed");
  const audit = await db.listPolicyAudit(30);
  assert.equal(audit.some((row) => row.toolName === "memory_add" && row.result === "rejected"), true);
  assert.equal(audit.some((row) => row.toolName === "web_search" && row.result === "rejected"), true);
  assert.equal(audit.some((row) => row.approvalId === "call-approved" && row.result === "executed"), true);

  assert.ok(now);
});
