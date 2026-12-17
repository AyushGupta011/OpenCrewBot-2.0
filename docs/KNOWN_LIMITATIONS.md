# Known limitations

## Next.js security status

This checkout uses Next.js 16.4.6. The app sets `cacheComponents: true`; a source scan found no `use cache` function or Server Action. It binds to `127.0.0.1` for local use. Loopback binding does not block local processes or all browser-origin requests. See `docs/DECISIONS.md` for the security update and version choice.

## Execution engine

The engine and scheduler use the existing same-process event bus and AgentController sessions. They are single-process services, not horizontally scalable workers. After a process restart, a task found in `running` becomes `interrupted`. It is not automatically replayed because an external side effect may have occurred before its result was persisted. Retry and Resume are explicit user actions; they can repeat a side effect.

The restart path was exercised with a development-only `OPENCREWBOT_TASK_TEST_DELAY_MS` delay, capped at 60 seconds and inactive outside development. It exists to make the process-kill recovery check reproducible; it is not a production scheduling feature.

## Later requested phases

The Chief of Staff planner's Google live path is verified against three unseen business instructions. Agent-factory live drafting and policy-gated Tavily search are also verified. The factory does not yet connect generated skill and memory settings to the Phase 4 managers. Four rooms and typed collaboration are present, but room work interrupted by process restart is not resumed from a durable queue. Two additional verified live integrations, seven business demonstrations, and unrelated-business evaluation remain incomplete or unevidenced. `docs/PROGRESS.md` marks each minimum as met or not met. Configured integrations remain unverified until actual end-to-end actions succeed.

Scheduled workflows persist definitions and run history, but missed occurrences are not replayed after restart. A run due while the process is down is picked up on startup only if its next-run time remains due; after claiming a run, the next time advances before execution, so a crash during execution leaves an interrupted run record without automatic replay. This avoids duplicating side effects.

The memory manager assumes one local project and one local user. Task-scope files are created for completed tasks and are available to inspect, but no retention or pruning policy is implemented. The spreadsheet analyzer accepts CSV and XLSX up to 5 MB and 50,000 rows; it uses the first worksheet in an XLSX workbook and does not evaluate formulas beyond cached cell results.

Task routes and provider fallbacks are configured in `.env`; there is no user-editable route-rules screen. Chat usage may be recorded per message, but aggregate provider cost per agent, task and plan is not implemented. Room limits count characters as a token-budget proxy and are not durable plan-wide budgets.

Controlled Access denies all Browserbase browser tools. The current browser API can navigate to one allowed domain and then click arbitrary links without exposing the destination to each tool call, so domain restrictions cannot safely cover the whole browser session. Ask First and Full Access browser calls are wrapped by the policy gate. No multi-user identity system exists; audit rows can identify the local user, but not distinguish multiple people.
