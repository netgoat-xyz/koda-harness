// ToolCall.tsx
"use client";

import { useMemo } from "react";
import styles from "./ToolCall.module.css";

export type ToolDecision = "approve" | "deny";

export type ToolPart = {
  id: string;
  /** Short label, e.g. "Read file", "Grep", "jwt.verify". */
  name: string;
  state?: "pending" | "running" | "success" | "error" | "awaiting-approval";
  input?: unknown;
  output?: unknown;
  decision?: ToolDecision;
};

type ToolCallProps = {
  part: ToolPart;
  busy?: boolean;
  onDecide?: (partId: string, decision: ToolDecision) => void;
  onTasksChange?: (tasks: unknown) => void;
};

/** Pulls a short, human-usable detail out of an arbitrary tool input. */
function useDetail(part: ToolPart) {
  return useMemo(() => {
    const input = part.input;
    if (input == null) return undefined;
    if (typeof input === "string") return input;
    if (typeof input === "object") {
      const first = Object.values(input as Record<string, unknown>).find(
        (v): v is string => typeof v === "string",
      );
      return first;
    }
    return undefined;
  }, [part.input]);
}

export function ToolCall({ part, busy, onDecide }: ToolCallProps) {
  const state = busy ? "running" : (part.state ?? "pending");
  const awaiting = state === "awaiting-approval" && !busy;
  const detail = useDetail(part);

  const decide = (decision: ToolDecision) => onDecide?.(part.id, decision);

  return (
    <div
      className={styles.tool}
      data-state={state}
      role="listitem"
      title={detail ? `${part.name} · ${detail}` : part.name}
    >
      <span className={styles.icon} aria-hidden="true">
        {state === "running" ? (
          <span className={styles.spinner} />
        ) : state === "success" ? (
          <CheckIcon />
        ) : state === "error" ? (
          <XIcon />
        ) : (
          <DotIcon />
        )}
      </span>

      <span className={styles.name}>{part.name}</span>

      {detail && <span className={styles.detail}>{detail}</span>}

      {awaiting && (
        <span className={styles.actions}>
          <button
            type="button"
            className={styles.action + " " + styles.actionApprove}
            aria-label={`Approve ${part.name}`}
            onClick={() => decide("approve")}
          >
            <CheckIcon />
          </button>
          <button
            type="button"
            className={styles.action + " " + styles.actionDeny}
            aria-label={`Deny ${part.name}`}
            onClick={() => decide("deny")}
          >
            <XIcon />
          </button>
        </span>
      )}
    </div>
  );
}

function DotIcon() {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
      <circle cx="6" cy="6" r="3" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
      <path
        d="m2.5 6.2 2.3 2.3 4.7-4.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
      <path
        d="m3 3 6 6M9 3l-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}