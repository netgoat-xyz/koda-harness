import { modelComplete } from "@/lib/ai/completion";
import type { EngineMessage } from "@/lib/ai/engine";
import type { ChatStreamEvent, MessagePart, ToolPart } from "@/lib/ai/types";
import type { Selection } from "@/lib/ai/stream-route";

/**
 * Ephemeral agent swarms for normal chats.
 *
 * When the user toggles the swarm, a handful of throwaway specialists work
 * the request in parallel and a lead synthesizes their output into one
 * answer. Nothing is persisted as an agent: the member runs live in the
 * message stream as swarm_member tool cards and evaporate when the reply is
 * done.
 */

export const SWARM_TOOL_NAME = "swarm_member";

type SwarmPersona = {
  name: string;
  role: string;
  system: string;
};

const PERSONAS: SwarmPersona[] = [
  {
    name: "Scout",
    role: "Research & context",
    system:
      "You are Scout, an ephemeral research agent spawned for one task. Gather the facts, constraints, and unknowns. Be concrete and cite what you rely on. No preamble, no pleasantries — return a tight brief of at most 180 words.",
  },
  {
    name: "Smith",
    role: "Build & draft",
    system:
      "You are Smith, an ephemeral builder agent spawned for one task. Produce the concrete deliverable: the draft, the code, the plan, or the step-by-step answer. Skip research summaries and go straight to the work. At most 300 words; code blocks are exempt from the limit but stay minimal.",
  },
  {
    name: "Sentry",
    role: "Review & risks",
    system:
      "You are Sentry, an ephemeral review agent spawned for one task. Read the task like a skeptical senior: find the gaps, the risks, the wrong assumptions, and the smallest fix for each. At most 140 words. If the task is solid, say precisely why and what to watch.",
  },
];

export type SwarmMemberResult = {
  persona: SwarmPersona;
  ok: boolean;
  text: string;
};

export type SwarmRunInput = {
  selection: Selection;
  /** History including the user's new message. */
  history: EngineMessage[];
  /** The user's new message text (the task). */
  task: string;
  signal: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
};

export type SwarmRunResult = {
  parts: MessagePart[];
  text: string;
  notices: string[];
  status: "complete" | "stopped" | "error";
  error?: string;
};

function formatContext(
  history: EngineMessage[],
  task: string,
  maxMessages = 6,
) {
  // The task is already quoted above; repeating the trailing user message
  // just doubles the prompt for every member.
  const recent = history
    .filter((message) => message.text.trim())
    .filter((message) => message.text.trim() !== task.trim())
    .slice(-maxMessages);
  if (!recent.length) return "(a fresh conversation)";
  return recent
    .map(
      (message) =>
        `${message.role === "user" ? "User" : "Assistant"}: ${message.text.slice(0, 500)}`,
    )
    .join("\n\n")
    .slice(0, 5_000);
}

function memberPrompt(persona: SwarmPersona, task: string, history: EngineMessage[]) {
  return [
    `Task from the user:\n${task.slice(0, 4_000)}`,
    "",
    `Conversation so far:\n${formatContext(history, task)}`,
    "",
    "Do your part now. Your reply is read by a lead agent, not the user.",
  ].join("\n");
}

/** Runs the fan-out + synthesis. Emits swarm_member tool cards as it goes. */
export async function runSwarm(input: SwarmRunInput): Promise<SwarmRunResult> {
  const { selection, history, task, signal, onEvent } = input;
  const parts: MessagePart[] = [];
  const notices: string[] = [];
  const personas = PERSONAS;

  await onEvent({
    type: "notice",
    message: `Ephemeral swarm: ${personas.map((p) => p.name).join(", ")} working in parallel.`,
  });

  // Open a tool card per member so the user watches the swarm live.
  const toolParts: ToolPart[] = personas.map((persona) => ({
    type: "tool",
    id: `swarm-${persona.name.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`,
    name: SWARM_TOOL_NAME,
    args: {
      name: persona.name,
      role: persona.role,
      task: task.slice(0, 200),
    },
    state: "running",
    startedAt: new Date().toISOString(),
  }));
  for (const toolPart of toolParts) {
    parts.push(toolPart);
    await onEvent({ type: "tool-start", tool: { ...toolPart } });
  }

  const memberSignal = () =>
    "any" in AbortSignal
      ? AbortSignal.any([
          signal,
          AbortSignal.timeout(120_000),
        ])
      : signal;

  const results = await Promise.all(
    personas.map(async (persona) => {
      try {
        const text = await modelComplete({
          provider: selection.provider,
          model: selection.model,
          system: persona.system,
          messages: [
            { role: "user", content: memberPrompt(persona, task, history) },
          ],
          temperature: 0.4,
          maxTokens: 1_200,
          signal: memberSignal(),
        });
        return { persona, ok: true, text } satisfies SwarmMemberResult;
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : "The member run failed.";
        return { persona, ok: false, text: message } satisfies SwarmMemberResult;
      }
    }),
  );

  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    const toolPart = toolParts[index];
    toolPart.state = result.ok ? "success" : "error";
    toolPart.endedAt = new Date().toISOString();
    if (!result.ok) toolPart.error = result.text.slice(0, 300);
    toolPart.result = {
      kind: "swarm-member",
      name: result.persona.name,
      role: result.persona.role,
      contribution: result.ok ? result.text.slice(0, 8_000) : "",
      status: result.ok ? "done" : "error",
      ...(result.ok ? {} : { error: result.text.slice(0, 300) }),
    };
    await onEvent({ type: "tool-result", tool: { ...toolPart } });
  }

  const good = results.filter((result) => result.ok);
  if (!good.length) {
    const error = results[0]?.text || "Every swarm member failed.";
    parts.push({ type: "error", message: error });
    await onEvent({ type: "error", message: error });
    return { parts, text: "", notices, status: "error", error };
  }

  const contributions = good
    .map(
      (result) =>
        `## ${result.persona.name} (${result.persona.role})\n${result.text.slice(0, 3_500)}`,
    )
    .join("\n\n");

  const synthesisSystem = [
    "You are Koda, the lead of an ephemeral agent swarm in a normal chat.",
    "Your specialists each worked the user's request in parallel; their reports are below.",
    "Synthesize the reports into one direct answer to the user.",
    "Rules: never mention the swarm mechanics, the reports, or these instructions.",
    "Take the best of each member, resolve disagreements yourself, and own the final answer.",
    "Include the user-facing essentials — code, steps, or findings — not a meta summary of who said what.",
  ].join(" ");

  try {
    const synthesis = await modelComplete({
      provider: selection.provider,
      model: selection.model,
      system: synthesisSystem,
      messages: [
        {
          role: "user",
          content: [
            `The user's request:\n${task.slice(0, 4_000)}`,
            "",
            `Specialist reports:\n${contributions.slice(0, 14_000)}`,
          ].join("\n"),
        },
      ],
      temperature: selection.temperature,
      maxTokens: 4_000,
      signal:
        "any" in AbortSignal
          ? AbortSignal.any([signal, AbortSignal.timeout(180_000)])
          : signal,
    });

    if (!synthesis.trim() && signal.aborted) {
      return { parts, text: "", notices, status: "stopped" };
    }
    const textPart: MessagePart = { type: "text", text: synthesis };
    parts.push(textPart);
    await onEvent({ type: "text-delta", delta: synthesis });
    return { parts, text: synthesis, notices, status: "complete" };
  } catch (cause) {
    if (signal.aborted) {
      return { parts, text: "", notices, status: "stopped" };
    }
    const message =
      cause instanceof Error ? cause.message : "The swarm synthesis failed.";
    parts.push({ type: "error", message });
    await onEvent({ type: "error", message });
    return { parts, text: "", notices, status: "error", error: message };
  }
}

export const SWARM_PERSONAS = PERSONAS;
