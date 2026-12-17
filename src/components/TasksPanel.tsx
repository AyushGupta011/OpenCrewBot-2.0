"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import type { ExecutionPlan, ExecutionPlanWithTasks, ExecutionTask, TaskEvent } from "@/lib/shared/types";
import { useApp } from "./OpenCrewBotApp";
import { downloadBlobFile, downloadTextFile, exportPlanHtml, exportPlanMarkdown } from "@/lib/client/export";
import { Button, Drawer, Field, inputClass } from "./ui";

type PlanDetails = { plan: ExecutionPlan; tasks: ExecutionTask[]; events: TaskEvent[] };
type DraftTask = { id: string; description: string; requiredCapabilities: string[]; assignedAgent: string; dependencies: string[]; approvalRequired: boolean; expectedOutput: string };
type ReplanEdit = { action: "keep" | "cancel" | "modify"; description: string };
const ACTIVE = new Set(["pending", "ready", "running", "awaiting_approval"]);

function prettyStatus(status: string) {
  return status.replace(/_/g, " ");
}

function timing(task: ExecutionTask): string {
  if (!task.startedAt) return "Not started";
  const start = Date.parse(task.startedAt);
  const end = task.completedAt ? Date.parse(task.completedAt) : Date.now();
  const seconds = Math.max(0, Math.round((end - start) / 1000));
  return "Started " + new Date(start).toLocaleTimeString() + " · " + seconds + "s";
}

export function TasksPanel({ onClose }: { onClose: () => void }) {
  const { state, toast } = useApp();
  const [plans, setPlans] = useState<ExecutionPlanWithTasks[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [details, setDetails] = useState<PlanDetails | null>(null);
  const [instruction, setInstruction] = useState("");
  const [taskLines, setTaskLines] = useState("");
  const [draftTasks, setDraftTasks] = useState<DraftTask[] | null>(null);
  const [draftIsMock, setDraftIsMock] = useState(false);
  const [roomProposal, setRoomProposal] = useState<import("@/lib/shared/types").RoomInput | null>(null);
  const [planning, setPlanning] = useState(false);
  const [agentId, setAgentId] = useState(state.bots[0]?.id ?? "");
  const [approvalRequired, setApprovalRequired] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [replanInstruction, setReplanInstruction] = useState("");
  const [replanEdits, setReplanEdits] = useState<Record<string, ReplanEdit>>({});

  const refresh = useCallback(async () => {
    try {
      const { plans: rows } = await api.plans();
      setPlans(rows);
      if (selectedId) {
        const result = await api.plan(selectedId);
        setDetails(result);
      } else {
        setDetails(null);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't load task plans.");
    }
  }, [selectedId, toast]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 1500);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
    };
  }, [refresh, state.tasksVersion]);
  const selectedAgentId = agentId || state.bots[0]?.id || "";

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const lines = taskLines.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!instruction.trim() || (!draftTasks?.length && !lines.length) || !selectedAgentId) {
      toast("Add an instruction, at least one task and an agent.");
      return;
    }
    setCreating(true);
    try {
      const result = await api.createPlan({
        instruction: instruction.trim(),
        tasks: draftTasks?.length ? draftTasks.map((draft) => ({
          key: draft.id,
          assignedAgent: draft.assignedAgent,
          description: draft.description,
          requiredCapabilities: draft.requiredCapabilities,
          expectedOutput: draft.expectedOutput,
          dependencies: draft.dependencies,
          approvalRequired: draft.approvalRequired || approvalRequired,
        })) : lines.map((description, index) => ({
          key: "task-" + (index + 1), assignedAgent: selectedAgentId, description, dependencies: [], approvalRequired,
        })),
      });
      setInstruction("");
      setTaskLines("");
      setDraftTasks(null);
      setSelectedId(result.plan.id);
      toast("Plan created. Tasks are ready to run.");
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't create the plan.");
    } finally {
      setCreating(false);
    }
  };

  const draft = async () => {
    if (!instruction.trim()) { toast("Add an instruction before asking the planner."); return; }
    setPlanning(true);
    try {
      const result = await api.draftPlan(instruction.trim());
      setDraftTasks(result.plan.tasks);
      setDraftIsMock(result.mock);
      setRoomProposal(result.roomProposal);
      setTaskLines("");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't draft a plan.");
    } finally {
      setPlanning(false);
    }
  };

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "The task action failed.");
    } finally {
      setBusy(null);
    }
  };

  const activePlan = details?.plan;
  const taskNames = useMemo(() => new Map((details?.tasks ?? []).map((task) => [task.id, task.description])), [details?.tasks]);
  const pendingTasks = details?.tasks.filter((task) => ["pending", "ready", "awaiting_approval"].includes(task.status)) ?? [];
  const submitReplan = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activePlan || !replanInstruction.trim()) { toast("Add a new instruction for the running plan."); return; }
    const changes = pendingTasks.map((task) => {
      const edit = replanEdits[task.id] ?? { action: "keep" as const, description: task.description };
      return { taskId: task.id, action: edit.action, ...(edit.action === "modify" ? { description: edit.description } : {}) };
    });
    await act("replan", async () => {
      await api.replan(activePlan.id, replanInstruction.trim(), changes);
      setReplanInstruction("");
      setReplanEdits({});
    });
  };

  return (
    <Drawer title="Task execution" onClose={onClose}>
      <p className="text-[13px] leading-relaxed text-mute">
        Plans run in this server process. Ready tasks run in parallel up to the configured concurrency cap. Each task below uses the selected agent.
      </p>

      {state.status?.mock && <p className="mt-2 rounded-xl bg-warn/10 px-3 py-2 text-[12px] text-warn">MOCK mode: task agents return local fallback output because no live model provider is configured.</p>}

      <form onSubmit={create} className="mt-5 space-y-3 rounded-2xl bg-raised p-4">
        <h3 className="text-[14px] font-medium">Create a plan</h3>
        <Field label="Plan instruction">
          <textarea className={inputClass + " min-h-20 resize-y"} value={instruction} onChange={(event) => { setInstruction(event.target.value); setDraftTasks(null); }} placeholder="What should this plan accomplish?" />
        </Field>
        <Field label="Tasks, one per line" hint="Enter tasks yourself or draft a dependency-aware plan with the Chief of Staff.">
          <textarea className={inputClass + " min-h-24 resize-y"} value={taskLines} onChange={(event) => { setTaskLines(event.target.value); setDraftTasks(null); }} placeholder="Research the question\nSummarize the findings" />
        </Field>
        <Field label="Assigned agent">
          <select className={inputClass} value={selectedAgentId} onChange={(event) => setAgentId(event.target.value)}>
            {state.bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name} · {bot.title || "Agent"}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-2 text-[13px] text-mute">
          <input type="checkbox" checked={approvalRequired} onChange={(event) => setApprovalRequired(event.target.checked)} />
          Require approval before each task starts
        </label>
        <div className="flex justify-between gap-2">
          <Button type="button" variant="secondary" disabled={planning || creating || !state.bots.length} onClick={() => void draft()}>{planning ? "Planning…" : "Draft with Chief of Staff"}</Button>
          <Button type="submit" variant="primary" disabled={creating || !state.bots.length}>{creating ? "Creating…" : draftTasks?.length ? "Approve plan and run" : "Create and run"}</Button>
        </div>
      </form>

      {draftTasks && <section className="mt-4 rounded-2xl border border-line bg-raised p-4">
        <h3 className="text-[13px] font-semibold">Plan preview</h3>
        {draftIsMock && <p className="mt-2 rounded-lg bg-warn/10 px-3 py-2 text-[12px] text-warn">MOCK planner: this deterministic local plan is a fallback and was not generated by a live model.</p>}
        {roomProposal && <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-raised-2 p-3 text-[12px]">
          <span>Suggested room: {roomProposal.name} · {roomProposal.memberIds.map((id) => state.bots.find((bot) => bot.id === id)?.name ?? id).join(", ")}</span>
          <Button size="sm" variant="secondary" onClick={() => void api.createRoom(roomProposal).then(({ room }) => toast(`Room ${room.name} is ready.`)).catch((error) => toast(error instanceof Error ? error.message : "Couldn't create the room."))}>Create room</Button>
        </div>}
        <ol className="mt-3 space-y-2">
          {draftTasks.map((task, index) => <li key={task.id} className="rounded-xl bg-raised-2 p-3 text-[12px]">
            <p className="font-medium">{index + 1}. {task.description}</p>
            <p className="mt-1 text-mute">Assigned: {state.bots.find((bot) => bot.id === task.assignedAgent)?.name ?? task.assignedAgent}{task.dependencies.length ? ` · Depends on ${task.dependencies.join(", ")}` : " · No dependencies"}</p>
            <p className="mt-1 text-faint">Expected output: {task.expectedOutput}</p>
          </li>)}
        </ol>
      </section>}

      <section className="mt-6">
        <h3 className="mb-2 text-[12.5px] font-medium text-mute">Plans</h3>
        {plans.length === 0 ? <p className="rounded-2xl bg-raised px-4 py-5 text-center text-[13px] text-mute">No plans yet.</p> : (
          <ul className="space-y-1.5">
            {plans.map((row) => (
              <li key={row.id}>
                <button onClick={() => setSelectedId(row.id)} className={(selectedId === row.id ? "bg-active" : "bg-raised hover:bg-hover") + " w-full rounded-xl px-3 py-2.5 text-left"}>
                  <span className="flex items-center justify-between gap-2 text-[13.5px] font-medium"><span className="truncate">{row.instruction}</span><span className="shrink-0 text-[11px] uppercase text-mute">{prettyStatus(row.status)}</span></span>
                  <span className="mt-1 block text-[12px] text-faint">{row.tasks.length} tasks · {row.tasks.filter((task) => task.status === "succeeded").length} complete</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {activePlan && (
        <section className="mt-6 border-t border-line pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold">Plan</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-mute">{activePlan.instruction}</p>
              <p className="mt-1 text-[11.5px] text-faint">{prettyStatus(activePlan.status)} · Updated {new Date(activePlan.updatedAt).toLocaleTimeString()}</p>
            </div>
            <div className="flex gap-1.5">
              {details && <><Button size="sm" onClick={() => downloadTextFile("opencrewbot-deliverable.md", exportPlanMarkdown(details.plan, details.tasks), "text/markdown;charset=utf-8")}>Export Markdown</Button><Button size="sm" onClick={() => downloadTextFile("opencrewbot-deliverable.html", exportPlanHtml(details.plan, details.tasks), "text/html;charset=utf-8")}>Export HTML</Button><Button size="sm" onClick={() => void (async()=>{try{const response=await fetch(`/api/plans/${activePlan.id}/export`);if(!response.ok)throw new Error("PowerPoint export failed.");downloadBlobFile("opencrewbot-deliverable.pptx",await response.blob());}catch(error){toast(error instanceof Error?error.message:"PowerPoint export failed.");}})()}>Export PPTX</Button></>}
              {activePlan.status === "running" && <Button size="sm" variant="danger" disabled={busy === "plan"} onClick={() => void act("plan", () => api.cancelPlan(activePlan.id))}>Cancel plan</Button>}
              {details?.tasks.some((task) => task.status === "interrupted") && <Button size="sm" variant="primary" disabled={busy === "plan"} onClick={() => void act("plan", () => api.resumePlan(activePlan.id))}>Resume plan</Button>}
            </div>
          </div>
          {activePlan.error && <p className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-[12.5px] text-danger">{activePlan.error}</p>}
          {activePlan.output && <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-raised p-3 text-[12px] leading-relaxed">{activePlan.output}</pre>}

          {activePlan.status === "running" && pendingTasks.length > 0 && <form onSubmit={(event) => void submitReplan(event)} className="mt-4 rounded-xl border border-line bg-raised p-3">
            <h4 className="text-[12.5px] font-medium">Change the running plan</h4>
            <Field label="New instruction">
              <textarea className={inputClass + " min-h-16 resize-y"} value={replanInstruction} onChange={(event) => setReplanInstruction(event.target.value)} placeholder="What should change from this point onward?" />
            </Field>
            <ol className="mt-3 space-y-2">
              {pendingTasks.map((task) => {
                const edit = replanEdits[task.id] ?? { action: "keep" as const, description: task.description };
                return <li key={task.id} className="rounded-lg bg-raised-2 p-2.5">
                  <p className="text-[12px]">{task.description}</p>
                  <select className={inputClass + " mt-2"} value={edit.action} onChange={(event) => setReplanEdits((current) => ({ ...current, [task.id]: { ...edit, action: event.target.value as ReplanEdit["action"] } }))}>
                    <option value="keep">Keep task</option><option value="modify">Modify task</option><option value="cancel">Cancel task</option>
                  </select>
                  {edit.action === "modify" && <textarea className={inputClass + " mt-2 min-h-16 resize-y"} value={edit.description} onChange={(event) => setReplanEdits((current) => ({ ...current, [task.id]: { ...edit, description: event.target.value } }))} />}
                </li>;
              })}
            </ol>
            <Button type="submit" variant="primary" disabled={busy === "replan" || !replanInstruction.trim()} className="mt-3">Apply replan</Button>
            <p className="mt-2 text-[11px] text-faint">Running and completed tasks are left unchanged. Pending task actions are recorded in execution history.</p>
          </form>}

          <h4 className="mb-2 mt-5 text-[12.5px] font-medium text-mute">Tasks in plan order</h4>
          <ol className="space-y-2">
            {details?.tasks.map((task, index) => {
              const bot = state.bots.find((candidate) => candidate.id === task.assignedAgent);
              const taskBusy = busy === task.id;
              return (
                <li key={task.id} className="rounded-2xl bg-raised p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] text-faint">{index + 1}. {bot?.name ?? "Unknown agent"}</p>
                      <p className="mt-1 text-[13.5px] font-medium">{task.description}</p>
                      <p className="mt-1 text-[11.5px] text-mute">{prettyStatus(task.status)} · {timing(task)} · retries {task.retryCount}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                      {task.status === "awaiting_approval" && <><Button size="sm" variant="primary" disabled={taskBusy} onClick={() => void act(task.id, () => api.approveTask(activePlan.id, task.id, true))}>Approve</Button><Button size="sm" variant="danger" disabled={taskBusy} onClick={() => void act(task.id, () => api.approveTask(activePlan.id, task.id, false))}>Reject</Button></>}
                      {ACTIVE.has(task.status) && task.status !== "awaiting_approval" && <Button size="sm" variant="danger" disabled={taskBusy} onClick={() => void act(task.id, () => api.cancelTask(activePlan.id, task.id))}>Cancel</Button>}
                      {["failed", "timed_out", "cancelled", "interrupted"].includes(task.status) && <Button size="sm" disabled={taskBusy} onClick={() => void act(task.id, () => api.retryTask(activePlan.id, task.id))}>Retry</Button>}
                    </div>
                  </div>
                  {task.dependencies.length > 0 && <p className="mt-2 text-[11.5px] text-faint">Depends on: {task.dependencies.map((id) => taskNames.get(id) ?? id).join(", ")}</p>}
                  {task.error && <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-2 text-[12px] text-danger">{task.error}</p>}
                  {task.output && <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-raised-2 p-2.5 text-[12px] leading-relaxed">{task.output}</pre>}
                </li>
              );
            })}
          </ol>

          <h4 className="mb-2 mt-5 text-[12.5px] font-medium text-mute">Execution history</h4>
          <ol className="space-y-1">
            {(details?.events ?? []).slice(0, 20).map((event) => (
              <li key={event.id} className="flex justify-between gap-3 rounded-lg bg-raised px-3 py-2 text-[11.5px]">
                <span className="truncate">{event.eventType.replace(/_/g, " ")}: {taskNames.get(event.taskId) ?? event.taskId}</span>
                <time className="shrink-0 text-faint">{new Date(event.createdAt).toLocaleTimeString()}</time>
              </li>
            ))}
          </ol>
        </section>
      )}
    </Drawer>
  );
}



