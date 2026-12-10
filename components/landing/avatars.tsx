"use client";

import { useEffect, useRef } from "react";
import { mountAvatar } from "open-bot-avatar/dom";
import { renderAvatarSvg } from "open-bot-avatar";
import { AVATAR_DEFINITIONS } from "@/lib/agent-avatars";
import type { CrewMember } from "@/lib/landing-content";

/** Static shaded avatar (cheap, used for the drifting crew). */
export function AgentGlyph({
  member,
  size,
  className,
}: {
  member: CrewMember;
  size: number;
  className?: string;
}) {
  const definition = AVATAR_DEFINITIONS[member.shape];
  const svg = renderAvatarSvg(definition, { color: member.color, size, depth: 6 });
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{ width: size, height: size, display: "block" }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** The lead agent: live, eyes follow the pointer. One canvas, library runtime. */
export function LeadAgent({
  member,
  size,
  className,
}: {
  member: CrewMember;
  size: number;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const avatar = mountAvatar(el, {
      definition: AVATAR_DEFINITIONS[member.shape],
      color: member.color,
      followPointer: true,
      reducedMotion: "system",
      label: `${member.role} ${member.name}`,
    });
    return () => avatar.destroy();
  }, [member]);
  return <div ref={host} className={className} style={{ width: size, height: size }} />;
}
