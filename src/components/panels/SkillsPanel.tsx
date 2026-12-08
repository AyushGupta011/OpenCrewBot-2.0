"use client";

import { useEffect, useState } from "react";
import { api, type SkillSummary } from "@/lib/client/api";
import { Button, Drawer } from "../ui";
import { useApp } from "../OpenCrewBotApp";

export function SkillsPanel({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [skills, setSkills] = useState<SkillSummary[]>([]);
  const [loaded, setLoaded] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => { const result = await api.skills(); setSkills(result.skills); };
  useEffect(() => { const initial = window.setTimeout(() => void refresh().catch((error) => toast(error instanceof Error ? error.message : "Couldn't load skills.")), 0); return () => window.clearTimeout(initial); }, [toast]);
  const add = async () => {
    setBusy(true);
    try { await api.addSkill({ name, description, instructions }); await refresh(); setName(""); setDescription(""); setInstructions(""); toast("Skill added. Agents can load it without restarting."); }
    catch (error) { toast(error instanceof Error ? error.message : "Couldn't add skill."); }
    finally { setBusy(false); }
  };
  return <Drawer title="Skills and tools" onClose={onClose}>
    <p className="text-[13px] leading-relaxed text-mute">The prompt receives only this short index. Agents load full SKILL.md instructions when needed. Custom skills are saved as Markdown under the local data directory.</p>
    <ul className="mt-4 space-y-2">{skills.map((skill) => <li key={skill.slug} className="rounded-xl bg-raised p-3"><div className="flex items-start justify-between gap-2"><div><p className="text-[13px] font-medium">{skill.name} <span className="ml-1 text-[10px] uppercase text-faint">{skill.source}</span></p><p className="mt-1 text-[12px] text-mute">{skill.description}</p></div><Button size="sm" onClick={() => void api.loadSkill(skill.slug).then((result) => setLoaded(result.content)).catch((error) => toast(error instanceof Error ? error.message : "Couldn't load skill."))}>View</Button></div></li>)}</ul>
    {loaded && <pre className="mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-xl bg-raised p-3 text-[11px]">{loaded}</pre>}
    <section className="mt-5 border-t border-line pt-4"><h3 className="text-[13px] font-medium">Add a skill</h3>
      <input aria-label="Skill name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="mt-2 w-full rounded-xl bg-raised px-3 py-2 text-[13px]" />
      <input aria-label="Skill description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description for the prompt index" className="mt-2 w-full rounded-xl bg-raised px-3 py-2 text-[13px]" />
      <textarea aria-label="Skill instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions saved in SKILL.md" rows={6} className="mt-2 w-full rounded-xl bg-raised p-3 text-[12px]" />
      <div className="mt-2 flex justify-end"><Button variant="primary" disabled={busy || !name.trim() || !description.trim() || !instructions.trim()} onClick={() => void add()}>{busy ? "Adding…" : "Add skill"}</Button></div>
    </section>
  </Drawer>;
}
