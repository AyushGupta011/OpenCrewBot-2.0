import assert from "node:assert/strict";
import { memoryForPrompt } from "../src/lib/server/scoped-memory.ts";

const result = memoryForPrompt("memory-agent");
assert.match(result.text, /Corrected instruction: use metres/);
console.log("fresh agent memory loaded after process restart");
