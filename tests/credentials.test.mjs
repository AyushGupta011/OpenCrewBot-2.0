import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("MCP credentials are encrypted at rest and legacy plaintext settings migrate when a key is configured", async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "opencrewbot-credentials-test-"));
  const oldDir = process.env.OPENCREWBOT_DATA_DIR;
  const oldKey = process.env.OPENCREWBOT_ENCRYPTION_KEY;
  let db;
  t.after(async () => {
    if (db) await (await db.db()).close();
    if (oldDir === undefined) delete process.env.OPENCREWBOT_DATA_DIR; else process.env.OPENCREWBOT_DATA_DIR = oldDir;
    if (oldKey === undefined) delete process.env.OPENCREWBOT_ENCRYPTION_KEY; else process.env.OPENCREWBOT_ENCRYPTION_KEY = oldKey;
  });
  process.env.OPENCREWBOT_DATA_DIR = dataDir;
  process.env.OPENCREWBOT_ENCRYPTION_KEY = randomBytes(32).toString("base64url");
  const servers = await import("../src/lib/server/mcp-servers.ts");
  db = await import("../src/lib/server/db.ts");

  const server = await servers.addServer({ name: "Test server", url: "https://mcp.example.com", token: "token-value-fixture", headers: { "X-Workspace-Secret": "header-value-fixture" } });
  let stored = await db.getSetting("mcp.servers");
  assert.equal(JSON.stringify(stored).includes("token-value-fixture"), false);
  assert.equal(JSON.stringify(stored).includes("header-value-fixture"), false);
  assert.equal((await servers.listServers()).find((row) => row.id === server.id).hasToken, true);

  await db.setSetting("mcp.servers", [{ id: "legacy", name: "Legacy", url: "https://legacy.example.com", token: "legacy-token-fixture", headers: { Authorization: "legacy-header-fixture" } }]);
  assert.equal((await servers.listServers()).some((row) => row.id === "legacy" && row.hasToken), true);
  stored = await db.getSetting("mcp.servers");
  assert.equal(JSON.stringify(stored).includes("legacy-token-fixture"), false);
  assert.equal(JSON.stringify(stored).includes("legacy-header-fixture"), false);
  assert.equal((await servers.listServers()).length, 1);

});
