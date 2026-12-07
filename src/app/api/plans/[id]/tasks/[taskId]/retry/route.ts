import { handle } from "@/lib/server/http";
import { retryTask } from "@/lib/server/task-engine";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string; taskId: string }> }) {
  const { taskId } = await ctx.params;
  return handle(async () => {
    const task = await retryTask(taskId);
    return task ? { task } : Response.json({ error: "Only failed, timed out or cancelled tasks can be retried." }, { status: 400 });
  });
}

