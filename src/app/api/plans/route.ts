import { body, handle } from "@/lib/server/http";
import { createPlan, getPlanList, type CreatePlanInput } from "@/lib/server/task-engine";
import { draftPlan } from "@/lib/server/planner-service";

export async function GET() {
  return handle(async () => ({ plans: await getPlanList() }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body<CreatePlanInput & { mode?: "draft" }>(request);
    if (input.mode === "draft") return draftPlan(input.instruction);
    return createPlan(input);
  });
}

