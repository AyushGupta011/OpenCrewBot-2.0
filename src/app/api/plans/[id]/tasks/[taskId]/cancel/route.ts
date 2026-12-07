import { handle } from "@/lib/server/http";
import { cancelTask } from "@/lib/server/task-engine";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string; taskId: string }> }) {
  const { taskId } = await ctx.params;
  return handle(async () => {
    const task = await cancelTask(taskId);
    return task ? { task } : Response.json({ error: "That task cannot be cancelled." }, { status: 400 });
  });
}

