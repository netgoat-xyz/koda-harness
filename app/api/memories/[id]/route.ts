import { getDb } from "@/lib/db";
import { asObjectId } from "@/lib/data";
import {
  listMemories,
  updateMemoryRecord,
} from "@/lib/memories-server";
import type { MemoryInput } from "@/lib/memory-types";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid memory id" }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as MemoryInput;
  const summary = (body.summary ?? body.text ?? "").trim();
  if (!summary && !body.details?.trim() && !body.title?.trim()) {
    return Response.json({ error: "Memory text is required" }, { status: 400 });
  }
  try {
    const memory = await updateMemoryRecord(id, body);
    if (!memory) {
      return Response.json({ error: "Memory not found" }, { status: 404 });
    }
    return Response.json({ memories: await listMemories(), memory });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "Could not update memory",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid memory id" }, { status: 400 });
  }

  const db = await getDb();
  const result = await db.collection("memories").deleteOne({ _id: objectId });
  if (!result.deletedCount) {
    return Response.json({ error: "Memory not found" }, { status: 404 });
  }
  return Response.json({ memories: await listMemories() });
}
