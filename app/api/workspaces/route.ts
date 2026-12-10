import { ensureSeed, getDb } from "@/lib/db";
import { slugify } from "@/lib/data";
import { addNotification } from "@/lib/notifications-server";


export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as { name?: string };
  const name = body.name?.trim();
  if (!name) {
    return Response.json({ error: "Workspace name is required" }, { status: 400 });
  }

  const db = await getDb();
  const slug = slugify(name) || `workspace-${Date.now()}`;
  try {
    const result = await db.collection("workspaces").insertOne({
      name,
      slug,
      createdAt: new Date(),
    });
    await addNotification({
      title: "Workspace created",
      body: `${name} is ready for chats, memories, and inbox events.`,
      tone: "success",
    });
    return Response.json({
      workspace: { id: result.insertedId.toString(), name, slug },
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return Response.json({ error: "That workspace already exists" }, { status: 409 });
    }
    throw error;
  }
}
