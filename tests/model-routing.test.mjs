import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyTask, defaultModelId, isModelConfigured, modelChain, modelMode, providerOf, resolveModelId, selectModelId } from "../src/lib/server/model-routing.ts";
import { chooseConfiguredAgentModel } from "../src/lib/server/agent-factory.ts";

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

test("Google is selected as the live default when Nebius is not configured", () => {
  const oldNebius = process.env.NEBIUS_API_KEY;
  const oldGoogle = process.env.GOOGLE_API_KEY;
  const oldFallbacks = process.env.OPENCREWBOT_FALLBACK_MODELS;
  delete process.env.NEBIUS_API_KEY;
  process.env.GOOGLE_API_KEY = "test-only";
  delete process.env.OPENCREWBOT_FALLBACK_MODELS;
  try {
    assert.equal(defaultModelId(), "google:gemini-2.5-flash");
    assert.equal(resolveModelId("MiniMaxAI/MiniMax-M3"), "google:gemini-2.5-flash");
    assert.equal(modelMode("MiniMaxAI/MiniMax-M3"), "LIVE");
    assert.equal(modelChain("MiniMaxAI/MiniMax-M3")[0].model, "google/gemini-2.5-flash");
    assert.equal(chooseConfiguredAgentModel("MiniMaxAI/MiniMax-M3", "MiniMaxAI/MiniMax-M3"), "google:gemini-2.5-flash");
  } finally {
    if (oldNebius === undefined) delete process.env.NEBIUS_API_KEY;
    else process.env.NEBIUS_API_KEY = oldNebius;
    if (oldGoogle === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = oldGoogle;
    if (oldFallbacks === undefined) delete process.env.OPENCREWBOT_FALLBACK_MODELS;
    else process.env.OPENCREWBOT_FALLBACK_MODELS = oldFallbacks;
  }
});
