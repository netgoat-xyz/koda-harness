import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { asObjectId, mcpServerRecord, type McpServerDoc } from "@/lib/data";
import type { McpServer } from "@/lib/types";
import { connect, McpConnection, type TransportSpec } from "@/lib/mcp/client";
import type { McpTool } from "@/lib/mcp/types";

/**
 * MCP server registry (Mongo `mcpServers`) plus the connection cache that
 * turns each enabled server's tools into model-callable tool definitions.
 */

const TOOL_CACHE_MS = 60_000;
const CONNECTION_IDLE_MS = 5 * 60_000;

export type McpToolDefinition = {
  /** Qualified tool name, e.g. mcp_github_create_issue. */
  name: string;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  permissionKey: "mcp";
  serverId: string;
  serverName: string;
  /** The tool name as the MCP server knows it. */
  rawName: string;
};

type CachedConnection = {
  conn: McpConnection;
  lastUsedAt: number;
};

type CachedToolList = {
  tools: McpToolDefinition[];
  toolMap: Map<string, { serverId: string; rawName: string }>;
  fetchedAt: number;
};

const globalForMcp = globalThis as unknown as {
  kodaMcpConnections?: Map<string, CachedConnection>;
  kodaMcpToolCache?: Map<string, CachedToolList>;
  kodaMcpQualifiedMap?: Map<string, { serverId: string; rawName: string }>;
  kodaMcpReaper?: ReturnType<typeof setInterval>;
};

function connections() {
  if (!globalForMcp.kodaMcpConnections) {
    globalForMcp.kodaMcpConnections = new Map();
  }
  return globalForMcp.kodaMcpConnections;
}

function toolCache() {
  if (!globalForMcp.kodaMcpToolCache) {
    globalForMcp.kodaMcpToolCache = new Map();
  }
  return globalForMcp.kodaMcpToolCache;
}

function qualifiedMap() {
  if (!globalForMcp.kodaMcpQualifiedMap) {
    globalForMcp.kodaMcpQualifiedMap = new Map();
  }
  return globalForMcp.kodaMcpQualifiedMap;
}

function startReaper() {
  if (globalForMcp.kodaMcpReaper) return;
  globalForMcp.kodaMcpReaper = setInterval(() => {
    const now = Date.now();
    for (const [id, entry] of connections()) {
      if (now - entry.lastUsedAt > CONNECTION_IDLE_MS || entry.conn.isClosed) {
        entry.conn.close();
        connections().delete(id);
      }
    }
  }, 60_000);
  (globalForMcp.kodaMcpReaper as unknown as { unref?: () => void }).unref?.();
}

/* -------------------------------- registry -------------------------------- */

export async function listMcpServers(): Promise<McpServer[]> {
  const db = await getDb();
  const docs = await db
    .collection<McpServerDoc>("mcpServers")
    .find({})
    .sort({ createdAt: 1 })
    .limit(50)
    .toArray();
  return docs.map(mcpServerRecord);
}

export async function getMcpServerDoc(id: string): Promise<McpServerDoc | null> {
  const db = await getDb();
  const byId = await db.collection<McpServerDoc>("mcpServers").findOne({ id });
  if (byId) return byId;
  const objectId = asObjectId(id);
  if (!objectId) return null;
  return db.collection<McpServerDoc>("mcpServers").findOne({ _id: objectId });
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24) || "server";
}

function sanitizeToolName(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 64);
}

export type CreateMcpServerInput = {
  name?: unknown;
  category?: unknown;
  icon?: unknown;
  transport?: unknown;
  command?: unknown;
  args?: unknown;
  env?: unknown;
  url?: unknown;
  headers?: unknown;
  enabled?: unknown;
};

export type NormalizedMcpServer = {
  name: string;
  category?: string;
  icon?: string;
  transport: "stdio" | "http";
  enabled: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
};

export function normalizeMcpServerInput(input: CreateMcpServerInput): NormalizedMcpServer {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) throw new Error("An MCP server needs a name.");
  if (name.length > 80) throw new Error("Names are limited to 80 characters.");

  const transport = input.transport === "http" ? "http" : "stdio";
  const command = typeof input.command === "string" ? input.command.trim() : "";
  const url = typeof input.url === "string" ? input.url.trim() : "";
  const category =
    typeof input.category === "string"
      ? input.category.trim().slice(0, 48)
      : "";
  const rawIcon = typeof input.icon === "string" ? input.icon.trim() : "";
  const icon = /^[a-z0-9][a-z0-9-]{0,47}$/i.test(rawIcon) ? rawIcon : "";

  if (transport === "stdio" && !command) {
    throw new Error("A stdio server needs a command, e.g. npx or uvx.");
  }
  if (transport === "http" && !/^https?:\/\//i.test(url)) {
    throw new Error("An HTTP server needs a valid http(s) URL.");
  }

  const args = Array.isArray(input.args)
    ? input.args.map((arg) => String(arg).slice(0, 200)).slice(0, 20)
    : [];
  const env =
    input.env && typeof input.env === "object" && !Array.isArray(input.env)
      ? Object.fromEntries(
          Object.entries(input.env as Record<string, unknown>)
            .slice(0, 30)
            .map(([key, value]) => [String(key).slice(0, 60), String(value ?? "")]),
        )
      : {};
  const headers =
    input.headers && typeof input.headers === "object" && !Array.isArray(input.headers)
      ? Object.fromEntries(
          Object.entries(input.headers as Record<string, unknown>)
            .slice(0, 20)
            .map(([key, value]) => [String(key).slice(0, 60), String(value ?? "")]),
        )
      : {};

  return {
    name,
    ...(category ? { category } : {}),
    ...(icon ? { icon } : {}),
    transport,
    enabled: input.enabled !== false,
    ...(transport === "stdio"
      ? { command, args, env }
      : { url, headers }),
  };
}

export async function createMcpServer(
  input: CreateMcpServerInput,
): Promise<McpServer> {
  const clean = normalizeMcpServerInput(input);
  const db = await getDb();
  const existing = await db
    .collection<McpServerDoc>("mcpServers")
    .findOne({ name: clean.name });
  if (existing) {
    throw new Error(`An MCP server named “${clean.name}” already exists.`);
  }

  let id = `mcp:${slugify(clean.name)}`;
  let suffix = 2;
  while (
    await db.collection<McpServerDoc>("mcpServers").findOne({ id })
  ) {
    id = `mcp:${slugify(clean.name)}-${suffix++}`;
  }

  const now = new Date();
  const doc: Omit<McpServerDoc, "_id"> = {
    id,
    name: clean.name,
    ...(clean.category ? { category: clean.category } : {}),
    ...(clean.icon ? { icon: clean.icon } : {}),
    transport: clean.transport,
    ...(clean.transport === "stdio"
      ? { command: clean.command, args: clean.args, env: clean.env }
      : { url: clean.url, headers: clean.headers }),
    enabled: clean.enabled,
    lastStatus: "never",
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await db
    .collection<McpServerDoc>("mcpServers")
    .insertOne(doc as McpServerDoc);
  return mcpServerRecord({
    ...doc,
    _id: inserted.insertedId,
  } as McpServerDoc);
}

export async function updateMcpServer(
  id: string,
  patch: CreateMcpServerInput & { enabled?: unknown },
): Promise<McpServer | null> {
  const doc = await getMcpServerDoc(id);
  if (!doc) return null;
  const merged = normalizeMcpServerInput({
    name: typeof patch.name === "string" ? patch.name : doc.name,
    category: patch.category ?? doc.category,
    icon: patch.icon ?? doc.icon,
    transport: patch.transport ?? doc.transport,
    command: typeof patch.command === "string" ? patch.command : doc.command,
    args: patch.args ?? doc.args,
    env: patch.env ?? doc.env,
    url: typeof patch.url === "string" ? patch.url : doc.url,
    headers: patch.headers ?? doc.headers,
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : doc.enabled,
  });

  // Any config change invalidates the live connection and tool cache.
  const changed =
    merged.command !== doc.command ||
    merged.url !== doc.url ||
    JSON.stringify(merged.args) !== JSON.stringify(doc.args) ||
    JSON.stringify(merged.env) !== JSON.stringify(doc.env) ||
    JSON.stringify(merged.headers) !== JSON.stringify(doc.headers) ||
    merged.transport !== doc.transport;
  if (changed) {
    const cached = connections().get(doc.id);
    cached?.conn.close();
    connections().delete(doc.id);
    toolCache().delete(doc.id);
    qualifiedMapClearServer(doc.id);
  }

  const db = await getDb();
  const update: Record<string, unknown> = {
    $set: {
      name: merged.name,
      ...(merged.category ? { category: merged.category } : {}),
      ...(merged.icon ? { icon: merged.icon } : {}),
      transport: merged.transport,
      enabled: merged.enabled,
      updatedAt: new Date(),
    },
  };
  if (merged.transport === "stdio") {
    (update.$set as Record<string, unknown>).command = merged.command;
    (update.$set as Record<string, unknown>).args = merged.args;
    (update.$set as Record<string, unknown>).env = merged.env;
    update.$unset = { url: "", headers: "" };
  } else {
    (update.$set as Record<string, unknown>).url = merged.url;
    (update.$set as Record<string, unknown>).headers = merged.headers;
    update.$unset = { command: "", args: "", env: "" };
  }

  const result = await db
    .collection<McpServerDoc>("mcpServers")
    .findOneAndUpdate({ _id: doc._id }, update, { returnDocument: "after" });
  return result ? mcpServerRecord(result) : null;
}

function qualifiedMapClearServer(serverId: string) {
  for (const [key, value] of qualifiedMap()) {
    if (value.serverId === serverId) qualifiedMap().delete(key);
  }
}

export async function deleteMcpServer(id: string): Promise<boolean> {
  const doc = await getMcpServerDoc(id);
  if (!doc) return false;
  const cached = connections().get(doc.id);
  cached?.conn.close();
  connections().delete(doc.id);
  toolCache().delete(doc.id);
  qualifiedMapClearServer(doc.id);
  const db = await getDb();
  const result = await db
    .collection<McpServerDoc>("mcpServers")
    .deleteOne({ _id: doc._id });
  return result.deletedCount > 0;
}

/* ------------------------------ connections ------------------------------- */

function specFor(doc: McpServerDoc): TransportSpec {
  if (doc.transport === "http") {
    if (!doc.url) throw new Error("The server has no URL configured.");
    return { transport: "http", url: doc.url, headers: doc.headers };
  }
  if (!doc.command) throw new Error("The server has no command configured.");
  return {
    transport: "stdio",
    command: doc.command,
    args: doc.args ?? [],
    env: doc.env,
  };
}

async function getConnection(doc: McpServerDoc): Promise<McpConnection> {
  const cached = connections().get(doc.id);
  if (cached && !cached.conn.isClosed) {
    cached.lastUsedAt = Date.now();
    return cached.conn;
  }
  connections().delete(doc.id);
  // First launch may install a package or finish an OAuth browser flow.
  // Give those paths room; ordinary commands still fail fast when broken.
  const usesRemoteBridge = (doc.args ?? []).some((arg) =>
    arg.includes("mcp-remote"),
  );
  const connectTimeoutMs =
    doc.transport === "stdio" ? (usesRemoteBridge ? 120_000 : 60_000) : 15_000;
  const conn = await connect(doc.id, doc.name, specFor(doc), {
    connectTimeoutMs,
  });
  connections().set(doc.id, { conn, lastUsedAt: Date.now() });
  startReaper();
  return conn;
}

async function recordStatus(
  docId: ObjectId,
  status: "connected" | "error",
  extra: { error?: string; toolCount?: number } = {},
) {
  try {
    const db = await getDb();
    await db.collection<McpServerDoc>("mcpServers").updateOne(
      { _id: docId },
      {
        $set: {
          lastStatus: status,
          ...(extra.error ? { lastError: extra.error.slice(0, 400) } : {}),
          ...(typeof extra.toolCount === "number"
            ? { toolCount: extra.toolCount }
            : {}),
          ...(status === "connected" ? { lastConnectedAt: new Date() } : {}),
          updatedAt: new Date(),
        },
      },
    );
  } catch {
    // Status is best-effort bookkeeping.
  }
}

/** Connects, lists tools, and updates the stored status. */
export async function testMcpServer(id: string): Promise<{
  ok: boolean;
  tools: McpToolDefinition[];
  error?: string;
}> {
  const doc = await getMcpServerDoc(id);
  if (!doc) throw new Error("MCP server not found");
  try {
    const conn = await getConnection(doc);
    const tools = await conn.listTools();
    const defs = tools.map((tool) => definitionFor(doc, tool));
    toolCache().set(doc.id, {
      tools: defs,
      toolMap: new Map(
        defs.map((def) => [def.name, { serverId: doc.id, rawName: def.rawName }]),
      ),
      fetchedAt: Date.now(),
    });
    for (const def of defs) {
      qualifiedMap().set(def.name, { serverId: doc.id, rawName: def.rawName });
    }
    await recordStatus(doc._id, "connected", { toolCount: defs.length });
    return { ok: true, tools: defs };
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : "The connection failed.";
    connections().delete(doc.id);
    await recordStatus(doc._id, "error", { error: message });
    return { ok: false, tools: [], error: message };
  }
}

function definitionFor(doc: McpServerDoc, tool: McpTool): McpToolDefinition {
  const schema =
    tool.inputSchema && typeof tool.inputSchema === "object"
      ? (tool.inputSchema as Record<string, unknown>)
      : { type: "object", properties: {}, additionalProperties: true };
  const rawName = tool.name || "tool";
  return {
    name: `mcp_${slugify(doc.name)}_${sanitizeToolName(rawName)}`.slice(0, 100),
    title: tool.title || rawName,
    description:
      `[${doc.name}] ${tool.description || tool.title || rawName}`.slice(0, 500),
    parameters: schema,
    permissionKey: "mcp",
    serverId: doc.id,
    serverName: doc.name,
    rawName,
  };
}

/**
 * Tool definitions from every enabled MCP server, ready to be appended to the
 * model's tool list. Servers that fail to connect are skipped (their error is
 * recorded on the doc) so one broken server cannot take down a chat.
 */
export async function listMcpToolDefinitions(): Promise<McpToolDefinition[]> {
  const db = await getDb();
  const docs = await db
    .collection<McpServerDoc>("mcpServers")
    .find({ enabled: true })
    .limit(20)
    .toArray();
  const defs: McpToolDefinition[] = [];
  await Promise.all(
    docs.map(async (doc) => {
      const cached = toolCache().get(doc.id);
      if (cached && Date.now() - cached.fetchedAt < TOOL_CACHE_MS) {
        defs.push(...cached.tools);
        for (const [name, entry] of cached.toolMap) {
          qualifiedMap().set(name, entry);
        }
        return;
      }
      try {
        const conn = await getConnection(doc);
        const tools = await conn.listTools();
        const serverDefs = tools.map((tool) => definitionFor(doc, tool));
        toolCache().set(doc.id, {
          tools: serverDefs,
          toolMap: new Map(
            serverDefs.map((def) => [
              def.name,
              { serverId: doc.id, rawName: def.rawName },
            ]),
          ),
          fetchedAt: Date.now(),
        });
        for (const def of serverDefs) {
          qualifiedMap().set(def.name, { serverId: doc.id, rawName: def.rawName });
        }
        defs.push(...serverDefs);
        await recordStatus(doc._id, "connected", {
          toolCount: serverDefs.length,
        });
      } catch (cause) {
        connections().delete(doc.id);
        await recordStatus(doc._id, "error", {
          error: cause instanceof Error ? cause.message : "connection failed",
        });
      }
    }),
  );
  return defs;
}

/** Calls one MCP tool by its qualified name (mcp_server_tool). */
export async function callMcpTool(
  qualifiedName: string,
  args: Record<string, unknown>,
  timeoutMs?: number,
): Promise<{
  text: string;
  raw: unknown;
  isError: boolean;
  serverName: string;
}> {
  let entry = qualifiedMap().get(qualifiedName);
  if (!entry) {
    // Cache miss: rebuild from enabled servers, then retry.
    await listMcpToolDefinitions();
    entry = qualifiedMap().get(qualifiedName);
  }
  if (!entry) {
    throw new Error(`Unknown MCP tool: ${qualifiedName}`);
  }
  const doc = await getMcpServerDoc(entry.serverId);
  if (!doc) throw new Error("The MCP server for this tool was removed.");
  if (!doc.enabled) {
    throw new Error(`The MCP server “${doc.name}” is turned off.`);
  }
  const conn = await getConnection(doc);
  const result = await conn.callTool(entry.rawName, args, timeoutMs);
  return {
    text: result.text,
    raw: result.raw,
    isError: result.isError,
    serverName: doc.name,
  };
}
