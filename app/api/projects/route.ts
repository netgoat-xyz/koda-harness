import { ensureSeed, getDb } from "@/lib/db";
import {
  chatSummary,
  type ChatDoc,
  type ProjectDoc,
  type WorkspaceDoc,
} from "@/lib/data";


export async function GET(request: Request) {
  await ensureSeed();
  const db = await getDb();
  const requested = new URL(request.url).searchParams.get("workspace");
  const workspace =
    requested ??
    (
      await db
        .collection<WorkspaceDoc>("workspaces")
        .find()
        .sort({ createdAt: 1 })
        .limit(1)
        .next()
    )?.name;
  const projects = await db
    .collection<ProjectDoc>("projects")
    .find(workspace ? { workspace } : {})
    .sort({ order: 1, createdAt: 1 })
    .toArray();
  const chats = await db
    .collection<ChatDoc>("chats")
    .find()
    .sort({ updatedAt: -1 })
    .toArray();

  return Response.json(
    {
      projects: projects.map((project) => ({
        id: project._id.toString(),
        name: project.name,
        workspace: project.workspace,
        chats: chats
          .filter((chat) => chat.projectId?.equals(project._id))
          .map(chatSummary),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const db = await getDb();
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    workspace?: unknown;
  };
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) {
    return Response.json({ error: "Project name is required" }, { status: 400 });
  }
  const requested =
    typeof body.workspace === "string" && body.workspace.trim()
      ? body.workspace.trim()
      : (
          await db
            .collection<WorkspaceDoc>("workspaces")
            .find()
            .sort({ createdAt: 1 })
            .limit(1)
            .next()
        )?.name;
  const workspace = requested ?? "The Place";

  const existing = await db
    .collection<ProjectDoc>("projects")
    .findOne({ workspace, name });
  if (existing) {
    return Response.json(
      { error: `A project named “${name}” already exists.` },
      { status: 409 },
    );
  }
  const last = await db
    .collection<ProjectDoc>("projects")
    .findOne({ workspace }, { sort: { order: -1 } });
  const inserted = await db.collection<ProjectDoc>("projects").insertOne({
    name,
    workspace,
    order: (last?.order ?? 0) + 1,
    createdAt: new Date(),
  } as ProjectDoc);
  return Response.json(
    {
      project: {
        id: inserted.insertedId.toString(),
        name,
        workspace,
      },
    },
    { status: 201 },
  );
}
