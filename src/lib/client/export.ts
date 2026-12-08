import type { ExecutionPlan, ExecutionTask } from "@/lib/shared/types";

function mode(output: string | null): string {
  const matched = output?.match(/^\[(LIVE|MOCK)\]/)?.[1];
  return matched ?? "UNLABELLED";
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function exportPlanMarkdown(plan: ExecutionPlan, tasks: ExecutionTask[]): string {
  const taskSections = tasks.map((task,index) => [
    `### ${index+1}. ${task.description}`, "", `Status: ${task.status} · Mode: ${mode(task.output)}`,
    ...(task.output ? ["", task.output] : []), ...(task.error ? ["", `Failure: ${task.error}`] : []),
  ].join("\n"));
  return [`# ${plan.instruction}`, "", `Plan status: ${plan.status}`, `Updated: ${plan.updatedAt}`, "", ...(plan.output ? [`## Consolidated result`, "", plan.output, ""] : []), ...(plan.error ? [`## Plan error`, "", plan.error, ""] : []), `## Task results`, "", ...taskSections].join("\n");
}

export function exportPlanHtml(plan: ExecutionPlan, tasks: ExecutionTask[]): string {
  const items = tasks.map((task,index) => `<section><h2>${index+1}. ${escapeHtml(task.description)}</h2><p>Status: ${escapeHtml(task.status)} · Mode: ${escapeHtml(mode(task.output))}</p>${task.output ? `<pre>${escapeHtml(task.output)}</pre>` : ""}${task.error ? `<p class="error">Failure: ${escapeHtml(task.error)}</p>` : ""}</section>`).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(plan.instruction)}</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#20242b}pre{white-space:pre-wrap;background:#f3f4f6;padding:16px;border-radius:8px}.error{color:#a12626}section{border-top:1px solid #ddd;padding:12px 0}</style></head><body><h1>${escapeHtml(plan.instruction)}</h1><p>Plan status: ${escapeHtml(plan.status)} · Updated ${escapeHtml(plan.updatedAt)}</p>${plan.output ? `<h2>Consolidated result</h2><pre>${escapeHtml(plan.output)}</pre>` : ""}${plan.error ? `<p class="error">${escapeHtml(plan.error)}</p>` : ""}<h2>Task results</h2>${items}</body></html>`;
}

export function downloadTextFile(name: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click(); URL.revokeObjectURL(url);
}

export function downloadBlobFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click(); URL.revokeObjectURL(url);
}
