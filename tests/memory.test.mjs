import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";

test("memory is read fresh after manual edits, records provenance and survives a process restart", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "opencrewbot-memory-test-"));
  process.env.OPENCREWBOT_DATA_DIR = dataDir;
  const { memoryForPrompt, scopedMemoryPath, writeScopedMemory } = await import("../src/lib/server/scoped-memory.ts");
  const { systemPrompt } = await import("../src/lib/server/prompt.ts");
  const db = await import("../src/lib/server/db.ts");
  const bot = { id: "memory-agent", name: "Memory agent", title: "", description: "", instructions: "", expectedOutputFormat: "", tools: { memory: true, askUser: false } };

  await writeScopedMemory("agent", bot.id, "## Preferences\n\nUse feet for measurements.", "User preference message in direct chat");
  assert.match(systemPrompt(bot, [], []), /Use feet for measurements/);
  const agentPath = scopedMemoryPath("agent", bot.id);
  writeFileSync(agentPath, "## Preferences\n\nCorrected instruction: use metres.", "utf8");
  assert.doesNotMatch(systemPrompt(bot, [], []), /Use feet/);
  assert.match(systemPrompt(bot, [], []), /Corrected instruction: use metres/);

  await writeScopedMemory("room", "room-42", "Room decision: use the short report.", "Source message from room room-42");
  await writeScopedMemory("task", "task-17", "Task finding: sample output retained.", "Source execution task task-17");
  const events = await db.listMemoryEvents(10);
  assert.equal(events.some((event) => event.scope === "room" && event.why.includes("room-42")), true);
  assert.equal(events.some((event) => event.scope === "task" && event.why.includes("task-17")), true);
  await (await db.db()).close();

  const output = execFileSync(process.execPath, ["--experimental-strip-types", "--experimental-loader", "./tests/ts-loader.mjs", "./tests/memory-restart-fixture.mjs"], {
    cwd: process.cwd(), env: { ...process.env, OPENCREWBOT_DATA_DIR: dataDir }, encoding: "utf8", windowsHide: true,
  });
  assert.match(output, /fresh agent memory loaded after process restart/);
  assert.match(memoryForPrompt(bot.id).text, /Corrected instruction: use metres/);
});
