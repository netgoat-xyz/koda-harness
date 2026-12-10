import type { WebSearchProvider } from "@/lib/ai/types";

/**
 * Server-side web search. Exa is used when an API key is available; otherwise
 * a public DuckDuckGo HTML search is used. Both paths return the same shape so
 * the rest of the app never needs to know which engine answered.
 */

export type WebSearchResult = {
  title: string;
  url: string;
  snippet: string;
};

export type WebSearchResponse = {
  engine: "exa" | "duckduckgo";
  results: WebSearchResult[];
  /** Set when Exa was requested but failed and the fallback answered. */
  fallbackReason?: string;
};

const TIMEOUT_MS = 12_000;
const USER_AGENT = "Koda/1.0 (+https://github.com/cosscom; agent chat UI)";

function cleanText(value: unknown, max = 280) {
  if (typeof value !== "string") return "";
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code)),
    );
}

async function fetchWithTimeout(url: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function searchExa(
  query: string,
  limit: number,
  apiKey: string,
): Promise<WebSearchResult[]> {
  const response = await fetchWithTimeout("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      query,
      numResults: limit,
      type: "auto",
      contents: {
        text: { maxCharacters: 2_000 },
        highlights: { numSentences: 2, highlightsPerUrl: 2 },
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`Exa search failed (${response.status})`);
  }
  const payload = (await response.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      text?: string;
      highlights?: string[];
    }>;
  };
  return (payload.results ?? [])
    .map((item) => {
      const url = typeof item.url === "string" ? item.url : "";
      if (!/^https?:\/\//i.test(url)) return null;
      const highlights = Array.isArray(item.highlights)
        ? item.highlights.join(" ")
        : "";
      const snippet = cleanText(highlights || item.text, 280);
      return {
        title: cleanText(item.title, 160) || url,
        url,
        snippet,
      };
    })
    .filter((item): item is WebSearchResult => Boolean(item))
    .slice(0, limit);
}

function decodeResultUrl(href: string) {
  try {
    const url = new URL(href, "https://duckduckgo.com");
    const uddg = url.searchParams.get("uddg");
    const target = uddg ? decodeURIComponent(uddg) : href;
    if (/^https?:\/\//i.test(target)) return target;
  } catch {
    // Ignore malformed result links.
  }
  return "";
}

async function searchDuckDuckGo(
  query: string,
  limit: number,
): Promise<WebSearchResult[]> {
  const response = await fetchWithTimeout(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
    },
  );
  if (!response.ok) {
    throw new Error(`Web search failed (${response.status})`);
  }
  const html = await response.text();

  const links = [
    ...html.matchAll(
      /<a\s+([^>]*\bclass=["'][^"']*\bresult__a\b[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi,
    ),
  ];
  const snippets = [
    ...html.matchAll(
      /<a\s+[^>]*\bclass=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi,
    ),
  ];

  const results: WebSearchResult[] = [];
  for (const [index, match] of links.entries()) {
    const href = /href=["']([^"']+)["']/i.exec(match[1])?.[1] ?? "";
    const url = decodeResultUrl(href);
    if (!url) continue;
    const title = decodeEntities(
      cleanText(match[2].replace(/<[^>]+>/g, ""), 160),
    );
    const snippet = decodeEntities(
      cleanText(snippets[index]?.[1]?.replace(/<[^>]+>/g, "") ?? "", 280),
    );
    results.push({ title: title || url, url, snippet });
    if (results.length >= limit) break;
  }
  return results;
}

export async function searchWeb(input: {
  query: string;
  limit?: number;
  provider?: WebSearchProvider;
}): Promise<WebSearchResponse> {
  const query = input.query.trim().slice(0, 300);
  if (!query) throw new Error("Search query is required");
  const limit = Math.min(10, Math.max(1, Math.floor(input.limit ?? 5)));
  const provider = input.provider ?? "auto";
  const apiKey = process.env.EXA_API_KEY?.trim();

  if (provider !== "duckduckgo" && apiKey) {
    try {
      return { engine: "exa", results: await searchExa(query, limit, apiKey) };
    } catch (cause) {
      if (provider === "exa") throw cause;
      const reason = cause instanceof Error ? cause.message : "Exa is unavailable";
      const results = await searchDuckDuckGo(query, limit);
      return { engine: "duckduckgo", results, fallbackReason: reason };
    }
  }

  return { engine: "duckduckgo", results: await searchDuckDuckGo(query, limit) };
}
