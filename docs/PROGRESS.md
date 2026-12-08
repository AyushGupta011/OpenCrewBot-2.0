# Progress

Updated: 2026-12-09

## Phase 1 evidence audit

| Check | Done | Evidence |
| --- | --- | --- |
| Direct chat `Loading messages…` failure | Yes. Failed loads now render a retryable error and success clears it. | `tests/chat-loading.test.mjs`, `docs/evidence/phase-1-checks.txt` |
| Real kill/restart recovery with `interrupted` status and Retry/Resume | Yes. The delayed running task was interrupted by killing the server; restart showed the reason, event history and both controls, with no automatic replay. | `docs/evidence/phase-1-restart-recovery.txt` |
| Phase 1 engine and legacy migration tests | Yes. Dependency output handoff, parallel overlap/concurrency cap, retry/backoff, timeout, task and plan cancellation, restart recovery, explicit resume, and legacy migration preservation are covered. | `tests/task-engine.test.mjs`, `tests/migration.test.mjs`, `docs/evidence/phase-1-checks.txt` |

The workspace has no `NEBIUS_API_KEY` (presence check only). Three live planner runs on unseen business instructions cannot be performed here; mock planner coverage remains clearly labelled. Details and the action for the author are in `docs/NEEDS_FROM_AUTHOR.md`.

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

## In progress

- Phase 3 policy gate, durable approvals, audit log and credential encryption are implemented and verified. Evidence: `docs/evidence/phase-3-policy-gate.txt`.
- Step 0/Phase 1 checks have passed: `pnpm.cmd exec tsc --noEmit` exit 0, `pnpm.cmd lint` exit 0, and `pnpm.cmd test` exit 0 with 10 tests passed. Evidence: `docs/evidence/phase-1-checks.txt`.
- Phase 2 checks: `pnpm.cmd exec tsc --noEmit` exit 0; `pnpm.cmd lint` exit 0 with four existing warnings in `.github/modernize/.runtime/agent-hooks/guardModernizeDelegation.mjs`; `pnpm.cmd test` exit 0 with 19 passed and 0 failed. The new test suite also covers the complete all-keys-absent mock flow and both failure recovery paths. Evidence: `docs/evidence/phase-2-recovery-and-mock.txt` and `docs/evidence/phase-2-planner-smoke.txt`.
- Phase 4 checks passed: `pnpm.cmd exec tsc --noEmit` exit 0; `pnpm.cmd lint` exit 0 with the same four existing warnings; `pnpm.cmd test` exit 0 with 24 passed and 0 failed. The app's bootstrap, memory, skills and analysis routes returned 200. A supplied sample CSV produced a LIVE analysis with 3 rows, revenue sum 400 and two groups; the result was saved to history.

## Next

1. Run the clean-clone reproducibility rehearsal, then finish Phase 7 docs and commits.
2. The seven final business demonstrations and unrelated-business live evaluation require provider and integration credentials. No mock output will be reported as a final demonstration.

## Known issues

- Next.js 16.4.0 is not upgraded per instruction. See `docs/KNOWN_LIMITATIONS.md`.
- No live credentials were supplied. Model output is mock and no integration can be claimed LIVE.
- The scheduler and sessions require a single Next.js server process. Restart recovery marks work interrupted; resume is user initiated and can repeat a side effect.
- Planner and agent factory live model generation are not credential-verified; planner mock mode uses deterministic generic tasks and the factory uses a template-based agent draft. Synthesis is deterministic and does not make a second model call.
- Room protocol and provider routing are present, but room pause/restart recovery and exact token budgets are incomplete. Requested final demonstrations and the clean-clone rehearsal remain incomplete.
- Planner and agent factory live model output remain unverified because credentials are absent. Agent factory skill and memory settings still need integration with the Phase 4 managers.

## Decisions made

- Keep the engine in the current server process as a hot-reload-safe `globalThis` singleton because the bus and AgentController sessions are process-local.
- Keep task history in versioned application SQLite migrations and do not auto replay interrupted work.
- Use the Node.js built-in `node:test` runner; it adds no dependency.
- Keep Next.js at the installed version because the task explicitly prohibits upgrading it.

## Self-audit against requested minimums

| Minimum | Status | Evidence |
| --- | --- | --- |
| 8 configured agents | Met (8 seeded; ninth dynamic agent saved) | `docs/evidence/phase-2-planner-smoke.txt` |
| 4 rooms | Met (running app returned 4); UI and natural-language creation work immediately | `docs/evidence/phase-5-room-smoke.json` |
| Dynamic agent creation | Met (reviewed spec saved and immediately usable) | `docs/evidence/phase-2-planner-smoke.txt` |
| Parallel execution | Met for plan tasks | `tests/task-engine.test.mjs` |
| Individual and shared project memory | Met (agent, room and project Markdown plus provenance log) | `docs/evidence/phase-4-memory-skills-analysis.txt` |
| 8 skills | Met (eight built-in SKILL.md files and loader) | `docs/evidence/phase-4-memory-skills-analysis.txt` |
| 3 live integrations | Not met (all four checks returned MOCK; credentials absent) | `docs/evidence/phase-5-integration-check.json`, `docs/NEEDS_FROM_AUTHOR.md` |
| 3 permission levels | Met (Ask First, Controlled Access, Full Access) | `docs/evidence/phase-3-policy-gate.txt` |
| Scheduled workflows | Met for persistent cron, manual run, pause/resume, failure history and restart reconciliation | `docs/evidence/phase-6-scheduler-smoke.json`, `tests/scheduled-run.test.mjs`, `tests/migration.test.mjs` |
| Markdown and HTML deliverable export | Met | `tests/export.test.mjs` |
| Real presentation export | Met (editable PPTX generated by app; skill produced a five-slide artifact) | `docs/evidence/phase-7-pptx-inspection.json`; presentation artifact |
| Approval centre | Met for local single-user operation | `docs/evidence/phase-3-policy-gate.txt` |
| Execution history | Met for task engine event history | `tests/task-engine.test.mjs` |
| Failure recovery demonstrated | Met | `docs/evidence/phase-1-restart-recovery.txt` |
| 7 business demonstrations | Not met | `docs/KNOWN_LIMITATIONS.md` |
