import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export type TaskKind = "research" | "coding" | "analysis" | "general";

export function classifyTask(text: string): TaskKind {
  if (/\b(code|debug|implement|refactor|repository|test suite|typescript|python)\b/i.test(text)) return "coding";
  if (/\b(spreadsheet|revenue|financial|metrics|statistics|dataset|analysis|calculate)\b/i.test(text)) return "analysis";
  if (/\b(research|competitor|market|sources|evidence|current|latest|compare)\b/i.test(text)) return "research";
  return "general";
}

function configured(provider: string): boolean {
  if (provider === "nebius") return Boolean(process.env.NEBIUS_API_KEY);
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY);
  if (provider === "anthropic") return Boolean(process.env.ANTHROPIC_API_KEY);
  if (provider === "google") return Boolean(process.env.GOOGLE_API_KEY);
  if (provider === "openai-compatible") return Boolean(process.env.OPENCREWBOT_OPENAI_COMPAT_BASE_URL);
  return false;
}

export function providerOf(modelId: string): string {
  return modelId.includes(":") ? modelId.slice(0, modelId.indexOf(":")) : "nebius";
}

export function isModelConfigured(modelId: string): boolean {
  return configured(providerOf(modelId));
}

export function selectModelId(baseModel: string, taskKind: TaskKind): string {
  const routed = taskKind === "general" ? undefined : process.env[`OPENCREWBOT_ROUTE_${taskKind.toUpperCase()}_MODEL`]?.trim();
  return routed || baseModel;
}

export function modelConfig(modelId: string) {
  const providerName = providerOf(modelId);
  const model = modelId.includes(":") ? modelId.slice(modelId.indexOf(":") + 1) : modelId;
  if (providerName === "openai-compatible") {
    const baseURL = process.env.OPENCREWBOT_OPENAI_COMPAT_BASE_URL;
    if (!baseURL) throw new Error("Set OPENCREWBOT_OPENAI_COMPAT_BASE_URL before selecting an OpenAI-compatible model.");
    const apiKey = process.env.OPENCREWBOT_OPENAI_COMPAT_API_KEY;
    return createOpenAICompatible({ name: "opencrewbot-compatible", baseURL, ...(apiKey ? { apiKey } : {}), includeUsage: true }).chatModel(model);
  }
  return `${providerName}/${model}`;
}

export function modelChain(primary: string) {
  const ids = [primary, ...(process.env.OPENCREWBOT_FALLBACK_MODELS ?? "").split(",").map((item) => item.trim()).filter(Boolean)];
  const unique = [...new Set(ids)].filter(isModelConfigured);
  return unique.map((model) => ({ model: modelConfig(model), maxRetries: 0 }));
}

export function modelMode(modelId: string): "LIVE" | "MOCK" {
  return isModelConfigured(modelId) ? "LIVE" : "MOCK";
}
