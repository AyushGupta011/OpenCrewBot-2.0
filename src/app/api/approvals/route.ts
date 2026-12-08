import { body, handle } from "@/lib/server/http";
import { listPendingPolicyApprovals, listPolicyAudit } from "@/lib/server/db";
import { respondToApproval } from "@/lib/server/runtime";

export async function GET() {
  return handle(async () => ({ approvals: await listPendingPolicyApprovals(), audit: await listPolicyAudit(100) }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const input = await body<{ conversationId: string; botId: string; toolCallId: string; approve: boolean }>(request);
    await respondToApproval(input.conversationId, input.botId, input.toolCallId, Boolean(input.approve));
    return { ok: true };
  });
}
