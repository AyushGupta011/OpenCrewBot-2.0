# Needs from the author

No credential values were read or printed. On 2026-12-10, the local app reported Google, Tavily, Browserbase and Composio keys configured; Nebius, OpenAI, Anthropic and Jev keys were not configured. Google Gemini 2.5 Flash returned a LIVE direct-chat reply and three LIVE planner drafts were saved in `docs/evidence/phase-live-google-planner.json`. This verifies the Google model path only. The other configured integrations still require real end-to-end actions before they can be labelled LIVE. The seven final business demonstrations and unrelated-business evaluation remain outstanding.

For a local OpenAI-compatible endpoint, also provide `OPENCREWBOT_OPENAI_COMPAT_MODEL`; its API key is optional when the local server does not require one. Browserbase checks need `BROWSERBASE_PROJECT_ID`. For the repository demonstration, provide a GitHub repository identifier and a GitHub MCP server connection. Never paste credentials into documentation or the chat.

To verify a live model provider and real integrations, provide credentials through the existing local `.env` file or the relevant integration's supported secure connection flow. Required keys depend on the desired integrations; current app status is available in Settings and `/api/bootstrap`. Do not paste secrets into source files or documentation.

Live integration demonstrations, provider cost verification, and business research that depends on authenticated services remain blocked until each integration has been exercised with any required account or repository identifiers. The code paths and mock-labelled fallbacks must remain distinct from a LIVE claim.
