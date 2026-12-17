import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { buildTools } from "../src/lib/server/tools.ts";

test("Google-compatible Tavily search schema omits boolean literal unions", () => {
  const oldKey = process.env.TAVILY_API_KEY;
  process.env.TAVILY_API_KEY = "test-only";
  try {
    const bot = {
      id: "schema-check",
      name: "Schema check",
      title: "",
      description: "",
      instructions: "",
      emoji: "",
      color: "#000000",
      model: "google:gemini-2.5-flash",
      tools: { webSearch: true, memory: false, codeMode: false, browser: false, askUser: false },
      approval: "ask",
      policy: { level: "ask", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 },
      pinned: false,
      capabilities: [],
      connections: [],
    };
    const tool = buildTools(bot).tools.web_search;
    const schema = z.toJSONSchema(tool.inputSchema);
    const encoded = JSON.stringify(schema);
    assert.doesNotMatch(encoded, /"anyOf"|"const":false/);
    assert.deepEqual(schema.properties.includeRawContent.enum, ["markdown", "text"]);
    assert.equal(schema.properties.includeAnswer.type, "boolean");
  } finally {
    if (oldKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = oldKey;
  }
});
