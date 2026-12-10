// components/thinking-state.tsx
"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Atom } from "lucide-react";

const VERBS = [
  "Thinking",
  "Churning",
  "Pondering",
  "Questioning",
  "Debating",
  "Reasoning",
  "Reconsidering",
  "Connecting dots",
  "Untangling",
  "Weighing options",
  "Testing assumptions",
  "Synthesizing",
  "Brewing",
  "Finding the thread",
];

export function ThinkingState({
  text,
  className,
}: {
  /** Optional override — skips the verb rotation and shimmers this exact string. */
  text?: string;
  className?: string;
}) {
  const [i, setI] = useState(0);
  const [swap, setSwap] = useState(true);

  useEffect(() => {
    if (text) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const cycle = () => {
      t = setTimeout(() => {
        if (!alive) return;
        setSwap(false);
        t = setTimeout(() => {
          if (!alive) return;
          setI((p) => (p + 1) % VERBS.length);
          setSwap(true);
          cycle();
        }, 180);
      }, 2400);
    };
    cycle();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [text]);

  const label = text ?? VERBS[i];

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cn("inline-flex items-center gap-2 align-middle", className)}
    >
      <Atom className="size-4.5 text-info" />
      <span
        aria-hidden="true"
        className={cn(
          "bg-[linear-gradient(110deg,var(--muted-foreground)_38%,var(--foreground)_50%,var(--muted-foreground)_62%)] bg-[length:220%_100%] bg-clip-text font-medium text-transparent",
          "animate-[thinking-shimmer_2.4s_linear_infinite] motion-reduce:animate-none motion-reduce:bg-none motion-reduce:text-muted-foreground",
          "transition-[opacity,filter,translate] duration-200 ease-out",
          swap ? "opacity-100 blur-0 translate-y-0" : "opacity-0 blur-[3px] translate-y-1",
        )}
      >
        {label}
      </span>
    </span>
  );
}