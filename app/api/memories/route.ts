import { ensureSeed } from "@/lib/db";
import { createMemory, listMemories } from "@/lib/memories-server";
import { addNotification } from "@/lib/notifications-server";
import type { MemoryInput, MemoryScope } from "@/lib/memory-types";

export async function GET(request: Request) {
  await ensureSeed();
  const url = new URL(request.url);
  const scope =
    url.searchParams.get("scope") === "single"
      ? "single"
      : url.searchParams.get("scope") === "global"
        ? "global"
        : undefined;
  const ownerId = url.searchParams.get("ownerId")?.trim() || undefined;
  const agentId = url.searchParams.get("agentId")?.trim() || undefined;
  const memories = await listMemories({
    ...(scope ? { scope: scope as MemoryScope } : {}),
    ...(ownerId ? { ownerId } : {}),
    ...(agentId ? { agentId } : {}),
  });
  return Response.json(
    { memories },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as MemoryInput;
  const summary = (body.summary ?? body.text ?? "").trim();
  if (!summary && !body.details?.trim()) {
    return Response.json({ error: "Memory text is required" }, { status: 400 });
  }

  try {
    const memory = await createMemory(body);
    await addNotification({
      title: "Memory saved",
      body:
        memory.summary.length > 120
          ? `${memory.summary.slice(0, 117)}…`
          : memory.summary,
      tone: "info",
    });
    return Response.json(
      { memories: await listMemories(), memory },
      { status: 201 },
    );
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "Could not save memory",
      },
      { status: 400 },
    );
  }
}
