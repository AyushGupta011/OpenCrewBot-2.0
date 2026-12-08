import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./config";
import { InputError } from "./errors";

export interface SkillSummary { slug: string; name: string; description: string; source: "built-in" | "custom" }

const BUILTIN_DIR = join(process.cwd(), "skills");
const CUSTOM_DIR = join(DATA_DIR, "skills");
const safeSlug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);

function parseSkill(slug: string, path: string, source: SkillSummary["source"]): SkillSummary {
  const text = readFileSync(path, "utf8");
  const name = text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? slug.replace(/-/g, " ");
  const description = text.match(/^Description:\s*(.+)$/m)?.[1]?.trim() ?? "No description supplied.";
  return { slug, name, description, source };
}

function skillFiles(base: string, source: SkillSummary["source"]): SkillSummary[] {
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((entry) => {
    const path = join(base, entry.name, "SKILL.md");
    return existsSync(path) ? [parseSkill(entry.name, path, source)] : [];
  });
}

export function listSkills(): SkillSummary[] {
  const merged = new Map<string, SkillSummary>();
  for (const skill of skillFiles(BUILTIN_DIR, "built-in")) merged.set(skill.slug, skill);
  for (const skill of skillFiles(CUSTOM_DIR, "custom")) merged.set(skill.slug, skill);
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function loadSkill(slug: string): string {
  const safe = safeSlug(slug);
  if (!safe || safe !== slug) throw new InputError("Choose a valid skill name.");
  const custom = join(CUSTOM_DIR, safe, "SKILL.md");
  const builtin = join(BUILTIN_DIR, safe, "SKILL.md");
  const path = existsSync(custom) ? custom : builtin;
  if (!existsSync(path)) throw new InputError(`The skill ${safe} does not exist.`);
  return readFileSync(path, "utf8").slice(0, 30_000);
}

export function createSkill(input: { name: string; description: string; instructions: string }): SkillSummary {
  const slug = safeSlug(input.name);
  if (!slug || !input.name.trim() || !input.description.trim() || !input.instructions.trim()) throw new InputError("Add a name, description and instructions for the skill.");
  if (input.description.length > 500 || input.instructions.length > 20_000) throw new InputError("Skill description must be under 500 characters and instructions under 20,000 characters.");
  const directory = join(CUSTOM_DIR, slug);
  if (existsSync(join(BUILTIN_DIR, slug, "SKILL.md")) || existsSync(join(directory, "SKILL.md"))) throw new InputError("A skill with that name already exists.");
  mkdirSync(directory, { recursive: true });
  const text = `# ${input.name.trim()}\n\nDescription: ${input.description.trim()}\n\n## Instructions\n\n${input.instructions.trim()}\n`;
  writeFileSync(join(directory, "SKILL.md"), text, { encoding: "utf8", mode: 0o600 });
  return { slug, name: input.name.trim(), description: input.description.trim(), source: "custom" };
}

export function skillIndexForPrompt(): string {
  return listSkills().map((skill) => `- ${skill.slug}: ${skill.description}`).join("\n");
}
