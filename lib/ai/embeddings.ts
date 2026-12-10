import { resolveAuxiliary } from "@/lib/ai/auxiliary";
import { providerHeaders, type ResolvedProvider } from "@/lib/ai/providers";
import { getSettingsFile } from "@/lib/ai/settings";
import type { Memory } from "@/lib/memory-types";

const MAX_BATCH = 24;

export async function configuredEmbedding() {
  const file = await getSettingsFile();
  return resolveAuxiliary(file.app.embeddingModel);
}

/** Cosine similarity for normalized vectors (1 = identical direction). */
export function cosineSimilarity(a: number[], b: number[]) {
  const length = Math.min(a.length, b.length);
  if (!length) return 0;
  let sum = 0;
  for (let index = 0; index < length; index++) {
    sum += a[index] * b[index];
  }
  return sum;
}

function normalize(vector: number[]) {
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!magnitude) return vector;
  return vector.map((value) => value / magnitude);
}

/**
 * OpenAI-compatible /embeddings. Returns null on any failure so search can
 * keep using the lexical index instead of breaking.
 */
export async function embedTexts(
  provider: ResolvedProvider,
  model: string,
  texts: string[],
): Promise<number[][] | null> {
  if (!texts.length) return [];
  try {
    const response = await fetch(`${provider.baseUrl}/embeddings`, {
      method: "POST",
      headers: providerHeaders(provider),
      body: JSON.stringify({
        model,
        input: texts.map((text) => text.slice(0, 8000)),
      }),
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      data?: Array<{ index?: number; embedding?: number[] }>;
    };
    const rows = Array.isArray(data.data) ? data.data : [];
    const vectors: Array<number[] | null> = texts.map(() => null);
    for (const row of rows) {
      const index = typeof row.index === "number" ? row.index : -1;
      if (index < 0 || index >= vectors.length) continue;
      const vector = Array.isArray(row.embedding)
        ? row.embedding.map(Number).filter(Number.isFinite)
        : [];
      if (vector.length) vectors[index] = normalize(vector);
    }
    if (vectors.some((vector) => !vector)) return null;
    return vectors as number[][];
  } catch {
    return null;
  }
}

export function memoryEmbeddingText(memory: Memory) {
  return [
    memory.title,
    memory.summary,
    memory.details,
    memory.text,
    memory.tags.join(" "),
    memory.kind,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 8000);
}

/** Best-effort embedding for a saved memory. Never throws to the caller. */
export async function embedMemory(memory: Memory): Promise<number[] | null> {
  const selection = await configuredEmbedding().catch(() => null);
  if (!selection) return null;
  const vectors = await embedTexts(
    selection.provider,
    selection.model,
    [memoryEmbeddingText(memory)],
  );
  return vectors?.[0] ?? null;
}

export async function embedMemories(memories: Memory[]) {
  const selection = await configuredEmbedding().catch(() => null);
  if (!selection) return null;
  const result: number[][] = [];
  for (let offset = 0; offset < memories.length; offset += MAX_BATCH) {
    const batch = memories.slice(offset, offset + MAX_BATCH);
    const vectors = await embedTexts(
      selection.provider,
      selection.model,
      batch.map(memoryEmbeddingText),
    );
    if (!vectors) return null;
    result.push(...vectors);
  }
  return result;
}
