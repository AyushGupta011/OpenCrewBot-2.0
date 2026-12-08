import assert from "node:assert/strict";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const dataDir = process.env.OPENCREWBOT_MIGRATION_TEST_DIR;
process.env.OPENCREWBOT_DATA_DIR = dataDir;
const seed = createClient({ url: `file:${join(dataDir, "opencrewbot.db")}` });
await seed.batch([
  "CREATE TABLE bots (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
  "CREATE TABLE rooms (id TEXT PRIMARY KEY, data TEXT NOT NULL)",
  "CREATE TABLE messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL)",
  "CREATE TABLE settings (key TEXT PRIMARY KEY, data TEXT NOT NULL)",
  "CREATE TABLE conversations (id TEXT PRIMARY KEY, generation INTEGER NOT NULL DEFAULT 0, last_read_at TEXT)",
  "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  "INSERT INTO schema_migrations VALUES (2, datetime('now'))",
  "INSERT INTO schema_migrations VALUES (3, datetime('now'))",
  "INSERT INTO bots VALUES ('legacy-sentinel', '{\"name\":\"preserved\"}')",
  "CREATE TABLE plans (id TEXT PRIMARY KEY, instruction TEXT NOT NULL, status TEXT NOT NULL, output TEXT, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE TABLE tasks (id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE, assigned_agent TEXT NOT NULL, description TEXT NOT NULL, dependencies TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL CHECK (status IN ('pending','ready','running','awaiting_approval','succeeded','failed','cancelled','timed_out')), approval_required INTEGER NOT NULL DEFAULT 0, started_at TEXT, completed_at TEXT, output TEXT, error TEXT, retry_count INTEGER NOT NULL DEFAULT 0, timeout_ms INTEGER NOT NULL DEFAULT 300000, retry_after TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE TABLE task_events (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE, event_type TEXT NOT NULL, from_status TEXT, to_status TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL)",
  "INSERT INTO plans VALUES ('plan-1','legacy plan','running',NULL,NULL,datetime('now'),datetime('now'))",
  "INSERT INTO tasks VALUES ('task-1','plan-1','agent-1','legacy task','[]','running',0,datetime('now'),NULL,NULL,NULL,0,300000,NULL,datetime('now'),datetime('now'))",
  "INSERT INTO task_events VALUES ('event-1','task-1','plan-1','task_started','ready','running','{}',datetime('now'))",
], "write");
await seed.close();

const { db, appendCollaborationMessage, listCollaborationMessages, createScheduledWorkflow, createScheduledWorkflowRun, recoverScheduledWorkflowRuns, listScheduledWorkflowRuns } = await import("../src/lib/server/db.ts");
const client = await db();
const bot = await client.execute({ sql: "SELECT data FROM bots WHERE id = ?", args: ["legacy-sentinel"] });
const task = await client.execute({ sql: "SELECT status FROM tasks WHERE id = ?", args: ["task-1"] });
const event = await client.execute({ sql: "SELECT event_type FROM task_events WHERE id = ?", args: ["event-1"] });
const version = await client.execute("SELECT MAX(version) AS version FROM schema_migrations");
await client.execute({ sql: "UPDATE tasks SET status = 'interrupted' WHERE id = ?", args: ["task-1"] });
const foreignKeyCheck = await client.execute("PRAGMA foreign_key_check");
assert.equal(bot.rows.length, 1);
assert.equal(task.rows[0].status, "running");
assert.equal(event.rows[0].event_type, "task_started");
assert.equal(Number(version.rows[0].version), 13);
assert.equal(foreignKeyCheck.rows.length, 0);
const planningColumns = await client.execute("PRAGMA table_info(tasks)");
assert.equal(planningColumns.rows.some((row) => row.name === "required_capabilities"), true);
assert.equal(planningColumns.rows.some((row) => row.name === "expected_output"), true);
const approvals = await client.execute("PRAGMA table_info(policy_approvals)");
const audit = await client.execute("PRAGMA table_info(policy_audit)");
const reservations = await client.execute("PRAGMA table_info(policy_action_reservations)");
const auditColumns = await client.execute("PRAGMA table_info(policy_audit)");
const memoryEvents = await client.execute("PRAGMA table_info(memory_events)");
const analysisRuns = await client.execute("PRAGMA table_info(analysis_runs)");
const collaborationMessages = await client.execute("PRAGMA table_info(collaboration_messages)");
const scheduledWorkflows = await client.execute("PRAGMA table_info(scheduled_workflows)");
const scheduledRuns = await client.execute("PRAGMA table_info(scheduled_workflow_runs)");
assert.equal(approvals.rows.some((row) => row.name === "action_preview"), true);
assert.equal(audit.rows.some((row) => row.name === "decision"), true);
assert.equal(reservations.rows.some((row) => row.name === "bot_id"), true);
assert.equal(auditColumns.rows.some((row) => row.name === "actor"), true);
assert.equal(memoryEvents.rows.some((row) => row.name === "why"), true);
assert.equal(analysisRuns.rows.some((row) => row.name === "mode"), true);
assert.equal(collaborationMessages.rows.some((row) => row.name === "kind"), true);
assert.equal(collaborationMessages.rows.some((row) => row.name === "mode"), true);
assert.equal(scheduledWorkflows.rows.some((row) => row.name === "next_run_at"), true);
assert.equal(scheduledRuns.rows.some((row) => row.name === "status"), true);
const collab = { id: "collab-1", roomId: "room-1", fromAgentId: "agent-1", kind: "share_research", content: "Test-only result", depth: 0, mode: "MOCK", createdAt: new Date().toISOString() };
await appendCollaborationMessage(collab);
assert.equal((await listCollaborationMessages("room-1"))[0].mode, "MOCK");
const schedule={id:"schedule-1",instruction:"test task",cron:"0 9 * * *",enabled:true,nextRunAt:new Date(Date.now()+60000).toISOString(),lastRunAt:new Date().toISOString(),lastRunStatus:null,lastError:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
await createScheduledWorkflow(schedule);
await createScheduledWorkflowRun({id:"schedule-run-1",scheduleId:schedule.id,startedAt:new Date().toISOString(),finishedAt:null,status:"running",planId:null,error:null});
assert.equal(await recoverScheduledWorkflowRuns(),1);
assert.equal((await listScheduledWorkflowRuns(schedule.id))[0].status,"failed");
assert.match((await listScheduledWorkflowRuns(schedule.id))[0].error,/not replayed/);
console.log("legacy bot, task and event history preserved; schema 13 adds audit, memory, labelled analysis, typed collaboration and scheduled history; interrupted schedules are marked failed without replay");
await client.close();
