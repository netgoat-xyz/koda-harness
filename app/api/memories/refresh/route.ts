import { ensureSeed } from "@/lib/db";
import { runMemoryRefresh } from "@/lib/memory-refresh";

/**
 * Refresh memories from recent chats.
 * - POST { agentId } refreshes as that agent (global + its single store).
 * - POST {} refreshes the workspace (global store only).
 */
export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    agentId?: unknown;
    force?: unknown;
  };
  const agentId =
    typeof body.agentId === "string" ? body.agentId.trim() : undefined;
  const result = await runMemoryRefresh(agentId || undefined, {
    // This endpoint backs the manual buttons, so it always refreshes.
    force: body.force !== false,
  });
  if (!result.ok) {
    return Response.json(result, { status: 400 });
  }
  return Response.json(result);
}
