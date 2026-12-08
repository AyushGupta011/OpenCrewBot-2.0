import { existsSync, mkdirSync, readFileSync, renameSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DATA_DIR } from "./config";
import { redactSecrets, memoryPath } from "./memory-files";
import { appendMemoryEvent } from "./db";

export type MemoryScope = "agent" | "room" | "project" | "preferences" | "decisions" | "task";

const safeId = (id: string) => {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 100);
  if (!safe) throw new Error("Choose a valid memory file.");
  return safe;
};

export function scopedMemoryPath(scope: MemoryScope, scopeId = "default"): string {
  const id = safeId(scopeId);
  switch (scope) {
    case "agent": return memoryPath(id);
    case "room": return join(DATA_DIR, "memory", "rooms", `${id}.md`);
    case "task": return join(DATA_DIR, "memory", "tasks", `${id}.md`);
    case "project": return join(DATA_DIR, "memory", "project.md");
    case "preferences": return join(DATA_DIR, "memory", "user-preferences.md");
    case "decisions": return join(DATA_DIR, "memory", "decisions.md");
  }
}

export function readScopedMemory(scope: MemoryScope, scopeId = "default"): string {
  const path = scopedMemoryPath(scope, scopeId);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

function replaceFile(path: string, content: string): string {
  mkdirSync(dirname(path), { recursive: true });
  const clean = redactSecrets(content.slice(0, 1_000_000));
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, clean, { mode: 0o600 });
  renameSync(temp, path);
  return clean;
}

export async function writeScopedMemory(scope: MemoryScope, scopeId: string, content: string, why = "Edited by the local user"): Promise<string> {
  const safeScopeId = scope === "project" || scope === "preferences" || scope === "decisions" ? "default" : safeId(scopeId);
  const clean = replaceFile(scopedMemoryPath(scope, safeScopeId), content);
  await appendMemoryEvent({ scope, scopeId: safeScopeId, action: "edited", what: "Markdown memory file replaced by the local user", why });
  return clean;
}

export async function appendScopedMemory(scope: MemoryScope, scopeId: string, what: string, why: string): Promise<string> {
  const safeScopeId = scope === "project" || scope === "preferences" || scope === "decisions" ? "default" : safeId(scopeId);
  const path = scopedMemoryPath(scope, safeScopeId);
  const now = new Date().toISOString();
  const entry = `### Memory entry\n\nWhat: ${redactSecrets(what.trim().replace(/\s+/g, " "))}\nWhen: ${now}\nWhy: ${redactSecrets(why.trim().replace(/\s+/g, " "))}\n`;
  const existing = existsSync(path) ? readFileSync(path, "utf8").trimEnd() : "";
  const clean = replaceFile(path, `${existing}${existing ? "\n\n" : ""}${entry}\n`);
  await appendMemoryEvent({ scope, scopeId: safeScopeId, action: "remembered", what, why });
  return clean;
}

export function memoryForPrompt(botId: string, conversationId?: string): { text: string; truncated: boolean } {
  const files: Array<[string, string]> = [
    ["Your individual agent memory", readScopedMemory("agent", botId)],
    ["Project memory", readScopedMemory("project")],
    ["User preferences", readScopedMemory("preferences")],
    ["Important decisions", readScopedMemory("decisions")],
  ];
  if (conversationId?.startsWith("room:")) files.push(["Shared room memory", readScopedMemory("room", conversationId.slice(5))]);
  if (conversationId?.startsWith("task:")) files.push(["Historical task context", readScopedMemory("task", conversationId.slice(5))]);
  const full = files.filter(([, content]) => content.trim()).map(([title, content]) => `## ${title}\n${content.trim()}`).join("\n\n");
  const clipped = Buffer.from(full).subarray(0, 16 * 1024).toString("utf8");
  return { text: clipped.trim(), truncated: Buffer.byteLength(clipped) < Buffer.byteLength(full) };
}

export function listTaskMemoryIds(): string[] {
  const directory = join(DATA_DIR, "memory", "tasks");
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter((name) => name.endsWith(".md")).map((name) => name.slice(0, -3));
}
