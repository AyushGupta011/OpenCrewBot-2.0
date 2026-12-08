# Decisions

## Scout chat transcript loading

The running app's bootstrap and Scout messages endpoints returned HTTP 200, with the existing database returning two transcript messages. I could not reproduce a persistent database or route failure during this check. The client did have a failure mode that matched the reported symptom: `loadTranscript()` only dispatched on success and left the transcript `undefined` after a failed request, so the chat rendered `Loading messages…` forever while the toast disappeared. The client now stores the per-conversation error and shows a Retry action; a successful retry clears the error. The error-state transition has a regression test.

## Phase 1 task runner

Installed versions inspected: `@mastra/core` 1.76.0 and `@mastra/libsql` 1.26.0.

Mastra workflows in this installation support ordered steps, parallel branches (`workflow.parallel()`), bounded `foreach` concurrency, retry configuration, suspension and resumption, workflow run snapshots, and operations to list runs and restart active runs. Workflow snapshots are persisted only when a workflow storage domain is configured. The installed `@mastra/libsql` adapter exports workflow storage and includes workflow snapshot/run ownership storage. Mastra therefore has the primitives needed for many DAG-like and resumable workflow cases.

Mastra also includes agent model fallback configuration and `ModelSelectionProcessor` for choosing among models using a classifier. This is relevant to the later multi-model phase; this phase does not add model routing.

I will implement the Phase 1 task runner against OpenCrewBot's SQLite database. The assignment requires application-owned `plans`, `tasks` and append-only `task_events` records, explicit task statuses including `timed_out` and `awaiting_approval`, a configurable global concurrency cap, task-level cancellation/retry, and a restart rule that can be proved from those records. A Mastra workflow run would introduce a second authoritative execution state next to those tables and would still need an adapter to the app's AgentController sessions, local event bus and SSE message stream.

The existing bus and sessions are process-local. The engine and scheduler are one idempotently started `globalThis` singleton in the existing Next.js server process. A separate worker cannot control the current sessions or publish to the current event listeners. SQLite rows are the durable task history; on process boot, tasks left `running` become `interrupted` with an interruption event rather than being automatically replayed. The dashboard offers explicit Retry and Resume actions. This avoids automatic repetition of a tool side effect whose completion may not have been recorded.

Mastra workflows remain a viable future replacement if OpenCrewBot moves agent execution behind a durable, cross-process runtime and maps workflow snapshots to the product's task history without split ownership.

## Phase 2 planner and agent factory

Use the application's planner interface and task tables for now rather than creating a second authoritative Mastra workflow state. The planner generates a structured task graph, then application code validates unique ids, capabilities, assigned agents, dependency references and cycles before any plan is run. It retries once with validation errors and then returns a visible failure. This keeps product constraints testable with a deterministic injected planner and avoids a workflow store owning a second copy of plan state. The configured model is used for live generation; missing credentials select a clearly labelled mock path.

Agent creation follows the same pattern: structured output is validated in code, reviewed by the user, then saved to the existing persisted agent registry. Seed roles are data in that registry, not code-only agent types. A new agent can be used immediately through the existing runtime. The current mock factory generates a template and is not evidence of live model generation.

Task completion currently assembles successful outputs deterministically under task headings. A model-generated synthesis call is deferred because it needs explicit provenance and must not invent findings beyond task output. Mid-run replanning is also unfinished; the current UI previews a plan before starting it.

## Test runner

Use Node.js's built-in `node:test` runner. It is part of the installed Node.js runtime (v22.14.0), so it adds no package dependency. Node.js is distributed under the MIT license; the runner exercises TypeScript modules with Node's TypeScript type stripping and the test-only loader in `tests/ts-loader.mjs`. Run the suite with `pnpm.cmd test`.

## Versioned SQLite migrations

Preserve the existing tables and data by keeping the current base-schema creation idempotent. Migration 3 creates plans, tasks and task_events. Migration 4 reconstructs the tasks table to add `interrupted` to its constrained status set while copying task rows and task event rows. Migration 5 adds task capability and expected-output columns with safe defaults. Migration 6 adds durable approvals and policy audit, migration 7 adds atomic action-limit reservations, migration 8 records the audit actor, migration 9 adds the append-only memory provenance log, migration 10 adds labelled analysis run history, migration 11 adds typed room collaboration history, and migration 12 stores each collaboration message's LIVE/MOCK mode. The disposable legacy database test checks preservation of existing rows, foreign keys, task history, policy tables and new columns.

## Phase 3 policy gate

Tool specs from built-in tools, MCP servers and Composio are wrapped before they reach the agent. The browser controller exposes a separate tool surface, so its `getTools()` output is wrapped too. The policy gate owns Ask First approvals, action previews with credential fields redacted, controlled tool/domain limits, and execution audit records. Mastra session permissions remain as a second control for Ask First; the policy gate is still checked by the wrapped executor after approval.

Controlled Access action limits use a SQLite insert-select reservation instead of a count followed by an insert. Simultaneous actions compete for the same durable quota, and attempted authorized actions count even if the tool later fails. This prevents parallel calls and repeated failing calls from bypassing the cap.

The approval centre is available in the existing app shell. Approval rows are stored before the UI shows their preview and survive process restart. Audit rows identify the agent or local user as the actor. The product has one local owner and no account system, so “user” is the only human actor available in this deployment model.

MCP bearer tokens and all configured headers are encrypted with AES-256-GCM using a key derived from `OPENCREWBOT_ENCRYPTION_KEY`. Existing plaintext MCP settings migrate on read when that key is configured. The key must be supplied outside source control and remain stable; a wrong key prevents decryption. Composio OAuth credentials stay with Composio, not in this database. Browser automation is denied in Controlled Access because the current browser API cannot prove every click remains on an allowed domain; Ask First and Full Access still pass through the central wrapper.

## Phase 4 memory, skills and data analysis

Keep memory in Markdown files because people can inspect and correct those files with ordinary tools. Scopes are individual agent, room, project, user preferences, decisions and historical task. New agent-written entries include what, when and why in the file; `memory_events` records append-only provenance metadata. The prompt reads applicable files from disk whenever Mastra resolves instructions, including the current room or task scope. Parsing is intentionally not required: hand-edited Markdown is passed through as text.

Skills are `SKILL.md` files. The prompt includes only each skill's slug and description. Full instructions are read from the file when an agent calls `load_skill`. The eight shipped skills use general business guidance. Custom skills are stored under the local data directory and become available on the next prompt/tool call without a restart.

Use ExcelJS 4.4.0 (MIT) to read XLSX files. CSV parsing remains local code. The analysis path calculates numeric summaries and grouped totals on the server, then stores the result and its LIVE/MOCK label in SQLite; the UI draws a chart from those calculated values. This adds a runtime dependency but no external service or per-file fee. File uploads are capped at 5 MB and 50,000 rows.

## Phase 5 rooms, integrations and model routing

Rooms still use the app's one process-local AgentController runtime. I added typed, persisted delegate and intermediate-output events, parallel or sequential initial responders, a two-hop handoff ceiling, duplicate-agent detection, and caps of eight turns and 48,000 accumulated response characters per room message. The character cap is a proxy for a token budget, not an exact tokenizer count. Room pause aborts in-flight work; resume re-enables the room for new messages. There is no durable room work queue, so room turns interrupted by a process restart are not continued automatically.

I inspected the installed `@mastra/core` 1.76.0 declarations. Agent models accept a dynamic callback that can read `RequestContext`, and fallback arrays can specify per-model retry counts. `ModelSelectionProcessor` is also available, but it adds a classifier model call; I used a deterministic task classifier to choose the configured research, coding or analysis route without another model request, then let Mastra try the configured fallback list. The agent's selected model remains its default when no task route is configured. Provider credentials are detected by provider and no value is copied into status, UI or evidence.

The provider set uses Mastra's installed model router for Nebius, OpenAI, Anthropic and Google model IDs. I added `@ai-sdk/openai-compatible` 2.0.62 (Apache-2.0) for the optional local or hosted OpenAI-compatible endpoint because the app has no registered custom Mastra gateway. `OPENCREWBOT_OPENAI_COMPAT_BASE_URL` and optional `OPENCREWBOT_OPENAI_COMPAT_API_KEY` configure it. Model-route and fallback IDs are environment configuration, so credentials are not persisted in the database.

Integration status becomes LIVE only after the central policy audit records a completed tool call. A configured key, connected OAuth app or successful MCP tool-list handshake alone is not enough. The manager shows MOCK for integrations without that evidence. The verification script performs read-only reachability checks where credentials exist and writes sanitized status evidence; it does not claim a live tool execution.

## Sources checked

- [Mastra workflow overview](https://mastra.ai/docs/workflows/overview)
- [Mastra workflow control flow](https://mastra.ai/docs/workflows/control-flow)
- [Mastra storage](https://mastra.ai/docs/storage)
- [Mastra ModelSelectionProcessor](https://mastra.ai/reference/processors/model-selection-processor)
- Installed package declarations and exports under `node_modules/@mastra/core/dist/workflows` and `node_modules/@mastra/libsql/dist/storage/domains/workflows`.
- Installed model configuration declarations under `node_modules/@mastra/core/dist/agent/types.d.ts` and `node_modules/@mastra/core/dist/agent-controller/session.d.ts`.
- [Mastra agents and model IDs](https://mastra.ai/docs/agents/overview)
- [AI SDK OpenAI-compatible providers](https://ai-sdk.dev/providers/openai-compatible-providers)

## Next.js security advisory (checked 2026-12-08)

The installed Next.js version is 16.4.0. The October 14, 2026 upstream update lists 16.4.1 as the patched 16.4 release. It describes a critical App Router and Cache Components remote code execution issue involving `use cache` functions that return multiple typed arrays, an SVG image-optimization remote code execution issue on glibc-based Linux, and a high-severity App Router denial of service when the app has at least one Server Action. The app enables Cache Components in `next.config.ts`, but a source scan found no `use cache` functions or Server Actions. That means the function-specific RCE and Server Action DoS triggers were not found here; it does not make the installed release current or remove the vendor's upgrade recommendation. The SVG issue depends on deployment platform and SVG image optimization use.

The development server binds to 127.0.0.1, which reduces exposure to remote hosts. Loopback is still reachable by local processes and browser-origin requests, so loopback-only is not a substitute for patching. The requested constraint is to not upgrade Next.js during this work. Record the affected-version exposure in `docs/KNOWN_LIMITATIONS.md` and schedule a patched upgrade before any non-local deployment.

## Delivery target: local installation

This app is delivered as a local installation, not a public deployment. The event bus, browser sessions and Mastra AgentController sessions are process-local. SQLite and Markdown files live on the owner's machine, and the app has no sign-in or multi-user authorization. A public or multi-process deployment would need a durable cross-process event/session design and an identity and access model first. The local loopback binding matches the current single-owner architecture.

## PPTX export dependency

I added PptxGenJS 4.0.1 for a real editable PowerPoint export. The installed package reports MIT and no runtime dependencies. It creates one overview slide and one result slide per task; stored LIVE/MOCK mode is included in each task slide. Markdown and HTML remain available without it as external services.

Sources: [Next.js security update](https://nextjs.org/blog/nextjs-security-update-october-14-2026), [GHSA-673q-mjm6-r5xr](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr), [GHSA-p3m5-59mp-jv5r](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r).
