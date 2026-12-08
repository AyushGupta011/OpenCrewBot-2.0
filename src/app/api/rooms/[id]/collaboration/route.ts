import { handle } from "@/lib/server/http";
import { listCollaborationMessages } from "@/lib/server/db";

export async function GET(_request: Request, ctx: RouteContext<"/api/rooms/[id]/collaboration">) {
  const { id } = await ctx.params;
  return handle(async () => ({ messages: await listCollaborationMessages(id) }));
}
