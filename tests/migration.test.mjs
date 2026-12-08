import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("migration 4 preserves legacy data, task history and foreign keys", () => {
  const dataDir = mkdtempSync(join(tmpdir(), "opencrewbot-migration-test-"));
  try {
    const output = execFileSync(process.execPath, [
      "--experimental-strip-types",
      "--experimental-loader",
      "./tests/ts-loader.mjs",
      "./tests/migration-fixture.mjs",
    ], {
      cwd: process.cwd(),
      env: { ...process.env, OPENCREWBOT_MIGRATION_TEST_DIR: dataDir },
      encoding: "utf8",
      windowsHide: true,
    });
    assert.match(output, /legacy bot, running task, event history and foreign keys preserved/);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});
