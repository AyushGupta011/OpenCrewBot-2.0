import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { ensureDirectory, resolveDataDirectory } from "../src/lib/server/data-path.ts";

test("data directory uses Vercel temporary storage, local data, and configured overrides", () => {
  assert.equal(resolveDataDirectory({ VERCEL: "1" }, "C:/project"), "/tmp/opencrewbot-data");
  assert.equal(resolveDataDirectory({}, "C:/project"), join("C:/project", "data"));
  assert.equal(resolveDataDirectory({ VERCEL: "1", OPENCREWBOT_DATA_DIR: "./state" }, "C:/project"), join("C:/project", "state"));
});

test("read-only filesystem errors do not crash directory setup", () => {
  let options;
  assert.doesNotThrow(() => ensureDirectory("/read-only", (_path, receivedOptions) => {
    options = receivedOptions;
    throw Object.assign(new Error("read only"), { code: "EROFS" });
  }));
  assert.deepEqual(options, { recursive: true });
  assert.throws(() => ensureDirectory("/bad", () => { throw Object.assign(new Error("bad path"), { code: "EINVAL" }); }), /bad path/);
});