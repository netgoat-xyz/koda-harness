import { ensureSeed, getDb } from "@/lib/db";
import type { AgentDoc, AgentFolderDoc } from "@/lib/data";
import type { AgentFolder } from "@/lib/types";

async function listFolders(): Promise<AgentFolder[]> {
  const db = await getDb();
  const folders = await db
    .collection<AgentFolderDoc>("agentFolders")
    .find()
    .sort({ order: 1, createdAt: 1 })
    .toArray();
  const counts = new Map<string, number>();
  const agents = await db
    .collection<AgentDoc>("agents")
    .find({ folderId: { $exists: true } }, { projection: { folderId: 1 } })
    .toArray();
  for (const agent of agents) {
    if (!agent.folderId) continue;
    const key = agent.folderId.toString();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return folders.map((folder) => ({
    id: folder._id.toString(),
    name: folder.name,
    order: folder.order,
    agentCount: counts.get(folder._id.toString()) ?? 0,
  }));
}

export async function GET() {
  await ensureSeed();
  return Response.json(
    { folders: await listFolders() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
  };
  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) {
    return Response.json({ error: "A folder needs a name." }, { status: 400 });
  }
  const db = await getDb();
  const existing = await db
    .collection<AgentFolderDoc>("agentFolders")
    .findOne({ name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
  if (existing) {
    return Response.json(
      { error: `A folder named “${name}” already exists.` },
      { status: 409 },
    );
  }
  const last = await db
    .collection<AgentFolderDoc>("agentFolders")
    .find()
    .sort({ order: -1 })
    .limit(1)
    .next();
  const now = new Date();
  const inserted = await db.collection("agentFolders").insertOne({
    name,
    order: (last?.order ?? -1) + 1,
    createdAt: now,
    updatedAt: now,
  });
  return Response.json(
    {
      folder: {
        id: inserted.insertedId.toString(),
        name,
        order: (last?.order ?? -1) + 1,
        agentCount: 0,
      } satisfies AgentFolder,
    },
    { status: 201 },
  );
}
