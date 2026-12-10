import { ensureSeed, getDb } from "@/lib/db";
import { chatSummary, type ChatDoc, type ProjectDoc, type WorkspaceDoc } from "@/lib/data";


export async function GET(request: Request) {
  await ensureSeed();
  const db = await getDb();
  const url = new URL(request.url);
  const requested = url.searchParams.get("workspace");

  const workspaces = await db
    .collection<WorkspaceDoc>("workspaces")
    .find()
    .sort({ createdAt: 1 })
    .toArray();
  if (workspaces.length === 0) {
    return Response.json({ error: "No workspaces found" }, { status: 500 });
  }

  const workspace =
    workspaces.find((item) => item.name === requested) ?? workspaces[0];

  const projects = await db
    .collection<ProjectDoc>("projects")
    .find({ workspace: workspace.name })
    .sort({ order: 1, createdAt: 1 })
    .toArray();

  const chats = await db
    .collection<ChatDoc>("chats")
    .find({ workspace: workspace.name })
    .sort({ updatedAt: -1 })
    .limit(200)
    .toArray();

  const projectCounts = new Map<string, number>();
  for (const chat of chats) {
    if (!chat.projectId) continue;
    const key = chat.projectId.toString();
    projectCounts.set(key, (projectCounts.get(key) ?? 0) + 1);
  }

  return Response.json(
    {
      workspaces: workspaces.map((item) => ({
        id: item._id.toString(),
        name: item.name,
        slug: item.slug,
        image: item.image,
      })),
      workspace: {
        id: workspace._id.toString(),
        name: workspace.name,
        slug: workspace.slug,
        image: workspace.image,
      },
      chats: chats.map(chatSummary),
      projects: projects.map((project) => ({
        id: project._id.toString(),
        name: project.name,
        workspace: project.workspace,
        chatCount: projectCounts.get(project._id.toString()) ?? 0,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
