import { handle, body } from "@/lib/server/http";
import { InputError } from "@/lib/server/errors";
import { setWorkflowEnabled, removeWorkflow } from "@/lib/server/workflow-scheduler";

export async function PATCH(request: Request, ctx: RouteContext<"/api/schedules/[id]">) {
  const { id } = await ctx.params;
  return handle(async () => { const { enabled } = await body<{ enabled: boolean }>(request); if (typeof enabled !== "boolean") throw new InputError("Enabled must be true or false."); await setWorkflowEnabled(id, enabled); return { ok: true }; });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/schedules/[id]">) {
  const { id } = await ctx.params; return handle(async () => { await removeWorkflow(id); return { ok: true }; });
}
