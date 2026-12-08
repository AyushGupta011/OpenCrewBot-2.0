import { connection } from "next/server";
import type { ConnectionsState } from "@/lib/shared/types";
import { handle } from "@/lib/server/http";
import { keys } from "@/lib/server/config";
import { listApps } from "@/lib/server/composio";
import { listServers } from "@/lib/server/mcp-servers";
import { mcpServerNames } from "@/lib/server/connectors";
import { listPolicyAudit } from "@/lib/server/db";

export async function GET() {
  await connection();
  return handle(async (): Promise<ConnectionsState> => {
    const mcpServers = await listServers();
    for (const s of mcpServers) mcpServerNames.set(s.id, s.name);
    const audit = await listPolicyAudit(500);
    const integrations: NonNullable<ConnectionsState["integrations"]> = [
      ...(["tavily", "browserbase"] as const).map((kind) => {
        const name = kind === "tavily" ? "Tavily search" : "Browserbase browser";
        const prefix = kind === "tavily" ? "web_" : "browser_";
        const verified = audit.some((row) => row.result === "executed" && row.toolName.startsWith(prefix));
        return { id: kind, name, kind: "builtin" as const, mode: verified ? "LIVE" as const : "MOCK" as const, evidence: verified ? "A gated tool call completed successfully." : `No successful gated ${name} call is recorded.` };
      }),
      ...mcpServers.map((server) => {
        const verified = audit.some((row) => row.result === "executed" && row.toolName.startsWith(`mcp_${server.id}_`));
        return { id: `mcp:${server.id}`, name: server.name, kind: "mcp" as const, mode: verified ? "LIVE" as const : "MOCK" as const, evidence: verified ? "A gated MCP tool call completed successfully." : "No successful gated tool call is recorded." };
      }),
    ];
    if (!keys.composio()) {
      integrations.push({ id: "composio", name: "Composio actions", kind: "composio", mode: "MOCK", evidence: "COMPOSIO_API_KEY is not configured." });
      return { composio: { enabled: false, apps: [] }, mcpServers, integrations };
    }
    try {
      const apps = await listApps();
      const composioVerified = audit.some((row) => row.result === "executed" && row.toolName.startsWith("COMPOSIO_"));
      integrations.push({ id: "composio", name: "Composio actions", kind: "composio", mode: composioVerified ? "LIVE" : "MOCK", evidence: composioVerified ? "A gated Composio action completed successfully." : "No successful gated Composio action is recorded." });
      return { composio: { enabled: true, apps }, mcpServers, integrations };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't reach Composio.";
      integrations.push({ id: "composio", name: "Composio actions", kind: "composio", mode: "MOCK", evidence: "The Composio catalog could not be reached." });
      return { composio: { enabled: true, apps: [], error: message }, mcpServers, integrations };
    }
  });
}
