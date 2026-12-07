import { body, handle } from "@/lib/server/http";
import { createPlan, getPlanList, type CreatePlanInput } from "@/lib/server/task-engine";

export async function GET() {
  return handle(async () => ({ plans: await getPlanList() }));
}

export async function POST(request: Request) {
  return handle(async () => createPlan(await body<CreatePlanInput>(request)));
}

