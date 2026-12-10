import {
  examples,
  renderAvatarSvg,
  type AvatarDefinition,
} from "open-bot-avatar";
import type { AgentProfile } from "@/lib/types";
import { GALLERY } from "./agent-avatar-definitions";

/** Built-in examples plus the embedded gallery shapes, keyed by id. */
const DEFINITIONS: Record<string, AvatarDefinition> = {};
for (const example of examples) DEFINITIONS[example.id] = example;
for (const [id, definition] of Object.entries(GALLERY)) DEFINITIONS[id] = definition;

/** A fitting silhouette for each seeded role. */
const ROLE_SHAPES: Record<string, string> = {
  "Chief of Staff": "star",
  "Product Strategist": "lightbulb",
  "Documentation Engineer": "book",
  "Frontend Engineer": "paint-brush",
  Assistant: "chat",
  "Code Quality Engineer": "magnifier",
  "OSS / Community Manager": "cat",
  "DevOps / SRE": "rocket",
  "Research Engineer": "camera",
  "AI/ML Engineer": "brain",
  "Security Engineer": "shield",
  "Systems Engineer": "cloud",
  "Principal Engineer": "mug",
  "QA Engineer": "bunny",
};

const IDS = Object.keys(DEFINITIONS);

export const AGENT_SHAPE_IDS = IDS;
export const AVATAR_DEFINITIONS = DEFINITIONS;

export function agentDefinition(agent: AgentProfile): AvatarDefinition {
  if (agent.shape && DEFINITIONS[agent.shape]) return DEFINITIONS[agent.shape];
  const preferred = ROLE_SHAPES[agent.role];
  if (preferred && DEFINITIONS[preferred]) return DEFINITIONS[preferred];

  let hash = 0;
  const source = agent.seed || agent.id;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return DEFINITIONS[IDS[hash % IDS.length]];
}

/** Shaded, volumetric SVG for an agent, colored to match the roster. */
export function agentAvatarSvg(agent: AgentProfile, size: number): string {
  return renderAvatarSvg(agentDefinition(agent), {
    color: agent.color,
    size,
    depth: 6,
  });
}
