import { runChat, textOf } from "@/lib/ai/engine";
import { DEFAULT_APP_SETTINGS } from "@/lib/ai/providers";
import { resolveSelection } from "@/lib/ai/stream-route";
import { loadTitlePrompt } from "@/lib/ai/system-prompts";
import type { RuntimeContext } from "@/lib/ai/runtime-context";

/**
 * Generates a chat title from the opening message using the same provider as
 * the conversation, but as a small, tool-free, single-shot request.
 *
 * Title generation is best-effort: returning `null` lets the caller keep its
 * deterministic fallback instead of failing the chat.
 */

const TITLE_TIMEOUT_MS = 12_000;
const INPUT_LIMIT = 2_000;
const TITLE_LIMIT = 60;

const NO_TOOLS: Record<string, boolean> = Object.fromEntries(
  Object.keys(DEFAULT_APP_SETTINGS.toolPermissions).map((name) => [name, false]),
);

const GENERIC_TITLES = new Set([
  "new chat",
  "untitled",
  "question",
  "help",
  "conversation",
  "chat",
]);

function cleanTitle(text: string) {
  const title = text
    .split("\n")[0]
    .trim()
    .replace(/^["'`*_#>\s]+|["'`*_#<\s]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, TITLE_LIMIT)
    .trim();
  if (!title || GENERIC_TITLES.has(title.toLowerCase())) return null;
  return title;
}

export async function generateChatTitle(input: {
  userText: string;
  providerId?: string;
  model?: string;
  runtime?: RuntimeContext;
}): Promise<string | null> {
  const userText = input.userText.trim().slice(0, INPUT_LIMIT);
  if (!userText) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TITLE_TIMEOUT_MS);

  try {
    const selection = await resolveSelection({
      providerId: input.providerId,
      model: input.model,
      effort: "off",
      temperature: 0,
    });
    const systemPrompt = await loadTitlePrompt(input.runtime);
    const result = await runChat({
      messages: [{ role: "user", text: `Opening message:\n${userText}` }],
      provider: selection.provider,
      model: selection.model,
      effort: "off",
      temperature: 0,
      systemPrompt,
      toolPermissions: NO_TOOLS,
      signal: controller.signal,
      onEvent: () => {},
    });
    if (result.status !== "complete") return null;
    return cleanTitle(result.text || textOf(result.parts));
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
