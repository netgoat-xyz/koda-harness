/** Shapes shared by the marketplace API, client, and installer. */

export type MarketplaceField = {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  default?: string;
  help?: string;
};

export type MarketplaceAgentSummary = {
  id: string;
  name: string;
  role: string;
  category?: string;
  tagline: string;
  description: string;
  color?: string;
  shape?: string;
  featured?: boolean;
  tags?: string[];
  recommendedMcps?: string[];
  path: string;
};

export type MarketplaceMcpSummary = {
  id: string;
  name: string;
  category?: string;
  /** Brand icon slug, e.g. "github". */
  icon?: string;
  tagline: string;
  description: string;
  transport: "stdio" | "http";
  auth?: "none" | "oauth" | "token";
  fields?: MarketplaceField[];
  featured?: boolean;
  tags?: string[];
  docsUrl?: string;
  path: string;
};

export type MarketplaceIndex = {
  schemaVersion: number;
  name: string;
  description: string;
  updatedAt: string;
  repository?: string;
  agents: MarketplaceAgentSummary[];
  mcpServers: MarketplaceMcpSummary[];
};

export type MarketplaceAgentManifest = MarketplaceAgentSummary & {
  schemaVersion: number;
  greeting?: string;
  systemPrompt: string;
  temperature?: number;
  effort?: "off" | "low" | "medium" | "high" | "max";
  toolsEnabled?: boolean;
};

export type MarketplaceMcpManifest = MarketplaceMcpSummary & {
  schemaVersion: number;
  enabled?: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
};

export type MarketplaceItemType = "agent" | "mcp";

export type MarketplaceInstallRequest = {
  type: MarketplaceItemType;
  path: string;
  /** Values collected from the manifest's `fields`, keyed by field key. */
  setup?: Record<string, string>;
};

export type MarketplaceInstallResult = {
  ok: true;
  type: MarketplaceItemType;
  name: string;
  id: string;
  /** Present for MCP installs: the fields the UI should ask for later. */
  fields?: MarketplaceField[];
};
