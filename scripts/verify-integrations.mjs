import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const checks = [];
async function check(name, configured, run) {
  if (!configured) {
    checks.push({ name, mode: "MOCK", evidence: "Credential or endpoint is not configured." });
    return;
  }
  try {
    const detail = await run();
    checks.push({ name, mode: "LIVE", evidence: detail });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 180) : "Request failed.";
    checks.push({ name, mode: "MOCK", evidence: `Configured, but verification failed: ${message}` });
  }
}

await check("Nebius model catalog", process.env.NEBIUS_API_KEY, async () => {
  const response = await fetch("https://api.tokenfactory.nebius.com/v1/models", { headers: { Authorization: `Bearer ${process.env.NEBIUS_API_KEY}` }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.json();
  return `Authenticated catalog returned ${Array.isArray(body.data) ? body.data.length : 0} entries.`;
});

await check("Tavily search", process.env.TAVILY_API_KEY, async () => {
  const response = await fetch("https://api.tavily.com/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: "OpenCrewBot integration verification", max_results: 1 }), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.json();
  return `Search request completed with ${Array.isArray(body.results) ? body.results.length : 0} result(s).`;
});

const browserbaseReady = Boolean(process.env.BROWSERBASE_API_KEY && process.env.BROWSERBASE_PROJECT_ID);
await check("Browserbase API", browserbaseReady, async () => {
  const response = await fetch(`https://api.browserbase.com/v1/projects/${encodeURIComponent(process.env.BROWSERBASE_PROJECT_ID)}/sessions?status=RUNNING&limit=1`, { headers: { Authorization: `Bearer ${process.env.BROWSERBASE_API_KEY}` }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return "Authenticated project session list request completed.";
});

await check("Composio catalog (requires local app)", process.env.COMPOSIO_API_KEY, async () => {
  const response = await fetch("http://127.0.0.1:3000/api/connections", { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Local app HTTP ${response.status}`);
  const body = await response.json();
  if (!body.composio?.enabled || body.composio.error) throw new Error("Composio catalog did not load.");
  return `Local app loaded ${body.composio.apps.length} connected-app catalog entries. A tool action is still required before the UI will mark Composio LIVE.`;
});

const out = resolve("docs/evidence/phase-5-integration-check.json");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify({ checkedAt: new Date().toISOString(), checks }, null, 2)}\n`, "utf8");
for (const row of checks) console.log(`${row.mode} ${row.name}: ${row.evidence}`);
console.log(`Evidence written to ${out}`);
