import { body, handle } from "@/lib/server/http";
import { listBots, listMemoryEvents, listRooms } from "@/lib/server/db";
import { listTaskMemoryIds, readScopedMemory, writeScopedMemory, type MemoryScope } from "@/lib/server/scoped-memory";
import { InputError } from "@/lib/server/errors";

const scopes = new Set<MemoryScope>(["agent", "room", "project", "preferences", "decisions", "task"]);

export async function GET(request: Request) {
  return handle(async () => {
    const url = new URL(request.url);
    const scope = url.searchParams.get("scope") as MemoryScope | null;
    const scopeId = url.searchParams.get("scopeId") ?? "default";
    if (scope && !scopes.has(scope)) throw new InputError("Choose a supported memory scope.");
    const bots = await listBots();
    const rooms = await listRooms();
    const catalog = [
      { scope: "project", scopeId: "default", label: "Project memory" },
      { scope: "preferences", scopeId: "default", label: "User preferences" },
      { scope: "decisions", scopeId: "default", label: "Important decisions" },
      ...bots.map((bot) => ({ scope: "agent", scopeId: bot.id, label: `Agent: ${bot.name}` })),
      ...rooms.map((room) => ({ scope: "room", scopeId: room.id, label: `Room: ${room.name}` })),
      ...listTaskMemoryIds().map((id) => ({ scope: "task", scopeId: id, label: `Task history: ${id}` })),
    ];
    return { catalog, selected: scope ? { scope, scopeId, content: readScopedMemory(scope, scopeId) } : null, events: await listMemoryEvents(100) };
  });
}

export async function PUT(request: Request) {
  return handle(async () => {
    const input = await body<{ scope: MemoryScope; scopeId?: string; content: string }>(request);
    if (!scopes.has(input.scope) || typeof input.content !== "string") throw new InputError("Choose a supported scope and provide Markdown content.");
    const content = await writeScopedMemory(input.scope, input.scopeId ?? "default", input.content);
    return { content };
  });
}
