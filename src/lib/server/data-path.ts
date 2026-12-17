import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

type DataPathEnvironment = NodeJS.ProcessEnv;

export function resolveDataDirectory(
  env: DataPathEnvironment = process.env,
  cwd = process.cwd(),
): string {
  if (env.OPENCREWBOT_DATA_DIR) return resolve(cwd, env.OPENCREWBOT_DATA_DIR);
  return env.VERCEL ? "/tmp/opencrewbot-data" : join(cwd, "data");
}

export function isReadOnlyFilesystemError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  return ["EACCES", "EPERM", "EROFS"].includes(String(error.code));
}

export function ensureDirectory(
  directory: string,
  create: (path: string, options: { recursive: true }) => unknown = mkdirSync,
): void {
  try {
    create(directory, { recursive: true });
  } catch (error) {
    // Do not make module initialization fail on read-only runtimes. Storage
    // operations will surface their own error if a request needs to write.
    if (!isReadOnlyFilesystemError(error)) throw error;
  }
}