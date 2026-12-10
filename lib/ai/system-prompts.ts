import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { systemPromptsConfig } from "@/system-prompts.config";
import {
  resolveRuntimeContext,
  type RuntimeContext,
} from "@/lib/ai/runtime-context";

/**
 * Developer-owned system prompts are loaded from disk instead of being baked
 * into code or stored in the user-editable settings document. This makes the
 * system prompt easy to iterate: edit a markdown file and the next request
 * picks it up (within `cacheMs`), with no rebuild or restart.
 */

type PromptFile = {
  name: string;
  order: number;
  enabled: boolean;
  body: string;
};

type Snapshot = {
  checkedAt: number;
  files: PromptFile[];
  titlePrompt: string;
  compactionPrompt: string;
  dreamingPrompt: string;
  memoryRefreshPrompt: string;
};

const FALLBACK_COMPACTION_PROMPT = [
  "Summarize the earlier conversation into a short continuity summary.",
  "Preserve the user's goal, decisions, concrete facts, completed work, and open next steps.",
  "Do not invent details and do not answer the user's question.",
].join("\n");

const FALLBACK_TITLE_PROMPT = [
  "You write concise titles for chat conversations.",
  "Reply with only a short, specific title (2-7 words) that captures the user's request.",
  "Use no quotes, no Markdown, and no trailing punctuation.",
].join("\n");

const FALLBACK_DREAMING_PROMPT = [
  "You consolidate an agent's recent logs into durable memories.",
  "Keep only long-term facts and patterns; skip transient noise.",
  "Reply with a single JSON object containing summary, instructions, and memories.",
].join("\n");

const FALLBACK_MEMORY_REFRESH_PROMPT = [
  "You refresh workspace memories from recent chats.",
  "Keep durable, high-signal context and skip transient noise.",
  "Reply with one JSON object containing summary and memories.",
].join("\n");

let snapshot: Snapshot | null = null;

function sourceDirectory() {
  const source = systemPromptsConfig.source.replace(/\\/g, "/");
  const directory = source.endsWith("/*")
    ? source.slice(0, -2)
    : path.posix.dirname(source);
  return path.resolve(process.cwd(), directory);
}

function parsePrompt(raw: string) {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  const meta: { order?: number; enabled?: boolean } = {};
  let body = raw;

  if (match) {
    body = raw.slice(match[0].length);
    for (const line of match[1].split(/\r?\n/)) {
      const separator = line.indexOf(":");
      if (separator < 0) continue;
      const key = line.slice(0, separator).trim().toLowerCase();
      const value = line
        .slice(separator + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
      if (key === "order" && Number.isFinite(Number(value))) {
        meta.order = Number(value);
      }
      if (key === "enabled") {
        meta.enabled = value.toLowerCase() !== "false";
      }
    }
  }

  return { meta, body: body.trim() };
}

function interpolate(text: string, runtime: RuntimeContext) {
  return text
    .replace(/\{\{date\}\}/g, runtime.date)
    .replace(/\{\{isoDate\}\}/g, runtime.isoDate)
    .replace(/\{\{year\}\}/g, runtime.year)
    .replace(/\{\{time\}\}/g, runtime.time)
    .replace(/\{\{locale\}\}/g, runtime.locale)
    .replace(/\{\{timezone\}\}/g, runtime.timezone)
    .replace(/\{\{location\}\}/g, runtime.location)
    .replace(/\{\{language\}\}/g, runtime.language);
}

async function readSnapshot(): Promise<Snapshot> {
  const directory = sourceDirectory();
  const ignored = new Set(
    [systemPromptsConfig.titleFile, ...systemPromptsConfig.ignore].map((name) =>
      name.toLowerCase(),
    ),
  );

  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    // A missing prompt directory is not fatal: callers fall back gracefully.
    return {
      checkedAt: Date.now(),
      files: [],
      titlePrompt: "",
      compactionPrompt: "",
      dreamingPrompt: "",
      memoryRefreshPrompt: "",
    };
  }

  const candidates = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.toLowerCase().endsWith(".md") &&
        !ignored.has(entry.name.toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

  const files: PromptFile[] = [];
  for (const [index, entry] of candidates.entries()) {
    try {
      const raw = await readFile(path.join(directory, entry.name), "utf8");
      const { meta, body } = parsePrompt(raw);
      if (body) {
        files.push({
          name: entry.name,
          order: meta.order ?? index,
          enabled: meta.enabled ?? true,
          body,
        });
      }
    } catch {
      // Skip an unreadable file; the remaining prompts still apply.
    }
  }
  files.sort(
    (a, b) =>
      a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }),
  );

  let titlePrompt = "";
  try {
    const raw = await readFile(
      path.join(directory, systemPromptsConfig.titleFile),
      "utf8",
    );
    titlePrompt = parsePrompt(raw).body;
  } catch {
    // Callers use the built-in fallback when this file is unavailable.
  }

  let compactionPrompt = "";
  try {
    const raw = await readFile(
      path.join(directory, systemPromptsConfig.compactionFile),
      "utf8",
    );
    compactionPrompt = parsePrompt(raw).body;
  } catch {
    // Callers use the built-in fallback when this file is unavailable.
  }

  let dreamingPrompt = "";
  try {
    const raw = await readFile(
      path.join(directory, systemPromptsConfig.dreamingFile),
      "utf8",
    );
    dreamingPrompt = parsePrompt(raw).body;
  } catch {
    // Callers use the built-in fallback when this file is unavailable.
  }

  let memoryRefreshPrompt = "";
  try {
    const raw = await readFile(
      path.join(directory, systemPromptsConfig.memoryRefreshFile),
      "utf8",
    );
    memoryRefreshPrompt = parsePrompt(raw).body;
  } catch {
    // Callers use the built-in fallback when this file is unavailable.
  }

  return {
    checkedAt: Date.now(),
    files,
    titlePrompt,
    compactionPrompt,
    dreamingPrompt,
    memoryRefreshPrompt,
  };
}

async function currentSnapshot(): Promise<Snapshot> {
  if (
    !snapshot ||
    Date.now() - snapshot.checkedAt >= systemPromptsConfig.cacheMs
  ) {
    snapshot = await readSnapshot();
  }
  return snapshot;
}

/** Discard the cached snapshot so the next call re-reads every prompt file. */
export function reloadSystemPrompts() {
  snapshot = null;
}

/** The composed, developer-owned portion of the system prompt. */
export async function loadSystemPrompt(
  runtime: RuntimeContext = resolveRuntimeContext({}),
): Promise<string> {
  const current = await currentSnapshot();
  const enabled = current.files.filter((file) => file.enabled);
  const total = enabled.reduce((sum, file) => sum + file.body.length, 0);
  const limit = systemPromptsConfig.maxChars;
  // Keep every enabled file, even when the collection grows past the limit:
  // shrink each file proportionally instead of dropping the last ones.
  const composed = enabled
    .map((file) =>
      total > limit
        ? file.body.slice(0, Math.max(500, Math.floor((limit / total) * file.body.length)))
        : file.body,
    )
    .join("\n\n")
    .trim();
  return interpolate(composed, runtime).slice(0, limit);
}

/** The special prompt used when generating a chat title. */
export async function loadTitlePrompt(
  runtime: RuntimeContext = resolveRuntimeContext({}),
): Promise<string> {
  const current = await currentSnapshot();
  return interpolate(current.titlePrompt || FALLBACK_TITLE_PROMPT, runtime);
}

/** The special prompt used when older conversation turns are compacted. */
export async function loadCompactionPrompt(
  runtime: RuntimeContext = resolveRuntimeContext({}),
): Promise<string> {
  const current = await currentSnapshot();
  return interpolate(
    current.compactionPrompt || FALLBACK_COMPACTION_PROMPT,
    runtime,
  );
}

/** The special prompt used by background memory consolidation. */
export async function loadDreamingPrompt(
  runtime: RuntimeContext = resolveRuntimeContext({}),
): Promise<string> {
  const current = await currentSnapshot();
  return interpolate(
    current.dreamingPrompt || FALLBACK_DREAMING_PROMPT,
    runtime,
  );
}

/** The special prompt used when memories are refreshed from chat history. */
export async function loadMemoryRefreshPrompt(
  runtime: RuntimeContext = resolveRuntimeContext({}),
): Promise<string> {
  const current = await currentSnapshot();
  return interpolate(
    current.memoryRefreshPrompt || FALLBACK_MEMORY_REFRESH_PROMPT,
    runtime,
  );
}
