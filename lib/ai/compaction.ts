import type { ChatMessage } from "@/lib/ai/types";

import { DEFAULT_APP_SETTINGS } from "@/lib/ai/providers";
import {
  contextWindowFor,
  shouldCompact,
  splitForCompaction,
} from "@/lib/ai/context";
import type { RuntimeContext } from "@/lib/ai/runtime-context";
import { resolveSelection } from "@/lib/ai/stream-route";
import { loadCompactionPrompt } from "@/lib/ai/system-prompts";
import { runChat } from "@/lib/ai/engine";

/**
 * Conversation-level compaction. Older turns are replaced by a continuity
 * summary generated with the same provider as the chat, while the recent tail
 * is kept verbatim (including tool call/result parts and ids).
 */

const NO_TOOLS: Record<string, boolean> = Object.fromEntries(
  Object.keys(DEFAULT_APP_SETTINGS.toolPermissions).map((name) => [name, false]),
);
const TIMEOUT_MS = 15_000;
const SUMMARY_LIMIT = 12_000;

type Compactable = Pick<ChatMessage, "role" | "text" | "parts" | "attachments">;

export type CompactionResult<T extends Compactable> = {
  messages: T[];
  summary: string;
  compactedCount: number;
  compacted: boolean;
};

function deterministicSummary(older: Compactable[]) {
  return older
    .map((message) => {
      const text = (message.text ?? "").replace(/\s+/g, " ").slice(0, 400);
      return `${message.role === "user" ? "User" : "Assistant"}: ${text}`;
    })
    .join("\n")
    .slice(0, 4_000);
}

async function summarizeOlderMessages(input: {
  older: Compactable[];
  model: string;
  providerId?: string;
  runtime?: RuntimeContext;
}) {
  const digest = input.older
    .map((message) => {
      const text = (message.text ?? "").replace(/\s+/g, " ").slice(0, 1_500);
      return `${message.role === "user" ? "User" : "Assistant"}: ${text}`;
    })
    .join("\n\n")
    .slice(0, 30_000);
  if (!digest.trim()) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const selection = await resolveSelection({
      providerId: input.providerId,
      model: input.model,
      effort: "low",
      temperature: 0,
    });
    const systemPrompt = await loadCompactionPrompt(input.runtime);
    const result = await runChat({
      messages: [
        {
          role: "user",
          text: `Transcript fragment to compress:\n\n${digest}`,
        },
      ],
      provider: selection.provider,
      model: selection.model,
      effort: "low",
      temperature: 0,
      systemPrompt,
      toolPermissions: NO_TOOLS,
      signal: controller.signal,
      onEvent: () => {},
    });
    if (result.status === "complete" && result.text.trim()) {
      return result.text.trim().slice(0, SUMMARY_LIMIT);
    }
  } catch {
    // Compaction is best-effort; the deterministic digest keeps continuity.
  } finally {
    clearTimeout(timeout);
  }
  return null;
}

export async function compactHistory<T extends Compactable>(input: {
  messages: T[];
  model: string;
  providerId?: string;
  runtime?: RuntimeContext;
  overrides?: Record<string, number>;
  existingSummary?: string;
  /** Skip the model call and use the deterministic digest. */
  quick?: boolean;
}): Promise<CompactionResult<T>> {
  const limit = contextWindowFor(input.model, input.overrides);
  const summary = input.existingSummary ?? "";
  if (!shouldCompact(input.messages, limit)) {
    return {
      messages: input.messages,
      summary,
      compactedCount: 0,
      compacted: false,
    };
  }
  const { older, retained } = splitForCompaction(input.messages, limit);
  if (!older.length) {
    return {
      messages: input.messages,
      summary,
      compactedCount: 0,
      compacted: false,
    };
  }

  const generated = input.quick
    ? deterministicSummary(older)
    : await summarizeOlderMessages({
        older,
        model: input.model,
        providerId: input.providerId,
        runtime: input.runtime,
      });
  const nextSummary = [summary, generated ?? deterministicSummary(older)]
    .filter(Boolean)
    .join("\n\n")
    .slice(-SUMMARY_LIMIT);

  return {
    messages: retained,
    summary: nextSummary,
    compactedCount: older.length,
    compacted: true,
  };
}
