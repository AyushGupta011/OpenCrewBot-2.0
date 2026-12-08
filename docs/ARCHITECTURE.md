# Architecture

This describes the current implementation through Phase 5. Unfinished pieces are called out explicitly.

## Components

```mermaid
flowchart LR
  UI[Next.js client shell] --> API[App Router API routes]
  API --> SVC[Server services]
  SVC --> DB[(SQLite app database)]
  SVC --> RT[Mastra AgentController runtime]
  RT --> MASTRA[(Mastra LibSQL storage)]
  RT --> TOOLS[Built-in and connector tools]
  RT --> MEM[Scoped Markdown memory]
  RT --> SK[SKILL.md loader]
  UI --> ANALYSIS[CSV/XLSX analysis]
  ANALYSIS --> DB
  SVC --> ENG[Task engine singleton]
  ENG --> DB
  ENG --> RT
  ENG --> BUS[Process-local event bus]
  BUS --> SSE[SSE endpoint]
  SSE --> UI
  RT --> COLLAB[Typed room collaboration log]
  RT --> ROUTER[Provider and task model router]
  ROUTER --> MODELS[Mastra providers and OpenAI-compatible adapter]
```

The task engine and AgentController runtime are in the same Next.js server process. `task-engine.ts` stores the scheduler on `globalThis` and starts it once from `service.boot()`. The event bus and active Mastra sessions are process-local maps. A separate worker cannot access these objects. Multiple app processes would each have independent listener and session state.

## Orchestration

```mermaid
sequenceDiagram
  participant User
  participant UI
  participant Planner as Chief of Staff planner
  participant API
  participant Engine
  participant Agent as Assigned agent
  participant DB
  User->>UI: Enter goal
  UI->>API: Draft request
  API->>Planner: Goal, saved agents, capabilities
  Planner-->>API: Structured task graph
  API->>API: Zod validation, assignment and DAG checks
  API-->>UI: Preview (MOCK label when applicable)
  User->>UI: Approve and run
  UI->>API: Create plan
  API->>DB: Persist plan, tasks and events
  Engine->>DB: Claim ready tasks within concurrency cap
  Engine->>Agent: Execute task with dependency outputs
  Agent-->>Engine: Result or failure
  Engine->>DB: Persist status and event
  Engine->>Engine: Aggregate succeeded outputs
  Engine-->>UI: Publish tasks-changed event
```

Plan task fields include description, required capabilities, assigned agent, dependencies, approval flag and expected output. The planner retry is limited to one correction attempt after code validation fails. Mid-run replanning can change the instruction and keep, modify or cancel pending tasks; active and completed tasks are left intact. Plan drafts include a room proposal based on assigned agents. Task output aggregation uses persisted successful task outputs and reports exhausted failures rather than inventing missing results.

## Data and recovery

```mermaid
flowchart TB
  Plan --> TaskA[Task rows]
  Plan --> TaskB[Task rows]
  TaskA --> Events[Append-only task_events]
  TaskB --> Events
  TaskA -->|dependency output| TaskB
  Files[Markdown MEMORY.md per agent] --> Prompt[Prompt assembled fresh]
  Prompt --> Model[Configured model or MOCK model]
  Model --> AgentTurn[AgentController session in process memory]
```

Application SQLite migrations 3–13 add plans, tasks, task events, the `interrupted` status, task capability/output metadata, durable approvals and policy audit, atomic policy quota reservations, memory provenance events, labelled analysis runs, typed room collaboration history and its mode label, and scheduled workflow definitions and run history. The task event table records execution history. An app restart changes a persisted `running` task to `interrupted`; it does not replay work. Retry and Resume are explicit because a tool side effect might have happened before shutdown. Mastra active sessions do not survive a process restart.

Memory is Markdown in the local data directory: individual agent files, room files, project memory, user preferences, important decisions, and per-task history. Mastra resolves a dynamic system prompt for a turn, and that callback rereads each applicable file from disk. New entries contain a what/when/why provenance block; migration 9 stores an append-only event row for each programmatic write or edit. Hand-edited Markdown is not parsed into a rigid schema, so edits remain readable on the next turn. The Memory Manager can inspect and edit each file.

Skills are `skills/<slug>/SKILL.md` files, with custom skills under the local data directory. Prompts include only a short index; `load_skill` reads the full Markdown only when requested. Spreadsheet uploads go to the server-side CSV/XLSX analyzer, which computes summaries and grouped totals before storing a labelled analysis run and returning chart-ready values to the UI.

Room collaboration messages have a typed kind, source and optional recipient, room, depth, timestamp and LIVE/MOCK mode. The built-in collaboration tool goes through the same policy wrapper as other built-ins. Automatic room turns cap at eight agents and 48,000 accumulated response characters, detect repeated recipients, and cap handoffs at two. The cap is a character-budget proxy. Pausing aborts the conversation; a durable queue for restart recovery is not implemented.

The model router classifies a message as research, coding, analysis or general. Optional environment routes select a provider:model id for the first three categories. Mastra receives a dynamic model list and tries configured fallback models when a provider call fails. Nebius, OpenAI, Anthropic and Google use Mastra's installed router. OpenAI-compatible models use the SDK adapter configured by environment values. Each new chat message stores its model mode. Integration status is LIVE only when the policy audit contains a completed tool action for that connector.

## Tools and permissions

The runtime creates built-in, MCP and Composio tools for each agent and wraps their executors in the policy gate. The browser controller has a separate tool surface; its tools receive the same wrapper. Ask First uses durable approval rows, Controlled Access checks tool/domain/atomic quota limits, and Full Access runs through the gate and audit log. Local MCP tokens and headers are encrypted with an environment key. Controlled Access blocks browser tools because the current API cannot enforce the allowed domain after navigation.

## Integrations and model status

Nebius Token Factory, OpenAI, Anthropic and Google model ids use Mastra's provider router when their key is set. OpenAI-compatible endpoints use the AI SDK adapter. Without a selected provider credential or a configured fallback, the runtime uses its scripted mock model. Tavily, Browserbase, Composio and MCP clients are conditional; none had credentials in this workspace. See `docs/LIVE_VS_MOCK.md`. Route rules are environment-only and plan-level cost accounting is missing.

## Task execution flow

The task scheduler runs in-process and claims ready tasks up to the concurrency cap. It waits for dependencies to succeed, passes upstream output into the next task, applies retry/backoff and timeouts, and persists status transitions and events. Cancelling a plan aborts active work and cancels unfinished tasks. A restart does not replay a task.

The scheduled workflow service is another hot-reload-safe `globalThis` singleton in the same server. A five-field UTC cron expression is checked every 15 seconds. A due run advances its next occurrence and writes a history row before asking the Chief of Staff for a fresh plan; the resulting tasks enter the existing task engine and policy gate. Manual run, pause and resume use the same path. Startup marks a persisted run left in `running` as failed with a reason and does not replay it. SQLite write contention uses bounded retries. Definitions and history survive process restarts; the interval itself does not.

Plan exports are generated from persisted task outputs. Markdown and HTML are created in the browser; HTML escapes output text. The PPTX route uses PptxGenJS to create an editable summary slide and task result slides, including each task's stored LIVE/MOCK label.
