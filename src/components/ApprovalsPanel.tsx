"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useApp } from "./OpenCrewBotApp";
import { Button, Drawer } from "./ui";

type Approval = { toolCallId: string; conversationId: string; botId: string; toolName: string; actionPreview: string; status: string; createdAt: string };
type Audit = { id: string; botId: string; toolName: string; actor: string; decision: string; result: string; createdAt: string };

export function ApprovalsPanel({ onClose }: { onClose: () => void }) {
  const { state, open, toast } = useApp();
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const result = await api.approvals();
      setApprovals(result.approvals);
      setAudit(result.audit);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't load approvals.");
    }
  }, [toast]);
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 2000);
    const initial = window.setTimeout(() => void refresh(), 0);
    return () => { window.clearInterval(timer); window.clearTimeout(initial); };
  }, [refresh]);
  const decide = async (approval: Approval, approve: boolean) => {
    setBusy(approval.toolCallId);
    try {
      await api.decideApproval({ conversationId: approval.conversationId, botId: approval.botId, toolCallId: approval.toolCallId, approve });
      await refresh();
      toast(approve ? "Action approved." : "Action rejected before execution.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't record that decision.");
      await refresh();
    } finally {
      setBusy(null);
    }
  };
  return <Drawer title="Approval centre" onClose={onClose}>
    <p className="text-[13px] leading-relaxed text-mute">Pending actions are held until you decide. Each preview hides credential fields. Decisions and execution results are recorded in the audit history.</p>
    <section className="mt-5">
      <h3 className="mb-2 text-[12.5px] font-medium text-mute">Pending approval</h3>
      {!approvals.length ? <p className="rounded-xl bg-raised px-3 py-4 text-center text-[13px] text-faint">No pending actions.</p> : <ul className="space-y-2">{approvals.map((approval) => (
        <li key={approval.toolCallId} className="rounded-2xl border border-warn/30 bg-raised p-3">
          <div className="flex items-start justify-between gap-2">
            <div><p className="text-[13px] font-medium">{state.bots.find((bot) => bot.id === approval.botId)?.name ?? "Agent"} · {approval.toolName}</p><time className="text-[11px] text-faint">{new Date(approval.createdAt).toLocaleString()}</time></div>
            <Button size="sm" variant="ghost" onClick={() => { open(approval.conversationId as `dm:${string}` | `room:${string}`); onClose(); }}>Open chat</Button>
          </div>
          <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-raised-2 p-2.5 text-[11.5px] text-mute">{approval.actionPreview}</pre>
          <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="danger" disabled={busy === approval.toolCallId} onClick={() => void decide(approval, false)}>Reject</Button><Button size="sm" variant="primary" disabled={busy === approval.toolCallId} onClick={() => void decide(approval, true)}>Approve once</Button></div>
        </li>
      ))}</ul>}
    </section>
    <section className="mt-6 border-t border-line pt-4">
      <h3 className="mb-2 text-[12.5px] font-medium text-mute">Audit history</h3>
      <ol className="space-y-1">{audit.slice(0, 50).map((entry) => <li key={entry.id} className="flex items-start justify-between gap-2 rounded-lg bg-raised px-3 py-2 text-[11.5px]">
        <span>{entry.actor === "user" ? "You" : state.bots.find((bot) => bot.id === entry.botId)?.name ?? "Agent"} · {entry.toolName} · {entry.decision} · {entry.result}</span><time className="shrink-0 text-faint">{new Date(entry.createdAt).toLocaleTimeString()}</time>
      </li>)}</ol>
    </section>
  </Drawer>;
}
