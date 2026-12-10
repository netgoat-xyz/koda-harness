"use client";

import { useMemo } from "react";
import { renderAvatarSvg } from "open-bot-avatar";
import { agentAvatarSvg, AVATAR_DEFINITIONS } from "@/lib/agent-avatars";
import type { AgentProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Decorative agent avatar rendered with open-bot-avatar's shaded SVG renderer.
 * The agent's name is conveyed by the surrounding row text, so this is hidden
 * from assistive tech.
 */
export function AgentAvatar({
  agent,
  size,
  className,
}: {
  agent: AgentProfile;
  size: number;
  className?: string;
}) {
  const svg = useMemo(() => agentAvatarSvg(agent, size), [agent, size]);
  return (
    <span
      aria-hidden="true"
      className={cn("block shrink-0", className)}
      dangerouslySetInnerHTML={{ __html: svg }}
      style={{ width: size, height: size }}
    />
  );
}

/** Preview of an agent that has not been created yet. */
export function AgentAvatarPreview({
  shape,
  color,
  size,
  className,
}: {
  shape: string;
  color: string;
  size: number;
  className?: string;
}) {
  const svg = useMemo(() => {
    const definition = AVATAR_DEFINITIONS[shape] ?? AVATAR_DEFINITIONS.star;
    return renderAvatarSvg(definition, { color, size, depth: 6 });
  }, [shape, color, size]);
  return (
    <span
      aria-hidden="true"
      className={cn("block shrink-0", className)}
      dangerouslySetInnerHTML={{ __html: svg }}
      style={{ width: size, height: size }}
    />
  );
}
