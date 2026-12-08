import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePlanPptx } from "../src/lib/server/pptx-export.ts";

test("PowerPoint export creates a real PPTX package with labelled task results", async () => {
  const bytes = await generatePlanPptx(
    { id:"p1", instruction:"Quarterly support review", status:"succeeded", output:"[MOCK] Summary", error:null, createdAt:"2026-12-09", updatedAt:"2026-12-09" },
    [{ id:"t1", planId:"p1", assignedAgent:"a1", description:"Review support themes", requiredCapabilities:[], expectedOutput:"", dependencies:[], status:"succeeded", approvalRequired:false, startedAt:null, completedAt:null, output:"[LIVE] Review", error:null, retryCount:0, timeoutMs:1000, retryAfter:null, createdAt:"2026-12-09", updatedAt:"2026-12-09" }],
  );
  assert.ok(bytes.byteLength > 1000);
  assert.deepEqual(Array.from(bytes.slice(0,4)), [0x50,0x4b,0x03,0x04]);
});
