# Needs from the author

No credential values were read or printed during this work. The presence-only check found `NEBIUS_API_KEY` absent on 2026-12-09, so live planner runs against three unseen instructions from different businesses could not be executed. Add the key to the local `.env` file and restart the app to run those checks. Until then, planner tests use an injected stub and the app uses its deterministic MOCK planner.

To verify a live model provider and real integrations, provide credentials through the existing local `.env` file or the relevant integration's supported secure connection flow. Required keys depend on the desired integrations; current app status is available in Settings and `/api/bootstrap`. Do not paste secrets into source files or documentation.

Live integration demonstrations, provider cost verification, and business research that depends on authenticated services remain blocked until credentials and any required account or repository identifiers are supplied. The code paths and mock-labelled fallbacks must remain distinct from a LIVE claim.
