import type { ProviderKind, ReasoningEffort } from "@/lib/ai/types";

/**
 * Per-model reasoning capability. Thinking levels are not universal: some
 * models take an OpenAI-style `reasoning_effort`, some take an Anthropic
 * `thinking` budget, and many expose no control at all. This module derives
 * the supported levels from the provider kind plus the model id so the UI
 * only offers levels that actually do something, and the engine only sends
 * parameters the model understands.
 */

export type ReasoningMode = "effort" | "budget" | "none";

export type ReasoningProfile = {
  mode: ReasoningMode;
  /** Selectable levels, always starting with "off". */
  levels: ReasoningEffort[];
  default: ReasoningEffort;
};

export const EFFORT_LABEL: Record<ReasoningEffort, string> = {
  off: "Off",
  low: "Low",
  medium: "Medium",
  high: "High",
  max: "Max",
};

const ALL: ReasoningEffort[] = ["off", "low", "medium", "high", "max"];
const OPENAI_LEVELS: ReasoningEffort[] = ["off", "low", "medium", "high"];

function isAnthropicThinking(model: string) {
  return (
    /claude-3-7|claude-3\.7/.test(model) ||
    /claude-(opus|sonnet|haiku)-(4|5)/.test(model) ||
    /claude-(4|5)(-|\.|$)/.test(model)
  );
}

function isOpenAiReasoning(model: string) {
  return /^(o1|o3|o4)(-|$)/.test(model) || /^gpt-5/.test(model);
}

export function reasoningProfile(
  kind: ProviderKind | string | undefined,
  model: string,
  local = false,
): ReasoningProfile {
  const id = (model ?? "").trim().toLowerCase();

  // Local OpenAI-compatible servers (Ollama, llama.cpp) ignore reasoning_effort.
  if (local) return { mode: "none", levels: ["off"], default: "off" };

  if (kind === "anthropic" || /claude/.test(id)) {
    return isAnthropicThinking(id)
      ? { mode: "budget", levels: ALL, default: "medium" }
      : { mode: "none", levels: ["off"], default: "off" };
  }

  if (isOpenAiReasoning(id)) {
    return { mode: "effort", levels: OPENAI_LEVELS, default: "medium" };
  }
  if (/^grok-(4|3-mini)/.test(id)) {
    return { mode: "effort", levels: ["off", "low", "high"], default: "low" };
  }

  return { mode: "none", levels: ["off"], default: "off" };
}

/** Keep a stored effort valid when the user switches models. */
export function clampEffort(
  profile: ReasoningProfile,
  effort: ReasoningEffort,
): ReasoningEffort {
  return profile.levels.includes(effort) ? effort : profile.default;
}

/** One-line description for a model row in the picker. */
export function modelBlurb(model: string): string {
  const id = (model ?? "").toLowerCase();
  if (/opus/.test(id)) return "Deepest reasoning for the hardest problems";
  if (/sonnet/.test(id)) return "Balanced speed and intelligence for daily work";
  if (/haiku/.test(id)) return "Fastest for quick answers";
  if (/^gpt-5/.test(id)) return "Frontier reasoning and coding";
  if (/^(o1|o3|o4)/.test(id)) return "Deliberate step-by-step reasoning";
  if (/mini|flash|haiku/.test(id)) return "Most efficient for simpler tasks";
  if (/gpt-4\.1|gpt-4o/.test(id)) return "Reliable general-purpose work";
  if (/gemini.*pro/.test(id)) return "Long-context multimodal work";
  if (/grok/.test(id)) return "Real-time knowledge with reasoning";
  if (/deepseek/.test(id)) return "Open reasoning and coding specialist";
  if (/llama|qwen|gpt-oss|mistral|glm/.test(id)) return "Open weights, runs anywhere";
  return "General-purpose model";
}
