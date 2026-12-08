import { body, handle } from "@/lib/server/http";
import { InputError } from "@/lib/server/errors";
import { setRoomWorkState } from "@/lib/server/service";

export async function POST(request: Request, ctx: RouteContext<"/api/rooms/[id]/state">) {
  const { id } = await ctx.params;
  return handle(async () => {
    const { workState } = await body<{ workState: "active" | "paused" }>(request);
    if (workState !== "active" && workState !== "paused") throw new InputError("Room state must be active or paused.");
    return { room: await setRoomWorkState(id, workState) };
  });
}
