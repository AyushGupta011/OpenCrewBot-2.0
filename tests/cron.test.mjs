import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidCron, nextCronTime } from "../src/lib/server/cron.ts";

test("validates common five-field UTC cron expressions", () => {
  assert.equal(isValidCron("0 9 * * 1-5"), true);
  assert.equal(isValidCron("*/15 8-17 * * 1,3,5"), true);
  assert.equal(isValidCron("61 * * * *"), false);
  assert.equal(isValidCron("* * *"), false);
});

test("calculates the next strictly-future UTC occurrence", () => {
  assert.equal(nextCronTime("0 9 * * *", new Date("2026-12-09T08:59:00.000Z")).toISOString(), "2026-12-09T09:00:00.000Z");
  assert.equal(nextCronTime("*/30 * * * *", new Date("2026-12-09T08:30:00.000Z")).toISOString(), "2026-12-09T09:00:00.000Z");
});
