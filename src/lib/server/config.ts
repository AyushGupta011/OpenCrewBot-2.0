import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { AppStatus } from "@/lib/shared/types";
import { ensureDirectory, isReadOnlyFilesystemError, resolveDataDirectory } from "./data-path";

// Vercel instances use writable, ephemeral /tmp storage. Local runs keep data
// in the project data directory unless OPENCREWBOT_DATA_DIR overrides it.
export const DATA_DIR = resolveDataDirectory();
export const WORKSPACES_DIR = join(DATA_DIR, "workspaces");
ensureDirectory(DATA_DIR);
ensureDirectory(WORKSPACES_DIR);

// The app was called CrewRoom before; carry an existing database over once.
const APP_DB_PATH = join(DATA_DIR, "opencrewbot.db");
const LEGACY_DB_PATH = join(DATA_DIR, "crewroom.db");
if (!existsSync(APP_DB_PATH) && existsSync(LEGACY_DB_PATH)) {
  try {
    renameSync(LEGACY_DB_PATH, APP_DB_PATH);
  } catch (error) {
    if (!isReadOnlyFilesystemError(error)) throw error;
  }
}

export const APP_DB_URL = `file:${APP_DB_PATH}`;
export const MASTRA_DB_URL = `file:${join(DATA_DIR, "mastra.db")}`;

/** The single local owner every bot thread belongs to. */
export const OWNER_ID = "owner";

export const keys = {
  nebius: () => Boolean(process.env.NEBIUS_API_KEY),
  openai: () => Boolean(process.env.OPENAI_API_KEY),
  anthropic: () => Boolean(process.env.ANTHROPIC_API_KEY),
  google: () => Boolean(process.env.GOOGLE_API_KEY),
  openaiCompatible: () => Boolean(process.env.OPENCREWBOT_OPENAI_COMPAT_BASE_URL),
  tavily: () => Boolean(process.env.TAVILY_API_KEY),
  jev: () => Boolean(process.env.TYPESAFE_API_KEY),
  browserbase: () => Boolean(process.env.BROWSERBASE_API_KEY),
  composio: () => Boolean(process.env.COMPOSIO_API_KEY),
};

/** The app is in mock mode only when no supported live model provider is configured. */
export const isMock = () => !keys.nebius() && !keys.openai() && !keys.anthropic() && !keys.google() && !keys.openaiCompatible();

export function appStatus(): AppStatus {
  return {
    mock: isMock(),
    keys: { nebius: keys.nebius(), openai: keys.openai(), anthropic: keys.anthropic(), google: keys.google(), openaiCompatible: keys.openaiCompatible(), tavily: keys.tavily(), jev: keys.jev(), browserbase: keys.browserbase(), composio: keys.composio() },
    dataDir: DATA_DIR,
  };
}
