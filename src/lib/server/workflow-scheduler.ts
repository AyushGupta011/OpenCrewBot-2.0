import { randomUUID } from "node:crypto";
import type { ScheduledWorkflow } from "@/lib/shared/types";
import * as db from "./db";
import { nextCronTime } from "./cron";
import { draftPlan } from "./planner-service";
import { createPlan } from "./task-engine";
import { publish } from "./bus";
import { executeScheduledOccurrence } from "./scheduled-run-core";

type SchedulerState = { timer?: ReturnType<typeof setInterval>; ticking?: Promise<void>; active?: Set<string>; startup?: Promise<void> };
const globalState = globalThis as typeof globalThis & { __opencrewbotWorkflowScheduler?: SchedulerState };

export function startWorkflowScheduler(): void {
  const state = globalState.__opencrewbotWorkflowScheduler ??= {};
  if (state.timer) return;
  state.startup ??= db.recoverScheduledWorkflowRuns().then((count)=>{if(count) console.warn(`[opencrewbot] marked ${count} interrupted scheduled run(s) failed; no replay`);});
  state.timer = setInterval(() => void state.startup?.then(tickWorkflowScheduler).catch((error) => console.error("[opencrewbot] schedule tick failed", error)), 15_000);
  void state.startup.then(tickWorkflowScheduler).catch((error) => console.error("[opencrewbot] schedule startup tick failed", error));
}

export function tickWorkflowScheduler(): Promise<void> {
  const state = globalState.__opencrewbotWorkflowScheduler ??= {};
  if (state.ticking) return state.ticking;
  state.ticking = (async () => {
    const now = new Date().toISOString();
    const due = await db.listDueScheduledWorkflows(now);
    const active = state.active ??= new Set<string>();
    for (const schedule of due) {
      if (active.has(schedule.id)) continue;
      active.add(schedule.id);
      void runSchedule(schedule).finally(() => active.delete(schedule.id));
    }
  })().finally(() => { state.ticking = undefined; });
  return state.ticking;
}

async function runSchedule(schedule: ScheduledWorkflow): Promise<{ status: "succeeded"|"failed"; error: string|null }> {
  const result = await executeScheduledOccurrence(schedule,{
    now:()=>new Date(),
    claim:async(row,run)=>db.claimScheduledWorkflowRun(row.id,run.nextRunAt,{id:run.id,scheduleId:row.id,startedAt:run.startedAt,finishedAt:null,status:"running",planId:null,error:null}),
    draft:async(instruction)=>{const drafted=await draftPlan(instruction);return {tasks:drafted.plan.tasks};},
    create:async(instruction,tasks)=>{const created=await createPlan({instruction,tasks});return {planId:created.plan.id};},
    finish:db.finishScheduledWorkflowRun,
    markFailure:async(id,startedAt,error)=>db.updateScheduledWorkflow(id,{lastRunAt:startedAt,lastRunStatus:"failed",lastError:error}),
  });
  if(result.status==="succeeded" && result.planId) publish({type:"tasks-changed",planId:result.planId});
  else if(result.error) console.error("[opencrewbot] scheduled workflow failed",result.error);
  return {status:result.status,error:result.error};
}

export async function runWorkflowNow(id: string): Promise<void> {
  const schedule = await db.getScheduledWorkflow(id);
  if (!schedule) throw new Error("Schedule not found.");
  const active = (globalState.__opencrewbotWorkflowScheduler ??= {}).active ??= new Set<string>();
  if (active.has(id)) throw new Error("This schedule is already running.");
  active.add(id);
  try { const result=await runSchedule(schedule); if(result.status==="failed") throw new Error(result.error ?? "Scheduled workflow failed."); }
  finally { active.delete(id); }
}

export async function createWorkflow(instruction: string, cron: string): Promise<ScheduledWorkflow> {
  const now = new Date(); const id = randomUUID();
  const row: ScheduledWorkflow = { id, instruction: instruction.trim(), cron: cron.trim(), enabled: true, nextRunAt: nextCronTime(cron,now).toISOString(), lastRunAt: null, lastRunStatus: null, lastError: null, createdAt: now.toISOString(), updatedAt: now.toISOString() };
  await db.createScheduledWorkflow(row); publish({type:"schedules-changed"}); return row;
}

export async function setWorkflowEnabled(id: string, enabled: boolean): Promise<void> {
  const row = await db.getScheduledWorkflow(id); if (!row) throw new Error("Schedule not found.");
  await db.updateScheduledWorkflow(id,{enabled,...(enabled ? {nextRunAt:nextCronTime(row.cron).toISOString()} : {})}); publish({type:"schedules-changed"});
}

export async function removeWorkflow(id: string): Promise<void> { await db.deleteScheduledWorkflow(id); publish({type:"schedules-changed"}); }
