import { body, handle } from "@/lib/server/http";
import { createSkill, listSkills } from "@/lib/server/skills";

export async function GET() {
  return handle(async () => ({ skills: listSkills() }));
}

export async function POST(request: Request) {
  return handle(async () => ({ skill: createSkill(await body<{ name: string; description: string; instructions: string }>(request)) }));
}
