# Progress

Updated: 2026-12-17

## Phase 1 evidence audit

| Check | Done | Evidence |
| --- | --- | --- |
| Direct chat `Loading messages…` failure | Yes. Failed loads now render a retryable error and success clears it. | `tests/chat-loading.test.mjs`, `docs/evidence/phase-1-checks.txt` |
| Real kill/restart recovery with `interrupted` status and Retry/Resume | Yes. The delayed running task was interrupted by killing the server; restart showed the reason, event history and both controls, with no automatic replay. | `docs/evidence/phase-1-restart-recovery.txt` |
| Phase 1 engine and legacy migration tests | Yes. Dependency output handoff, parallel overlap/concurrency cap, retry/backoff, timeout, task and plan cancellation, restart recovery, explicit resume, and legacy migration preservation are covered. | `tests/task-engine.test.mjs`, `tests/migration.test.mjs`, `docs/evidence/phase-1-checks.txt` |

The workspace has no `NEBIUS_API_KEY`; Google is configured and verified with live chat and planner requests. Three live planner drafts for unseen instructions from different businesses are saved in `docs/evidence/phase-live-google-planner.json`.

## Done

- Step 0: diagnosed the Scout transcript loading failure. The messages endpoint returned successfully in the running app, while client fetch failures were only toasted and did not transition the transcript out of `undefined`. The UI now presents a recoverable error with Retry. Regression test: `tests/chat-loading.test.mjs`.
- Phase 1 follow-ups: added schema migration 4 for the `interrupted` task status without dropping existing task or event rows; restart recovery no longer replays running tasks; explicit Retry and Resume actions are present.
- Verified actual process-kill recovery while a deliberately delayed task was running. The restarted dashboard showed `interrupted`, restart details, event history, Retry and Resume. Evidence: `docs/evidence/phase-1-restart-recovery.txt`.
- Installed Mastra versions, workflow persistence/parallel/suspend/resume capabilities, model fallback/selection, and the reason for the application-owned runner are recorded in `docs/DECISIONS.md`.
- Direct dependency licenses and the built-in test runner license are recorded in `docs/LICENSES.md`. Phase 4 added ExcelJS 4.4.0 (MIT) for XLSX parsing; its license is recorded.
- `docs/FEATURE_AUDIT.md` now has a separate Architectural limitations section documenting the process-local event bus/sessions and same-process execution requirement.
- Phase 2 foundation: added a Zod plan schema, capability and dependency validation, one correction attempt, mock-labelled planner drafts, a reviewed agent factory flow, capability-aware persisted agent records, and deterministic aggregation of succeeded task outputs.
- Added five general-purpose seed roles to the persisted registry and verified the workspace has eight seeded agents. Saved a ninth agent, Evidence Reviewer, through the UI and confirmed it opened in a direct chat without a restart.
- Added migration 5 for task capability and expected-output fields. The legacy migration test now verifies the new columns while preserving prior data.
- Added architecture, live/mock, and cost/dependency documentation. The mock planner and agent drafts were smoke-tested through the running app; no credentials were used.
- Completed Phase 2 re-planning: the running plan UI accepts a new instruction and per-pending-task keep, modify or cancel choices. Running and completed tasks cannot be changed by this endpoint. A local mock-mode API smoke check confirmed task changes and event-history entries.
- Completed remaining Phase 2 recovery paths: after retries are exhausted, the Chief of Staff recovery callback selects another registered agent with the required capabilities and reassigns the task, or keeps a failed task as a labelled partial result so downstream work can proceed. Synthesis reports failed task reasons alongside successful outputs.
- Replaced the one-task mock draft with a deterministic multi-task mock plan. With every provider/integration key absent, a test runs planning, parallel work, an approval hold, a real temporary Markdown memory write, and a consolidated `[MOCK]` result.
- Phase 2 recovery and no-key mock evidence: `docs/evidence/phase-2-recovery-and-mock.txt`. The tests for agent reassignment and partial continuation inject the recovery planner stub; neither relies on a live model.
- Phase 3 central policy gate, durable approval centre, audit actor records, credential encryption and atomic Controlled Access quota reservations are complete and pushed in commit `eeb63ff`.
- Phase 4 memory scopes use Markdown for agent, room, project, preferences, decisions and task history. Prompts reread applicable files from disk. New entries include what/when/why and append-only SQLite provenance; the Memory Manager edits each scope.
- Phase 4 ships eight general-purpose skills; prompts include only the skill index and agents load instructions on demand. Custom skills can be added through the Skills and Tools panel without restart.
- CSV and XLSX analysis computes numeric statistics and group totals on the server, stores results with a LIVE/MOCK label, and renders a bar chart. ExcelJS 4.4.0 MIT was added and recorded in `docs/LICENSES.md`.
- Phase 4 evidence: `docs/evidence/phase-4-memory-skills-analysis.txt`.
- Phase 5 adds capability-matched room proposals from plans or natural-language instructions, parallel/sequential initial responders, a typed policy-gated collaboration log, pause/resume for new room messages, and stored LIVE/MOCK output labels. Migrations 11 and 12 add typed collaboration history and execution mode without replacing the existing database.
- Phase 5 model routing supports five providers and optional compatible endpoints, task-class routes, fallback chains and per-message mode labels. The integration verification script ran, but Nebius, Tavily, Browserbase and Composio were all MOCK because credentials or endpoint configuration were absent. Evidence: `docs/evidence/phase-5-integration-check.json`.
- Phase 5 local app smoke passed: the natural-language proposal selected six agents, the app created the room immediately, pause/resume endpoints worked, and the temporary room was deleted. The running bootstrap returned four rooms and nine agents. Evidence: `docs/evidence/phase-5-room-smoke.json`.
- Phase 5 validation after the room naming regression test: `pnpm.cmd exec tsc --noEmit` exit 0; `pnpm.cmd lint` exit 0 with four existing warnings; `pnpm.cmd test` exit 0 with 28 passed and 0 failed. The 26-test full output is in `docs/evidence/phase-5-checks.txt`; the two added room proposal tests passed in the follow-up run.
- Phase 6 adds migration 13 for scheduled workflow definitions and run history, five-field UTC cron parsing, pause/resume, success/failure recording, and an idempotent same-process scheduler. One recurring mock schedule ran four times, created four plans, and persisted four successful history rows before the temporary schedule was paused and deleted. Evidence: `docs/evidence/phase-6-scheduler-smoke.json`.
- Manual run, pause, resume and delete are available in the Scheduled Workflows panel. Startup marks any persisted in-flight scheduled runs failed with a no-replay reason.
- Phase 6 validation: `pnpm.cmd exec tsc --noEmit` exit 0; `pnpm.cmd lint` exit 0 with four existing warnings; `pnpm.cmd test` exit 0 with 35 passed and 0 failed. Evidence: `docs/evidence/phase-6-checks.txt`.
- Plan exports are available as Markdown, HTML and PPTX. PptxGenJS 4.0.1 (MIT) creates editable slides with task LIVE/MOCK labels. A scheduled mock task was exported through the running app and the resulting PPTX package was inspected: valid presentation ZIP, three slides. Evidence: `docs/evidence/phase-7-export-smoke.json`, `docs/evidence/phase-7-pptx-inspection.json`, and `docs/evidence/phase-7-real-export.pptx`.
- The presentation-creation skill produced a five-slide presentation artifact and each slide was rendered and visually reviewed. The Spaces artifact is a verified live presentation; it is not a checked-in PPTX file.
- The clean-clone install, `next typegen`, typecheck, lint and 35-test suite passed in a fresh folder with `.env.example` copied to `.env`. The default pnpm linker first failed on a Windows dependency symlink with `EPERM`; the tested `nodeLinker: hoisted` setting belongs in `pnpm-workspace.yaml`. A separate fresh checkout ran the required no-key MOCK acceptance flow: schema version 13, eight agents, four rooms, a two-task plan, one approval and a consolidated MOCK result. This was not a live demonstration. Evidence: `docs/evidence/phase-7-clean-clone.txt`.
- Google Gemini 2.5 Flash initially rejected Tavily's `includeRawContent` union because its schema included the boolean literal `false`. The search tool now omits that unsupported literal and restricts `includeAnswer` to boolean. After restarting a stale server process, a new direct-chat turn completed with `mode: LIVE`; three unseen planner prompts for veterinary, retail and construction businesses each returned `LIVE` plans. Evidence: `docs/evidence/phase-live-google-chat.json`, `docs/evidence/phase-live-google-planner.json`; regression coverage: `tests/google-tool-schema.test.mjs` and `tests/model-routing.test.mjs`.
- Ran the agent factory through the production API with Google Gemini. It returned a LIVE spec; fixed model selection so a generated agent now chooses a configured provider instead of an unconfigured MiniMax default. Evidence: `docs/evidence/phase-live-agent-factory.json`; model selection regression coverage is in `tests/model-routing.test.mjs`.
- Ran Scout's read-only `web_search` through the app and central policy gate. Tavily returned a result and the stored chat turn was labelled LIVE. Evidence: `docs/evidence/phase-live-tavily-gated.json`.
- The app status now considers all supported model providers when deciding whether the workspace is in MOCK mode. TypeScript passed, lint passed with four existing warnings, and all 37 tests passed after the fix. Evidence: `docs/evidence/phase-google-fix-checks.txt` and `docs/evidence/phase-google-fix-tests.txt`.
- Fixed the unstyled page by adding `@tailwindcss/postcss` 4.3.3 and a root PostCSS config. Cleared this project's generated `.next` cache after confirming its exact path, then verified the development stylesheet and production build both include Tailwind flex/grid utilities. The production page, stylesheet and `/api/bootstrap` all returned HTTP 200.
- The production build now uses Webpack because Turbopack repeatedly collided with existing Windows junctions in `.next`. `next build --webpack` passed after clearing the project cache. `tsc --noEmit` passed, lint passed with four pre-existing unused-variable warnings, and the full suite passed with 37 tests. Evidence: `docs/evidence/phase-google-fix-checks.txt` and `docs/evidence/phase-google-fix-tests.txt`.
- Next.js 16.4.0 stopped the first `dev` start with its security advisory. The installed version is now 16.4.6. Turbopack also failed to create a Windows junction, so the `dev` script uses Next's Webpack bundler. The app bootstrapped and the live Gemini request succeeded after restarting the stale server process.
- The project `pnpm-workspace.yaml` selects pnpm's hoisted linker because the default isolated linker could not create dependency symlinks on this Windows setup. `docs/TROUBLESHOOTING.md` records the observed error and fix.

## Remaining gaps

- The seven final business demonstrations and unrelated-business live evaluation remain unverified. The three live planner drafts are planner checks, not completed business demonstrations. No mock output is presented as a final demonstration. See `docs/NEEDS_FROM_AUTHOR.md`.
- Google Gemini chat and planner execution are verified LIVE. A direct Tavily API check returned one result, but a policy-gated in-app Tavily action is still needed for the integration acceptance. Browserbase could not be checked because `BROWSERBASE_PROJECT_ID` is missing. The configured Composio key returned HTTP 401, so it must be replaced before an app action can be verified. Latest evidence: `docs/evidence/phase-5-integration-check.json`.

## Known issues

- Google Gemini direct chat, planner drafts and agent-factory drafting are verified LIVE. Tavily search is verified through the app's policy gate. Browserbase and Composio still need valid setup and gated app actions.
- The scheduler and sessions require a single Next.js server process. Restart recovery marks work interrupted; resume is user initiated and can repeat a side effect.
- The planner's Google live path is verified with three business prompts; synthesis remains deterministic and does not make a second model call. The agent factory's live draft path works; it still does not connect generated skill and memory settings to the Phase 4 managers. Its no-key fallback is a template-based draft.
- Room protocol and provider routing are present, but room pause/restart recovery and exact token budgets are incomplete.
- Agent factory skill and memory settings still need integration with the Phase 4 managers.

## Decisions made

- Keep the engine in the current server process as a hot-reload-safe `globalThis` singleton because the bus and AgentController sessions are process-local.
- Keep task history in versioned application SQLite migrations and do not auto replay interrupted work.
- Use the Node.js built-in `node:test` runner; it adds no dependency.
- Use Next.js 16.4.6 after the original 16.4.0 dev server stopped before serving; the patch upgrade is recorded in `docs/DECISIONS.md`.

## Self-audit against assignment minimums

| Minimum | Status | Evidence or limit |
| --- | --- | --- |
| 8 configured agents | Met (8 seeded; ninth dynamic agent saved) | `docs/evidence/phase-2-planner-smoke.txt` |
| 4 rooms | Met; UI and natural-language creation work immediately | `docs/evidence/phase-5-room-smoke.json`, `docs/evidence/phase-7-clean-clone.txt` |
| Dynamic agent creation | Met (reviewed spec saved and immediately usable) | `docs/evidence/phase-2-planner-smoke.txt` |
| Parallel execution | Met for plan tasks | `tests/task-engine.test.mjs` |
| Individual and shared project memory | Met (agent, room and project Markdown plus provenance log) | `docs/evidence/phase-4-memory-skills-analysis.txt` |
| 8 skills | Met (eight built-in SKILL.md files and loader) | `docs/evidence/phase-4-memory-skills-analysis.txt` |
| 3 live integrations | Not met; Tavily is verified through the gate, Browserbase lacks a project ID, and Composio key returns HTTP 401 | `docs/evidence/phase-5-integration-check.json`, `docs/evidence/phase-live-tavily-gated.json`, `docs/NEEDS_FROM_AUTHOR.md` |
| 3 permission levels | Met (Ask First, Controlled Access, Full Access) | `docs/evidence/phase-3-policy-gate.txt` |
| Scheduled workflows | Met for persistent cron, manual run, pause/resume, failure history and restart reconciliation | `docs/evidence/phase-6-scheduler-smoke.json`, `tests/scheduled-run.test.mjs`, `tests/migration.test.mjs` |
| Markdown and HTML deliverable export | Met | `tests/export.test.mjs` |
| Real presentation export | Met; app produced an editable PPTX and the presentation skill produced a reviewed five-slide artifact | `docs/evidence/phase-7-pptx-inspection.json`, `docs/evidence/phase-7-real-export.pptx` |
| Approval centre | Met for local single-user operation | `docs/evidence/phase-3-policy-gate.txt` |
| Execution history | Met for task engine event history | `tests/task-engine.test.mjs` |
| Direct chat loading bug and retry | Met | `tests/chat-loading.test.mjs`, `docs/evidence/phase-1-checks.txt` |
| Kill-and-restart recovery with `interrupted`, Retry and Resume | Met; process was killed and recovery observed after restart | `docs/evidence/phase-1-restart-recovery.txt` |
| Chat streaming, tool calls and queueing | Existing behavior; not re-run in the clean-clone rehearsal | README's original verification notes; not counted as a new Phase 7 test |
| Room creation from UI and natural language | Met; created rooms are usable without restart | `docs/evidence/phase-5-room-smoke.json` |
| Memory reads, writes and persistence | Met for scoped Markdown memory and provenance | `docs/evidence/phase-4-memory-skills-analysis.txt`, `tests/memory.test.mjs` |
| Mock mode with no API keys | Met; full mock flow test and clean-clone API run | `tests/mock-flow.test.mjs`, `docs/evidence/phase-7-clean-clone.txt` |
| Google model execution | Met for direct chat, three planner drafts and agent-factory draft | `docs/evidence/phase-live-google-chat.json`, `docs/evidence/phase-live-google-planner.json`, `docs/evidence/phase-live-agent-factory.json` |
| Live integrations | Not met: Tavily endpoint is reachable, but its gated app action is unverified; Browserbase project ID is missing; Composio credential returns HTTP 401 | `docs/evidence/phase-5-integration-check.json`, `docs/NEEDS_FROM_AUTHOR.md` |
| Seven real business demonstrations | Not met; no mock result is counted as a demonstration | `docs/KNOWN_LIMITATIONS.md`, `docs/NEEDS_FROM_AUTHOR.md` |
| Three live planner runs on unseen business instructions | Met with Google Gemini 2.5 Flash; three distinct business domains returned LIVE plans | `docs/evidence/phase-live-google-planner.json` |
| Clean-clone install, migration, checks and no-key acceptance flow | Met with `nodeLinker: hoisted` in `pnpm-workspace.yaml`; live demos remain unverified | `docs/evidence/phase-7-clean-clone.txt` |
