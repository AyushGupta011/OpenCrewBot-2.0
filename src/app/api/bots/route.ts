import type { BotInput } from "@/lib/shared/types";
import { body, handle } from "@/lib/server/http";
import { createBot } from "@/lib/server/service";
import { draftAgentSpec } from "@/lib/server/agent-factory";

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body<BotInput & { mode?: "draft"; request?: string }>(request);
    if (input.mode === "draft") return draftAgentSpec(input.request ?? "");
    return { bot: await createBot(input) };
  });
}
