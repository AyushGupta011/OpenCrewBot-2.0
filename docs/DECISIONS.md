# Decisions

## Phase 1 task runner

Installed versions inspected: `@mastra/core` 1.76.0 and `@mastra/libsql` 1.26.0.

Mastra workflows in this installation support ordered steps, parallel branches (`workflow.parallel()`), bounded `foreach` concurrency, retry configuration, suspension and resumption, workflow run snapshots, and operations to list runs and restart active runs. Workflow snapshots are persisted only when a workflow storage domain is configured. The installed `@mastra/libsql` adapter exports workflow storage and includes workflow snapshot/run ownership storage. Mastra therefore has the primitives needed for many DAG-like and resumable workflow cases.

Mastra also includes agent model fallback configuration and `ModelSelectionProcessor` for choosing among models using a classifier. This is relevant to the later multi-model phase; this phase does not add model routing.

I will implement the Phase 1 task runner against OpenCrewBot's SQLite database. The assignment requires application-owned `plans`, `tasks` and append-only `task_events` records, explicit task statuses including `timed_out` and `awaiting_approval`, a configurable global concurrency cap, task-level cancellation/retry, and a restart rule that can be proved from those records. A Mastra workflow run would introduce a second authoritative execution state next to those tables and would still need an adapter to the app's AgentController sessions, local event bus and SSE message stream.

The existing bus and sessions are process-local. The engine and scheduler will be one idempotently started `globalThis` singleton in the existing Next.js server process. A separate worker cannot control the current sessions or publish to the current event listeners. SQLite rows will be the durable task history; on process boot, tasks left `running` will be marked failed with an interruption event rather than automatically replayed. That rule avoids repeating a tool side effect whose completion may not have been recorded.

Mastra workflows remain a viable future replacement if OpenCrewBot moves agent execution behind a durable, cross-process runtime and maps workflow snapshots to the product's task history without split ownership.

## Test runner

Use Node.js's built-in `node:test` runner. It is part of the installed Node.js runtime (v22.14.0), so it adds no package dependency. Node.js is distributed under the MIT license; the runner can exercise the isolated TypeScript scheduler module with Node's TypeScript type stripping. The package script is `node --experimental-strip-types --test`.

## Versioned SQLite migrations

Preserve the existing tables and data by keeping the current base-schema creation idempotent. Add a migration ledger and one numbered migration for the plans/tasks/task_events tables. The migration records the pre-existing schema as the legacy baseline, applies new tables only when their migration version is absent, and uses idempotent DDL so an interrupted migration can safely be retried.

## Sources checked

- [Mastra workflow overview](https://mastra.ai/docs/workflows/overview)
- [Mastra workflow control flow](https://mastra.ai/docs/workflows/control-flow)
- [Mastra storage](https://mastra.ai/docs/storage)
- [Mastra ModelSelectionProcessor](https://mastra.ai/reference/processors/model-selection-processor)
- Installed package declarations and exports under `node_modules/@mastra/core/dist/workflows` and `node_modules/@mastra/libsql/dist/storage/domains/workflows`.
