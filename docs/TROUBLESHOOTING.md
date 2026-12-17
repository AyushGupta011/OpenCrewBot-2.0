# Troubleshooting

## Problems encountered while building and checking this version

**Next.js dev stopped after printing a security advisory.** The starting Next.js 16.4.0 dev command stopped before serving the app. This checkout now uses 16.4.6 in the same minor release line. See the reason in `docs/DECISIONS.md`.

**Next.js Turbopack could not create junctions on Windows.** The dev log showed OS error 5 while creating links under `.next/dev/node_modules`. The `dev` package script now passes `--webpack`; run it from PowerShell with `pnpm.cmd dev`.

**The page showed unstyled text or stayed on `Loading…`.** The previous compiled CSS contained custom theme variables but none of the Tailwind utility rules used by the components. Tailwind's Turbopack loader was configured, but Webpack also needs the `@tailwindcss/postcss` plugin. The app now has that plugin in `postcss.config.mjs`. After installing dependencies, stop old Next.js processes for this project, remove only its generated `.next` cache, and restart `pnpm.cmd dev` or rebuild with `pnpm.cmd build`. I verified both the clean dev CSS and production build contain the flex/grid utilities.

**Gemini returned an invalid `includeRawContent` tool schema.** Mastra's Tavily search schema included the boolean literal `false` in a union, which Google's function declaration endpoint rejected. The app now uses a Google-compatible search input schema and leaves Tavily's default `false` implicit. Restart the dev server after pulling this change; an already running Next process can keep the old tool schema loaded. Regression test: `tests/google-tool-schema.test.mjs`.

**A new route loaded stale server code during development.** The schedule route saw a DB module without its newly added exports after several edits. Stopping and restarting the dev server loaded the full module graph. Use one server process and restart after module graph errors.

**SQLite reported `SQLITE_BUSY` while a scheduled run started.** The first scheduler smoke test exposed competing schedule and task writes. Run claiming and history insertion are now batched, and schedule writes retry transient busy errors. The smoke test passed after a clean server restart.

**PowerShell treated a bracketed route folder as a wildcard.** Use `Get-Content -LiteralPath 'src/app/api/rooms/[id]/route.ts'` when inspecting Next.js dynamic route files.

## Windows and pnpm

Use `pnpm.cmd` from PowerShell. The repository pins pnpm in `package.json`; if `pnpm` resolves to a blocked PowerShell script, the `.cmd` shim avoids that execution-policy issue. Run dependency commands from the repository root so pnpm reads the correct lockfile.

If a dev server is already using port 3000, stop the server you started before launching another one. Multiple development servers against the same local SQLite file can cause lock errors and split the process-local event bus and sessions.

Node may print experimental loader and type-stripping warnings when `pnpm test` runs. The test process exit code and TAP summary indicate pass/fail; the warnings are emitted by the current Node.js test command.

For `SQLITE_BUSY`, first check that only one OpenCrewBot process is using the data directory. Schedule writes retry short lock conflicts. Do not delete SQLite database or journal files while the app is running.

When lint reports four unused-variable warnings in `.github/modernize/.runtime/agent-hooks/guardModernizeDelegation.mjs`, they are pre-existing warnings. The current lint run has zero errors; do not edit generated hook code to hide them.
On this Windows 11 machine, pnpm's default isolated install failed with EPERM while creating dependency symlinks. Set `nodeLinker: hoisted` in the project's `pnpm-workspace.yaml`; pnpm ignores `nodeLinker` in `.npmrc`. The hoisted linker creates a flat dependency tree without the isolated install's dependency symlinks. Then rerun `pnpm.cmd install --frozen-lockfile` from the repository root.
