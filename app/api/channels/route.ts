import { ensureSeed } from "@/lib/db";
import { createChannel, listChannels } from "@/lib/channels-server";

export async function GET() {
  await ensureSeed();
  return Response.json(
    { channels: await listChannels() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    agentIds?: unknown;
  };
  try {
    const channel = await createChannel(body);
    return Response.json({ channel }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Could not create channel" },
      { status: 400 },
    );
  }
}
