"use client";

import { AgentAvatarPreview } from "@/components/agent-avatar";
import { AGENT_COLORS, AGENT_SHAPES } from "@/lib/agent-style";
import { cn } from "@/lib/utils";

export function AgentStylePicker({
  color,
  shape,
  onColorChange,
  onShapeChange,
  className,
}: {
  color: string;
  shape: string;
  onColorChange: (color: string) => void;
  onShapeChange: (shape: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div>
        <p className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/65">
          Color
        </p>
        <div className="flex flex-wrap gap-1.5">
          {AGENT_COLORS.map((value) => (
            <button
              aria-label={`Use color ${value}`}
              aria-pressed={color === value}
              className={cn(
                "size-6 rounded-full border border-white/15 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                color === value && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
              )}
              key={value}
              onClick={() => onColorChange(value)}
              style={{ backgroundColor: value }}
              type="button"
            />
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/65">
          Shape
        </p>
        <div className="grid grid-cols-7 gap-1.5">
          {AGENT_SHAPES.map((value) => (
            <button
              aria-label={`Use ${value} avatar`}
              aria-pressed={shape === value}
              className={cn(
                "grid place-items-center rounded-lg border border-transparent p-1 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                shape === value && "border-border bg-accent/50",
              )}
              key={value}
              onClick={() => onShapeChange(value)}
              type="button"
            >
              <AgentAvatarPreview color={color} shape={value} size={26} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
