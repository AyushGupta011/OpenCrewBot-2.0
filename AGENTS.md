<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.


<!-- END:nextjs-agent-rules -->
# OpenCrewBot-2.0 CONTEXT

This repository is a fork of OpenCrewBot (MIT, Studio1-OSS). It is being extended into an autonomous AI workforce for a take-home assignment. The original MIT licence and attribution must stay intact. Extend the existing architecture (Next.js, TypeScript, Mastra AgentController, SQLite, Markdown memory). Do not rebuild from scratch and do not rebrand.

## Non-negotiable rules
1. Generality. Nothing in the code may be specific to one business. MeetUniversity is only demo data. The planner, agent factory, skills and routing must work for any business problem given at evaluation time.
2. No hard-coded demonstrations. Every demo output must come from real execution of the planner, agents and tools. Canned results are disqualifying.
3. No fabricated integrations. Each integration is labelled LIVE (verified end to end with real credentials) or MOCK in the UI, the docs and the code. Mock mode is a fallback and must say so wherever it produces output.
4. Permissions are enforced in code, never by prompt. Every tool execution, built-in, MCP and Composio, passes through one central policy gate. A rejected action must never execute.
5. Memory is read fresh from disk on every turn or task. No caching that would hide a user's edit.
6. Secrets never go in source code or logs. Stored credentials are encrypted at rest with a key from the environment, and redacted in logs and UI.
7. Do not add dependencies without checking their licence, and record each one in docs/LICENSES.md.
8. Never report something as working unless you ran it. Report failures honestly.

## Working style
- Work in phases. At the end of each phase, stop, run the tests and the app, report what works, what is broken and what you skipped, and wait for approval before the next phase.
- Make one commit per logical change with a clear message. Do not squash a phase into one commit.
- Before editing a file you have not read, read it.
- Run `pnpm exec tsc --noEmit` and `pnpm lint` before reporting a phase done.
- Add tests for the execution engine, the policy gate and memory persistence. Keep test output as evidence under docs/evidence/.

## Documentation rules
Write docs the way the developer who built this would write them for another developer. Plain sentences, short paragraphs, first person is fine. Only list commands you actually ran. Explain decisions with the real reason. Include real numbers and real limitations. Mark unfinished things as unfinished.
Do not use emojis, badge walls, taglines or marketing phrasing. Avoid words like seamless, robust, leverage, cutting-edge, powerful, comprehensive, streamline, empower, delve, elevate. Do not use bullets for everything. Do not describe features that do not exist.
Leave `TODO(author): ...` placeholders for things only the human can supply (video link, live URL, name). Never invent them.