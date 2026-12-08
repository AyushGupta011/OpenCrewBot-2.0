import type { Bot, RoomInput } from "@/lib/shared/types";

export function proposeRoom(instruction: string, bots: Bot[]): RoomInput {
  const cleaned = instruction.trim();
  const words = new Set(cleaned.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const scored = bots.map((bot) => {
    const wordsForBot = [...bot.capabilities, bot.title, bot.description].join(" ").toLowerCase().match(/[a-z0-9]+/g) ?? [];
    return { bot, score: wordsForBot.reduce((score, word) => score + Number(words.has(word)), 0) };
  }).sort((a, b) => b.score - a.score || a.bot.name.localeCompare(b.bot.name));
  const selected = scored.filter((item) => item.score > 0).slice(0, 6).map((item) => item.bot);
  const members = selected.length ? selected : scored.slice(0, Math.min(3, scored.length)).map((item) => item.bot);
  const explicitName = cleaned.match(/(?:create|make|start)\s+(?:a\s+)?(.+?)(?:\s+room)?(?:\s+for\s+|$)/i)?.[1];
  const inferredName = explicitName ?? cleaned
    .replace(/^\s*(?:please\s+)?(?:prepare|analyze|analyse|research|build|draft|review|plan|investigate|compare|create|make|start)\s+(?:a|an|the)\s+/i, "")
    .split(/\s+(?:for|with|using|and|to|from)\s+/i)[0];
  const name = inferredName.trim().replace(/[.,:;!?]+$/, "").split(/\s+/).slice(0, 6).join(" ").slice(0, 40) || "Project room";
  const lead = members.find((bot) => /planning|coordination/i.test(`${bot.title} ${bot.capabilities.join(" ")}`)) ?? members[0];
  return { name, topic: cleaned.slice(0, 120), emoji: "◎", memberIds: members.map((bot) => bot.id), leadId: lead?.id ?? null, responder: "auto", pinned: false };
}
