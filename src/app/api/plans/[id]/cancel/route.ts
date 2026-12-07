import { handle } from "@/lib/server/http";
import { cancelPlan } from "@/lib/server/task-engine";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const plan = await cancelPlan(id);
    return plan ? { plan } : Response.json({ error: "That plan is not running." }, { status: 400 });
  });
}

