import { createGroup, listGroups } from "@/lib/artifacts-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const workspace = url.searchParams.get("workspace")?.trim() || "The Place";
  return Response.json({ groups: await listGroups(workspace) });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const workspace =
    (typeof body.workspace === "string" && body.workspace.trim()) || "The Place";
  const name = typeof body.name === "string" ? body.name : "";
  try {
    const group = await createGroup(workspace, name);
    return Response.json({ group }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Invalid group" },
      { status: 400 },
    );
  }
}
