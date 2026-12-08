// Types shared by the server and the browser. Everything here is plain JSON.

export type ApprovalMode = "ask" | "full";
export type PermissionLevel = "ask" | "controlled" | "full";
export interface BotPolicy {
  level: PermissionLevel;
  allowedTools: string[];
  allowedDomains: string[];
  maxActionsPerDay: number;
}

export interface BotTools {
  /** Tavily search, extract and crawl. */
  webSearch: boolean;
  /** Read and update the bot's MEMORY.md. */
  memory: boolean;
  /** Let the model write one TypeScript function that calls several tools at once. */
  codeMode: boolean;
  /** A real browser (Playwright) the bot can drive. */
  browser: boolean;
  /** The bot may stop and ask you a question with a card in chat. */
  askUser: boolean;
}

export interface Bot {
  id: string;
  name: string;
  /** Lowercase handle used for @mentions in rooms. */
  handle: string;
  title: string;
  description: string;
  capabilities: string[];
  instructions: string;
  expectedOutputFormat: string;
  emoji: string;
  color: string;
  model: string;
  tools: BotTools;
  /** Connection ids this bot may use: `composio:<toolkit>` or `mcp:<serverId>`. */
  connections: string[];
  approval: ApprovalMode;
  policy: BotPolicy;
  pinned: boolean;
  createdAt: string;
}

export type BotInput = Omit<Bot, "id" | "createdAt" | "handle" | "connections" | "capabilities" | "expectedOutputFormat" | "policy"> & { handle?: string; connections?: string[]; capabilities?: string[]; expectedOutputFormat?: string; policy?: BotPolicy };

export type RoomResponder = "auto" | "lead" | "everyone";

export interface Room {
  id: string;
  name: string;
  topic: string;
  emoji: string;
  memberIds: string[];
  leadId: string | null;
  responder: RoomResponder;
  pinned: boolean;
  workState?: "active" | "paused";
  collaborationMode?: "parallel" | "sequential";
  createdAt: string;
}

export type CollaborationKind = "delegate" | "ask" | "share_research" | "challenge" | "verify" | "intermediate_output";
export interface CollaborationMessage {
  id: string;
  roomId: string;
  planId?: string;
  fromAgentId: string;
  toAgentId?: string;
  kind: CollaborationKind;
  content: string;
  depth: number;
  mode: "LIVE" | "MOCK";
  createdAt: string;
}

export type RoomInput = Omit<Room, "id" | "createdAt">;

export type TaskStatus = "pending" | "ready" | "running" | "awaiting_approval" | "succeeded" | "failed" | "cancelled" | "timed_out" | "interrupted";
export type PlanStatus = "running" | "succeeded" | "failed" | "cancelled";

export interface ExecutionPlan {
  id: string;
  instruction: string;
  status: PlanStatus;
  output: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionTask {
  id: string;
  planId: string;
  assignedAgent: string;
  description: string;
  requiredCapabilities: string[];
  expectedOutput: string;
  dependencies: string[];
  status: TaskStatus;
  approvalRequired: boolean;
  startedAt: string | null;
  completedAt: string | null;
  output: string | null;
  error: string | null;
  retryCount: number;
  timeoutMs: number;
  retryAfter: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskEvent {
  id: string;
  taskId: string;
  planId: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export type ExecutionPlanWithTasks = ExecutionPlan & { tasks: ExecutionTask[] };

export interface ScheduledWorkflow {
  id: string;
  instruction: string;
  cron: string;
  enabled: boolean;
  nextRunAt: string;
  lastRunAt: string | null;
  lastRunStatus: "succeeded" | "failed" | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledWorkflowRun {
  id: string;
  scheduleId: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "succeeded" | "failed";
  planId: string | null;
  error: string | null;
}

/** `dm:<botId>` or `room:<roomId>`. */
export type ConversationId = string;

export interface Source {
  title: string;
  url: string;
}

export type ToolStatus = "running" | "awaiting-approval" | "done" | "error" | "denied";

export type Part =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | {
      kind: "tool";
      toolCallId: string;
      name: string;
      label: string;
      detail?: string;
      actionPreview?: string;
      status: ToolStatus;
      preview?: string;
      sources?: Source[];
    }
  | {
      kind: "question";
      toolCallId: string;
      question: string;
      options: { label: string; description?: string }[];
      answer?: string;
    };

export type MessageStatus = "streaming" | "done" | "error" | "stopped";

export interface RouteNote {
  by: "mention" | "jev" | "lead" | "everyone" | "handoff";
  confidence?: number;
}

export interface ChatMessage {
  id: string;
  conversationId: ConversationId;
  role: "user" | "bot" | "notice";
  botId?: string;
  createdAt: string;
  status: MessageStatus;
  parts: Part[];
  model?: string;
  mode?: "LIVE" | "MOCK";
  usage?: { input: number; output: number; costUsd: number | null };
  route?: RouteNote;
  error?: string;
}

export interface ConversationSummary {
  id: ConversationId;
  lastMessage?: { text: string; createdAt: string; author: string };
  running: string[];
  unread: number;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
  context: number;
  tools: boolean;
  reasoning: boolean;
  vision: boolean;
  inputPerM: number | null;
  outputPerM: number | null;
  live: boolean;
}

export interface AppStatus {
  mock: boolean;
  keys: { nebius: boolean; openai: boolean; anthropic: boolean; google: boolean; openaiCompatible: boolean; tavily: boolean; jev: boolean; browserbase: boolean; composio: boolean };
  dataDir: string;
}

/** Events the server pushes to the browser over one SSE stream. */
export type ServerEvent =
  | { type: "message"; message: ChatMessage }
  | { type: "delta"; conversationId: ConversationId; messageId: string; partIndex: number; kind: "text" | "reasoning"; delta: string }
  | { type: "running"; conversationId: ConversationId; botIds: string[] }
  | { type: "bots-changed" }
  | { type: "rooms-changed" }
  | { type: "memory-changed"; botId: string }
  /** A bot's Browserbase live view opened (url) or closed (null). */
  | { type: "browser-session"; botId: string; liveUrl: string | null }
  | { type: "connections-changed" }
  | { type: "tasks-changed"; planId: string }
  | { type: "schedules-changed" };

/** An app from Composio's catalog, with this install's connection state. */
export interface ComposioApp {
  slug: string;
  name: string;
  logo?: string;
  connected: boolean;
}

/** A remote MCP server you added. The token never leaves the server. */
export interface McpServer {
  id: string;
  name: string;
  url: string;
  hasToken: boolean;
  headerNames: string[];
}

export interface ConnectionsState {
  composio: { enabled: boolean; apps: ComposioApp[]; error?: string };
  mcpServers: McpServer[];
  integrations?: { id: string; name: string; kind: "composio" | "mcp" | "builtin"; mode: "LIVE" | "MOCK"; evidence: string }[];
}

/** Something a bot can be given access to. */
export interface ConnectionOption {
  id: string;
  name: string;
  kind: "composio" | "mcp";
  logo?: string;
}
