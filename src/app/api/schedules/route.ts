import { body, handle } from "@/lib/server/http";
import * as db from "@/lib/server/db";
import { InputError } from "@/lib/server/errors";
import { createWorkflow } from "@/lib/server/workflow-scheduler";
import { isValidCron } from "@/lib/server/cron";

export async function GET() {
  return handle(async () => {
    const schedules = await db.listScheduledWorkflows();
    return { schedules, runs: Object.fromEntries(await Promise.all(schedules.map(async (row) => [row.id, await db.listScheduledWorkflowRuns(row.id)] as const))) };
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body<{ instruction: string; cron: string }>(request);
    if (!input.instruction?.trim() || input.instruction.length > 20_000) throw new InputError("Enter an instruction under 20,000 characters.");
    if (!isValidCron(input.cron ?? "")) throw new InputError("Use a valid five-field cron expression in UTC.");
    return { schedule: await createWorkflow(input.instruction, input.cron) };
  });
}
