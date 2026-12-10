import { ensureSeed } from "@/lib/db";
import {
  channelView,
  deleteChannel,
  findChannel,
  updateChannel,
} from "@/lib/channels-server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await ensureSeed();
  const { id } = await params;
  const channel = await findChannel(id);
  if (!channel) {
    return Response.json({ error: "Channel not found" }, { status: 404 });
  }
  return Response.json(
    { channel: await channelView(channel) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await ensureSeed();
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    agentIds?: unknown;
  };
  try {
    const channel = await updateChannel(id, body);
    if (!channel) {
      return Response.json({ error: "Channel not found" }, { status: 404 });
    }
    return Response.json({ channel });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Could not update channel" },
      { status: 400 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const removed = await deleteChannel(id);
  if (!removed) {
    return Response.json({ error: "Channel not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
