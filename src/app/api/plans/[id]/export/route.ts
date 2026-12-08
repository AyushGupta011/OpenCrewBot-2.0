import { getPlanDetails } from "@/lib/server/task-engine";
import { generatePlanPptx } from "@/lib/server/pptx-export";
import { boot, InputError } from "@/lib/server/service";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await boot();
    const { id } = await ctx.params;
    const details = await getPlanDetails(id);
    if (!details) return Response.json({ error: "Plan not found." }, { status: 404 });
    const bytes = await generatePlanPptx(details.plan, details.tasks);
    const body = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer]);
    return new Response(body, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation", "Content-Disposition": 'attachment; filename="opencrewbot-deliverable.pptx"', "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PowerPoint export failed.";
    return Response.json({ error: message }, { status: error instanceof InputError ? 400 : 500 });
  }
}
