import { body, handle } from "@/lib/server/http";
import { approveTask } from "@/lib/server/task-engine";

export async function POST(request: Request, ctx: { params: Promise<{ id: string; taskId: string }> }) {
  const { taskId } = await ctx.params;
  return handle(async () => {
    const { approve } = await body<{ approve: boolean }>(request);
    const task = await approveTask(taskId, Boolean(approve));
    return task ? { task } : Response.json({ error: "That task is not awaiting approval." }, { status: 400 });
  });
}

