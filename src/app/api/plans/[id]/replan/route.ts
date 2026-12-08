import { body, handle } from "@/lib/server/http";
import { replanPendingTasks, type PendingTaskReplan } from "@/lib/server/task-engine";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const input = await body<{ instruction: string; changes: PendingTaskReplan[] }>(request);
    const result = await replanPendingTasks(id, input.instruction, input.changes);
    return result ? result : Response.json({ error: "That plan could not be replanned." }, { status: 400 });
  });
}
