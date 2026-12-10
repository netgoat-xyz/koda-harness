import type { Memory, MemorySearchResult } from "@/lib/memory-types";

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "if", "then", "than", "that", "this",
  "these", "those", "is", "are", "was", "were", "be", "been", "being", "to",
  "of", "in", "on", "for", "with", "about", "from", "by", "at", "as", "it",
  "its", "i", "me", "my", "we", "our", "you", "your", "he", "she", "they",
  "them", "their", "do", "does", "did", "doing", "have", "has", "had", "can",
  "could", "should", "would", "will", "what", "which", "who", "when", "where",
  "why", "how", "any", "all", "some", "more", "most", "other", "also", "just",
  "very", "really", "please", "user", "wants", "want", "prefers", "prefer",
]);

const SYNONYM_GROUPS = [
  ["preference", "prefer", "prefers", "like", "likes", "favorite", "favourite", "style", "tone"],
  ["project", "repo", "repository", "workspace", "product", "building", "build"],
  ["decision", "decided", "choose", "chose", "choice", "agreed", "plan"],
  ["person", "people", "teammate", "colleague", "owner", "contact"],
  ["process", "workflow", "procedure", "steps", "routine", "habit"],
  ["insight", "lesson", "learning", "learned", "takeaway"],
  ["goal", "objective", "target", "milestone", "outcome"],
  ["tool", "stack", "technology", "framework", "library"],
  ["local", "local-first", "offline", "machine", "device"],
  ["hosted", "cloud", "server", "remote", "deployed"],
  ["concise", "brief", "short", "direct", "terse"],
  ["design", "ui", "interface", "visual", "style"],
];

const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    SYNONYMS.set(word, group);
  }
}

function contentWords(value: string) {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((word) => word.length > 2 && !STOPWORDS.has(word)),
  );
}

/**
 * Cheap duplicate check used when a memory is saved: exact titles and high
 * token overlap count as the same memory, so re-saving refreshes it instead
 * of piling up near-copies.
 */
export function memorySimilarity(
  a: { title: string; summary: string },
  b: { title: string; summary: string },
) {
  const titleA = a.title.trim().toLowerCase();
  const titleB = b.title.trim().toLowerCase();
  if (titleA && titleA === titleB) return 1;
  const wordsA = contentWords(`${a.title} ${a.summary}`);
  const wordsB = contentWords(`${b.title} ${b.summary}`);
  if (!wordsA.size || !wordsB.size) return 0;
  let shared = 0;
  for (const word of wordsA) if (wordsB.has(word)) shared++;
  return shared / (wordsA.size + wordsB.size - shared);
}

function stem(word: string) {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

export function memoryQueryTerms(query: string) {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
  const terms = new Set<string>();
  for (const word of words) {
    terms.add(word);
    terms.add(stem(word));
    for (const synonym of SYNONYMS.get(word) ?? []) {
      terms.add(synonym);
      terms.add(stem(synonym));
    }
  }
  return [...terms];
}

function haystack(memory: Memory) {
  return {
    title: memory.title.toLowerCase(),
    summary: memory.summary.toLowerCase(),
    details: memory.details.toLowerCase(),
    text: memory.text.toLowerCase(),
    tags: memory.tags.map((tag) => tag.toLowerCase()),
    kind: memory.kind.toLowerCase(),
  };
}

function matchCount(memory: Memory, terms: string[]) {
  const fields = haystack(memory);
  const tags = new Set(fields.tags);
  return terms.filter(
    (term) =>
      fields.title.includes(term) ||
      fields.summary.includes(term) ||
      fields.details.includes(term) ||
      fields.text.includes(term) ||
      tags.has(term) ||
      fields.kind === term,
  ).length;
}

export function scoreMemory(
  memory: Memory,
  terms: string[],
  rawQuery: string,
  similarity = 0,
) {
  const fields = haystack(memory);
  const tags = new Set(fields.tags);
  let score = 0;

  for (const term of terms) {
    if (fields.title.includes(term)) score += 5;
    if (fields.summary.includes(term)) score += 2.5;
    if (fields.details.includes(term)) score += 1.2;
    if (fields.text.includes(term)) score += 0.8;
    if (tags.has(term)) score += 5;
    if (fields.kind === term) score += 1.5;
  }
  score += matchCount(memory, terms) * 0.5;

  const phrase = rawQuery.trim().toLowerCase();
  if (phrase.length > 2) {
    if (fields.title.includes(phrase)) score += 6;
    if (fields.summary.includes(phrase)) score += 3;
    if (fields.details.includes(phrase)) score += 1.5;
  }

  const created = Date.parse(memory.updatedAt ?? memory.createdAt) || 0;
  const ageDays = created ? (Date.now() - created) / 86_400_000 : 365;
  score += Math.max(0, 1 - ageDays / 120) * 1.6;
  if (memory.pinned) score += 3;
  // Specific agent knowledge is usually more useful inside that agent than a
  // broader global note on the same topic.
  if (memory.scope === "single") score += 1.5;
  score += Math.min(memory.useCount, 20) * 0.12;
  score += memory.confidence * 1.5;
  // Cosine similarity (0..1) from the configured embedding model.
  score += similarity * 14;

  return score;
}

export function rankMemories(
  memories: Memory[],
  query: string,
  limit: number,
  similarities?: Map<string, number>,
): MemorySearchResult[] {
  const terms = memoryQueryTerms(query);
  const candidates =
    terms.length > 0
      ? memories.filter((memory) => matchCount(memory, terms) > 0)
      : memories;
  return candidates
    .map((memory) => ({
      ...memory,
      score: Number(
        scoreMemory(memory, terms, query, similarities?.get(memory.id) ?? 0).toFixed(3),
      ),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.confidence - a.confidence ||
        b.useCount - a.useCount,
    )
    .slice(0, limit);
}

export function formatMemoryContext(
  memories: MemorySearchResult[],
  includeDetails = true,
) {
  if (!memories.length) return "No relevant memories were found.";
  return [
    "Relevant workspace memories (highest relevance first):",
    ...memories.map((memory, index) => {
      const tags = memory.tags.length ? ` · tags: ${memory.tags.join(", ")}` : "";
      const source = memory.source ? ` · source: ${memory.source}` : "";
      const scope =
        memory.scope === "single"
          ? `single${memory.ownerName ? ` · ${memory.ownerName}` : ""}`
          : "global";
      const header = `${index + 1}. [${memory.kind}] ${memory.title} (${scope} · confidence ${Math.round(
        memory.confidence * 100,
      )}%${tags}${source})`;
      const summary = `   Summary: ${memory.summary}`;
      const details =
        includeDetails && memory.details
          ? `\n   Details: ${memory.details.slice(0, 1_600)}${
              memory.details.length > 1_600 ? "…" : ""
            }`
          : "";
      return `${header}\n${summary}${details}`;
    }),
  ].join("\n");
}
