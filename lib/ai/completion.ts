import {
  providerHeaders,
  type ResolvedProvider,
} from "@/lib/ai/providers";

export type CompletionMessage = {
  role: "user" | "assistant";
  /** Plain text, or provider-shaped content blocks (e.g. an image part). */
  content: string | unknown[];
};

type CompletionInput = {
  provider: ResolvedProvider;
  model: string;
  system: string;
  messages: CompletionMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
};

function failure(provider: ResolvedProvider, status: number, body: string) {
  let detail = body.trim().slice(0, 400);
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string } | string;
      message?: string;
    };
    detail =
      (typeof parsed.error === "string"
        ? parsed.error
        : parsed.error?.message || parsed.message) || detail;
  } catch {
    // Keep the raw body when it is not JSON.
  }
  return `${provider.definition.name} request failed (${status}): ${detail}`;
}

/**
 * Small non-streaming completion helper for background work (dreaming, media
 * descriptions). Tools and reasoning are deliberately not negotiated here.
 */
export async function modelComplete(input: CompletionInput): Promise<string> {
  const {
    provider,
    model,
    system,
    messages,
    temperature = 0.2,
    maxTokens = 2048,
    signal,
  } = input;

  if (provider.definition.kind === "anthropic") {
    const response = await fetch(`${provider.baseUrl}/messages`, {
      method: "POST",
      headers: providerHeaders(provider),
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        ...(system.trim() ? { system: system.trim() } : {}),
        messages,
        temperature,
      }),
      signal,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(failure(provider, response.status, await response.text()));
    }
    const data = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    return (data.content ?? [])
      .filter((block) => block.type === "text" && block.text)
      .map((block) => block.text ?? "")
      .join("\n")
      .trim();
  }

  const response = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: "POST",
    headers: providerHeaders(provider),
    body: JSON.stringify({
      model,
      messages: [
        ...(system.trim()
          ? [{ role: "system", content: system.trim() }]
          : []),
        ...messages,
      ],
      temperature,
      max_tokens: maxTokens,
    }),
    signal,
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(failure(provider, response.status, await response.text()));
  }
  const data = (await response.json()) as {
    choices?: Array<{
      message?: { content?: string | Array<{ text?: string }> };
    }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => part.text ?? "")
      .join("")
      .trim();
  }
  return "";
}
