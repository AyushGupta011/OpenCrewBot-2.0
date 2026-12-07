# Dependency licenses

This inventory lists the dependencies declared directly in `package.json`. Versions and SPDX license identifiers were read from the installed package metadata on 2026-12-08. Transitive package licenses are carried in `pnpm-lock.yaml` package metadata and must also be reviewed when dependency changes affect the resolved tree.

| Package | Installed version | License | Scope |
| --- | ---: | --- | --- |
| `@composio/core` | 0.23.0 | ISC | runtime |
| `@composio/mastra` | 0.10.5 | ISC | runtime |
| `@libsql/client` | 0.18.0 | MIT | runtime |
| `@mastra/agent-browser` | 0.5.3 | Apache-2.0 | runtime |
| `@mastra/core` | 1.76.0 | Apache-2.0 | runtime |
| `@mastra/libsql` | 1.26.0 | Apache-2.0 | runtime |
| `@mastra/mcp` | 2.3.0 | Apache-2.0 | runtime |
| `@mastra/memory` | 1.37.0 | Apache-2.0 | runtime |
| `@mastra/quickjs` | 0.1.3 | Apache-2.0 | runtime |
| `@mastra/tavily` | 1.1.2 | Apache-2.0 | runtime |
| `@tailwindcss/turbopack` | 4.3.3 | MIT | development |
| `@tavily/core` | 0.7.14 | MIT | runtime |
| `@types/node` | 20.19.43 | MIT | development |
| `@types/react` | 19.3.0 | MIT | development |
| `@types/react-dom` | 19.3.0 | MIT | development |
| `clsx` | 2.1.1 | MIT | runtime |
| `eslint` | 9.39.5 | MIT | development |
| `eslint-config-next` | 16.4.0 | MIT | development |
| `lucide-react` | 1.55.0 | ISC | runtime |
| `next` | 16.4.0 | MIT | runtime |
| `react` | 19.3.0 | MIT | runtime |
| `react-dom` | 19.3.0 | MIT | runtime |
| `react-markdown` | 10.1.0 | MIT | runtime |
| `remark-gfm` | 4.0.1 | MIT | runtime |
| `tailwind-merge` | 3.7.0 | MIT | runtime |
| `tailwindcss` | 4.3.3 | MIT | development |
| `typescript` | 5.9.3 | Apache-2.0 | development |
| `zod` | 4.6.7 | MIT | runtime |

## Test runner

Phase 1 adds no test dependency. Tests use Node.js `node:test`, part of Node.js v22.14.0, distributed under the MIT license. The test command is recorded in `package.json` as `node --experimental-strip-types --test`.

## Dependency changes

No new third-party dependency was successfully added for Phase 1. Any later dependency must be checked against its package license and added to this inventory before it is used.
