import { ensureSeed } from "@/lib/db";
import {
  createMcpServer,
  listMcpServers,
  testMcpServer,
} from "@/lib/mcp/server";

export async function GET() {
  await ensureSeed();
  const servers = await listMcpServers();
  return Response.json(
    { servers },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const server = await createMcpServer(body);
    return Response.json({ server }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Invalid MCP server" },
      { status: 400 },
    );
  }
}

/** Test every enabled server and report which ones answer. */
export async function PUT() {
  const servers = await listMcpServers();
  const results = await Promise.all(
    servers
      .filter((server) => server.enabled)
      .map(async (server) => {
        const result = await testMcpServer(server.id);
        return {
          id: server.id,
          ok: result.ok,
          tools: result.tools.length,
          ...(result.error ? { error: result.error } : {}),
        };
      }),
  );
  return Response.json({ results });
}
