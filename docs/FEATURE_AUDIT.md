# Feature audit

## Implemented

- The app runs as a local Next.js 16.4.0 application. Dependencies are present in `node_modules`; the project uses pnpm and Node.js 22.14.0 in this workspace.
- Agents can be created, edited and removed. Each has a role, description, capability list, instructions, expected-output format, selected model, tool switches, an approval setting and a Markdown memory file. Existing records are persisted in SQLite as the agent registry. Startup seed data adds five general-purpose roles to the original Scout, Quill and Atlas. The verified workspace currently has nine agents after saving Evidence Reviewer through the agent form.
- The app provides direct chats and rooms. Messages are stored in SQLite and chat updates are streamed to the browser over one server-sent events endpoint.
- Each bot has a Mastra `Agent` and `AgentController`. The runtime creates a session for each bot and conversation, stores Mastra thread history separately, and forwards controller events into persisted chat message parts.
- Rooms support explicit @mentions, `@everyone`, lead responder mode, and Auto routing through Jev when configured. Bots can hand work to another room member by mentioning them; handoffs are capped at two hops.
- Per-bot memory is stored in `data/workspaces/<botId>/MEMORY.md`. The prompt reads the file when it is built for a model call. The app has memory tools and an editor in the bot inspector. Writes apply heuristic secret redaction.
- Optional tool implementations exist for Tavily search, QuickJS code mode, Browserbase, MCP servers, and Composio apps. They are conditional on their keys or connection configuration.
- Chat supports Mastra tool approval cards, ask-user question cards, and a Stop action. The current data has one room, Studio.
- On startup, `boot()` marks persisted streaming messages as stopped with an interruption note. This is cleanup, not task resumption.
- Phase 1 adds a validated plan/task API and task dashboard. Plans can run dependency-aware tasks concurrently through the existing agent runtime, with status history, approval holds, retries, timeouts, and cancellation. The task scheduler is a hot-reload-safe `globalThis` singleton in the Next.js server process.
- Phase 2 adds a Zod plan schema and a Chief of Staff draft endpoint. The planner checks task ids, task limit, required capabilities, assigned agents, dependency references and cycles in code, and retries once with validation errors. In live mode it uses the configured planning agent model. With the current missing Nebius key it returns a deterministic multi-task MOCK plan, labelled in the UI. The dashboard previews the draft before the user runs it.
- The agent form accepts a natural-language agent description, drafts a validated spec, and lets the user review and save it. A MOCK draft uses a least-privilege template and is labelled. A saved agent is stored with capabilities and can be used immediately. The current workspace has eight seeded roles and one dynamically saved Evidence Reviewer.
- Plan completion assembles the outputs of succeeded tasks under their task headings. This is deterministic aggregation; it does not call a second model for editorial synthesis.
- SQLite migration 3 adds `plans`, `tasks` and `task_events`; migration 4 adds the `interrupted` task state; migration 5 adds required capabilities and expected output. The disposable legacy database test confirms existing records and task/event history survive migration.
- The built-in Node.js test runner covers dependency ordering and output handoff, parallel overlap with a concurrency cap, retry/backoff, timeout, task cancellation, plan cancellation, restart recovery without automatic replay, explicit resume, transcript load failure/retry, and legacy migration.
- The Memory Manager can read and edit individual agent, room, project, user preference, decision and task Markdown files. Agent-added entries include what/when/why provenance, and migration 9 writes an append-only provenance event. The prompt rereads disk on every model turn, including the current room or task.
- Eight built-in general-purpose `SKILL.md` files cover market research, competitor analysis, financial modelling, presentation creation, email drafting, code review, data analysis and lead generation. The prompt contains only a skill index; the `load_skill` tool reads the selected file. The Skills and Tools panel adds custom skills without code edits or restart.
- Spreadsheet analysis accepts CSV and XLSX. CSV parsing is local code; XLSX uses ExcelJS 4.4.0 (MIT). Server calculations provide row counts, numeric statistics, grouped values and chart-ready results. The analysis UI renders a bar chart and migration 10 stores each run with its LIVE/MOCK label.

## Partially implemented

- Policy enforcement now runs in a central wrapper around built-in, MCP, Composio and browser tools. Ask First approval rows persist before their action preview appears; the approval centre supports approval and rejection and shows actor, decision and result history. Controlled Access checks tool and domain allowlists and reserves its daily quota atomically in SQLite. Full Access permits the action through the same audit wrapper. Tests assert rejected tool wrappers do not produce side effects and concurrent calls cannot exceed the limit.
- Room collaboration is chat-based and sequential. Initial responders are processed one at a time, and delegation is represented by text @mentions. The task runner supports parallel task execution, but room responders do not use it. There are no typed room collaboration messages, per-plan budgets, duplicate-delegation protection, or pause/resume controls.
- Model selection is per bot and the catalog can be fetched from Nebius Token Factory. The model call is wired to the Nebius provider; there is no provider abstraction, task routing, fallback model, or aggregate plan/task cost accounting. Reply usage and estimated cost are shown when available.
- MCP bearer tokens and custom header values are encrypted at rest with AES-256-GCM when `OPENCREWBOT_ENCRYPTION_KEY` is configured. Legacy plaintext settings migrate on read. Composio OAuth credentials remain managed by Composio; the app stores its Composio user id. Action previews redact credential-shaped fields while retaining the remaining submitted fields for review.
- The app has a restart sweep for streaming messages. The task runner marks tasks left `running` as `interrupted` on startup and records an interruption event; it does not replay them. A process kill during a deliberately delayed task was verified in `docs/evidence/phase-1-restart-recovery.txt`. Approval and live agent session state are held in process memory.
- Existing bot/room/message data remains in JSON payloads. Versioned SQLite migrations also cover policy approvals/audit, quota reservations, memory events, and analysis runs.
- The product assumes one local owner and has no sign-in or user authorization layer. The existing host checks and loopback listener are useful local safeguards, not multi-user access control.

## Simulated or mocked

- The app was reached at its local bootstrap, memory and skills routes. The current model mode is MOCK because the Nebius key is absent; the spreadsheet smoke run was labelled LIVE because it computed the supplied sample cells locally, not because it used a remote integration. No secret values were read.
- Without `NEBIUS_API_KEY`, `mock-model.ts` uses a scripted model. It recognizes selected phrases and does not solve arbitrary business problems. The planner's deterministic multi-task mock path is separate from the real planner and is not evidence of a live model result.
- With no Tavily or Browserbase key, those integrations are unavailable. No Composio app or MCP server was verified live in this audit. The code contains live integration clients, but their presence is not evidence of a working credentialed integration.
- The 18 model options in this run came from the static catalog because the Nebius key was absent. README screenshots and sample descriptions are marked as staged examples; they are not evidence of current live behavior.

## Missing

The planner and agent factory have no credentialed live-model verification in this workspace. Mid-run re-planning can update the instruction and keep, cancel or modify pending tasks; running and completed tasks remain unchanged, and replan actions are recorded as task events. There is no model-generated synthesis step; final output is a deterministic concatenation of successful task results. Seed roles are ordinary persisted registry records; dynamically created agent records are also persisted in SQLite and usable immediately. There is no scheduled workflow service or persistent job definition.

There is no plan-scoped multi-agent room protocol, four-room baseline, delegation budget/loop control, or durable room pause/resume. There is no verified live integration evidence, per-integration LIVE/MOCK status manager, multi-provider model router, local OpenAI-compatible model endpoint, or fallback routing. Model configuration beyond per-agent selection and a scheduled workflows page are still missing.

## Architectural limitations

The event bus in `src/lib/server/bus.ts` is a `globalThis`-held `Set` of listeners. It survives Next.js development hot reloads inside one Node.js process, but it is neither a database queue nor a cross-process pub/sub service. The runtime in `runtime.ts` similarly keeps AgentControllers, Mastra sessions, turn chains, running sets and stop epochs in process-local maps. Browser sessions are also kept in a process-local map.

A task scheduler that calls these agent sessions and streams task updates through the existing SSE bus must live in the same server process. It should be a single `globalThis`-backed singleton with idempotent startup so module reloads do not create duplicate scheduler loops. Moving it into a worker process would split task execution from both the session registry and event subscribers; that would require a durable message broker plus an RPC/protocol for session control and event fan-out. The current code has neither, so a separate worker is not a supported design.

SQLite can persist plan and task state across restarts, but it does not make the bus or active agent session durable. Recovery reconciles persisted task rows on server startup. A task interrupted during a turn cannot be resumed through the current `AgentController` session map. Multiple Next.js server processes would also have independent buses and session registries, so the engine is constrained to one server process.

