# Progress

Updated: 2026-12-08

## Done

- Step 0: diagnosed the Scout transcript loading failure. The messages endpoint returned successfully in the running app, while client fetch failures were only toasted and did not transition the transcript out of `undefined`. The UI now presents a recoverable error with Retry. Regression test: `tests/chat-loading.test.mjs`.
- Phase 1 follow-ups: added schema migration 4 for the `interrupted` task status without dropping existing task or event rows; restart recovery no longer replays running tasks; explicit Retry and Resume actions are present.
- Verified actual process-kill recovery while a deliberately delayed task was running. The restarted dashboard showed `interrupted`, restart details, event history, Retry and Resume. Evidence: `docs/evidence/phase-1-restart-recovery.txt`.
- Installed Mastra versions, workflow persistence/parallel/suspend/resume capabilities, model fallback/selection, and the reason for the application-owned runner are recorded in `docs/DECISIONS.md`.
- Direct dependency licenses and the built-in test runner license are recorded in `docs/LICENSES.md`. No new third-party package was added.
- `docs/FEATURE_AUDIT.md` now has a separate Architectural limitations section documenting the process-local event bus/sessions and same-process execution requirement.

## In progress

- Phase 2 and later remain outstanding. The feature audit and known-limitations document identify the current boundaries.
- Step 0/Phase 1 checks have passed: `pnpm.cmd exec tsc --noEmit` exit 0, `pnpm.cmd lint` exit 0, and `pnpm.cmd test` exit 0 with 10 tests passed. Evidence: `docs/evidence/phase-1-checks.txt`.
- Step 0/Phase 1 commit and requested push are pending. Phase 2 and later are not started.

## Next

1. Commit the Step 0/Phase 1 follow-ups.
2. Continue the planner and agent factory work in Phase 2.
3. Repeat the required checks, evidence capture, progress update and commits at phase boundaries.
4. Push to the configured origin if authentication/network access succeeds.

## Known issues

- Next.js 16.4.0 is not upgraded per instruction. See `docs/KNOWN_LIMITATIONS.md`.
- No live credentials were supplied. Model output is mock and no integration can be claimed LIVE.
- The scheduler and sessions require a single Next.js server process. Restart recovery marks work interrupted; resume is user initiated and can repeat a side effect.
- Planner, agent factory, central policy gate, scoped memory, skills, spreadsheet analysis, room protocol, live integrations, provider routing, persistent scheduler, and requested demonstrations are not implemented/evidenced.

## Decisions made

- Keep the engine in the current server process as a hot-reload-safe `globalThis` singleton because the bus and AgentController sessions are process-local.
- Keep task history in versioned application SQLite migrations and do not auto replay interrupted work.
- Use the Node.js built-in `node:test` runner; it adds no dependency.
- Keep Next.js at the installed version because the task explicitly prohibits upgrading it.

## Self-audit against requested minimums

| Minimum | Status | Evidence |
| --- | --- | --- |
| 8 configured agents | Not met (3 seeded bots) | `docs/FEATURE_AUDIT.md` |
| 4 rooms | Not met (1 existing room) | `docs/FEATURE_AUDIT.md` |
| Dynamic agent creation | Not met | `docs/FEATURE_AUDIT.md` |
| Parallel execution | Met for plan tasks | `tests/task-engine.test.mjs` |
| Individual and shared project memory | Not met (individual bot Markdown only) | `docs/ARCHITECTURE_BASELINE.md` |
| 8 skills | Not met | `docs/FEATURE_AUDIT.md` |
| 3 live integrations | Not met (none credential-verified) | `docs/NEEDS_FROM_AUTHOR.md` |
| 3 permission levels | Not met (2 bot modes; not a central gate) | `docs/ARCHITECTURE_BASELINE.md` |
| Scheduled workflows | Not met | `docs/FEATURE_AUDIT.md` |
| Approval centre | Not met | `docs/FEATURE_AUDIT.md` |
| Execution history | Met for task engine event history | `tests/task-engine.test.mjs` |
| Failure recovery demonstrated | Met | `docs/evidence/phase-1-restart-recovery.txt` |
| 7 business demonstrations | Not met | `docs/KNOWN_LIMITATIONS.md` |
