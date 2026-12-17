"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import type { Bot, BotInput } from "@/lib/shared/types";
import { useApp } from "./OpenCrewBotApp";
import { ModelPicker } from "./ModelPicker";
import { Button, Drawer, Field, Mascot, Segmented, Toggle, inputClass } from "./ui";

export const BOT_COLORS = ["#3b82f6", "#f59e0b", "#ec4899", "#22c55e", "#8b5cf6", "#14b8a6", "#ef4444", "#eab308", "#f4f4f4"];

function blankBot(defaultModel: string): BotInput {
  return {
    name: "",
    title: "",
    description: "",
    capabilities: [],
    expectedOutputFormat: "Answer with a concise result and state important uncertainty.",
    instructions: "",
    emoji: "",
    color: BOT_COLORS[Math.floor(Math.random() * BOT_COLORS.length)],
    model: defaultModel,
    tools: { webSearch: true, memory: true, codeMode: false, browser: false, askUser: true },
    approval: "ask",
    policy: { level: "ask", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 },
    pinned: false,
  };
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label="Color">
      {BOT_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Color ${c}`}
          onClick={() => onChange(c)}
          className={clsx(
            "flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110",
            value === c && "ring-2 ring-white ring-offset-2 ring-offset-side",
          )}
          style={{ background: c }}
        >
          {value === c && <Check size={14} className={c === "#f4f4f4" ? "text-black" : "text-white"} />}
        </button>
      ))}
    </div>
  );
}

/** Create or edit a bot. In edit mode the save bar appears only once something changes. */
export function BotForm({ bot, onDone }: { bot?: Bot; onDone?: (bot: Bot) => void }) {
  const { state, open, toast } = useApp();
  const defaultModel = state.models.find((m) => m.id === "MiniMaxAI/MiniMax-M3")?.id ?? state.models[0]?.id ?? "MiniMaxAI/MiniMax-M3";
  const [initial, setInitial] = useState<BotInput>(() => (bot ? { ...bot } : blankBot(defaultModel)));
  const [form, setForm] = useState<BotInput>(initial);
  const [agentRequest, setAgentRequest] = useState("");
  const [agentDraftIsMock, setAgentDraftIsMock] = useState(false);
  const [saving, setSaving] = useState(false);
  const keys = state.status?.keys;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const set = <K extends keyof BotInput>(k: K, v: BotInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setTool = (k: keyof BotInput["tools"], v: boolean) => setForm((f) => ({ ...f, tools: { ...f.tools, [k]: v } }));

  const save = async () => {
    setSaving(true);
    try {
      if (bot) {
        const { bot: saved } = await api.updateBot(bot.id, form);
        setInitial({ ...saved });
        setForm({ ...saved });
        toast("Saved. Changes apply from the next reply.");
        onDone?.(saved);
      } else {
        const { bot: created } = await api.createBot(form);
        open(`dm:${created.id}`);
        onDone?.(created);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const draftAgent = async () => {
    if (!agentRequest.trim()) { toast("Describe the agent you want to create."); return; }
    setSaving(true);
    try {
      const result = await api.draftAgent(agentRequest.trim());
      setForm((current) => ({ ...current, ...result.spec }));
      setAgentDraftIsMock(result.mock);
      toast(result.mock ? "MOCK agent draft created. Review each field before saving." : "Agent draft ready. Review each field before saving.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't draft the agent.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!bot || !window.confirm(`Delete ${bot.name}? Its chat and MEMORY.md are deleted too.`)) return;
    try {
      await api.deleteBot(bot.id);
      open(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't delete.");
    }
  };

  return (
    <div className="flex flex-col">
      <div className="space-y-5">
        {!bot && (
          <div className="flex flex-col items-center gap-4 pt-1">
            <Mascot color={form.color} size={72} />
            <ColorPicker value={form.color} onChange={(c) => set("color", c)} />
          </div>
        )}
        {bot && (
          <Field label="Color">
            <ColorPicker value={form.color} onChange={(c) => set("color", c)} />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            <input className={inputClass} value={form.name} maxLength={40} onChange={(e) => set("name", e.target.value)} placeholder="Scout" />
          </Field>
          <Field label="Role">
            <input className={inputClass} value={form.title} maxLength={40} onChange={(e) => set("title", e.target.value)} placeholder="Research" />
          </Field>
        </div>
        {bot && (
          <Field label="Handle" hint="For @mentions in rooms.">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[14px] text-faint">@</span>
              <input
                className={clsx(inputClass, "pl-7")}
                value={form.handle ?? bot.handle}
                onChange={(e) => set("handle", e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
              />
            </div>
          </Field>
        )}
        <Field label="What it's for" hint="One line. Rooms use it to decide who answers.">
          <input
            className={inputClass}
            value={form.description}
            maxLength={200}
            onChange={(e) => set("description", e.target.value)}
            placeholder="Finds things out on the web and comes back with sourced answers."
          />
        </Field>
        <Field label="Capabilities" hint="Comma-separated skills used by the Chief of Staff to assign tasks.">
          <input className={inputClass} value={(form.capabilities ?? []).join(", ")} onChange={(e) => set("capabilities", e.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="research, source evaluation, writing" />
        </Field>
        <Field label="Instructions" hint="How it should work and talk. Part of its system prompt.">
          <textarea
            className={clsx(inputClass, "min-h-28 resize-y leading-relaxed")}
            value={form.instructions}
            onChange={(e) => set("instructions", e.target.value)}
            placeholder="Research before answering anything time-sensitive. Cite the URLs you used."
          />
        </Field>
        <Field label="Describe an agent to draft" hint="The draft fills this form. Review it and save to add the agent to the workspace.">
          <textarea className={clsx(inputClass, "min-h-20 resize-y")} value={agentRequest} onChange={(e) => setAgentRequest(e.target.value)} placeholder="Create an agent that compares technical proposals against stated requirements and flags unsupported claims." />
        </Field>
        <Button variant="secondary" onClick={() => void draftAgent()} disabled={saving || !agentRequest.trim()}>{saving ? "Drafting…" : "Draft agent settings"}</Button>
        {agentDraftIsMock && <p className="rounded-xl bg-warn/10 px-3 py-2 text-[12px] text-warn">MOCK agent draft: the local fallback copied your description into a least-privilege template. It did not use a live model.</p>}
        <Field label="Expected output" hint="The format or level of detail this agent should return.">
          <input className={inputClass} value={form.expectedOutputFormat ?? ""} maxLength={1000} onChange={(e) => set("expectedOutputFormat", e.target.value)} placeholder="A concise report with sources and open questions" />
        </Field>

        {/* Not a <label>: the picker holds buttons and its own search field. */}
        <div>
          <span className="mb-1.5 block text-[12.5px] font-medium text-mute">Model</span>
          <ModelPicker value={form.model} onChange={(id) => set("model", id)} />
          <span className="mt-1.5 block text-[12px] leading-snug text-faint">
            {state.status?.mock ? "MOCK mode: replies use the local fallback because no live model provider is configured." : "LIVE mode: replies use the selected configured model provider."}
          </span>
        </div>

        <div>
          <span className="mb-1.5 block text-[12.5px] font-medium text-mute">Tools</span>
          <div className="divide-y divide-line rounded-2xl bg-raised px-4">
            <Toggle
              label="Web search"
              hint={keys?.tavily ? "Tavily search, page reading and site crawls." : "Tavily. Needs TAVILY_API_KEY."}
              checked={form.tools.webSearch}
              onChange={(v) => setTool("webSearch", v)}
            />
            <Toggle label="Memory" hint="Reads and updates its own MEMORY.md." checked={form.tools.memory} onChange={(v) => setTool("memory", v)} />
            <Toggle
              label="Code mode"
              hint="Writes one TypeScript function that calls several tools at once, in a sandbox."
              checked={form.tools.codeMode}
              onChange={(v) => setTool("codeMode", v)}
            />
            <Toggle
              label="Browser"
              hint={keys?.browserbase ? "A Browserbase cloud browser you can watch live." : "Browserbase. Needs BROWSERBASE_API_KEY."}
              checked={form.tools.browser}
              onChange={(v) => setTool("browser", v)}
            />
            <Toggle label="Ask me questions" hint="Can pause and ask you with a card in chat." checked={form.tools.askUser} onChange={(v) => setTool("askUser", v)} />
          </div>
        </div>

        <Field label="Approval">
          <Segmented
            value={form.policy?.level ?? (form.approval === "full" ? "full" : "ask")}
            onChange={(v) => setForm((current) => ({ ...current, approval: v === "full" ? "full" : "ask", policy: { ...(current.policy ?? { allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 }), level: v as "ask" | "controlled" | "full" } }))}
            options={[
              { value: "ask", label: "Ask first", hint: "Every non-read action requires your approval." },
              { value: "controlled", label: "Controlled", hint: "Only allowlisted tools and domains run, within the daily limit." },
              { value: "full", label: "Full access", hint: "Acts without asking." },
            ]}
          />
        </Field>
        {form.policy?.level === "controlled" && <div className="space-y-3 rounded-xl border border-line p-3">
          <Field label="Allowed tool names" hint="Comma-separated exact tool ids, for example web_search, memory_add, COMPOSIO_MULTI_EXECUTE_TOOL.">
            <input className={inputClass} value={form.policy.allowedTools.join(", ")} onChange={(event) => setForm((current) => ({ ...current, policy: { ...(current.policy ?? { level: "controlled", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 }), allowedTools: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } }))} />
          </Field>
          <Field label="Allowed domains" hint="Optional, comma-separated domains. Subdomains are included. A tool with a URL is rejected when its host is outside this list.">
            <input className={inputClass} value={form.policy.allowedDomains.join(", ")} onChange={(event) => setForm((current) => ({ ...current, policy: { ...(current.policy ?? { level: "controlled", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 }), allowedDomains: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } }))} />
          </Field>
          <Field label="Maximum actions per 24 hours" hint="Zero means no numeric cap.">
            <input type="number" min={0} max={100000} className={inputClass} value={form.policy.maxActionsPerDay} onChange={(event) => setForm((current) => ({ ...current, policy: { ...(current.policy ?? { level: "controlled", allowedTools: [], allowedDomains: [], maxActionsPerDay: 0 }), maxActionsPerDay: Number(event.target.value) } }))} />
          </Field>
        </div>}

        {bot && (
          <div className="pt-2">
            <Button variant="danger" size="sm" onClick={remove}>
              Delete bot
            </Button>
          </div>
        )}
      </div>

      {(dirty || !bot) && (
        <div className="sticky bottom-0 -mx-5 mt-5 flex items-center justify-end gap-2 border-t border-line bg-side px-5 py-3">
          {bot && (
            <Button variant="ghost" onClick={() => setForm(initial)}>
              Discard
            </Button>
          )}
          <Button variant="primary" onClick={save} disabled={saving || !form.name.trim() || (bot && !dirty)}>
            {saving ? "Saving…" : bot ? "Save changes" : "Create bot"}
          </Button>
        </div>
      )}
    </div>
  );
}

export function NewBotDrawer({ onClose }: { onClose: () => void }) {
  return (
    <Drawer title="New bot" onClose={onClose}>
      <BotForm onDone={onClose} />
    </Drawer>
  );
}

/** The bot's MEMORY.md, editable, refreshed live when the bot writes to it. */
export function MemoryEditor({ bot }: { bot: Bot }) {
  const { state, toast } = useApp();
  const [content, setContent] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [meta, setMeta] = useState<{ path: string; limit: { lines: number; bytes: number } } | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = content !== null && content !== saved;
  const version = state.memoryVersion[bot.id] ?? 0;

  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // Load, and reload when the bot writes to its memory unless you have unsaved edits.
  useEffect(() => {
    if (dirtyRef.current) return;
    let cancelled = false;
    api
      .getMemory(bot.id)
      .then((data) => {
        if (cancelled) return;
        setSaved(data.content);
        setContent(data.content);
        setMeta({ path: data.path, limit: data.limit });
      })
      .catch((error) => toast(error instanceof Error ? error.message : "Couldn't load memory."));
    return () => {
      cancelled = true;
    };
  }, [bot.id, version, toast]);

  const save = async () => {
    if (content === null) return;
    setSaving(true);
    try {
      const data = await api.saveMemory(bot.id, content);
      setSaved(data.content);
      setContent(data.content);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't save memory.");
    } finally {
      setSaving(false);
    }
  };

  const lines = content ? content.trimEnd().split("\n").length : 0;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-[13px] leading-relaxed text-mute">
        {bot.name} reads this at the start of every turn and keeps it up to date. It&apos;s plain Markdown, so edit away.
      </p>
      {!bot.tools.memory && (
        <p className="rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">Memory is off for this bot, so this file isn&apos;t loaded.</p>
      )}
      <textarea
        value={content ?? ""}
        onChange={(e) => setContent(e.target.value)}
        disabled={content === null}
        spellCheck={false}
        aria-label="MEMORY.md"
        className={clsx(inputClass, "h-[50vh] min-h-[240px] resize-y rounded-2xl p-4 font-mono text-[12.5px] leading-relaxed")}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[12px] text-faint" title={meta?.path}>
          MEMORY.md · {lines} {lines === 1 ? "line" : "lines"}
          {meta && lines > meta.limit.lines ? ` · first ${meta.limit.lines} load` : ""}
        </span>
        <span className="flex shrink-0 gap-2">
          {dirty && (
            <Button size="sm" variant="ghost" onClick={() => setContent(saved)}>
              Revert
            </Button>
          )}
          <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={save}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </span>
      </div>
    </div>
  );
}
