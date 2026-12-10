/**
 * Friendly labels for model ids.
 *
 * Provider APIs identify models with long internal ids (`gpt-oss:20b`,
 * `claude-sonnet-4-5-20250929`, `library/llama3.2:latest`). Those ids remain the
 * stored values everywhere; this helper only decides what the user sees.
 */

const KNOWN_NAMES: Record<string, string> = {
  "llama3": "Llama 3",
  "llama3.1": "Llama 3.1",
  "llama3.2": "Llama 3.2",
  "llama3.3": "Llama 3.3",
  "llama3.1:8b": "Llama 3.1 8B",
  "llama3.1:70b": "Llama 3.1 70B",
  "llama3.2:1b": "Llama 3.2 1B",
  "llama3.2:3b": "Llama 3.2 3B",
  "llama3.3:70b": "Llama 3.3 70B",
  qwen3: "Qwen 3",
  "qwen2.5": "Qwen 2.5",
  "gpt-oss:20b": "GPT-OSS 20B",
  "gpt-oss:120b": "GPT-OSS 120B",
  "gpt-4o": "GPT-4o",
  "gpt-4o-mini": "GPT-4o mini",
  "gpt-4.1": "GPT-4.1",
  "gpt-4.1-mini": "GPT-4.1 mini",
  "o3-mini": "o3 mini",
  "o4-mini": "o4 mini",
  "claude-sonnet-4": "Claude Sonnet 4",
  "claude-opus-4": "Claude Opus 4",
  "claude-3-7-sonnet": "Claude 3.7 Sonnet",
  "gemini-2.5-pro": "Gemini 2.5 Pro",
  "gemini-2.5-flash": "Gemini 2.5 Flash",
  "deepseek-r1": "DeepSeek R1",
  "deepseek-v3": "DeepSeek V3",
};

const ACRONYMS = new Set([
  "AI",
  "API",
  "B",
  "GPT",
  "JSON",
  "M",
  "OSS",
  "UI",
  "XL",
]);

function prettify(id: string) {
  let value = id.trim();
  // Ollama-style names: library/llama3.2:latest → llama3.2
  const slash = value.lastIndexOf("/");
  if (slash >= 0) value = value.slice(slash + 1);
  const colon = value.lastIndexOf(":");
  if (colon > 0) {
    const tag = value.slice(colon + 1);
    value = /^(latest|main|default)$/i.test(tag) ? value.slice(0, colon) : `${value.slice(0, colon)} ${tag}`;
  }
  value = value
    .replace(/-?\b20\d{6}\b/g, "") // dated snapshot suffix
    .replace(/([a-z])([0-9])/gi, "$1 $2")
    .replace(/(\d)(b|m)(?=\s|$)/gi, "$1$2")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return value
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (ACRONYMS.has(upper)) return upper;
      if (/^\d/.test(word)) return upper;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ")
    .replace(/\bV (\d+)/g, "V$1");
}

/** Resolve a model id to a short, human-readable label. */
export function modelDisplayName(
  id: string,
  names: Record<string, string> = {},
): string {
  const clean = id.trim();
  if (!clean) return "Choose a model";
  if (names[clean]) return names[clean];
  if (KNOWN_NAMES[clean]) return KNOWN_NAMES[clean];
  return prettify(clean) || clean;
}

/** Search text that matches either the label or the raw id. */
export function modelMatches(
  id: string,
  query: string,
  names: Record<string, string> = {},
) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    id.toLowerCase().includes(needle) ||
    modelDisplayName(id, names).toLowerCase().includes(needle)
  );
}
