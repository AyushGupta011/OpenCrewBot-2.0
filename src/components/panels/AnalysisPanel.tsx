"use client";

import { useState } from "react";
import { api, type AnalysisResult } from "@/lib/client/api";
import { Drawer } from "../ui";
import { useApp } from "../OpenCrewBotApp";

function encode(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

function Chart({ result }: { result: AnalysisResult }) {
  const max = Math.max(1, ...result.chart.values.map((value) => Math.abs(value)));
  return <div className="mt-3 rounded-xl bg-raised p-3"><h3 className="text-[12px] font-medium">{result.chart.title}</h3><div className="mt-3 space-y-2">{result.chart.labels.map((label, index) => <div key={`${label}:${index}`} className="grid grid-cols-[6rem_1fr_5rem] items-center gap-2 text-[11px]"><span className="truncate text-mute" title={label}>{label}</span><div className="h-3 rounded bg-raised-2"><div className="h-3 rounded bg-accent" style={{ width: `${Math.max(2, Math.abs(result.chart.values[index]) / max * 100)}%` }} /></div><span className="text-right tabular-nums">{result.chart.values[index].toLocaleString()}</span></div>)}</div></div>;
}

export function AnalysisPanel({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const analyze = async (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast("Choose a CSV or XLSX under 5 MB."); return; }
    setBusy(true);
    try {
      const contentBase64 = encode(new Uint8Array(await file.arrayBuffer()));
      const output = await api.analyzeFile({ fileName: file.name, contentBase64 });
      setResult(output);
    } catch (error) { toast(error instanceof Error ? error.message : "Couldn't analyze that file."); }
    finally { setBusy(false); }
  };
  return <Drawer title="Spreadsheet analysis" onClose={onClose}>
    <p className="text-[13px] leading-relaxed text-mute">Upload a CSV or XLSX file. The server computes numeric statistics and grouped totals from the cells, saves the result and shows the chart below.</p>
    <label className="mt-4 block rounded-xl border border-dashed border-line-strong bg-raised p-4 text-center text-[13px] text-mute">{busy ? "Analyzing…" : "Choose a .csv or .xlsx file"}<input aria-label="Spreadsheet file" className="mt-2 block w-full text-[12px]" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(event) => void analyze(event.target.files?.[0])} /></label>
    {result && <section className="mt-4"><div className="flex items-center justify-between"><h2 className="text-[14px] font-medium">{result.fileName}</h2><span className="rounded-full bg-ok/15 px-2 py-1 text-[10px] font-semibold tracking-wide text-ok">{result.mode}</span></div><p className="mt-1 text-[11px] text-mute">{result.rowCount.toLocaleString()} rows · {result.columns.length} columns · computed from uploaded cells</p>
      <Chart result={result} />
      <h3 className="mt-4 mb-2 text-[12px] font-medium">Numeric columns</h3><div className="overflow-x-auto"><table className="w-full text-left text-[11px]"><thead><tr className="text-faint"><th className="p-1">Column</th><th className="p-1">Count</th><th className="p-1">Sum</th><th className="p-1">Mean</th><th className="p-1">Min / max</th></tr></thead><tbody>{result.statistics.map((row) => <tr key={row.column} className="border-t border-line"><td className="p-1.5">{row.column}</td><td className="p-1.5">{row.count}</td><td className="p-1.5">{row.sum.toLocaleString()}</td><td className="p-1.5">{row.mean.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td><td className="p-1.5">{row.min.toLocaleString()} / {row.max.toLocaleString()}</td></tr>)}</tbody></table></div>
    </section>}
  </Drawer>;
}
