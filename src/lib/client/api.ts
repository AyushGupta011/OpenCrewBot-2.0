import type {
  AppStatus,
  Bot,
  BotInput,
  ChatMessage,
  ComposioApp,
  ConnectionsState,
  ConversationId,
  ConversationSummary,
  McpServer,
  ModelOption,
  Room,
  RoomInput,
  ExecutionPlan,
  ExecutionPlanWithTasks,
  ExecutionTask,
  TaskEvent,
  ScheduledWorkflow,
  ScheduledWorkflowRun,
} from "@/lib/shared/types";

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const conv = (id: ConversationId) => `/api/conversations/${encodeURIComponent(id)}`;

export interface Bootstrap {
  status: AppStatus;
  bots: Bot[];
  rooms: Room[];
  conversations: ConversationSummary[];
  models: ModelOption[];
  /** botId → Browserbase live view URL for bots with an open browser. */
  liveViews: Record<string, string>;
}

export type MemoryScope = "agent" | "room" | "project" | "preferences" | "decisions" | "task";
export interface MemoryCatalogItem { scope: MemoryScope; scopeId: string; label: string }
export interface SkillSummary { slug: string; name: string; description: string; source: "built-in" | "custom" }
export interface AnalysisResult {
  id: string;
  mode: "LIVE" | "MOCK";
  fileName: string; rowCount: number; columns: string[];
  statistics: { column: string; count: number; sum: number; mean: number; min: number; max: number }[];
  groups: { label: string; count: number; value: number }[];
  chart: { title: string; labels: string[]; values: number[] };
}

export const api = {
  bootstrap: () => call<Bootstrap>("/api/bootstrap"),
  models: (refresh = false) => call<{ models: ModelOption[] }>(`/api/models${refresh ? "?refresh=1" : ""}`),
  createBot: (input: BotInput) => call<{ bot: Bot }>("/api/bots", { method: "POST", json: input }),
  draftAgent: (request: string) => call<{ spec: BotInput; mock: boolean }>("/api/bots", { method: "POST", json: { mode: "draft", request } }),
  updateBot: (id: string, patch: Partial<BotInput>) => call<{ bot: Bot }>(`/api/bots/${id}`, { method: "PATCH", json: patch }),
  deleteBot: (id: string) => call(`/api/bots/${id}`, { method: "DELETE" }),
  getMemory: (id: string) => call<{ content: string; path: string; limit: { lines: number; bytes: number } }>(`/api/bots/${id}/memory`),
  saveMemory: (id: string, content: string) => call<{ content: string }>(`/api/bots/${id}/memory`, { method: "PUT", json: { content } }),
  memoryCatalog: () => call<{ catalog: MemoryCatalogItem[]; events: { id: string; scope: string; scopeId: string; action: string; what: string; why: string; createdAt: string }[] }>("/api/memory"),
  memory: (scope: MemoryScope, scopeId: string) => call<{ selected: { scope: MemoryScope; scopeId: string; content: string } }>(`/api/memory?scope=${scope}&scopeId=${encodeURIComponent(scopeId)}`),
  saveScopedMemory: (scope: MemoryScope, scopeId: string, content: string) => call<{ content: string }>("/api/memory", { method: "PUT", json: { scope, scopeId, content } }),
  skills: () => call<{ skills: SkillSummary[] }>("/api/skills"),
  addSkill: (input: { name: string; description: string; instructions: string }) => call<{ skill: SkillSummary }>("/api/skills", { method: "POST", json: input }),
  loadSkill: (slug: string) => call<{ content: string }>(`/api/skills/${encodeURIComponent(slug)}`),
  analyzeFile: (input: { fileName: string; contentBase64: string }) => call<AnalysisResult>("/api/analysis", { method: "POST", json: input }),
  analysisRuns: () => call<{ runs: AnalysisResult[] }>("/api/analysis"),
  createRoom: (input: RoomInput) => call<{ room: Room }>("/api/rooms", { method: "POST", json: input }),
  proposeRoom: (instruction: string) => call<{ proposal: RoomInput }>("/api/rooms/propose", { method: "POST", json: { instruction } }),
  setRoomState: (id: string, workState: "active" | "paused") => call<{ room: Room }>(`/api/rooms/${id}/state`, { method: "POST", json: { workState } }),
  collaboration: (id: string) => call<{ messages: import("@/lib/shared/types").CollaborationMessage[] }>(`/api/rooms/${id}/collaboration`),
  updateRoom: (id: string, patch: Partial<RoomInput>) => call<{ room: Room }>(`/api/rooms/${id}`, { method: "PATCH", json: patch }),
  deleteRoom: (id: string) => call(`/api/rooms/${id}`, { method: "DELETE" }),
  schedules: () => call<{ schedules: ScheduledWorkflow[]; runs: Record<string, ScheduledWorkflowRun[]> }>("/api/schedules"),
  createSchedule: (instruction: string, cron: string) => call<{ schedule: ScheduledWorkflow }>("/api/schedules", { method: "POST", json: { instruction, cron } }),
  setScheduleEnabled: (id: string, enabled: boolean) => call(`/api/schedules/${id}`, { method: "PATCH", json: { enabled } }),
  runScheduleNow: (id: string) => call(`/api/schedules/${id}/run`, { method: "POST" }),
  deleteSchedule: (id: string) => call(`/api/schedules/${id}`, { method: "DELETE" }),
  messages: (id: ConversationId) => call<{ messages: ChatMessage[]; running: string[] }>(`${conv(id)}/messages`),
  send: (id: ConversationId, text: string) => call<{ message: ChatMessage }>(`${conv(id)}/messages`, { method: "POST", json: { text } }),
  approve: (id: ConversationId, botId: string, toolCallId: string, approve: boolean) =>
    call(`${conv(id)}/approval`, { method: "POST", json: { botId, toolCallId, approve } }),
    approvals: () => call<{ approvals: { toolCallId: string; conversationId: string; botId: string; toolName: string; actionPreview: string; status: string; createdAt: string }[]; audit: { id: string; botId: string; toolName: string; actor: string; decision: string; result: string; createdAt: string }[] }>("/api/approvals"),
    decideApproval: (input: { conversationId: string; botId: string; toolCallId: string; approve: boolean }) => call("/api/approvals", { method: "POST", json: input }),
  answer: (id: ConversationId, botId: string, toolCallId: string, answer: string) =>
    call(`${conv(id)}/answer`, { method: "POST", json: { botId, toolCallId, answer } }),
  stop: (id: ConversationId) => call(`${conv(id)}/stop`, { method: "POST" }),
  clear: (id: ConversationId) => call(`${conv(id)}/clear`, { method: "POST" }),
  read: (id: ConversationId) => call(`${conv(id)}/read`, { method: "POST" }),
  connections: () => call<ConnectionsState>("/api/connections"),
  searchApps: (q: string) => call<{ apps: ComposioApp[] }>(`/api/connections/composio/search?q=${encodeURIComponent(q)}`),
  connectApp: (slug: string) => call<{ redirectUrl: string }>("/api/connections/composio/connect", { method: "POST", json: { slug } }),
  disconnectApp: (slug: string) => call("/api/connections/composio/disconnect", { method: "POST", json: { slug } }),
  connectionsChanged: () => call("/api/connections/changed", { method: "POST" }),
  addMcpServer: (input: { name: string; url: string; token?: string; headers?: Record<string, string> }) =>
    call<{ server: McpServer }>("/api/connections/mcp", { method: "POST", json: input }),
  removeMcpServer: (id: string) => call(`/api/connections/mcp/${id}`, { method: "DELETE" }),
  testMcpServer: (id: string) => call<{ tools: number }>(`/api/connections/mcp/${id}/test`, { method: "POST" }),
  plans: () => call<{ plans: ExecutionPlanWithTasks[] }>("/api/plans"),
  draftPlan: (instruction: string) => call<{ plan: { tasks: { id: string; description: string; requiredCapabilities: string[]; assignedAgent: string; dependencies: string[]; approvalRequired: boolean; expectedOutput: string }[] }; roomProposal: RoomInput; mock: boolean; plannerAgent: string }>("/api/plans", { method: "POST", json: { instruction, mode: "draft" } }),
  plan: (id: string) => call<{ plan: ExecutionPlan; tasks: ExecutionTask[]; events: TaskEvent[] }>(`/api/plans/${id}`),
  createPlan: (input: { instruction: string; tasks: { key: string; assignedAgent: string; description: string; requiredCapabilities?: string[]; expectedOutput?: string; dependencies?: string[]; approvalRequired?: boolean; timeoutMs?: number }[] }) => call<{ plan: ExecutionPlan; tasks: ExecutionTask[] }>("/api/plans", { method: "POST", json: input }),
  cancelPlan: (id: string) => call(`/api/plans/${id}/cancel`, { method: "POST" }),
  resumePlan: (id: string) => call(`/api/plans/${id}/resume`, { method: "POST" }),
    replan: (id: string, instruction: string, changes: { taskId: string; action: "keep" | "cancel" | "modify"; description?: string }[]) => call(`/api/plans/${id}/replan`, { method: "POST", json: { instruction, changes } }),
  cancelTask: (planId: string, taskId: string) => call(`/api/plans/${planId}/tasks/${taskId}/cancel`, { method: "POST" }),
  retryTask: (planId: string, taskId: string) => call(`/api/plans/${planId}/tasks/${taskId}/retry`, { method: "POST" }),
  approveTask: (planId: string, taskId: string, approve: boolean) => call(`/api/plans/${planId}/tasks/${taskId}/approval`, { method: "POST", json: { approve } }),
};
