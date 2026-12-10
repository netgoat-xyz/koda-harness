import {
  createArtifact,
  listArtifacts,
  listGroups,
  notifyArtifactPushed,
} from "@/lib/artifacts-server";
import { ensureSeed } from "@/lib/db";

export async function GET(request: Request) {
  await ensureSeed();
  const url = new URL(request.url);
  const workspace = url.searchParams.get("workspace")?.trim() || "The Place";
  const [artifacts, groups] = await Promise.all([
    listArtifacts(workspace),
    listGroups(workspace),
  ]);
  return Response.json(
    { artifacts, groups },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const workspace =
    (typeof body.workspace === "string" && body.workspace.trim()) || "The Place";
  try {
    const artifact = await createArtifact({
      workspace,
      title: typeof body.title === "string" ? body.title : "",
      kind: body.kind,
      description: body.description,
      language: body.language,
      content: body.content,
      groupId: body.groupId,
      source:
        body.source && typeof body.source === "object"
          ? (body.source as { type: "user" | "chat" | "agent"; id?: string; name?: string })
          : { type: "user" },
      model: body.model,
      starred: body.starred,
    });
    await notifyArtifactPushed(artifact, "You");
    return Response.json({ artifact }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Invalid artifact" },
      { status: 400 },
    );
  }
}
