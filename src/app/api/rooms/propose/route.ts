import { body, handle } from "@/lib/server/http";
import { proposeRoomFromInstruction } from "@/lib/server/service";

export async function POST(request: Request) {
  return handle(async () => ({ proposal: await proposeRoomFromInstruction((await body<{ instruction: string }>(request)).instruction) }));
}
