# Architecture

This describes the current implementation after Phase 2 foundation work. Unfinished pieces are called out explicitly.

## Components

```mermaid
flowchart LR
  UI[Next.js client shell] --> API[App Router API routes]
  API --> SVC[Server services]
  SVC --> DB[(SQLite app database)]
  SVC --> RT[Mastra AgentController runtime]
  RT --> MASTRA[(Mastra LibSQL storage)]
  RT --> TOOLS[Built-in and connector tools]
  RT --> MEM[Markdown agent memory]
  SVC --> ENG[Task engine singleton]
  ENG --> DB
  ENG --> RT
  ENG --> BUS[Process-local event bus]
  BUS --> SSE[SSE endpoint]
  SSE --> UI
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

Plan task fields include description, required capabilities, assigned agent, dependencies, approval flag and expected output. The planner retry is limited to one correction attempt after code validation fails. Mid-run plan modification is not yet implemented. Task output aggregation uses persisted successful task outputs and does not invent missing results.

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

Application SQLite migrations 3–5 add plans, tasks, task events, the `interrupted` status, and task capability/output metadata. The task event table records execution history. An app restart changes a persisted `running` task to `interrupted`; it does not replay work. Retry and Resume are explicit because a tool side effect might have happened before shutdown. Mastra active sessions and pending chat approvals do not survive a process restart.

The current Markdown memory is per-agent. It is read from disk when the system prompt is built. Shared room, project, user preference, decision and historical task scopes with provenance are not implemented.

## Tools and permissions

The existing runtime creates built-in tools and MCP/Composio connector tools for each agent. Mastra session categories currently allow read/edit/other and ask before MCP or execute actions unless the agent has Full access. This is not the required single application policy gate. Some paths, including memory writes, do not pass through one central policy service. There is no Controlled Access tier, durable approval center, credential encryption, append-only security audit log, or test proving that a rejected external side effect never ran.

## Integrations and model status

Nebius Token Factory is the only model provider wired into live agent calls. Without `NEBIUS_API_KEY`, the app uses its scripted mock model. Tavily, Browserbase, Composio and MCP clients are conditional code paths; no live connection was verified in this workspace. See `docs/LIVE_VS_MOCK.md`. There is no local OpenAI-compatible endpoint, task routing, fallback provider, or plan-level cost accounting.

## Task execution flow

The existing task scheduler runs in-process and claims ready tasks up to the concurrency cap. It waits for dependencies to succeed, passes upstream output into the next task, applies retry/backoff and timeouts, and persists status transitions and events. Cancelling a plan aborts active work and cancels unfinished tasks. A restart does not replay a task. The same engine is not yet connected to a persistent cron scheduler or typed room collaboration protocol.
