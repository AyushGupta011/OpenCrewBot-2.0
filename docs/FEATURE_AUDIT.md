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
- Phase 2 adds a Zod plan schema and a Chief of Staff draft endpoint. The planner checks task ids, task limit, required capabilities, assigned agents, dependency references and cycles in code, and retries once with validation errors. In live mode it uses the configured planning agent model. With the current missing Nebius key it returns a one-task MOCK fallback, labelled in the UI. The dashboard previews the draft before the user runs it.
- The agent form accepts a natural-language agent description, drafts a validated spec, and lets the user review and save it. A MOCK draft uses a least-privilege template and is labelled. A saved agent is stored with capabilities and can be used immediately. The current workspace has eight seeded roles and one dynamically saved Evidence Reviewer.
- Plan completion assembles the outputs of succeeded tasks under their task headings. This is deterministic aggregation; it does not call a second model for editorial synthesis.
- SQLite migration 3 adds `plans`, `tasks` and `task_events`; migration 4 adds the `interrupted` task state; migration 5 adds required capabilities and expected output. The disposable legacy database test confirms existing records and task/event history survive migration.
- The built-in Node.js test runner covers dependency ordering and output handoff, parallel overlap with a concurrency cap, retry/backoff, timeout, task cancellation, plan cancellation, restart recovery without automatic replay, explicit resume, transcript load failure/retry, and legacy migration.

## Partially implemented

- Approval is configured on Mastra session categories. `read`, `edit` and `other` are allowed; `mcp` and `execute` ask unless the bot has Full access. Tool classification uses a few names and heuristics. Memory edits therefore run without approval, and this is not a central policy gate around every execution path. There is no Controlled Access tier, approval centre, append-only audit log, policy limit, or complete action preview.
- Room collaboration is chat-based and sequential. Initial responders are processed one at a time, and delegation is represented by text @mentions. The task runner supports parallel task execution, but room responders do not use it. There are no typed room collaboration messages, per-plan budgets, duplicate-delegation protection, or pause/resume controls.
- Model selection is per bot and the catalog can be fetched from Nebius Token Factory. The model call is wired to the Nebius provider; there is no provider abstraction, task routing, fallback model, or aggregate plan/task cost accounting. Reply usage and estimated cost are shown when available.
- MCP server settings, including tokens and extra headers, are persisted as plain JSON values in the app database/settings. Composio account credentials are managed by Composio; the app stores a Composio user id in settings. No encryption-at-rest layer for locally stored MCP credentials was found. Secret redaction is limited to memory writes and does not establish general log/UI redaction.
- The app has a restart sweep for streaming messages. The task runner marks tasks left `running` as `interrupted` on startup and records an interruption event; it does not replay them. A process kill during a deliberately delayed task was verified in `docs/evidence/phase-1-restart-recovery.txt`. Approval and live agent session state are held in process memory.
- Existing bot/room/message data remains in JSON payloads. The versioned migration history currently covers the task tables only.
- The product assumes one local owner and has no sign-in or user authorization layer. The existing host checks and loopback listener are useful local safeguards, not multi-user access control.

## Simulated or mocked

- The app was reached at `http://127.0.0.1:3000/api/bootstrap`. The current run reported `mock: true` and eight seeded agents before Evidence Reviewer was saved. Planner draft returned one generic task with `mock: true`; agent factory returned a mock template. No secret values were read.
- Without `NEBIUS_API_KEY`, `mock-model.ts` uses a scripted model. It recognizes a small set of phrases such as `remember`, `ask me`, `open <url>` and `search`. It is useful for exercising selected UI/tool paths but does not plan or solve arbitrary business problems.
- With no Tavily or Browserbase key, those integrations are unavailable. No Composio app or MCP server was verified live in this audit. The code contains live integration clients, but their presence is not evidence of a working credentialed integration.
- The 18 model options in this run came from the static catalog because the Nebius key was absent. README screenshots and sample descriptions are marked as staged examples; they are not evidence of current live behavior.

## Missing

The planner and agent factory have no credentialed live-model verification in this workspace. The mock planner does not decompose a goal into multiple tasks. Mid-run re-planning can update the instruction and keep, cancel or modify pending tasks; running and completed tasks remain unchanged, and replan actions are recorded as task events. There is no model-generated synthesis step; final output is a deterministic concatenation of successful task results. Seed roles are ordinary persisted registry records; dynamically created agent records are also persisted in SQLite and usable immediately. There is no scheduled workflow service or persistent job definition.

There is no central policy gate, three-level permission model, action-specific policy preview, approval centre, durable approval state, append-only audit log, encrypted credential store, or tests proving rejected side effects do not happen. There are no project/shared/user/decision/task memory files, provenance records, or memory event log. There is no skill loader or skills manager, and no server-side spreadsheet analysis tool or chart rendering.

There is no plan-scoped multi-agent room protocol, four-room baseline, delegation budget/loop control, or durable room pause/resume. There is no verified live integration evidence, per-integration LIVE/MOCK status manager, multi-provider model router, local OpenAI-compatible model endpoint, or fallback routing. There is no central policy gate, three-level permission system, central approval centre, memory manager beyond per-agent memory, skills/tools manager, model configuration area beyond per-agent selection, or scheduled workflows page.

## Architectural limitations

The event bus in `src/lib/server/bus.ts` is a `globalThis`-held `Set` of listeners. It survives Next.js development hot reloads inside one Node.js process, but it is neither a database queue nor a cross-process pub/sub service. The runtime in `runtime.ts` similarly keeps AgentControllers, Mastra sessions, turn chains, running sets and stop epochs in process-local maps. Browser sessions are also kept in a process-local map.

A task scheduler that calls these agent sessions and streams task updates through the existing SSE bus must live in the same server process. It should be a single `globalThis`-backed singleton with idempotent startup so module reloads do not create duplicate scheduler loops. Moving it into a worker process would split task execution from both the session registry and event subscribers; that would require a durable message broker plus an RPC/protocol for session control and event fan-out. The current code has neither, so a separate worker is not a supported design.

SQLite can persist plan and task state across restarts, but it does not make the bus or active agent session durable. Recovery reconciles persisted task rows on server startup. A task interrupted during a turn cannot be resumed through the current `AgentController` session map. Multiple Next.js server processes would also have independent buses and session registries, so the engine is constrained to one server process.

