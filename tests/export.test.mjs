import assert from "node:assert/strict";
import { test } from "node:test";
import { exportPlanHtml, exportPlanMarkdown } from "../src/lib/client/export.ts";

const plan = { instruction:"Report <sales>",status:"succeeded",output:"[MOCK] Combined result",error:null,updatedAt:"2026-12-09" };
const tasks = [{description:"Review & summarize",status:"succeeded",output:"[LIVE] Result",error:null}];

test("Markdown deliverables retain the stored execution label and failure context", () => {
  const text = exportPlanMarkdown(plan,tasks);
  assert.match(text,/\[MOCK\] Combined result/);
  assert.match(text,/Mode: LIVE/);
  assert.match(text,/Review & summarize/);
});

test("HTML deliverables escape user and agent content while retaining mode labels", () => {
  const html = exportPlanHtml(plan,tasks);
  assert.match(html,/Report &lt;sales&gt;/);
  assert.match(html,/Review &amp; summarize/);
  assert.match(html,/\[LIVE\] Result/);
  assert.doesNotMatch(html,/<sales>/);
});
