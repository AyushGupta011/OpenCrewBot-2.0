# Needs from the author

No credential values were read or printed during this work. The presence-only check found `NEBIUS_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, `COMPOSIO_API_KEY`, `TAVILY_API_KEY`, `BROWSERBASE_API_KEY`, `TYPESAFE_API_KEY`, and `OPENCREWBOT_OPENAI_COMPAT_BASE_URL` absent on 2026-12-09. Live planner runs against three unseen instructions and live integration demonstrations could not be executed. Add the required keys or supported secure connections to the local `.env` file and restart the app. Until then, model and integration paths remain labelled MOCK.

For a local OpenAI-compatible endpoint, also provide `OPENCREWBOT_OPENAI_COMPAT_MODEL`; its API key is optional when the local server does not require one. Browserbase checks need `BROWSERBASE_PROJECT_ID`. For the repository demonstration, provide a GitHub repository identifier and a GitHub MCP server connection. Never paste credentials into documentation or the chat.

To verify a live model provider and real integrations, provide credentials through the existing local `.env` file or the relevant integration's supported secure connection flow. Required keys depend on the desired integrations; current app status is available in Settings and `/api/bootstrap`. Do not paste secrets into source files or documentation.

Live integration demonstrations, provider cost verification, and business research that depends on authenticated services remain blocked until credentials and any required account or repository identifiers are supplied. The code paths and mock-labelled fallbacks must remain distinct from a LIVE claim.
