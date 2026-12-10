import { ensureSeed, getDb } from "@/lib/db";
import { ensureAutonomyScheduler } from "@/lib/autonomy-scheduler";
import { agentRecord, type AgentDoc, type AgentFolderDoc } from "@/lib/data";
import { createAgentRecord } from "@/lib/agents-server";
import type { AgentFolder } from "@/lib/types";

async function listAgents() {
  const db = await getDb();
  const docs = await db
    .collection<AgentDoc>("agents")
    .find()
    .sort({ order: 1 })
    .toArray();
  return docs.map(agentRecord);
}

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
  ensureAutonomyScheduler();
  await ensureSeed();
  return Response.json(
    { agents: await listAgents(), folders: await listFolders() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    role?: unknown;
    name?: unknown;
    message?: unknown;
    color?: unknown;
    shape?: unknown;
    folderId?: unknown;
    systemPrompt?: unknown;
    temperature?: unknown;
    effort?: unknown;
    toolsEnabled?: unknown;
  };
  try {
    const agent = await createAgentRecord(body);
    return Response.json({ agent }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Could not create agent" },
      { status: 400 },
    );
  }
}
