import PptxGenJS from "pptxgenjs";
import type { ExecutionPlan, ExecutionTask } from "@/lib/shared/types";

function storedMode(output: string | null): "LIVE" | "MOCK" | "UNLABELLED" {
  return output?.match(/^\[(LIVE|MOCK)\]/)?.[1] as "LIVE" | "MOCK" | undefined ?? "UNLABELLED";
}

export async function generatePlanPptx(plan: ExecutionPlan, tasks: ExecutionTask[]): Promise<Uint8Array> {
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.author = "OpenCrewBot";
  deck.subject = "Execution plan deliverable";
  deck.title = plan.instruction.slice(0, 120);
  deck.theme = { headFontFace: "Aptos Display", bodyFontFace: "Aptos" };
  const addTitle = (slide: PptxGenJS.Slide, title: string, subtitle?: string) => {
    slide.background = { color: "101820" };
    slide.addText(title, { x: 0.7, y: 0.55, w: 12, h: 1.0, fontFace: "Aptos Display", fontSize: 30, bold: true, color: "F5F7FA", breakLine: false, margin: 0 });
    if (subtitle) slide.addText(subtitle, { x: 0.72, y: 1.62, w: 11.6, h: 0.5, fontFace: "Aptos", fontSize: 14, color: "A8B6C5", margin: 0 });
  };
  const overview = deck.addSlide();
  addTitle(overview, plan.instruction, `Plan ${plan.status} · Updated ${new Date(plan.updatedAt).toLocaleString()}`);
  overview.addText("Consolidated result", { x: 0.72, y: 2.35, w: 11, h: 0.45, fontFace: "Aptos", fontSize: 18, bold: true, color: "87D3AD", margin: 0 });
  overview.addText(plan.output || plan.error || "No consolidated output is available yet.", { x: 0.72, y: 2.95, w: 11.7, h: 3.7, fontFace: "Aptos", fontSize: 17, color: "D7E0E8", breakLine: false, valign: "top", margin: 0.08, paraSpaceAfter: 8 });
  for (const [index, task] of tasks.entries()) {
    const slide = deck.addSlide();
    addTitle(slide, `${index + 1}. ${task.description}`, `${task.status} · ${storedMode(task.output)} · Retries ${task.retryCount}`);
    slide.addText(task.output || "No task output was recorded.", { x: 0.72, y: 2.35, w: 11.7, h: 3.7, fontFace: "Aptos", fontSize: 17, color: "D7E0E8", valign: "top", breakLine: false, margin: 0.08 });
    if (task.error) slide.addText(`Failure: ${task.error}`, { x: 0.72, y: 6.25, w: 11.7, h: 0.5, fontFace: "Aptos", fontSize: 13, color: "FF9B9B", margin: 0 });
  }
  const output = await deck.write({ outputType: "nodebuffer" });
  if (!(output instanceof Uint8Array)) throw new Error("PowerPoint export did not return file bytes.");
  return output;
}
