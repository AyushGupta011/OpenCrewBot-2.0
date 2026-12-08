import { handle } from "@/lib/server/http";
import { loadSkill } from "@/lib/server/skills";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  return handle(async () => ({ content: loadSkill((await context.params).slug) }));
}
