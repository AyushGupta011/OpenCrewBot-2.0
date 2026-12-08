# Live and mock status

Checked in the local workspace on 2026-12-09. A configured client is not evidence of a live integration. LIVE requires an end-to-end run with real credentials and recorded evidence.

| Component | Status | What was verified |
| --- | --- | --- |
| Nebius Token Factory model calls | MOCK | `/api/bootstrap` reports `mock: true`; no `NEBIUS_API_KEY` was present according to the boolean status. The planner's local fallback is labelled in the draft preview. |
| Tavily web search | MOCK / unavailable | The key-presence flag was false; no real search request was run. |
| Browserbase | MOCK / unavailable | The key-presence flag was false; no live browser session was created. |
| Composio | MOCK / unverified | No credentialed app connection or tool action was verified. |
| User-configured MCP servers | MOCK / unverified | No server was configured and tested in this run. |
| Jev room routing | MOCK / unavailable | The key-presence flag was false; Auto room routing uses its existing fallback. |
| SQLite app database and Markdown memory | LOCAL | The app used local files and the versioned schema migration test preserved an existing record. This is not an external integration. |
| Scheduled workflows | MOCK | The scheduler and task engine were exercised locally with the deterministic planner/executor path; the test schedule generated mock plans. This does not verify a live model provider. |
| Markdown/HTML/PPTX exports | LOCAL | The output generators ran locally. The captured example PPTX contains MOCK task text and is not a live business demonstration. |

Chat replies, task agent outputs, planner drafts and agent factory drafts in the current workspace are mock unless their UI explicitly reports a successful live path. The test evidence and restart check used the mock model and made no real external integration calls. No integration is marked LIVE.
