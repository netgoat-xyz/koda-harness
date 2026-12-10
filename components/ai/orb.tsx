"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Calm activity indicator. Replaces the old gradient "aurora orb": a single
 * hairline ring with a pulsing core while active. No hue gradients, no glow.
 * Variants are accepted for API compatibility but render neutral.
 */
export const ORB_VARIANTS = [
  "aurora",
  "ember",
  "iris",
  "mint",
  "rose",
  "ocean",
  "solar",
  "frost",
  "mono",
  "bloom",
  "void",
  "citrus",
  "glacier",
  "magma",
  "lime",
  "tangerine",
  "sapphire",
  "orchid",
  "sand",
  "steel",
  "peach",
  "lagoon",
  "voltage",
  "ash",
  "neon",
] as const;

export type OrbVariant = (typeof ORB_VARIANTS)[number];

export function Orb({
  size = 24,
  active = true,
  className,
  style,
}: {
  variant?: OrbVariant;
  size?: number;
  active?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const core = Math.max(3, Math.round(size * 0.32));
  return (
    <span
      aria-hidden="true"
      className={cn("relative grid shrink-0 place-items-center", className)}
      data-active={active ? "true" : "false"}
      style={{ width: size, height: size, ...style }}
    >
      <span className="absolute inset-0 rounded-full border border-border/70" />
      {active ? (
        <span className="absolute inset-0 rounded-full border border-info/50 motion-safe:animate-[orb-ring_1.6s_ease-out_infinite]" />
      ) : null}
      <span
        className={cn(
          "rounded-full",
          active
            ? "bg-info motion-safe:animate-pulse"
            : "bg-muted-foreground/40",
        )}
        style={{ width: core, height: core }}
      />
    </span>
  );
}

export function OrbRow({
  active = "aurora",
  size = 22,
  className,
}: {
  active?: OrbVariant;
  size?: number;
  className?: string;
}) {
  return (
    <span className={cn("flex items-center gap-1.5", className)}>
      {ORB_VARIANTS.slice(0, 6).map((variant) => (
        <span
          aria-hidden="true"
          className={cn(
            "rounded-full",
            variant === active
              ? "bg-info motion-safe:animate-pulse"
              : "bg-muted-foreground/30",
          )}
          key={variant}
          style={{
            width: variant === active ? size * 0.4 : Math.max(4, size * 0.16),
            height: variant === active ? size * 0.4 : Math.max(4, size * 0.16),
          }}
        />
      ))}
    </span>
  );
}
