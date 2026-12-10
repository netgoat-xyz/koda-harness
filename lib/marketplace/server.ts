import { createAgentRecord } from "@/lib/agents-server";
import { getDb } from "@/lib/db";
import { createMcpServer } from "@/lib/mcp/server";
import type {
  MarketplaceAgentManifest,
  MarketplaceAgentSummary,
  MarketplaceField,
  MarketplaceIndex,
  MarketplaceInstallRequest,
  MarketplaceInstallResult,
  MarketplaceItemType,
  MarketplaceMcpManifest,
  MarketplaceMcpSummary,
} from "@/lib/marketplace/types";

export const MARKETPLACE_REPO = "netgoat-xyz/koda-harness-marketplace";
export const MARKETPLACE_BRANCH = "main";
export const MARKETPLACE_REPO_URL = `https://github.com/${MARKETPLACE_REPO}`;
export const MARKETPLACE_RAW_BASE = `https://raw.githubusercontent.com/${MARKETPLACE_REPO}/${MARKETPLACE_BRANCH}`;

const ITEM_PATH = /^(agents|mcp)\/[a-z0-9][a-z0-9-]*\.json$/;
const MAX_INDEX_BYTES = 400_000;
const MAX_ITEM_BYTES = 200_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function stringArray(value: unknown, limit = 12): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, limit);
  return items.length ? items : undefined;
}

function normalizeField(value: unknown): MarketplaceField | null {
  if (!isRecord(value)) return null;
  const key = text(value.key).trim();
  const label = text(value.label).trim();
  if (!key || !label) return null;
  return {
    key: key.slice(0, 80),
    label: label.slice(0, 120),
    ...(text(value.placeholder)
      ? { placeholder: text(value.placeholder).slice(0, 200) }
      : {}),
    ...(value.secret === true ? { secret: true } : {}),
    ...(typeof value.default === "string"
      ? { default: value.default.slice(0, 300) }
      : {}),
    ...(text(value.help) ? { help: text(value.help).slice(0, 300) } : {}),
  };
}

function normalizeFields(value: unknown): MarketplaceField[] {
  return Array.isArray(value)
    ? value
        .map(normalizeField)
        .filter((field): field is MarketplaceField => Boolean(field))
        .slice(0, 12)
    : [];
}

function normalizeAgent(value: unknown): MarketplaceAgentSummary | null {
  if (!isRecord(value)) return null;
  const id = text(value.id).trim();
  const name = text(value.name).trim();
  const role = text(value.role).trim();
  const tagline = text(value.tagline).trim();
  const description = text(value.description).trim();
  const path = text(value.path).trim();
  if (!id || !name || !role || !tagline || !description || !path) return null;
  if (!ITEM_PATH.test(path) || !path.startsWith("agents/")) return null;
  return {
    id,
    name,
    role,
    tagline,
    description,
    path,
    ...(text(value.category) ? { category: text(value.category) } : {}),
    ...(text(value.color) ? { color: text(value.color) } : {}),
    ...(text(value.shape) ? { shape: text(value.shape) } : {}),
    ...(value.featured === true ? { featured: true } : {}),
    ...(stringArray(value.tags) ? { tags: stringArray(value.tags) } : {}),
    ...(stringArray(value.recommendedMcps)
      ? { recommendedMcps: stringArray(value.recommendedMcps) }
      : {}),
  };
}

function normalizeMcp(value: unknown): MarketplaceMcpSummary | null {
  if (!isRecord(value)) return null;
  const id = text(value.id).trim();
  const name = text(value.name).trim();
  const tagline = text(value.tagline).trim();
  const description = text(value.description).trim();
  const path = text(value.path).trim();
  const transport = value.transport === "http" ? "http" : "stdio";
  if (!id || !name || !tagline || !description || !path) return null;
  if (!ITEM_PATH.test(path) || !path.startsWith("mcp/")) return null;
  const auth =
    value.auth === "oauth"
      ? "oauth"
      : value.auth === "token"
        ? "token"
        : "none";
  return {
    id,
    name,
    tagline,
    description,
    transport,
    auth,
    fields: normalizeFields(value.fields),
    path,
    ...(text(value.category) ? { category: text(value.category) } : {}),
    ...(text(value.icon) ? { icon: text(value.icon) } : {}),
    ...(value.featured === true ? { featured: true } : {}),
    ...(stringArray(value.tags) ? { tags: stringArray(value.tags) } : {}),
    ...(text(value.docsUrl) ? { docsUrl: text(value.docsUrl) } : {}),
  };
}

async function fetchJson(path: string, maxBytes: number): Promise<unknown> {
  const response = await fetch(
    `${MARKETPLACE_RAW_BASE}/${path}?v=${Date.now()}`,
    {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    },
  ).catch((cause: unknown) => {
    throw new Error(
      `Could not reach the marketplace: ${
        cause instanceof Error ? cause.message : "network error"
      }`,
    );
  });
  if (!response.ok) {
    throw new Error(
      `The marketplace returned ${response.status} for ${path}.`,
    );
  }
  const raw = await response.text();
  if (raw.length > maxBytes) {
    throw new Error("The marketplace response was too large.");
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error("The marketplace returned invalid JSON.");
  }
}

export async function fetchMarketplaceIndex(): Promise<MarketplaceIndex> {
  const raw = await fetchJson("marketplace.json", MAX_INDEX_BYTES);
  if (!isRecord(raw) || !Array.isArray(raw.agents) || !Array.isArray(raw.mcpServers)) {
    throw new Error("The marketplace index has an unexpected shape.");
  }
  return {
    schemaVersion:
      typeof raw.schemaVersion === "number" ? raw.schemaVersion : 1,
    name: text(raw.name, "Koda Harness Marketplace"),
    description: text(raw.description),
    updatedAt: text(raw.updatedAt),
    ...(text(raw.repository) ? { repository: text(raw.repository) } : {}),
    agents: raw.agents
      .map(normalizeAgent)
      .filter((item): item is MarketplaceAgentSummary => Boolean(item)),
    mcpServers: raw.mcpServers
      .map(normalizeMcp)
      .filter((item): item is MarketplaceMcpSummary => Boolean(item)),
  };
}

export function assertMarketplacePath(path: string) {
  if (!ITEM_PATH.test(path)) {
    throw new Error("That marketplace path is not allowed.");
  }
}

export async function fetchMarketplaceItem(
  path: string,
): Promise<MarketplaceAgentManifest | MarketplaceMcpManifest> {
  assertMarketplacePath(path);
  const raw = await fetchJson(path, MAX_ITEM_BYTES);
  if (!isRecord(raw) || raw.schemaVersion !== 1) {
    throw new Error("That marketplace item is not a version 1 manifest.");
  }
  if (path.startsWith("agents/")) {
    const summary = normalizeAgent({ ...raw, path });
    if (!summary) throw new Error("That agent manifest is incomplete.");
    const systemPrompt = text(raw.systemPrompt).trim();
    if (!systemPrompt) throw new Error("That agent has no system prompt.");
    return {
      ...summary,
      schemaVersion: 1,
      systemPrompt,
      ...(text(raw.greeting) ? { greeting: text(raw.greeting) } : {}),
      ...(typeof raw.temperature === "number"
        ? { temperature: raw.temperature }
        : {}),
      ...(raw.effort === "off" ||
      raw.effort === "low" ||
      raw.effort === "medium" ||
      raw.effort === "high" ||
      raw.effort === "max"
        ? { effort: raw.effort }
        : {}),
      ...(typeof raw.toolsEnabled === "boolean"
        ? { toolsEnabled: raw.toolsEnabled }
        : {}),
    };
  }
  const summary = normalizeMcp({ ...raw, path });
  if (!summary) throw new Error("That MCP manifest is incomplete.");
  const command = text(raw.command).trim();
  const url = text(raw.url).trim();
  if (summary.transport === "stdio" && !command) {
    throw new Error("That stdio MCP server has no command.");
  }
  if (summary.transport === "http" && !/^https?:\/\//i.test(url)) {
    throw new Error("That HTTP MCP server has no valid URL.");
  }
  return {
    ...summary,
    schemaVersion: 1,
    ...(raw.enabled === false ? { enabled: false } : { enabled: true }),
    ...(command ? { command } : {}),
    ...(Array.isArray(raw.args)
      ? {
          args: raw.args
            .filter((arg): arg is string => typeof arg === "string")
            .slice(0, 30),
        }
      : {}),
    ...(isRecord(raw.env)
      ? {
          env: Object.fromEntries(
            Object.entries(raw.env)
              .slice(0, 30)
              .map(([key, value]) => [key, text(value)]),
          ),
        }
      : {}),
    ...(url ? { url } : {}),
    ...(isRecord(raw.headers)
      ? {
          headers: Object.fromEntries(
            Object.entries(raw.headers)
              .slice(0, 20)
              .map(([key, value]) => [key, text(value)]),
          ),
        }
      : {}),
  };
}

async function nameExists(collection: "agents" | "mcpServers", name: string) {
  const db = await getDb();
  const docs = (await db
    .collection(collection)
    .find({}, { projection: { name: 1 } })
    .toArray()) as Array<{ name?: string }>;
  return docs.some(
    (doc) => (doc.name ?? "").toLowerCase() === name.toLowerCase(),
  );
}

function fill(value: string, values: Record<string, string>) {
  return value.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_match, key: string) =>
    values[key] ?? "",
  );
}

function valuesFor(
  manifest: { fields?: MarketplaceField[] },
  setup: Record<string, string> | undefined,
) {
  const values: Record<string, string> = {};
  for (const field of manifest.fields ?? []) {
    const supplied = setup?.[field.key];
    values[field.key] =
      typeof supplied === "string" && supplied.length
        ? supplied.slice(0, 2000)
        : field.default ?? "";
  }
  return values;
}

async function installAgent(
  manifest: MarketplaceAgentManifest,
): Promise<MarketplaceInstallResult> {
  if (await nameExists("agents", manifest.name)) {
    throw new Error(`“${manifest.name}” is already in your workspace.`);
  }
  const agent = await createAgentRecord({
    name: manifest.name,
    role: manifest.role,
    message: manifest.greeting ?? `Hi, I’m ${manifest.name}. What should I take off your plate first?`,
    color: manifest.color,
    shape: manifest.shape,
    systemPrompt: manifest.systemPrompt,
    temperature: manifest.temperature,
    effort: manifest.effort,
    toolsEnabled: manifest.toolsEnabled,
    tags: manifest.tags,
  });
  return { ok: true, type: "agent", id: agent.id, name: agent.name };
}

async function installMcp(
  manifest: MarketplaceMcpManifest,
  setup: Record<string, string> | undefined,
): Promise<MarketplaceInstallResult> {
  if (await nameExists("mcpServers", manifest.name)) {
    throw new Error(`The MCP server “${manifest.name}” is already installed.`);
  }
  const values = valuesFor(manifest, setup);
  const env = Object.fromEntries(
    Object.entries(manifest.env ?? {}).map(([key, value]) => [
      key,
      fill(value, values),
    ]),
  );
  const headers = Object.fromEntries(
    Object.entries(manifest.headers ?? {}).map(([key, value]) => [
      key,
      fill(value, values),
    ]),
  );
  const server = await createMcpServer({
    name: manifest.name,
    ...(manifest.category ? { category: manifest.category } : {}),
    ...(manifest.icon ? { icon: manifest.icon } : {}),
    transport: manifest.transport,
    enabled: manifest.enabled !== false,
    ...(manifest.transport === "stdio"
      ? {
          command: fill(manifest.command ?? "", values).trim(),
          args: (manifest.args ?? []).map((arg) => fill(arg, values)),
          env,
        }
      : {
          url: fill(manifest.url ?? "", values).trim(),
          headers,
        }),
  });
  return {
    ok: true,
    type: "mcp",
    id: server.id,
    name: server.name,
    fields: manifest.fields ?? [],
  };
}

export async function installMarketplaceItem(
  request: MarketplaceInstallRequest,
): Promise<MarketplaceInstallResult> {
  const type: MarketplaceItemType =
    request.type === "agent" ? "agent" : "mcp";
  if (type === "agent" && !request.path.startsWith("agents/")) {
    throw new Error("That path is not an agent manifest.");
  }
  if (type === "mcp" && !request.path.startsWith("mcp/")) {
    throw new Error("That path is not an MCP manifest.");
  }
  const manifest = await fetchMarketplaceItem(request.path);
  if (type === "agent") {
    return installAgent(manifest as MarketplaceAgentManifest);
  }
  return installMcp(
    manifest as MarketplaceMcpManifest,
    request.setup ?? undefined,
  );
}
