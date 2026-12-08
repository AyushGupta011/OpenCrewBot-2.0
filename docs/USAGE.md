# Using OpenCrewBot

OpenCrewBot is a local app for one owner. Keep it bound to the local machine and use the mock path first if you have not configured model or integration credentials. Mock-generated text is labelled MOCK in the transcript and in stored task results.

## Start and configure

Install Node.js 22 and pnpm, copy `.env.example` to `.env`, then run `pnpm install` and `pnpm dev`. Open `http://localhost:3000`. The project was checked with Node.js 22.14.0, pnpm 11.21.0 and Next.js 16.4.0 on Windows 11; see README's Tested environment section.

With no model keys, the deterministic planner and mock agent provide a local test flow. To use a hosted model, set its key in `.env` and select that model in an agent's Details. A configured key alone does not make a tool integration LIVE. The Connections panel reports LIVE only after a successful policy-gated tool call.

## Run work

Use a direct chat for a single agent. Create a room from the Rooms UI or describe the room's purpose in the proposal form; the proposal selects agents by their saved capabilities and can be adjusted before saving. A room can be paused to stop current room work and resumed for new messages.

Open Tasks to ask the Chief of Staff for a plan, inspect its assigned agents and dependencies, then run it. Tasks can run in parallel when dependencies allow. Ask First work waits for approval. Failed tasks show their error; exhausted work can be reassigned or kept as a labelled partial result. The plan view offers Markdown, HTML and PowerPoint exports with stored LIVE/MOCK labels.

Use Scheduled workflows to save an instruction and a five-field UTC cron expression. The service drafts a fresh plan at each occurrence. The panel shows its next run, pause state and persisted success/failure history. It runs inside the same local server process as the event bus and agent sessions, so keep one app process running.

Use Memory to edit project or agent notes. They are Markdown files and are reread from disk on each task or turn. Use Skills and tools to add task instructions, Connections to configure integrations or MCP servers, and Spreadsheet analysis to compute statistics from CSV/XLSX files.

## Permissions and data

Ask First requests approval before gated actions. Controlled Access uses allowlists and an atomic daily action limit. Full Access permits configured actions through the same audit gate. A denied action is not executed. Review the action preview before approval.

SQLite records plans, task events, approvals, audit events, schedule definitions and schedule run history. Agent and scoped memory is stored under `data/`. Back up the whole `data/` folder while the app is stopped. Do not share `.env`; it contains credentials.

## Limits

This release is for local, single-owner use. It does not provide accounts, multi-user authorization, durable active agent sessions, or a cross-process queue. Restarted running tasks become interrupted and require an explicit retry or resume. Room work in progress is not restored after restart. See `TROUBLESHOOTING.md` and `KNOWN_LIMITATIONS.md`.
