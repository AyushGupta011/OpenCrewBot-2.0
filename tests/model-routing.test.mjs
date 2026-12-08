import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyTask, isModelConfigured, modelChain, providerOf, selectModelId } from "../src/lib/server/model-routing.ts";

test("model routing classifies task content and honors configured task-specific routes", () => {
  assert.equal(classifyTask("Research competitors and cite evidence"), "research");
  assert.equal(classifyTask("Implement and test the API"), "coding");
  assert.equal(classifyTask("Calculate revenue statistics from a spreadsheet"), "analysis");
  const previous = process.env.OPENCREWBOT_ROUTE_RESEARCH_MODEL;
  process.env.OPENCREWBOT_ROUTE_RESEARCH_MODEL = "openai:gpt-6.2-sol";
  assert.equal(selectModelId("MiniMaxAI/MiniMax-M3", "research"), "openai:gpt-6.2-sol");
  if (previous === undefined) delete process.env.OPENCREWBOT_ROUTE_RESEARCH_MODEL;
  else process.env.OPENCREWBOT_ROUTE_RESEARCH_MODEL = previous;
});

test("provider keys gate live models and configured fallbacks", () => {
  const oldOpenAI = process.env.OPENAI_API_KEY;
  const oldFallbacks = process.env.OPENCREWBOT_FALLBACK_MODELS;
  delete process.env.OPENAI_API_KEY;
  assert.equal(providerOf("openai:gpt-6.2-sol"), "openai");
  assert.equal(isModelConfigured("openai:gpt-6.2-sol"), false);
  process.env.OPENAI_API_KEY = "test-only";
  process.env.OPENCREWBOT_FALLBACK_MODELS = "openai:gpt-6.2-sol";
  assert.equal(modelChain("nebius:missing").length, 1);
  if (oldOpenAI === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = oldOpenAI;
  if (oldFallbacks === undefined) delete process.env.OPENCREWBOT_FALLBACK_MODELS;
  else process.env.OPENCREWBOT_FALLBACK_MODELS = oldFallbacks;
});
