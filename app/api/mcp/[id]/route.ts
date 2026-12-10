import {
  deleteMcpServer,
  getMcpServerDoc,
  testMcpServer,
  updateMcpServer,
} from "@/lib/mcp/server";
import { mcpServerRecord } from "@/lib/data";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const doc = await getMcpServerDoc(id);
  if (!doc) {
    return Response.json({ error: "MCP server not found" }, { status: 404 });
  }
  return Response.json({ server: mcpServerRecord(doc) });
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const server = await updateMcpServer(id, body);
    if (!server) {
      return Response.json({ error: "MCP server not found" }, { status: 404 });
    }
    return Response.json({ server });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Update failed" },
      { status: 400 },
    );
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const ok = await deleteMcpServer(id);
  if (!ok) {
    return Response.json({ error: "MCP server not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}

/** Connect now, list the tools this server exposes. */
export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  try {
    const result = await testMcpServer(id);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: 502 });
    }
    return Response.json({
      ok: true,
      tools: result.tools.map((tool) => ({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        serverName: tool.serverName,
      })),
    });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Connection failed" },
      { status: 400 },
    );
  }
}
