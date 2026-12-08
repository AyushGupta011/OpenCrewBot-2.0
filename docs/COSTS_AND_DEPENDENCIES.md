# Costs and dependencies

Dependency versions and licenses are listed in [`LICENSES.md`](LICENSES.md). ExcelJS 4.4.0 (MIT) was added for server-side XLSX parsing; CSV parsing uses local code. The test runner is Node.js `node:test` (MIT, included with the installed Node.js runtime).

Costs below are published service prices checked on 2026-12-08. Vendor prices and free limits can change. The workspace had no verified live service credentials, so actual billed usage was zero for the services in this table.

| Service | Current use | Published price or free allowance | Evidence |
| --- | --- | --- | --- |
| Nebius Token Factory | Only wired live model provider; currently MOCK because the key is absent | Serverless inference is usage-priced per model/token. The app's static model catalog contains example per-million-token prices, but they are not a live quote and may be stale. Dedicated endpoint pricing is separate. | [Token Factory models and pricing](https://nebius.com/token-factory/models), [inference service](https://nebius.com/services/studio-inference-service) |
| Tavily | Optional web-search integration; currently unavailable | Free plan lists 1,000 API credits/month; pay-as-you-go lists $0.008 per credit. Request costs depend on tool/credit use. | [Tavily pricing](https://www.tavily.com/pricing) |
| Browserbase | Optional cloud browser; currently unavailable | Free lists 1 browser hour and 3 agent runs. Developer lists $20/month, 100 browser hours, then $0.12/browser hour. | [Browserbase pricing](https://www.browserbase.com/pricing) |
| Composio | Optional app integration; currently unverified | Platform pricing lists a free tier with 100,000 tool calls/month, but only up to 20,000 calls through shared managed apps; paid plans and premium tools can add charges. | [Composio platform pricing](https://composio.dev/pricing) |
| MCP servers | User supplied, optional | Each server sets its own hosting, usage and licence costs. None was configured or verified here. | No service-specific rate is available until an MCP server is selected. |
| Jev / Typesafe | Optional room responder routing | No current price or free allowance was verified for the configured endpoint. Disabled without its key. | Check vendor terms before enabling. |
| SQLite / Markdown storage | Local app data and memory | No service charge; uses local disk and compute. Backup and disk capacity are the owner's responsibility. | Local implementation in `src/lib/server/db.ts` and `memory-files.ts`. |
| ExcelJS | Server-side XLSX reader for user supplied files | No service charge; MIT package. XLSX computation runs on local CPU and memory. | [ExcelJS package and MIT license](https://www.npmjs.com/package/exceljs) |
| OpenAI-compatible inference | Optional direct local or hosted model endpoint | No package or per-request fee for a local server; hosted endpoint pricing is set by its provider. `@ai-sdk/openai-compatible` 2.0.62 is Apache-2.0. | [AI SDK provider docs](https://ai-sdk.dev/providers/openai-compatible-providers) |

The current static model catalog's prices are part of `src/lib/server/models.ts`; its UI values are estimates for choosing a model, not an invoice or guarantee of current provider rates. The current code does not aggregate plan-level spend or cost for provider fallbacks. No cloud deployment or hosting cost is included because this app is configured as a local loopback service.
