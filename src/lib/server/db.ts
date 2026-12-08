// App storage: bots, rooms, and the chat transcript the UI shows. Mastra keeps
// its own store (mastra.db) for each bot's model-facing thread history.
import { createClient, type Client, type Row } from "@libsql/client";
import { randomUUID } from "node:crypto";
import { APP_DB_URL } from "./config";
import type { Bot, ChatMessage, ConversationId, Room } from "@/lib/shared/types";
import type { PlanRecord, TaskRecord } from "./task-engine-core";
import type { PlanStatus, ScheduledWorkflow, ScheduledWorkflowRun, TaskStatus } from "@/lib/shared/types";

const g = globalThis as unknown as { __opencrewbotDb?: { url: string; schema?: number; client: Promise<Client> } };
const SCHEMA_VERSION = 13;
const LEGACY_SCHEMA_VERSION = 2;

async function open(): Promise<Client> {
  const client = createClient({ url: APP_DB_URL });
  await client.batch(
    [
      "CREATE TABLE IF NOT EXISTS bots (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
      `CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        data TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, created_at)",
      "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data TEXT NOT NULL)",
      `CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        generation INTEGER NOT NULL DEFAULT 0,
        last_read_at TEXT
      )`,
      "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (2, datetime('now'))",
    ],
    "write",
  );
  const versions = await client.execute("SELECT MAX(version) AS version FROM schema_migrations");
  const version = Number(versions.rows[0]?.version ?? LEGACY_SCHEMA_VERSION);
  if (version < 3) {
    await client.batch(
      [
        `CREATE TABLE IF NOT EXISTS plans (
          id TEXT PRIMARY KEY,
          instruction TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('running','succeeded','failed','cancelled')),
          output TEXT,
          error TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY,
          plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
          assigned_agent TEXT NOT NULL,
          description TEXT NOT NULL,
          dependencies TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL CHECK (status IN ('pending','ready','running','awaiting_approval','succeeded','failed','cancelled','timed_out')),
          approval_required INTEGER NOT NULL DEFAULT 0,
          started_at TEXT,
          completed_at TEXT,
          output TEXT,
          error TEXT,
          retry_count INTEGER NOT NULL DEFAULT 0,
          timeout_ms INTEGER NOT NULL DEFAULT 300000,
          retry_after TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        "CREATE INDEX IF NOT EXISTS tasks_by_plan ON tasks (plan_id, created_at)",
        "CREATE INDEX IF NOT EXISTS tasks_by_status ON tasks (status, retry_after)",
        `CREATE TABLE IF NOT EXISTS task_events (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          from_status TEXT,
          to_status TEXT NOT NULL,
          details TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL
        )`,
        "CREATE INDEX IF NOT EXISTS task_events_by_task ON task_events (task_id, created_at)",
        "CREATE INDEX IF NOT EXISTS task_events_by_plan ON task_events (plan_id, created_at)",
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (3, datetime('now'))",
      ],
      "write",
    );
  }
  if (version < 4) {
    await client.batch(
      [
        "CREATE TEMP TABLE task_events_backup AS SELECT * FROM task_events",
        `CREATE TABLE tasks_v4 (
          id TEXT PRIMARY KEY,
          plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
          assigned_agent TEXT NOT NULL,
          description TEXT NOT NULL,
          dependencies TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL CHECK (status IN ('pending','ready','running','awaiting_approval','succeeded','failed','cancelled','timed_out','interrupted')),
          approval_required INTEGER NOT NULL DEFAULT 0,
          started_at TEXT,
          completed_at TEXT,
          output TEXT,
          error TEXT,
          retry_count INTEGER NOT NULL DEFAULT 0,
          timeout_ms INTEGER NOT NULL DEFAULT 300000,
          retry_after TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `INSERT INTO tasks_v4 SELECT id, plan_id, assigned_agent, description, dependencies, status, approval_required, started_at, completed_at, output, error, retry_count, timeout_ms, retry_after, created_at, updated_at FROM tasks`,
        "DROP TABLE task_events",
        "DROP TABLE tasks",
        "ALTER TABLE tasks_v4 RENAME TO tasks",
        `CREATE TABLE task_events (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          from_status TEXT,
          to_status TEXT NOT NULL,
          details TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL
        )`,
        "INSERT INTO task_events SELECT id, task_id, plan_id, event_type, from_status, to_status, details, created_at FROM task_events_backup",
        "DROP TABLE task_events_backup",
        "CREATE INDEX IF NOT EXISTS tasks_by_plan ON tasks (plan_id, created_at)",
        "CREATE INDEX IF NOT EXISTS tasks_by_status ON tasks (status, retry_after)",
        "CREATE INDEX IF NOT EXISTS task_events_by_task ON task_events (task_id, created_at)",
        "CREATE INDEX IF NOT EXISTS task_events_by_plan ON task_events (plan_id, created_at)",
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (4, datetime('now'))",
      ],
      "write",
    );
  }
  if (version < 5) {
    await client.batch([
      "ALTER TABLE tasks ADD COLUMN required_capabilities TEXT NOT NULL DEFAULT '[]'",
      "ALTER TABLE tasks ADD COLUMN expected_output TEXT NOT NULL DEFAULT ''",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (5, datetime('now'))",
    ], "write");
  }
  if (version < 6) {
    await client.batch([
      `CREATE TABLE IF NOT EXISTS policy_approvals (
        tool_call_id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        action_preview TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','executed','failed')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS policy_approvals_by_status ON policy_approvals (status, created_at)",
      `CREATE TABLE IF NOT EXISTS policy_audit (
        id TEXT PRIMARY KEY,
        approval_id TEXT,
        bot_id TEXT NOT NULL,
        conversation_id TEXT,
        tool_name TEXT NOT NULL,
        decision TEXT NOT NULL,
        result TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS policy_audit_by_bot ON policy_audit (bot_id, created_at)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (6, datetime('now'))",
    ], "write");
  }
  if (version < 7) {
    await client.batch([
      `CREATE TABLE policy_action_reservations (
        id TEXT PRIMARY KEY,
        bot_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX policy_action_reservations_by_bot ON policy_action_reservations (bot_id, created_at)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (7, datetime('now'))",
    ], "write");
  }
  if (version < 8) {
    await client.batch([
      "ALTER TABLE policy_audit ADD COLUMN actor TEXT NOT NULL DEFAULT 'agent'",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (8, datetime('now'))",
    ], "write");
  }
  if (version < 9) {
    await client.batch([
      `CREATE TABLE memory_events (
        id TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        action TEXT NOT NULL,
        what TEXT NOT NULL,
        why TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX memory_events_by_scope ON memory_events (scope, scope_id, created_at)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (9, datetime('now'))",
    ], "write");
  }
  if (version < 10) {
    await client.batch([
      `CREATE TABLE analysis_runs (
        id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('LIVE','MOCK')),
        result TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX analysis_runs_by_created ON analysis_runs (created_at)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (10, datetime('now'))",
    ], "write");
  }
  if (version < 11) {
    await client.batch([
      `CREATE TABLE collaboration_messages (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        plan_id TEXT,
        from_agent_id TEXT NOT NULL,
        to_agent_id TEXT,
        kind TEXT NOT NULL CHECK (kind IN ('delegate','ask','share_research','challenge','verify','intermediate_output')),
        content TEXT NOT NULL,
        depth INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX collaboration_messages_by_room ON collaboration_messages (room_id, created_at)",
      "CREATE INDEX collaboration_messages_by_plan ON collaboration_messages (plan_id, created_at)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (11, datetime('now'))",
    ], "write");
  }
  if (version < 12) {
    await client.batch([
      "ALTER TABLE collaboration_messages ADD COLUMN mode TEXT NOT NULL DEFAULT 'MOCK' CHECK (mode IN ('LIVE','MOCK'))",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (12, datetime('now'))",
    ], "write");
  }
  if (version < 13) {
    await client.batch([
      `CREATE TABLE scheduled_workflows (
        id TEXT PRIMARY KEY,
        instruction TEXT NOT NULL,
        cron TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        next_run_at TEXT NOT NULL,
        last_run_at TEXT,
        last_run_status TEXT CHECK (last_run_status IN ('succeeded','failed')),
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      "CREATE INDEX scheduled_workflows_due ON scheduled_workflows (enabled, next_run_at)",
      `CREATE TABLE scheduled_workflow_runs (
        id TEXT PRIMARY KEY,
        schedule_id TEXT NOT NULL REFERENCES scheduled_workflows(id) ON DELETE CASCADE,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL CHECK (status IN ('running','succeeded','failed')),
        plan_id TEXT,
        error TEXT
      )`,
      "CREATE INDEX scheduled_workflow_runs_history ON scheduled_workflow_runs (schedule_id, started_at DESC)",
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (13, datetime('now'))",
    ], "write");
  }
  return client;
}

export function db(): Promise<Client> {
  const cached = g.__opencrewbotDb;
  if (cached?.url === APP_DB_URL && cached.schema === SCHEMA_VERSION) return cached.client;
  const stale = cached && "client" in cached ? cached.client : (cached as unknown as Promise<Client> | undefined);
  void stale?.then((c) => c.close()).catch(() => {});
  const client = open();
  g.__opencrewbotDb = { url: APP_DB_URL, schema: SCHEMA_VERSION, client };
  return client;
}

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const rows = await (await db()).execute({ sql: "SELECT data FROM settings WHERE key = ?", args: [key] });
  return rows.rows[0] ? (JSON.parse(String(rows.rows[0].data)) as T) : undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await (await db()).execute({
    sql: "INSERT INTO settings (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data",
    args: [key, JSON.stringify(value)],
  });
}

function normalizeBot(raw: Bot): Bot {
  return { ...raw, connections: raw.connections ?? [], capabilities: raw.capabilities ?? [raw.title.toLowerCase()].filter(Boolean), expectedOutputFormat: raw.expectedOutputFormat ?? "Answer with a concise result and state important uncertainty.", policy: raw.policy ?? { level: raw.approval === "full" ? "full" : "ask", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 } };
}

export async function listBots(): Promise<Bot[]> {
  const rows = await (await db()).execute("SELECT data FROM bots");
  return rows.rows.map((r) => normalizeBot(JSON.parse(String(r.data)) as Bot)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function getBot(id: string): Promise<Bot | null> {
  const rows = await (await db()).execute({ sql: "SELECT data FROM bots WHERE id = ?", args: [id] });
  return rows.rows[0] ? normalizeBot(JSON.parse(String(rows.rows[0].data)) as Bot) : null;
}

export async function saveBot(bot: Bot): Promise<void> {
  await (await db()).execute({ sql: "INSERT INTO bots (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data", args: [bot.id, JSON.stringify(bot)] });
}

export async function deleteBotRow(id: string): Promise<void> {
  await (await db()).execute({ sql: "DELETE FROM bots WHERE id = ?", args: [id] });
}

export async function listRooms(): Promise<Room[]> {
  const rows = await (await db()).execute("SELECT data FROM rooms");
  return rows.rows.map((r) => JSON.parse(String(r.data)) as Room).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function getRoom(id: string): Promise<Room | null> {
  const rows = await (await db()).execute({ sql: "SELECT data FROM rooms WHERE id = ?", args: [id] });
  return rows.rows[0] ? (JSON.parse(String(rows.rows[0].data)) as Room) : null;
}

export async function saveRoom(room: Room): Promise<void> {
  await (await db()).execute({ sql: "INSERT INTO rooms (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data", args: [room.id, JSON.stringify(room)] });
}

export async function deleteRoomRow(id: string): Promise<void> {
  await (await db()).execute({ sql: "DELETE FROM rooms WHERE id = ?", args: [id] });
}

export async function saveMessage(message: ChatMessage): Promise<void> {
  await (await db()).execute({
    sql: `INSERT INTO messages (id, conversation_id, created_at, data) VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
    args: [message.id, message.conversationId, message.createdAt, JSON.stringify(message)],
  });
}

export async function listMessages(conversationId: ConversationId, limit = 200): Promise<ChatMessage[]> {
  const rows = await (await db()).execute({
    sql: `SELECT data FROM (
            SELECT data, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?
          ) ORDER BY created_at ASC`,
    args: [conversationId, limit],
  });
  return rows.rows.map((r) => JSON.parse(String(r.data)) as ChatMessage);
}

export async function clearMessages(conversationId: ConversationId): Promise<void> {
  await (await db()).execute({ sql: "DELETE FROM messages WHERE conversation_id = ?", args: [conversationId] });
}

export async function lastMessages(): Promise<Map<ConversationId, ChatMessage>> {
  const rows = await (await db()).execute(
    `SELECT m.data FROM messages m
     JOIN (SELECT conversation_id, MAX(created_at) AS latest FROM messages GROUP BY conversation_id) l
       ON m.conversation_id = l.conversation_id AND m.created_at = l.latest`,
  );
  const out = new Map<ConversationId, ChatMessage>();
  for (const r of rows.rows) {
    const m = JSON.parse(String(r.data)) as ChatMessage;
    out.set(m.conversationId, m);
  }
  return out;
}

export async function unreadCounts(): Promise<Map<ConversationId, number>> {
  const rows = await (await db()).execute(
    `SELECT m.conversation_id AS id, COUNT(*) AS n FROM messages m
     LEFT JOIN conversations c ON c.id = m.conversation_id
     WHERE m.created_at > COALESCE(c.last_read_at, '') AND m.data NOT LIKE '%"role":"user"%'
     GROUP BY m.conversation_id`,
  );
  return new Map(rows.rows.map((r) => [String(r.id), Number(r.n)]));
}

export async function markRead(conversationId: ConversationId): Promise<void> {
  await (await db()).execute({
    sql: `INSERT INTO conversations (id, last_read_at) VALUES (?, ?)
          ON CONFLICT(id) DO UPDATE SET last_read_at = excluded.last_read_at`,
    args: [conversationId, new Date().toISOString()],
  });
}

export async function conversationGeneration(conversationId: ConversationId): Promise<number> {
  const rows = await (await db()).execute({ sql: "SELECT generation FROM conversations WHERE id = ?", args: [conversationId] });
  return rows.rows[0] ? Number(rows.rows[0].generation) : 0;
}

export async function bumpGeneration(conversationId: ConversationId): Promise<number> {
  await (await db()).execute({
    sql: `INSERT INTO conversations (id, generation) VALUES (?, 1)
          ON CONFLICT(id) DO UPDATE SET generation = generation + 1`,
    args: [conversationId],
  });
  return conversationGeneration(conversationId);
}

function mapPlan(row: Row | undefined): PlanRecord | null {
  if (!row) return null;
  return {
    id: String(row.id),
    instruction: String(row.instruction),
    status: String(row.status) as PlanStatus,
    output: row.output === null ? null : String(row.output),
    error: row.error === null ? null : String(row.error),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapTask(row: Row): TaskRecord {
  return {
    id: String(row.id),
    planId: String(row.plan_id),
    assignedAgent: String(row.assigned_agent),
    description: String(row.description),
    requiredCapabilities: JSON.parse(String(row.required_capabilities || "[]")) as string[],
    expectedOutput: String(row.expected_output || ""),
    dependencies: JSON.parse(String(row.dependencies || "[]")) as string[],
    status: String(row.status) as TaskStatus,
    approvalRequired: Number(row.approval_required) === 1,
    startedAt: row.started_at === null ? null : String(row.started_at),
    completedAt: row.completed_at === null ? null : String(row.completed_at),
    output: row.output === null ? null : String(row.output),
    error: row.error === null ? null : String(row.error),
    retryCount: Number(row.retry_count),
    timeoutMs: Number(row.timeout_ms),
    retryAfter: row.retry_after === null ? null : String(row.retry_after),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export interface TaskEventRecord {
  id: string;
  taskId: string;
  planId: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  details: Record<string, unknown>;
  createdAt: string;
}

function mapTaskEvent(row: Row): TaskEventRecord {
  return {
    id: String(row.id),
    taskId: String(row.task_id),
    planId: String(row.plan_id),
    eventType: String(row.event_type),
    fromStatus: row.from_status === null ? null : String(row.from_status),
    toStatus: String(row.to_status),
    details: JSON.parse(String(row.details || "{}")) as Record<string, unknown>,
    createdAt: String(row.created_at),
  };
}

export async function createPlanWithTasks(plan: PlanRecord, tasks: TaskRecord[]): Promise<void> {
  const client = await db();
  const tx = await client.transaction("write");
  try {
    await tx.execute({
      sql: "INSERT INTO plans (id, instruction, status, output, error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [plan.id, plan.instruction, plan.status, plan.output, plan.error, plan.createdAt, plan.updatedAt],
    });
    for (const task of tasks) {
      await tx.execute({
        sql: `INSERT INTO tasks (id, plan_id, assigned_agent, description, required_capabilities, expected_output, dependencies, status, approval_required,
              started_at, completed_at, output, error, retry_count, timeout_ms, retry_after, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [task.id, task.planId, task.assignedAgent, task.description, JSON.stringify(task.requiredCapabilities), task.expectedOutput, JSON.stringify(task.dependencies), task.status, Number(task.approvalRequired), task.startedAt, task.completedAt, task.output, task.error, task.retryCount, task.timeoutMs, task.retryAfter, task.createdAt, task.updatedAt],
      });
      await tx.execute({
        sql: "INSERT INTO task_events (id, task_id, plan_id, event_type, from_status, to_status, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [randomUUID(), task.id, plan.id, "task_created", null, task.status, JSON.stringify({ assignedAgent: task.assignedAgent, dependencies: task.dependencies }), task.createdAt],
      });
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function getPlan(id: string): Promise<PlanRecord | null> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM plans WHERE id = ?", args: [id] });
  return mapPlan(rows.rows[0]);
}

export async function listPlans(limit = 50): Promise<PlanRecord[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM plans ORDER BY created_at DESC LIMIT ?", args: [limit] });
  return rows.rows.map((row) => mapPlan(row)!).filter(Boolean);
}

export async function listRunningPlans(): Promise<PlanRecord[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM plans WHERE status = 'running' ORDER BY created_at", args: [] });
  return rows.rows.map((row) => mapPlan(row)!).filter(Boolean);
}

export async function listTasks(planId: string): Promise<TaskRecord[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM tasks WHERE plan_id = ? ORDER BY created_at, id", args: [planId] });
  return rows.rows.map(mapTask);
}

export async function listAllTasks(): Promise<TaskRecord[]> {
  const rows = await (await db()).execute("SELECT * FROM tasks ORDER BY created_at, id");
  return rows.rows.map(mapTask);
}

export async function listTasksByStatus(status: TaskStatus): Promise<TaskRecord[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM tasks WHERE status = ?", args: [status] });
  return rows.rows.map(mapTask);
}

export async function getTask(id: string): Promise<TaskRecord | null> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM tasks WHERE id = ?", args: [id] });
  return rows.rows[0] ? mapTask(rows.rows[0]) : null;
}

const TASK_COLUMNS: Partial<Record<keyof TaskRecord, string>> = {
  assignedAgent: "assigned_agent",
  description: "description",
  requiredCapabilities: "required_capabilities",
  expectedOutput: "expected_output",
  dependencies: "dependencies",
  status: "status",
  approvalRequired: "approval_required",
  startedAt: "started_at",
  completedAt: "completed_at",
  output: "output",
  error: "error",
  retryCount: "retry_count",
  timeoutMs: "timeout_ms",
  retryAfter: "retry_after",
  updatedAt: "updated_at",
};

function taskValue(key: keyof TaskRecord, value: unknown): string | number | null {
  if (key === "dependencies" || key === "requiredCapabilities") return JSON.stringify(value);
  if (key === "approvalRequired") return value ? 1 : 0;
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number") return value;
  return String(value);
}
export async function changeTask(
  taskId: string,
  from: TaskStatus[],
  to: TaskStatus,
  patch: Partial<TaskRecord>,
  eventType: string,
  details: Record<string, unknown> = {},
): Promise<TaskRecord | null> {
  const client = await db();
  const tx = await client.transaction("write");
  try {
    const taskPatch = { ...patch, updatedAt: patch.updatedAt ?? new Date().toISOString() };
  const fields = Object.entries(taskPatch).filter(([key]) => TASK_COLUMNS[key as keyof TaskRecord]);
    const sets = ["status = ?", ...fields.map(([key]) => TASK_COLUMNS[key as keyof TaskRecord] + " = ?")];
    const args: Array<string | number | null> = [to, ...fields.map(([key, value]) => taskValue(key as keyof TaskRecord, value)), taskId, ...from];
    const result = await tx.execute({ sql: "UPDATE tasks SET " + sets.join(", ") + " WHERE id = ? AND status IN (" + from.map(() => "?").join(",") + ")", args });
    if (result.rowsAffected !== 1) {
      await tx.rollback();
      return null;
    }
    const previous = await tx.execute({ sql: "SELECT plan_id, status FROM tasks WHERE id = ?", args: [taskId] });
    const row = previous.rows[0];
    if (!row) {
      await tx.rollback();
      return null;
    }
    const toStatus = to;
    await tx.execute({
      sql: "INSERT INTO task_events (id, task_id, plan_id, event_type, from_status, to_status, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [randomUUID(), taskId, String(row.plan_id), eventType, from[0] ?? null, toStatus, JSON.stringify(details), new Date().toISOString()],
    });
    const updated = await tx.execute({ sql: "SELECT * FROM tasks WHERE id = ?", args: [taskId] });
    await tx.commit();
    return updated.rows[0] ? mapTask(updated.rows[0]) : null;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function changePlan(id: string, from: PlanStatus[], to: PlanStatus, patch: Partial<PlanRecord> = {}): Promise<PlanRecord | null> {
  const columns: Partial<Record<keyof PlanRecord, string>> = { instruction: "instruction", output: "output", error: "error", updatedAt: "updated_at" };
  const fields = Object.entries(patch).filter(([key]) => columns[key as keyof PlanRecord]);
  const sets = ["status = ?", ...fields.map(([key]) => columns[key as keyof PlanRecord] + " = ?")];
  const args: Array<string | number | null> = [to, ...fields.map(([, value]) => value as string | null), id, ...from];
  const result = await (await db()).execute({ sql: "UPDATE plans SET " + sets.join(", ") + " WHERE id = ? AND status IN (" + from.map(() => "?").join(",") + ")", args });
  if (result.rowsAffected !== 1) return null;
  return getPlan(id);
}

export async function listTaskEvents(planId: string, limit = 200): Promise<TaskEventRecord[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM task_events WHERE plan_id = ? ORDER BY created_at DESC LIMIT ?", args: [planId, limit] });
  return rows.rows.map(mapTaskEvent);
}

export async function getPlanDetails(id: string): Promise<{ plan: PlanRecord; tasks: TaskRecord[]; events: TaskEventRecord[] } | null> {
  const plan = await getPlan(id);
  if (!plan) return null;
  const [tasks, events] = await Promise.all([listTasks(id), listTaskEvents(id)]);
  return { plan, tasks, events };
}

export interface PolicyApprovalRow {
  toolCallId: string; conversationId: string; botId: string; toolName: string; actionPreview: string;
  status: "pending" | "approved" | "rejected" | "executed" | "failed"; createdAt: string; updatedAt: string;
}

function mapPolicyApproval(row: Row): PolicyApprovalRow {
  return { toolCallId: String(row.tool_call_id), conversationId: String(row.conversation_id), botId: String(row.bot_id), toolName: String(row.tool_name), actionPreview: String(row.action_preview), status: String(row.status) as PolicyApprovalRow["status"], createdAt: String(row.created_at), updatedAt: String(row.updated_at) };
}

export async function createPolicyApproval(row: Omit<PolicyApprovalRow, "status" | "createdAt" | "updatedAt">): Promise<void> {
  const now = new Date().toISOString();
  await (await db()).execute({ sql: "INSERT OR IGNORE INTO policy_approvals (tool_call_id, conversation_id, bot_id, tool_name, action_preview, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)", args: [row.toolCallId, row.conversationId, row.botId, row.toolName, row.actionPreview, now, now] });
}

export async function getPolicyApproval(toolCallId: string): Promise<PolicyApprovalRow | null> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM policy_approvals WHERE tool_call_id = ?", args: [toolCallId] });
  return rows.rows[0] ? mapPolicyApproval(rows.rows[0]) : null;
}

export async function resolvePolicyApproval(toolCallId: string, approve: boolean): Promise<PolicyApprovalRow | null> {
  const status = approve ? "approved" : "rejected";
  const result = await (await db()).execute({ sql: "UPDATE policy_approvals SET status = ?, updated_at = ? WHERE tool_call_id = ? AND status = 'pending'", args: [status, new Date().toISOString(), toolCallId] });
  if (result.rowsAffected !== 1) return null;
  return getPolicyApproval(toolCallId);
}

export async function updatePolicyApprovalResult(toolCallId: string, success: boolean): Promise<void> {
  await (await db()).execute({ sql: "UPDATE policy_approvals SET status = ?, updated_at = ? WHERE tool_call_id = ? AND status = 'approved'", args: [success ? "executed" : "failed", new Date().toISOString(), toolCallId] });
}

export async function listPendingPolicyApprovals(): Promise<PolicyApprovalRow[]> {
  const rows = await (await db()).execute("SELECT * FROM policy_approvals WHERE status = 'pending' ORDER BY created_at");
  return rows.rows.map(mapPolicyApproval);
}

export async function appendPolicyAudit(record: { approvalId?: string; botId: string; conversationId?: string; toolName: string; decision: string; result: string; actor?: "agent" | "user" | "system"; details?: Record<string, unknown> }): Promise<void> {
  await (await db()).execute({ sql: "INSERT INTO policy_audit (id, approval_id, bot_id, conversation_id, tool_name, decision, result, details, created_at, actor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", args: [randomUUID(), record.approvalId ?? null, record.botId, record.conversationId ?? null, record.toolName, record.decision, record.result, JSON.stringify(record.details ?? {}), new Date().toISOString(), record.actor ?? "agent"] });
}

export async function reservePolicyAction(botId: string, since: string, limit: number): Promise<boolean> {
  const result = await (await db()).execute({
    sql: "INSERT INTO policy_action_reservations (id, bot_id, created_at) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM policy_action_reservations WHERE bot_id = ? AND created_at >= ?) < ?",
    args: [randomUUID(), botId, new Date().toISOString(), botId, since, limit],
  });
  return result.rowsAffected === 1;
}

export async function listPolicyAudit(limit = 200): Promise<Array<{ id: string; approvalId: string | null; botId: string; conversationId: string | null; toolName: string; actor: string; decision: string; result: string; details: Record<string, unknown>; createdAt: string }>> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM policy_audit ORDER BY created_at DESC LIMIT ?", args: [limit] });
  return rows.rows.map((row) => ({ id: String(row.id), approvalId: row.approval_id === null ? null : String(row.approval_id), botId: String(row.bot_id), conversationId: row.conversation_id === null ? null : String(row.conversation_id), toolName: String(row.tool_name), actor: String(row.actor), decision: String(row.decision), result: String(row.result), details: JSON.parse(String(row.details)) as Record<string, unknown>, createdAt: String(row.created_at) }));
}

export async function appendMemoryEvent(event: { scope: string; scopeId: string; action: string; what: string; why: string }): Promise<void> {
  await (await db()).execute({ sql: "INSERT INTO memory_events (id, scope, scope_id, action, what, why, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", args: [randomUUID(), event.scope, event.scopeId, event.action, event.what.slice(0, 500), event.why.slice(0, 500), new Date().toISOString()] });
}

export async function listMemoryEvents(limit = 200): Promise<Array<{ id: string; scope: string; scopeId: string; action: string; what: string; why: string; createdAt: string }>> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM memory_events ORDER BY created_at DESC LIMIT ?", args: [limit] });
  return rows.rows.map((row) => ({ id: String(row.id), scope: String(row.scope), scopeId: String(row.scope_id), action: String(row.action), what: String(row.what), why: String(row.why), createdAt: String(row.created_at) }));
}

export async function saveAnalysisRun(fileName: string, mode: "LIVE" | "MOCK", result: unknown): Promise<string> {
  const id = randomUUID();
  await (await db()).execute({ sql: "INSERT INTO analysis_runs (id, file_name, mode, result, created_at) VALUES (?, ?, ?, ?, ?)", args: [id, fileName.slice(0, 120), mode, JSON.stringify(result), new Date().toISOString()] });
  return id;
}

export async function listAnalysisRuns(limit = 50): Promise<Array<{ id: string; fileName: string; mode: "LIVE" | "MOCK"; result: Record<string, unknown>; createdAt: string }>> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM analysis_runs ORDER BY created_at DESC LIMIT ?", args: [limit] });
  return rows.rows.map((row) => ({ id: String(row.id), fileName: String(row.file_name), mode: String(row.mode) as "LIVE" | "MOCK", result: JSON.parse(String(row.result)) as Record<string, unknown>, createdAt: String(row.created_at) }));
}

export async function appendCollaborationMessage(message: import("@/lib/shared/types").CollaborationMessage): Promise<void> {
  await (await db()).execute({ sql: "INSERT INTO collaboration_messages (id, room_id, plan_id, from_agent_id, to_agent_id, kind, content, depth, created_at, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", args: [message.id, message.roomId, message.planId ?? null, message.fromAgentId, message.toAgentId ?? null, message.kind, message.content.slice(0, 12_000), message.depth, message.createdAt, message.mode] });
}

export async function listCollaborationMessages(roomId: string, limit = 200): Promise<import("@/lib/shared/types").CollaborationMessage[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM collaboration_messages WHERE room_id = ? ORDER BY created_at DESC LIMIT ?", args: [roomId, limit] });
  return rows.rows.map((row) => ({ id: String(row.id), roomId: String(row.room_id), ...(row.plan_id ? { planId: String(row.plan_id) } : {}), fromAgentId: String(row.from_agent_id), ...(row.to_agent_id ? { toAgentId: String(row.to_agent_id) } : {}), kind: String(row.kind) as import("@/lib/shared/types").CollaborationKind, content: String(row.content), depth: Number(row.depth), mode: String(row.mode) as "LIVE" | "MOCK", createdAt: String(row.created_at) })).reverse();
}

export async function createScheduledWorkflow(row: ScheduledWorkflow): Promise<void> {
  await withSqliteBusyRetry(() => db().then((client) => client.execute({ sql: "INSERT INTO scheduled_workflows (id,instruction,cron,enabled,next_run_at,last_run_at,last_run_status,last_error,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)", args: [row.id,row.instruction,row.cron,Number(row.enabled),row.nextRunAt,row.lastRunAt,row.lastRunStatus,row.lastError,row.createdAt,row.updatedAt] })));
}

async function withSqliteBusyRetry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt=0;;attempt++) {
    try { return await work(); }
    catch(error) {
      if (attempt >= 6 || !(error instanceof Error) || !/SQLITE_BUSY|database is locked/i.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1) ** 2));
    }
  }
}

export async function getScheduledWorkflow(id: string): Promise<ScheduledWorkflow | null> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM scheduled_workflows WHERE id = ?", args: [id] });
  const row = rows.rows[0];
  return row ? { id:String(row.id), instruction:String(row.instruction), cron:String(row.cron), enabled:Boolean(row.enabled), nextRunAt:String(row.next_run_at), lastRunAt:row.last_run_at === null ? null : String(row.last_run_at), lastRunStatus:row.last_run_status === null ? null : String(row.last_run_status) as ScheduledWorkflow["lastRunStatus"], lastError:row.last_error === null ? null : String(row.last_error), createdAt:String(row.created_at), updatedAt:String(row.updated_at) } : null;
}

export async function listScheduledWorkflows(): Promise<ScheduledWorkflow[]> {
  const rows = await (await db()).execute("SELECT * FROM scheduled_workflows ORDER BY created_at DESC");
  return Promise.all(rows.rows.map(async (row) => (await getScheduledWorkflow(String(row.id)))!));
}

export async function listDueScheduledWorkflows(now: string): Promise<ScheduledWorkflow[]> {
  const rows = await (await db()).execute({ sql: "SELECT id FROM scheduled_workflows WHERE enabled = 1 AND next_run_at <= ? ORDER BY next_run_at LIMIT 20", args: [now] });
  return Promise.all(rows.rows.map(async (row) => (await getScheduledWorkflow(String(row.id)))!));
}

export async function updateScheduledWorkflow(id: string, patch: Partial<Pick<ScheduledWorkflow,"cron"|"enabled"|"nextRunAt"|"lastRunAt"|"lastRunStatus"|"lastError">>): Promise<void> {
  await withSqliteBusyRetry(async () => { const row = await getScheduledWorkflow(id); if (!row) return; const next = { ...row, ...patch, updatedAt: new Date().toISOString() }; await (await db()).execute({ sql: "UPDATE scheduled_workflows SET cron=?, enabled=?, next_run_at=?, last_run_at=?, last_run_status=?, last_error=?, updated_at=? WHERE id=?", args: [next.cron,Number(next.enabled),next.nextRunAt,next.lastRunAt,next.lastRunStatus,next.lastError,next.updatedAt,id] }); });
}

export async function deleteScheduledWorkflow(id: string): Promise<void> {
  await withSqliteBusyRetry(() => db().then((client) => client.execute({ sql: "DELETE FROM scheduled_workflows WHERE id = ?", args: [id] })));
}

export async function createScheduledWorkflowRun(run: ScheduledWorkflowRun): Promise<void> {
  await withSqliteBusyRetry(() => db().then((client) => client.execute({ sql: "INSERT INTO scheduled_workflow_runs (id,schedule_id,started_at,finished_at,status,plan_id,error) VALUES (?,?,?,?,?,?,?)", args: [run.id,run.scheduleId,run.startedAt,run.finishedAt,run.status,run.planId,run.error] })));
}

export async function claimScheduledWorkflowRun(scheduleId: string, nextRunAt: string, run: ScheduledWorkflowRun): Promise<void> {
  await withSqliteBusyRetry(() => db().then((client) => client.batch([
    { sql: "UPDATE scheduled_workflows SET next_run_at=?, last_run_at=?, last_run_status=NULL, last_error=NULL, updated_at=? WHERE id=? AND enabled=1", args:[nextRunAt,run.startedAt,run.startedAt,scheduleId] },
    { sql: "INSERT INTO scheduled_workflow_runs (id,schedule_id,started_at,finished_at,status,plan_id,error) VALUES (?,?,?,?,?,?,?)", args:[run.id,run.scheduleId,run.startedAt,run.finishedAt,run.status,run.planId,run.error] },
  ],"write")));
}

export async function finishScheduledWorkflowRun(id: string, status: "succeeded"|"failed", planId: string | null, error: string | null): Promise<void> {
  const finishedAt=new Date().toISOString();
  await withSqliteBusyRetry(() => db().then((client) => client.batch([
    { sql:"UPDATE scheduled_workflow_runs SET finished_at=?, status=?, plan_id=?, error=? WHERE id=?",args:[finishedAt,status,planId,error?.slice(0,1000) ?? null,id] },
    { sql:"UPDATE scheduled_workflows SET last_run_status=?, last_error=?, updated_at=? WHERE id=(SELECT schedule_id FROM scheduled_workflow_runs WHERE id=?)",args:[status,error?.slice(0,1000) ?? null,finishedAt,id] },
  ],"write")));
}

export async function recoverScheduledWorkflowRuns(): Promise<number> {
  const now=new Date().toISOString(); const reason="The server stopped before this scheduled run completed. It was not replayed.";
  const result=await withSqliteBusyRetry(()=>db().then((client)=>client.batch([
    {sql:"UPDATE scheduled_workflow_runs SET finished_at=?, status='failed', error=? WHERE status='running'",args:[now,reason]},
    {sql:"UPDATE scheduled_workflows SET last_run_at=?, last_run_status='failed', last_error=?, updated_at=? WHERE id IN (SELECT DISTINCT schedule_id FROM scheduled_workflow_runs WHERE finished_at=? AND error=?)",args:[now,reason,now,now,reason]},
  ],"write")));
  return Number(result[0]?.rowsAffected ?? 0);
}

export async function listScheduledWorkflowRuns(id: string, limit = 25): Promise<ScheduledWorkflowRun[]> {
  const rows = await (await db()).execute({ sql: "SELECT * FROM scheduled_workflow_runs WHERE schedule_id=? ORDER BY started_at DESC LIMIT ?", args: [id,limit] });
  return rows.rows.map((row) => ({ id:String(row.id),scheduleId:String(row.schedule_id),startedAt:String(row.started_at),finishedAt:row.finished_at === null ? null : String(row.finished_at),status:String(row.status) as ScheduledWorkflowRun["status"],planId:row.plan_id === null ? null : String(row.plan_id),error:row.error === null ? null : String(row.error) }));
}
