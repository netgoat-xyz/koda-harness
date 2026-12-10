import { ensureSeed, getDb } from "@/lib/db";
import { addNotification } from "@/lib/notifications-server";
import {
  asObjectId,
  chatRecord,
  chatSummary,
  makeSlug,
  toTitle,
  type ChatDoc,
  type ProjectDoc,
} from "@/lib/data";


type CreateChatBody = {
  slug?: string;
  title?: string;
  emoji?: string;
  workspace?: string;
  projectId?: string;
  firstMessage?: string;
  createdAt?: number;
};

async function findProject(projectId: string | undefined, workspace: string) {
  const objectId = projectId ? asObjectId(projectId) : null;
  if (!objectId) return null;
  const db = await getDb();
  return db
    .collection<ProjectDoc>("projects")
    .findOne({ _id: objectId, workspace });
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as CreateChatBody;
  const db = await getDb();

  const workspaceDoc =
    (body.workspace
      ? await db.collection("workspaces").findOne({ name: body.workspace })
      : null) ?? (await db.collection("workspaces").findOne());
  const workspace = workspaceDoc?.name ?? "The Place";
  const project = await findProject(body.projectId, workspace);
  if (body.projectId && !project) {
    return Response.json({ error: "Project not found" }, { status: 400 });
  }
  const firstMessage = body.firstMessage?.trim();
  const now = body.createdAt ? new Date(body.createdAt) : new Date();

  const slug =
    typeof body.slug === "string" && body.slug.length > 0
      ? body.slug
      : makeSlug();

  const existing = await db.collection<ChatDoc>("chats").findOne({ slug });
  if (existing) {
    return Response.json({ chat: chatRecord(existing), summary: chatSummary(existing) });
  }

  const messages = firstMessage
    ? [
        {
          id: crypto.randomUUID(),
          role: "user" as const,
          text: firstMessage,
          createdAt: now,
        },
      ]
    : [];

  // A supplied title without a first message is an explicit user rename.
  // Otherwise the title is provisional and may be generated from the chat.
  const titleSource = firstMessage || !body.title?.trim() ? "auto" : "manual";

  const doc: Omit<ChatDoc, "_id"> = {
    slug,
    title: body.title?.trim() || toTitle(firstMessage ?? ""),
    titleSource,
    emoji: body.emoji || "📄",
    workspace,
    ...(project ? { projectId: project._id } : {}),
    messages,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const inserted = await db.collection("chats").insertOne(doc);
    const chat = { ...doc, _id: inserted.insertedId } as ChatDoc;
    if (firstMessage) {
      await addNotification({
        title: "Chat saved",
        body: `“${chat.title}” was added to ${workspace}.`,
        tone: "info",
      });
    }
    return Response.json({ chat: chatRecord(chat), summary: chatSummary(chat) });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const chat = await db.collection<ChatDoc>("chats").findOne({ slug });
      if (chat) {
        return Response.json({ chat: chatRecord(chat), summary: chatSummary(chat) });
      }
    }
    throw error;
  }
}

export async function GET(request: Request) {
  await ensureSeed();
  const db = await getDb();
  const workspace = new URL(request.url).searchParams.get("workspace");
  const chats = await db
    .collection<ChatDoc>("chats")
    .find(workspace ? { workspace } : {})
    .sort({ updatedAt: -1 })
    .limit(100)
    .toArray();
  return Response.json({ chats: chats.map(chatSummary) });
}

