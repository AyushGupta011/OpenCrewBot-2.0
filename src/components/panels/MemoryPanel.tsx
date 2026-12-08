"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type MemoryCatalogItem } from "@/lib/client/api";
import { Button, Drawer } from "../ui";
import { useApp } from "../OpenCrewBotApp";

export function MemoryPanel({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [catalog, setCatalog] = useState<MemoryCatalogItem[]>([]);
  const [selected, setSelected] = useState<MemoryCatalogItem | null>(null);
  const [content, setContent] = useState("");
  const [events, setEvents] = useState<{ id: string; scope: string; scopeId: string; action: string; what: string; why: string; createdAt: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const loadFile = useCallback(async (item: MemoryCatalogItem) => {
    try { const result = await api.memory(item.scope, item.scopeId); setSelected(item); setContent(result.selected.content); }
    catch (error) { toast(error instanceof Error ? error.message : "Couldn't load memory."); }
  }, [toast]);
  useEffect(() => {
    void api.memoryCatalog().then((result) => { setCatalog(result.catalog); setEvents(result.events); if (result.catalog[0]) void loadFile(result.catalog[0]); })
      .catch((error) => toast(error instanceof Error ? error.message : "Couldn't load the memory catalogue."));
  }, [loadFile, toast]);
  const save = async () => {
    if (!selected) return;
    setBusy(true);
    try { await api.saveScopedMemory(selected.scope, selected.scopeId, content); const result = await api.memoryCatalog(); setEvents(result.events); toast("Memory saved with an audit entry."); }
    catch (error) { toast(error instanceof Error ? error.message : "Couldn't save memory."); }
    finally { setBusy(false); }
  };
  return <Drawer title="Memory manager" onClose={onClose}>
    <p className="text-[13px] leading-relaxed text-mute">Memory is stored as Markdown and read from disk for each agent turn. New agent entries record what was remembered, when, and the source or reason.</p>
    <label className="mt-4 block text-[12px] text-faint">Memory file<select className="mt-1 w-full rounded-xl bg-raised px-3 py-2.5 text-[13px] text-ink" value={selected ? `${selected.scope}:${selected.scopeId}` : ""} onChange={(event) => { const item = catalog.find((row) => `${row.scope}:${row.scopeId}` === event.target.value); if (item) void loadFile(item); }}>
      {catalog.map((item) => <option key={`${item.scope}:${item.scopeId}`} value={`${item.scope}:${item.scopeId}`}>{item.label}</option>)}
    </select></label>
    <textarea aria-label="Memory Markdown" value={content} onChange={(event) => setContent(event.target.value)} rows={17} className="mt-3 w-full resize-y rounded-xl bg-raised p-3 font-mono text-[12px] leading-relaxed ring-1 ring-line focus:outline-none focus:ring-accent" />
    <div className="mt-3 flex justify-end"><Button variant="primary" disabled={!selected || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save Markdown"}</Button></div>
    <section className="mt-5 border-t border-line pt-4"><h3 className="mb-2 text-[12px] font-medium text-mute">Recent provenance events</h3><ol className="space-y-2">{events.slice(0, 12).map((event) => <li key={event.id} className="rounded-xl bg-raised p-2.5 text-[11px]"><p className="font-medium">{event.scope} · {event.action} · {new Date(event.createdAt).toLocaleString()}</p><p className="mt-1 text-mute">What: {event.what}</p><p className="text-faint">Why: {event.why}</p></li>)}</ol></section>
  </Drawer>;
}
