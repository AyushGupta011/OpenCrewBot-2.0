import test from "node:test";
import assert from "node:assert/strict";
import { applyTranscriptLoad } from "../src/lib/client/transcript-load-state.ts";

test("a failed transcript request leaves loading state and a later retry clears the error", () => {
  const initial = { transcripts: {}, transcriptErrors: {} };
  const failed = applyTranscriptLoad(initial, "dm:scout", { error: "Request failed (500)" });

  assert.equal(failed.transcripts["dm:scout"], undefined);
  assert.equal(failed.transcriptErrors["dm:scout"], "Request failed (500)");

  const retried = applyTranscriptLoad(failed, "dm:scout", { messages: [{ id: "message-1" }] });
  assert.deepEqual(retried.transcripts["dm:scout"], [{ id: "message-1" }]);
  assert.equal(retried.transcriptErrors["dm:scout"], undefined);
});
