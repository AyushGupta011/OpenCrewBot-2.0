// What the API routes call. Keeps validation and side effects in one place.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Bot, BotInput, ChatMessage, ConversationId, ConversationSummary, Room, RoomInput } from "@/lib/shared/types";
import { DATA_DIR } from "./config";
import { InputError } from "./errors";
import * as store from "./db";
import { publish } from "./bus";
import { DEFAULT_MODEL } from "./models";
import { deleteWorkspace, writeMemory } from "./memory-files";
import { forgetConversation, resetBot, runTurn, runningBots, stopConversation } from "./runtime";
import { messagePreview } from "@/lib/shared/preview";
import { roomConversationId, runRoom } from "./rooms";
import { startTaskScheduler } from "./task-engine";
import { startWorkflowScheduler } from "./workflow-scheduler";
import { proposeRoom } from "./room-proposals";

export { InputError };

// ── seeding and restart cleanup (once per process) ──────────────────────

const g = globalThis as unknown as { __opencrewbotBoot?: Promise<void> };

export function boot(): Promise<void> {
  g.__opencrewbotBoot ??= (async () => {
    await sweepInterrupted();
    await seed();
  })();
  return g.__opencrewbotBoot.then(() => { startTaskScheduler(); startWorkflowScheduler(); });
}

/** A turn that was streaming when the server stopped can't resume. Say so. */
async function sweepInterrupted() {
  const client = await store.db();
  const rows = await client.execute(`SELECT data FROM messages WHERE data LIKE '%"status":"streaming"%'`);
  for (const r of rows.rows) {
    const m = JSON.parse(String(r.data)) as ChatMessage;
    if (m.status !== "streaming") continue;
    m.status = "stopped";
    m.error = "Interrupted by a server restart.";
    for (const p of m.parts) if (p.kind === "tool" && (p.status === "running" || p.status === "awaiting-approval")) p.status = "denied";
    await store.saveMessage(m);
  }
}

const SEED_MARKER = join(DATA_DIR, ".seeded");

async function seed() {
  if (existsSync(SEED_MARKER)) {
    await seedAdditionalAgents();
    await seedAdditionalRooms();
    return;
  }
  const tools = { webSearch: true, memory: true, codeMode: false, browser: false, askUser: true };
  const scout = await createBot({
    name: "Scout",
    title: "Research",
    description: "Finds things out on the web and comes back with sourced answers.",
    instructions:
      "Research before answering anything time-sensitive. Search, read the best two or three sources, then answer with the URLs you used. Say plainly when sources disagree or you couldn't verify something.",
    emoji: "🔭",
    color: "#2f7df6",
    model: DEFAULT_MODEL,
    tools: { ...tools, codeMode: true },
    approval: "ask",
    pinned: true,
    capabilities: ["research", "source evaluation", "web research"],
  });
  const quill = await createBot({
    name: "Quill",
    title: "Writing",
    description: "Turns notes and research into clear posts, docs and emails.",
    instructions:
      "Write in plain, specific language. Match the person's voice once you know it, and keep their style preferences in memory. Offer one tight draft, not three options.",
    emoji: "✒️",
    color: "#e0663d",
    model: DEFAULT_MODEL,
    tools: { ...tools, webSearch: false },
    approval: "ask",
    pinned: false,
    capabilities: ["writing", "editing", "communications"],
  });
  const atlas = await createBot({
    name: "Atlas",
    title: "Planning",
    description: "Breaks goals into steps, keeps track of decisions, and pulls in teammates.",
    instructions:
      "Turn vague goals into a short, ordered plan with owners. Keep decisions and open questions in memory. In rooms, hand research to @scout and drafting to @quill.",
    emoji: "🧭",
    color: "#1f9d6b",
    model: DEFAULT_MODEL,
    tools,
    approval: "ask",
    pinned: false,
    capabilities: ["planning", "coordination", "project decomposition"],
  });
  await seedAdditionalAgents();
  await createRoom({
    name: "Studio",
    topic: "Content and launches",
    emoji: "🎬",
    memberIds: [atlas.id, scout.id, quill.id],
    leadId: atlas.id,
    responder: "auto",
    pinned: true,
  });
  await seedAdditionalRooms();
  writeFileSync(SEED_MARKER, new Date().toISOString());
}

async function seedAdditionalRooms(): Promise<void> {
  const rooms = await store.listRooms();
  if (rooms.length >= 4) return;
  const bots = await store.listBots();
  const byCapability = (terms: RegExp) => bots.filter((bot) => terms.test(`${bot.title} ${bot.capabilities.join(" ")} ${bot.description}`)).map((bot) => bot.id);
  const defaults = [
    { name: "Research", topic: "Research, source checks and market intelligence", emoji: "⌕", memberIds: byCapability(/research|verification|quality|fact/i) },
    { name: "Operations", topic: "Process design, planning and delivery", emoji: "⚙", memberIds: byCapability(/operation|planning|coordination|project/i) },
    { name: "Business analysis", topic: "Financial and data analysis", emoji: "∑", memberIds: byCapability(/analysis|finance|statistic|spreadsheet/i) },
  ];
  const existingNames = new Set(rooms.map((room) => room.name.toLowerCase()));
  for (const candidate of defaults) {
    if (rooms.length + (await store.listRooms()).filter((room) => !existingNames.has(room.name.toLowerCase())).length >= 4) break;
    if (existingNames.has(candidate.name.toLowerCase())) continue;
    const memberIds = candidate.memberIds.length ? candidate.memberIds : bots.slice(0, 3).map((bot) => bot.id);
    await createRoom({ ...candidate, memberIds, leadId: memberIds[0] ?? null, responder: "auto", pinned: false });
    existingNames.add(candidate.name.toLowerCase());
  }
}

async function seedAdditionalAgents(): Promise<void> {
  const defaults: Array<Pick<BotInput, "name" | "title" | "description" | "instructions" | "emoji" | "color" | "capabilities"> & { tools: BotInput["tools"] }> = [
    { name: "Analyst", title: "Data analysis", description: "Checks datasets and explains measured patterns.", instructions: "Inspect the data provided, calculate results from the available values, state assumptions, and separate observations from recommendations.", emoji: "∑", color: "#5974d9", capabilities: ["data analysis", "statistics", "spreadsheet analysis"], tools: { webSearch: false, memory: true, codeMode: true, browser: false, askUser: true } },
    { name: "Operator", title: "Operations", description: "Turns goals into practical, sequenced operating steps.", instructions: "Map constraints, ownership, sequence and failure points. Ask for missing operational constraints rather than inventing them.", emoji: "⚙", color: "#a06b32", capabilities: ["operations", "process design", "risk identification"], tools: { webSearch: true, memory: true, codeMode: false, browser: false, askUser: true } },
    { name: "Finance", title: "Financial analysis", description: "Builds transparent estimates from supplied financial inputs.", instructions: "Show formulas, inputs and assumptions. Do not invent company figures or present estimates as verified results.", emoji: "$", color: "#268c70", capabilities: ["financial analysis", "budgeting", "forecasting"], tools: { webSearch: false, memory: true, codeMode: true, browser: false, askUser: true } },
    { name: "Engineer", title: "Software development", description: "Reviews code and proposes implementation changes.", instructions: "Inspect the available code before making claims. Explain changes and their verification. Ask before any external or destructive action.", emoji: "⌘", color: "#7856b5", capabilities: ["software development", "code review", "testing"], tools: { webSearch: true, memory: true, codeMode: true, browser: false, askUser: true } },
    { name: "Verifier", title: "Quality assurance", description: "Checks outputs against evidence, requirements and edge cases.", instructions: "Check claims against the supplied evidence. Identify missing evidence and concrete failure cases. Do not mark unrun work as verified.", emoji: "✓", color: "#c54f54", capabilities: ["quality assurance", "verification", "fact checking"], tools: { webSearch: true, memory: true, codeMode: false, browser: false, askUser: true } },
  ];
  const existing = new Set((await store.listBots()).map((bot) => bot.name.toLowerCase()));
  for (const agent of defaults) {
    if (existing.has(agent.name.toLowerCase())) continue;
    await createBot({ ...agent, model: DEFAULT_MODEL, approval: "ask", pinned: false });
    existing.add(agent.name.toLowerCase());
  }
}

// ── bots ────────────────────────────────────────────────────────────────

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "bot";
}

async function uniqueHandle(wanted: string, exceptId?: string): Promise<string> {
  const taken = new Set((await store.listBots()).filter((b) => b.id !== exceptId).map((b) => b.handle));
  const base = slug(wanted);
  let handle = base;
  for (let n = 2; taken.has(handle) || ["everyone", "all"].includes(handle); n++) handle = `${base}${n}`;
  return handle;
}

function validateBot(input: Partial<BotInput>) {
  if (input.name !== undefined && !input.name.trim()) throw new InputError("A bot needs a name.");
  if (input.name && input.name.length > 40) throw new InputError("Keep the name under 40 characters.");
  if (input.instructions && input.instructions.length > 8000) throw new InputError("Instructions are limited to 8,000 characters.");
  if (input.capabilities && (input.capabilities.length > 20 || input.capabilities.some((capability) => !capability.trim() || capability.length > 80))) throw new InputError("Capabilities must be 1 to 80 characters each, with at most 20 entries.");
  if (input.expectedOutputFormat && input.expectedOutputFormat.length > 1000) throw new InputError("Expected output instructions are limited to 1,000 characters.");
  if (input.policy) {
    if (input.policy.allowedTools.length > 100 || input.policy.allowedDomains.length > 100) throw new InputError("Policy allowlists are limited to 100 entries each.");
    if (!Number.isInteger(input.policy.maxActionsPerDay) || input.policy.maxActionsPerDay < 0 || input.policy.maxActionsPerDay > 100_000) throw new InputError("Daily action limit must be between 0 and 100,000; zero means unlimited.");
    if (input.policy.level === "controlled" && input.policy.allowedTools.length === 0) throw new InputError("Controlled access needs at least one allowed tool.");
    for (const domain of input.policy.allowedDomains) {
      try { const url = new URL(`https://${domain}`); if (url.hostname !== domain.replace(/^www\./, "")) throw new Error(); }
      catch { throw new InputError(`Invalid allowed domain: ${domain}`); }
    }
  }
}

export async function createBot(input: BotInput): Promise<Bot> {
  validateBot(input);
  const bot: Bot = {
    ...input,
    id: randomUUID().slice(0, 8),
    name: input.name.trim(),
    connections: input.connections ?? [],
    capabilities: input.capabilities?.map((capability) => capability.trim()) ?? [input.title.trim().toLowerCase()].filter(Boolean),
    expectedOutputFormat: input.expectedOutputFormat?.trim() || "Answer with a concise result and state important uncertainty.",
    policy: input.policy ?? { level: input.approval === "full" ? "full" : "ask", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 },
    handle: await uniqueHandle(input.handle || input.name),
    createdAt: new Date().toISOString(),
  };
  await store.saveBot(bot);
  writeMemory(bot.id, `# ${bot.name}'s memory\n\n`);
  publish({ type: "bots-changed" });
  return bot;
}

export async function updateBot(id: string, patch: Partial<BotInput>): Promise<Bot> {
  const bot = await store.getBot(id);
  if (!bot) throw new InputError("That bot doesn't exist.");
  validateBot(patch);
  const next: Bot = {
    ...bot,
    ...patch,
    id: bot.id,
    createdAt: bot.createdAt,
    tools: { ...bot.tools, ...(patch.tools ?? {}) },
    policy: patch.policy ? { ...bot.policy, ...patch.policy } : bot.policy,
    handle: patch.handle !== undefined || patch.name !== undefined ? await uniqueHandle(patch.handle || patch.name || bot.handle, id) : bot.handle,
  };
  await store.saveBot(next);
  await resetBot(id);
  publish({ type: "bots-changed" });
  return next;
}

export async function deleteBot(id: string): Promise<void> {
  await stopConversation(`dm:${id}`);
  await resetBot(id);
  await store.deleteBotRow(id);
  await store.clearMessages(`dm:${id}`);
  for (const room of await store.listRooms()) {
    if (!room.memberIds.includes(id)) continue;
    const memberIds = room.memberIds.filter((m) => m !== id);
    await store.saveRoom({ ...room, memberIds, leadId: room.leadId === id ? (memberIds[0] ?? null) : room.leadId });
  }
  deleteWorkspace(id);
  publish({ type: "bots-changed" });
  publish({ type: "rooms-changed" });
}

// ── rooms ───────────────────────────────────────────────────────────────

async function cleanRoomInput<T extends Partial<RoomInput>>(input: T): Promise<T> {
  if (input.name !== undefined && !input.name.trim()) throw new InputError("A room needs a name.");
  if (input.memberIds) {
    const known = new Set((await store.listBots()).map((b) => b.id));
    input.memberIds = [...new Set(input.memberIds)].filter((id) => known.has(id));
  }
  return input;
}

export async function createRoom(input: RoomInput): Promise<Room> {
  const clean = await cleanRoomInput(input);
  const room: Room = {
    ...clean,
    id: randomUUID().slice(0, 8),
    name: clean.name.trim(),
    leadId: clean.leadId && clean.memberIds.includes(clean.leadId) ? clean.leadId : (clean.memberIds[0] ?? null),
    workState: "active",
    collaborationMode: clean.collaborationMode ?? "sequential",
    createdAt: new Date().toISOString(),
  };
  await store.saveRoom(room);
  publish({ type: "rooms-changed" });
  return room;
}

export async function proposeRoomFromInstruction(instruction: string): Promise<RoomInput> {
  const cleaned = instruction.trim();
  if (!cleaned || cleaned.length > 1000) throw new InputError("Describe the room in 1,000 characters or fewer.");
  return proposeRoom(cleaned, await store.listBots());
}

export async function setRoomWorkState(id: string, workState: "active" | "paused"): Promise<Room> {
  const room = await store.getRoom(id);
  if (!room) throw new InputError("That room doesn't exist.");
  const next: Room = { ...room, workState };
  await store.saveRoom(next);
  if (workState === "paused") await stopConversation(roomConversationId(id));
  publish({ type: "rooms-changed" });
  return next;
}

export async function updateRoom(id: string, patch: Partial<RoomInput>): Promise<Room> {
  const room = await store.getRoom(id);
  if (!room) throw new InputError("That room doesn't exist.");
  const clean = await cleanRoomInput(patch);
  const next: Room = { ...room, ...clean, id: room.id, createdAt: room.createdAt };
  if (!next.leadId || !next.memberIds.includes(next.leadId)) next.leadId = next.memberIds[0] ?? null;
  await store.saveRoom(next);
  publish({ type: "rooms-changed" });
  return next;
}

export async function deleteRoom(id: string): Promise<void> {
  const conversationId = roomConversationId(id);
  await stopConversation(conversationId);
  await store.deleteRoomRow(id);
  await store.clearMessages(conversationId);
  publish({ type: "rooms-changed" });
}

// ── conversations ───────────────────────────────────────────────────────

function parseConversation(conversationId: ConversationId): { kind: "dm" | "room"; id: string } {
  const [kind, id] = conversationId.split(":");
  if ((kind !== "dm" && kind !== "room") || !id) throw new InputError("Unknown conversation.");
  return { kind, id };
}

export async function sendMessage(conversationId: ConversationId, text: string): Promise<ChatMessage> {
  const content = text.trim();
  if (!content) throw new InputError("Type a message first.");
  if (content.length > 20000) throw new InputError("Messages are limited to 20,000 characters.");
  const { kind, id } = parseConversation(conversationId);

  const bot = kind === "dm" ? await store.getBot(id) : null;
  const room = kind === "room" ? await store.getRoom(id) : null;
  if (kind === "dm" && !bot) throw new InputError("That bot doesn't exist.");
  if (kind === "room" && !room) throw new InputError("That room doesn't exist.");
  if (room?.workState === "paused") throw new InputError("This room is paused. Resume it before sending work.");
  if (room && room.memberIds.length === 0) throw new InputError("Add at least one bot to this room first.");

  const message: ChatMessage = {
    id: randomUUID(),
    conversationId,
    role: "user",
    createdAt: new Date().toISOString(),
    status: "done",
    parts: [{ kind: "text", text: content }],
  };
  await store.saveMessage(message);
  await store.markRead(conversationId);
  publish({ type: "message", message });

  // The reply streams over SSE; the request returns as soon as it's queued.
  if (bot) void runTurn({ bot, conversationId, content }).catch(() => {});
  if (room) void runRoom(room, message).catch(() => {});
  return message;
}

export async function clearConversation(conversationId: ConversationId): Promise<void> {
  parseConversation(conversationId);
  await stopConversation(conversationId);
  await store.clearMessages(conversationId);
  await store.bumpGeneration(conversationId);
  forgetConversation(conversationId);
}

export async function summaries(): Promise<ConversationSummary[]> {
  const [bots, rooms, last, unread] = await Promise.all([store.listBots(), store.listRooms(), store.lastMessages(), store.unreadCounts()]);
  const names = new Map(bots.map((b) => [b.id, b.name]));
  const ids = [...bots.map((b) => `dm:${b.id}`), ...rooms.map((r) => roomConversationId(r.id))];
  return ids.map((id) => {
    const m = last.get(id);
    return {
      id,
      running: runningBots(id),
      unread: unread.get(id) ?? 0,
      lastMessage: m
        ? {
            text: messagePreview(m),
            createdAt: m.createdAt,
            author: m.role === "user" ? "You" : (names.get(m.botId ?? "") ?? "Bot"),
          }
        : undefined,
    };
  });
}
