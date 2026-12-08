"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import type { ScheduledWorkflow, ScheduledWorkflowRun } from "@/lib/shared/types";
import { Button, Drawer, Field, inputClass } from "../ui";
import { useApp } from "../OpenCrewBotApp";

export function SchedulePanel({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [rows,setRows] = useState<ScheduledWorkflow[]>([]);
  const [runs,setRuns] = useState<Record<string,ScheduledWorkflowRun[]>>({});
  const [instruction,setInstruction] = useState("");
  const [cron,setCron] = useState("0 9 * * 1-5");
  const [busy,setBusy] = useState(false);
  const refresh = useCallback(async () => { try { const data=await api.schedules(); setRows(data.schedules); setRuns(data.runs); } catch(error) { toast(error instanceof Error ? error.message : "Couldn't load schedules."); } },[toast]);
  useEffect(() => { const first=window.setTimeout(()=>void refresh(),0); const timer=window.setInterval(()=>void refresh(),15000); return ()=>{window.clearTimeout(first);window.clearInterval(timer);}; },[refresh]);
  const create = async (event: React.FormEvent) => { event.preventDefault(); if(!instruction.trim()) return; setBusy(true); try { await api.createSchedule(instruction,cron); setInstruction(""); await refresh(); toast("Schedule created."); } catch(error) { toast(error instanceof Error ? error.message : "Couldn't create schedule."); } finally { setBusy(false); } };
  const change = async (row: ScheduledWorkflow) => { try { await api.setScheduleEnabled(row.id,!row.enabled); await refresh(); } catch(error) { toast(error instanceof Error ? error.message : "Couldn't update schedule."); } };
  const runNow = async (row: ScheduledWorkflow) => { try { await api.runScheduleNow(row.id); await refresh(); } catch(error) { await refresh(); toast(error instanceof Error ? error.message : "Couldn't run schedule."); } };
  const remove = async (row: ScheduledWorkflow) => { try { await api.deleteSchedule(row.id); await refresh(); } catch(error) { toast(error instanceof Error ? error.message : "Couldn't delete schedule."); } };
  return <Drawer title="Scheduled workflows" onClose={onClose}>
    <p className="mb-4 text-[12px] text-mute">Cron expressions use UTC. Each run drafts a fresh plan and records success or failure.</p>
    <form onSubmit={(event)=>void create(event)} className="space-y-3 rounded-2xl bg-raised p-4">
      <Field label="Workflow instruction"><textarea className={`${inputClass} min-h-24 resize-y`} value={instruction} onChange={(event)=>setInstruction(event.target.value)} placeholder="Review new support themes and prepare an evidence-based weekly summary" /></Field>
      <Field label="Cron (UTC)" hint="Five fields: minute hour day-of-month month day-of-week. Example: 0 9 * * 1-5"><input className={inputClass} value={cron} onChange={(event)=>setCron(event.target.value)} /></Field>
      <Button type="submit" variant="primary" disabled={busy || !instruction.trim()}>{busy ? "Saving…" : "Create schedule"}</Button>
    </form>
    <ol className="mt-4 space-y-3">{rows.map((row)=><li key={row.id} className="rounded-2xl bg-raised p-4">
      <div className="flex items-start justify-between gap-3"><div><p className="font-medium">{row.instruction}</p><p className="mt-1 text-[11px] text-faint"><code>{row.cron}</code> UTC · next {new Date(row.nextRunAt).toLocaleString()}</p><p className="mt-1 text-[11px] text-mute">{row.enabled ? "Active" : "Paused"}{row.lastRunStatus ? ` · Last run ${row.lastRunStatus}` : " · Not run yet"}</p></div>
        <div className="flex flex-wrap gap-1"><Button size="sm" onClick={()=>void runNow(row)}>Run now</Button><Button size="sm" onClick={()=>void change(row)}>{row.enabled ? "Pause" : "Resume"}</Button><Button size="sm" variant="danger" onClick={()=>void remove(row)}>Delete</Button></div></div>
      {row.lastError && <p className="mt-2 rounded-lg bg-danger-soft p-2 text-[11px] text-danger">{row.lastError}</p>}
      {(runs[row.id] ?? []).length>0 && <details className="mt-3"><summary className="cursor-pointer text-[11px] text-mute">Run history ({runs[row.id].length})</summary><ul className="mt-2 space-y-1">{runs[row.id].map(run=><li key={run.id} className="flex justify-between gap-2 text-[11px]"><span>{run.status}{run.error ? ` · ${run.error}` : ""}</span><time className="text-faint">{new Date(run.startedAt).toLocaleString()}</time></li>)}</ul></details>}
    </li>)}</ol>
  </Drawer>;
}
