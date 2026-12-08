import { body, handle } from "@/lib/server/http";
import { analyzeSpreadsheet } from "@/lib/server/data-analysis";
import { listAnalysisRuns, saveAnalysisRun } from "@/lib/server/db";

export async function GET() {
  return handle(async () => ({ runs: await listAnalysisRuns() }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const result = await analyzeSpreadsheet(await body<{ fileName: string; contentBase64: string }>(request));
    const mode = "LIVE" as const;
    const id = await saveAnalysisRun(result.fileName, mode, result);
    return { id, mode, ...result };
  });
}
