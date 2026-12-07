import { handle } from "@/lib/server/http";
import { getPlanDetails } from "@/lib/server/task-engine";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const result = await getPlanDetails(id);
    return result ? result : Response.json({ error: "That plan doesn't exist." }, { status: 404 });
  });
}

