import { randomUUID } from "node:crypto";
import type { ScheduledWorkflow } from "@/lib/shared/types";
import { nextCronTime } from "./cron";

export interface ScheduledTaskDraft {
  id: string;
  assignedAgent: string;
  description: string;
  requiredCapabilities?: string[];
  expectedOutput?: string;
  dependencies?: string[];
  approvalRequired?: boolean;
}

export interface ScheduledRunDependencies {
  now: () => Date;
  claim: (schedule: ScheduledWorkflow, run: { id: string; startedAt: string; nextRunAt: string }) => Promise<void>;
  draft: (instruction: string) => Promise<{ tasks: ScheduledTaskDraft[] }>;
  create: (instruction: string, tasks: Array<{ key: string; assignedAgent: string; description: string; requiredCapabilities?: string[]; expectedOutput?: string; dependencies?: string[]; approvalRequired?: boolean }>) => Promise<{ planId: string }>;
  finish: (runId: string, status: "succeeded" | "failed", planId: string | null, error: string | null) => Promise<void>;
  markFailure: (scheduleId: string, startedAt: string, error: string) => Promise<void>;
}

export async function executeScheduledOccurrence(schedule: ScheduledWorkflow, deps: ScheduledRunDependencies): Promise<{ status: "succeeded" | "failed"; planId: string | null; error: string | null }> {
  const startedAt = deps.now().toISOString(); const runId = randomUUID(); let claimed = false;
  try {
    const nextRunAt = nextCronTime(schedule.cron, new Date(startedAt)).toISOString();
    await deps.claim(schedule, { id:runId, startedAt, nextRunAt }); claimed = true;
    const plan = await deps.draft(schedule.instruction);
    const created = await deps.create(schedule.instruction,plan.tasks.map((task,index)=>({key:task.id || `task-${index+1}`,assignedAgent:task.assignedAgent,description:task.description,requiredCapabilities:task.requiredCapabilities,expectedOutput:task.expectedOutput,dependencies:task.dependencies,approvalRequired:task.approvalRequired})));
    await deps.finish(runId,"succeeded",created.planId,null);
    return {status:"succeeded",planId:created.planId,error:null};
  } catch(error) {
    const reason=error instanceof Error ? error.message : "Scheduled plan failed.";
    if(claimed) await deps.finish(runId,"failed",null,reason); else await deps.markFailure(schedule.id,startedAt,reason);
    return {status:"failed",planId:null,error:reason};
  }
}
