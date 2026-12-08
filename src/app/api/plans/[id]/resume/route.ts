import { handle } from "@/lib/server/http";
import { resumePlan } from "@/lib/server/task-engine";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const plan = await resumePlan(id);
    return plan ? { plan } : Response.json({ error: "That plan has no interrupted tasks to resume." }, { status: 400 });
  });
}
