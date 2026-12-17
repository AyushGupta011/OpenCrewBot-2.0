# Architecture baseline

This document describes the existing app as inspected and run for Phase 0. It is a chat application with per-bot Mastra agents, not yet a durable task orchestrator.

## From a user message to a streamed reply

1. `src/app/page.tsx` renders `OpenCrewBotApp`. On mount, the client fetches `/api/bootstrap`, loads the selected transcript, and opens `/api/events` as an `EventSource`. The reducer in `src/lib/client/store.ts` folds bootstrap data, transcript responses and server events into UI state.
2. The chat sends a message to `POST /api/conversations/[id]/messages`. The route validates the conversation id and delegates to `sendMessage` in `src/lib/server/service.ts`. The service trims and bounds the text, finds the bot or room, saves the user's message in SQLite, marks the conversation read and publishes a message event. It then queues a direct bot turn or starts room routing without waiting for the generated reply.
3. For a direct message, `runTurn` serializes turns for the same bot and conversation using a process-local promise chain. `runtimeFor` creates or reuses one runtime per bot. A runtime contains a Mastra `Agent`, an `AgentController`, a Mastra `Memory` store, the bot's enabled built-in/connector tools, and an optional Browserbase-backed browser. Bot persona and memory are rebuilt for each model call. Each conversation uses a Mastra session whose thread id includes the conversation id, bot id and conversation generation.
4. The model is the scripted `createMockModel` when `NEBIUS_API_KEY` is absent. Otherwise, the configured bot model is requested through the Nebius provider. In the audited runtime, bootstrap confirmed mock mode and all optional integration keys absent.
5. `TurnFolder` subscribes to Mastra controller events. Text and reasoning deltas, tool calls, approval status, tool results, questions, usage and terminal status are converted into the chat message shape. Message snapshots are saved to the app database and published on the in-process event bus.
6. `/api/events` exposes the bus as server-sent events. The client reducer updates the transcript and running indicators. The transcript itself is loaded over the messages API and persisted in SQLite.

## Approvals and questions

`sessionFor` sets Mastra session permissions. Read, edit and other categories are allowed. MCP and execute categories ask for approval unless the bot's setting is `full`. `toolCategory` classifies built-in, browser, Composio and MCP tools. The approval API passes an allow/decline decision back to the in-memory Mastra session. The UI displays the pending tool part in the chat. A separate `ask_user` suspension is answered through the answer route and resumes the session.

This implementation depends on Mastra category handling and the current tool classifier. It does not route all tool execution through a distinct application policy service. It has two bot approval choices rather than Ask First, Controlled Access and Full Access. Approval state is not durable across process restarts, and there is no central approval queue or audit record.

## Memory

`memory-files.ts` stores each bot's `MEMORY.md` below `<DATA_DIR>/workspaces`. `systemPrompt` calls `memoryForPrompt` while building the system prompt, so it rereads the file rather than holding a prompt cache. Up to 200 lines and 16 KiB are included. `memory_add` appends a dated note; `memory_edit` replaces an exact unique substring; the memory API lets the user edit the file. Writes use a temporary file and rename, and apply pattern-based secret redaction.

Only individual bot memory exists. Entries have dates but not source-task/message provenance. There is no shared room, project, user-preference, decision or historical-task memory, and no append-only memory log. The limits and redaction patterns are implementation constraints, not a guarantee of detecting every secret.

## Rooms

`rooms.ts` routes explicit mentions and `@everyone` first. In Auto mode it calls Jev if configured; if Jev is unavailable or uncertain it selects the lead. Responders are placed in a queue and run sequentially. A bot can mention another member to hand off work, up to two hops. Each agent receives a text catch-up of recent room messages since it last spoke. Room coordination is therefore transcript-based rather than a typed task protocol, and the room runner is in process memory.

## Persistence and restart behavior

`src/lib/server/db.ts` opens `<DATA_DIR>/opencrewbot.db` by default and creates `bots`, `rooms`, `messages`, `settings` and `conversations` tables. Bot, room and message records are serialized JSON. The conversations table tracks generation and last-read time. Mastra has a separate `<DATA_DIR>/mastra.db` store for its model-facing state. Markdown memories live under `<DATA_DIR>/workspaces`.

On boot, the service scans messages whose serialized data contains a streaming status. It changes those messages to stopped, records `Interrupted by a server restart.`, and marks running or awaiting-approval tool parts denied. It does not resume the model call or room queue. This audit did not kill the existing server during a turn, so interruption recovery was not demonstrated experimentally.

## Observed Phase 0 run

The existing Next.js dev server on port 3000 responded at `/api/bootstrap`. The response reported mock mode, three bots, one room, four conversation summaries and 18 model options; all five configured service-key flags were false. Starting a second `pnpm dev` process selected port 3001, then exited because Next.js detected the already-running server for this checkout. No message was sent during the audit, so existing chat data was not modified by a demonstration turn.
