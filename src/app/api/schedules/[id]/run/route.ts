import { handle } from "@/lib/server/http";
import { runWorkflowNow } from "@/lib/server/workflow-scheduler";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => { await runWorkflowNow(id); return { ok: true }; });
}
