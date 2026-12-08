import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("the prompt lists only skill summaries and sees a newly added SKILL.md without a restart", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "opencrewbot-skills-test-"));
  const oldDir = process.env.OPENCREWBOT_DATA_DIR;
  t.after(() => { if (oldDir === undefined) delete process.env.OPENCREWBOT_DATA_DIR; else process.env.OPENCREWBOT_DATA_DIR = oldDir; rmSync(dataDir, { recursive: true, force: true }); });
  process.env.OPENCREWBOT_DATA_DIR = dataDir;
  const skills = await import("../src/lib/server/skills.ts");
  const { systemPrompt } = await import("../src/lib/server/prompt.ts");
  const bot = { id: "skill-agent", name: "Skill agent", title: "", description: "", instructions: "", expectedOutputFormat: "", tools: { memory: false, askUser: false } };
  assert.equal(skills.listSkills().length, 8);
  const before = systemPrompt(bot, [], []);
  assert.match(before, /market-research: Gather and assess evidence/);
  assert.doesNotMatch(before, /Define the question, geography/);
  skills.createSkill({ name: "New audit", description: "Check supplied audit evidence.", instructions: "Compare each claim with the cited source." });
  assert.match(systemPrompt(bot, [], []), /new-audit: Check supplied audit evidence/);
  assert.match((await skills.loadSkill("new-audit")), /Compare each claim with the cited source/);
});
