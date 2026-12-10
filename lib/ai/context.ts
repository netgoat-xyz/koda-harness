import { compactToolArgs, compactToolResult } from "@/lib/ai/history-compact";
import type { ChatMessage, TokenUsage } from "@/lib/ai/types";

/**
 * Context-window accounting. This module is client-safe: it has no server
 * imports, so both the API routes and the UI can use the same estimates.
 *
 * Provider usage reports the current turn, not the whole conversation, and
 * tool rounds double-count input tokens. The meter therefore uses a
 * conservative character-based estimate of the stored history.
 */

export const DEFAULT_CONTEXT_WINDOW = 128_000;
/** Mirrors the engine's cap for text attachments replayed from history. */
const HISTORY_ATTACHMENT_CHARS = 4_000;
export const COMPACT_THRESHOLD = 0.72;
export const KEEP_THRESHOLD = 0.28;

/** Rough context sizes for common model families. Overridable per model. */
const MODEL_WINDOWS: Record<string, number> = {
  // OpenAI
  "gpt-4o": 128_000,
  "gpt-4o-mini": 128_000,
  "gpt-4.1": 1_047_576,
  "gpt-4.1-mini": 1_047_576,
  "gpt-5": 400_000,
  "gpt-5-mini": 400_000,
  "o3-mini": 200_000,
  "o4-mini": 200_000,
  // Anthropic
  "claude-sonnet-4": 200_000,
  "claude-opus-4": 200_000,
  "claude-3-7-sonnet": 200_000,
  // Google / xAI / DeepSeek
  "gemini-2.5-pro": 1_048_576,
  "gemini-2.5-flash": 1_048_576,
  "grok-3": 131_072,
  "deepseek-r1": 128_000,
  // Local
  "llama3": 8_192,
  "llama3.1": 128_000,
  "llama3.1:8b": 128_000,
  "llama3.1:70b": 128_000,
  "llama3.2": 128_000,
  "llama3.2:1b": 128_000,
  "llama3.2:3b": 128_000,
  "llama3.3:70b": 128_000,
  qwen3: 32_768,
  "qwen2.5": 32_768,
  "gpt-oss:20b": 128_000,
  "gpt-oss:120b": 128_000,
};

export function contextWindowFor(
  model: string,
  overrides: Record<string, number> = {},
) {
  const id = model.trim();
  if (!id) return DEFAULT_CONTEXT_WINDOW;
  if (overrides[id] && Number.isFinite(overrides[id])) {
    return Math.max(2_000, Math.floor(overrides[id]));
  }
  if (MODEL_WINDOWS[id]) return MODEL_WINDOWS[id];
  // Long provider ids usually start with a known family name.
  const prefix = Object.keys(MODEL_WINDOWS)
    .sort((a, b) => b.length - a.length)
    .find((key) => id.toLowerCase().startsWith(key.toLowerCase()));
  return prefix ? MODEL_WINDOWS[prefix] : DEFAULT_CONTEXT_WINDOW;
}

/** Characters to tokens. Deliberately conservative for mixed content. */
export function estimateTokens(text: string) {
  return Math.ceil((text?.length ?? 0) / 4);
}

export function messageTokens(message: Pick<ChatMessage, "text" | "parts" | "attachments">) {
  let text = message.text ?? "";
  for (const part of message.parts ?? []) {
    if (part.type === "text") text += part.text ?? "";
    // Reasoning is display-only and is not replayed to the provider.
    else if (part.type === "error") text += part.message ?? "";
    else if (part.type === "tool") {
      text += part.name ?? "";
      try {
        // Match the provider path: history tool payloads are compacted.
        text += JSON.stringify(
          compactToolArgs(part.name, part.args ?? {}, { history: true }) ?? {},
        );
        if (part.result !== undefined) {
          text += JSON.stringify(
            compactToolResult(part.name, part.result, { history: true }) ?? "",
          );
        }
      } catch {
        // Circular args are rare; ignore them for the estimate.
      }
    } else if (part.type === "image") text += part.alt ?? "";
  }
  for (const attachment of message.attachments ?? []) {
    if (attachment.text) {
      text += attachment.text.slice(0, HISTORY_ATTACHMENT_CHARS);
    }
  }
  return estimateTokens(text) + 4; // message framing overhead
}

export function conversationTokens(
  messages: Array<Pick<ChatMessage, "text" | "parts" | "attachments">>,
) {
  return messages.reduce((sum, message) => sum + messageTokens(message), 0);
}

export type ContextStats = {
  used: number;
  limit: number;
  remaining: number;
  percent: number;
  /** Highest of the estimate and the most recent provider usage input. */
  usage?: TokenUsage;
};

export function contextStats(input: {
  messages: Array<Pick<ChatMessage, "text" | "parts" | "attachments">>;
  model: string;
  overrides?: Record<string, number>;
  usage?: TokenUsage;
}): ContextStats {
  const limit = contextWindowFor(input.model, input.overrides);
  const estimated = conversationTokens(input.messages);
  const reported = input.usage?.inputTokens ?? 0;
  // Reported input is the last prompt, which can exceed a fresh estimate after
  // tool rounds; take the larger number but never report more than the window.
  const used = Math.min(limit, Math.max(estimated, reported));
  const remaining = Math.max(0, limit - used);
  return {
    used,
    limit,
    remaining,
    percent: limit > 0 ? Math.min(1, used / limit) : 0,
    usage: input.usage,
  };
}

/** Split history into a compactable prefix and a recent tail to keep. */
export function splitForCompaction<
  T extends Pick<ChatMessage, "text" | "parts" | "attachments">,
>(messages: T[], limit: number) {
  const budget = Math.max(2_000, Math.floor(limit * KEEP_THRESHOLD));
  let used = 0;
  let index = messages.length;
  while (index > 0) {
    const cost = messageTokens(messages[index - 1]);
    if (used + cost > budget && used > 0) break;
    used += cost;
    index--;
  }
  // Always keep the final turn so the conversation can continue naturally.
  const retained = messages.slice(Math.min(index, messages.length - 1));
  return {
    older: messages.slice(0, messages.length - retained.length),
    retained,
  };
}

export function shouldCompact(
  messages: Array<Pick<ChatMessage, "text" | "parts" | "attachments">>,
  limit: number,
) {
  return conversationTokens(messages) >= limit * COMPACT_THRESHOLD;
}

export function formatTokens(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}
