import type {
  MarketplaceAgentManifest,
  MarketplaceAgentSummary,
} from "@/lib/marketplace/types";
import type { Agent } from "@/lib/types";

export type AgentListingDraft = {
  name: string;
  role: string;
  category: string;
  tagline: string;
  description: string;
  tags: string;
  color: string;
  shape: string;
  greeting: string;
  systemPrompt: string;
  temperature: string;
  effort: "off" | "low" | "medium" | "high" | "max";
  toolsEnabled: boolean;
  recommendedMcps: string[];
};

const CATEGORY_RULES: Array<[RegExp, string]> = [
  [/engineer|developer|programmer|architect/i, "Engineering"],
  [/design|ux|ui/i, "Design"],
  [/research|analyst|scientist/i, "Research"],
  [/data|analytics|bi\b/i, "Data"],
  [/writer|editor|documentation|content/i, "Writing"],
  [/support|customer|success/i, "Support"],
  [/security|threat|compliance/i, "Security"],
  [/finance|account|billing/i, "Finance"],
  [/legal|counsel|policy/i, "Legal"],
  [/marketing|growth|campaign/i, "Marketing"],
  [/operations|ops|coordinator|assistant/i, "Operations"],
];

export function categoryForRole(role: string) {
  for (const [pattern, category] of CATEGORY_RULES) {
    if (pattern.test(role)) return category;
  }
  return "Custom";
}

export function slugifyAgentName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "agent";
}

export function defaultShareDraft(agent: Agent): AgentListingDraft {
  const role = agent.role || "Specialist";
  return {
    name: agent.name,
    role,
    category: categoryForRole(role),
    tagline: `A ${role.toLowerCase()} from your workspace.`,
    description:
      agent.systemPrompt?.split("\n").find((line) => line.trim())?.trim() ||
      `A ${role.toLowerCase()} that keeps the work moving and reports back in plain language.`,
    tags: (agent.tags ?? [])
      .filter((tag) => tag !== "chief-of-staff")
      .join(", "),
    color: agent.color || "#8B5CF6",
    shape: agent.shape || "star",
    greeting:
      agent.message ||
      `Hi, I'm ${agent.name}. What should I take off your plate first?`,
    systemPrompt: agent.systemPrompt ?? "",
    temperature: String(agent.temperature ?? 0.7),
    effort: agent.effort ?? "medium",
    toolsEnabled: agent.toolsEnabled !== false,
    recommendedMcps: [],
  };
}

export function buildAgentManifest(
  draft: AgentListingDraft,
): MarketplaceAgentManifest {
  const name = draft.name.trim() || "New agent";
  const role = draft.role.trim() || "Specialist";
  const id = slugifyAgentName(name);
  const tags = [
    ...new Set(
      draft.tags
        .split(",")
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, 12);
  const systemPrompt =
    draft.systemPrompt.trim() ||
    `You are ${name}, the user's ${role.toLowerCase()}. You own this role end to end: clarify the goal, do the work carefully, and report back with the result and the next step. Follow the user's voice and constraints. Never invent facts, citations, or results.`;

  return {
    schemaVersion: 1,
    id,
    name,
    role,
    category: draft.category.trim() || "Custom",
    tagline: draft.tagline.trim() || `A ${role.toLowerCase()} for your workspace.`,
    description:
      draft.description.trim() ||
      `A ${role.toLowerCase()} with a focused prompt and a clear working style.`,
    color: draft.color,
    shape: draft.shape,
    featured: false,
    greeting:
      draft.greeting.trim() ||
      `Hi, I'm ${name}. What should I take off your plate first?`,
    systemPrompt,
    temperature: Math.min(2, Math.max(0, Number(draft.temperature) || 0.7)),
    effort: draft.effort,
    toolsEnabled: draft.toolsEnabled,
    tags,
    recommendedMcps: draft.recommendedMcps.slice(0, 12),
    path: `agents/${id}.json`,
  };
}

export function marketplaceIndexEntry(
  manifest: MarketplaceAgentManifest,
): MarketplaceAgentSummary {
  return {
    id: manifest.id,
    name: manifest.name,
    role: manifest.role,
    category: manifest.category,
    tagline: manifest.tagline,
    description: manifest.description,
    color: manifest.color,
    shape: manifest.shape,
    featured: false,
    tags: manifest.tags,
    recommendedMcps: manifest.recommendedMcps,
    path: manifest.path,
  };
}

export function githubNewAgentUrl(manifest: MarketplaceAgentManifest) {
  const value = JSON.stringify(manifest, null, 2);
  return `https://github.com/netgoat-xyz/koda-harness-marketplace/new/main?filename=${encodeURIComponent(
    manifest.path,
  )}&value=${encodeURIComponent(value)}`;
}
