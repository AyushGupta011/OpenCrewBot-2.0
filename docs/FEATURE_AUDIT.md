# Feature audit

## Implemented

- The app runs as a local Next.js 16.4.0 application. Dependencies are present in `node_modules`; the project uses pnpm and Node.js 22.14.0 in this workspace.
- Bots can be created, edited and removed. Each has a role, instructions, a selected model, tool switches, an approval setting and a Markdown memory file. The database currently contains three bots: Scout, Quill and Atlas.
- The app provides direct chats and rooms. Messages are stored in SQLite and chat updates are streamed to the browser over one server-sent events endpoint.
- Each bot has a Mastra `Agent` and `AgentController`. The runtime creates a session for each bot and conversation, stores Mastra thread history separately, and forwards controller events into persisted chat message parts.
- Rooms support explicit @mentions, `@everyone`, lead responder mode, and Auto routing through Jev when configured. Bots can hand work to another room member by mentioning them; handoffs are capped at two hops.
- Per-bot memory is stored in `data/workspaces/<botId>/MEMORY.md`. The prompt reads the file when it is built for a model call. The app has memory tools and an editor in the bot inspector. Writes apply heuristic secret redaction.
- Optional tool implementations exist for Tavily search, QuickJS code mode, Browserbase, MCP servers, and Composio apps. They are conditional on their keys or connection configuration.
- Chat supports Mastra tool approval cards, ask-user question cards, and a Stop action. The current data has one room, Studio.
- On startup, `boot()` marks persisted streaming messages as stopped with an interruption note. This is cleanup, not task resumption.
- Phase 1 adds a validated plan/task API and task dashboard. Plans can run dependency-aware tasks concurrently through the existing agent runtime, with status history, approval holds, retries, timeouts, and cancellation. The task scheduler is a hot-reload-safe `globalThis` singleton in the Next.js server process.
- SQLite schema migration 3 adds `plans`, `tasks` and `task_events`. The migration ledger retains the existing schema as version 2 and applies the task schema only when version 3 is missing. A disposable legacy database check confirmed an existing bot row survived initialization.
- The built-in Node.js test runner covers scheduler ordering, concurrency, retry, timeout, cancellation and stale-running-task recovery.

## Partially implemented

- Approval is configured on Mastra session categories. `read`, `edit` and `other` are allowed; `mcp` and `execute` ask unless the bot has Full access. Tool classification uses a few names and heuristics. Memory edits therefore run without approval, and this is not a central policy gate around every execution path. There is no Controlled Access tier, approval centre, append-only audit log, policy limit, or complete action preview.
- Room collaboration is chat-based and sequential. Initial responders are processed one at a time, and delegation is represented by text @mentions. The task runner supports parallel task execution, but room responders do not use it. There are no typed room collaboration messages, per-plan budgets, duplicate-delegation protection, or pause/resume controls.
- Model selection is per bot and the catalog can be fetched from Nebius Token Factory. The model call is wired to the Nebius provider; there is no provider abstraction, task routing, fallback model, or aggregate plan/task cost accounting. Reply usage and estimated cost are shown when available.
- MCP server settings, including tokens and extra headers, are persisted as plain JSON values in the app database/settings. Composio account credentials are managed by Composio; the app stores a Composio user id in settings. No encryption-at-rest layer for locally stored MCP credentials was found. Secret redaction is limited to memory writes and does not establish general log/UI redaction.
- The app has a restart sweep for streaming messages. The task runner marks tasks left `running` as failed on startup and records an interruption event; it does not replay them. The recovery rule is covered by an engine test, but an actual process kill during an agent turn was not verified. Approval and live agent session state are held in process memory.
- Existing bot/room/message data remains in JSON payloads. The versioned migration history currently covers the task tables only.
- The product assumes one local owner and has no sign-in or user authorization layer. The existing host checks and loopback listener are useful local safeguards, not multi-user access control.

## Simulated or mocked

- The app was reached at `http://127.0.0.1:3000/api/bootstrap` and in an isolated Phase 1 run at `http://127.0.0.1:3001/api/bootstrap`. The isolated run reported `mock: true`, three bots, and all five integration keys absent. Its plan API executed one task to `succeeded`; the returned output identified Scout as running on the mock model. No secret values were read.
- Without `NEBIUS_API_KEY`, `mock-model.ts` uses a scripted model. It recognizes a small set of phrases such as `remember`, `ask me`, `open <url>` and `search`. It is useful for exercising selected UI/tool paths but does not plan or solve arbitrary business problems.
- With no Tavily or Browserbase key, those integrations are unavailable. No Composio app or MCP server was verified live in this audit. The code contains live integration clients, but their presence is not evidence of a working credentialed integration.
- The 18 model options in this run came from the static catalog because the Nebius key was absent. README screenshots and sample descriptions are marked as staged examples; they are not evidence of current live behavior.

## Missing

The Phase 1 API accepts a caller-supplied task plan; there is no Chief of Staff planner to derive plans from a natural-language goal, synthesizer, or mid-run replanning. There is no agent factory or capability registry; the three seeded bots are hard-coded in `service.ts`. There is no scheduled workflow service or persistent job definition.

There is no central policy gate, three-level permission model, action-specific policy preview, approval centre, durable approval state, append-only audit log, encrypted credential store, or tests proving rejected side effects do not happen. There are no project/shared/user/decision/task memory files, provenance records, or memory event log. There is no skill loader or skills manager, and no server-side spreadsheet analysis tool or chart rendering.

There is no plan-scoped multi-agent room protocol, four-room baseline, delegation budget/loop control, or durable room pause/resume. There is no verified live integration evidence, per-integration LIVE/MOCK status manager, multi-provider model router, local OpenAI-compatible model endpoint, or fallback routing. There is no central approval centre, memory manager beyond per-bot memory, skills/tools manager, model configuration area beyond per-bot selection, or scheduled workflows page.

To support the requested system, the current chat runtime can remain the agent-call adapter, but orchestration needs a durable task/plan engine in SQLite and a policy wrapper at the actual tool execution boundary. `runtime.ts`, `tools.ts`, `connectors.ts`, `rooms.ts`, `service.ts`, `db.ts`, the API routes, client store and app shell would need extension. Existing process-local session maps are not a durable scheduler. The hard-coded seed path should be replaced or supplemented by validated persisted agent specs. The current memory file implementation can inform the Markdown format, but needs multiple scopes, provenance and an append-only event store. Integrations and models need explicit verified status and provider interfaces before they can be represented as live capabilities.

## Architectural limitations

The event bus in `src/lib/server/bus.ts` is a `globalThis`-held `Set` of listeners. It survives Next.js development hot reloads inside one Node.js process, but it is neither a database queue nor a cross-process pub/sub service. The runtime in `runtime.ts` similarly keeps AgentControllers, Mastra sessions, turn chains, running sets and stop epochs in process-local maps. Browser sessions are also kept in a process-local map.

A task scheduler that calls these agent sessions and streams task updates through the existing SSE bus must live in the same server process. It should be a single `globalThis`-backed singleton with idempotent startup so module reloads do not create duplicate scheduler loops. Moving it into a worker process would split task execution from both the session registry and event subscribers; that would require a durable message broker plus an RPC/protocol for session control and event fan-out. The current code has neither, so a separate worker is not a supported design.

SQLite can persist plan and task state across restarts, but it does not make the bus or active agent session durable. Recovery must reconcile persisted task rows on server startup, and an interrupted agent turn cannot be resumed through the current `AgentController` session map. Multiple Next.js server processes would also have independent buses and session registries, so the Phase 1 engine is constrained to one server process.
