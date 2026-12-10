import type { ThoughtPart } from "@/components/aicss/ThinkingReasoning";
import { isDuiSurfacePart } from "@/lib/dui/history";
import type {
  MessagePart,
  ReasoningPart,
  ToolPart,
} from "@/lib/types";

/**
 * Shared message-part classification for the message views.
 *
 * One definition of which tools render in the visible answer vs. which are
 * tucked into the reasoning timeline, so the document-style view (normal
 * chats) and the bubble view (agents) always agree.
 */

/** Rich or interactive results stay in the answer; everything else is a step. */
const VISIBLE_TOOL_NAMES = new Set([
  "render_table",
  "render_task_list",
  "propose_file_change",
  "push_artifact",
]);

function isVisibleDuiPart(part: MessagePart) {
  return part.type === "tool" && part.name === "render_ui" && isDuiSurfacePart(part);
}

/** True for a render_ui tool part that produced a visible surface. */
export function isDuiSurfaceTool(part: MessagePart): part is ToolPart {
  return isVisibleDuiPart(part);
}

export function isVisibleTool(part: MessagePart) {
  return (
    part.type === "tool" &&
    (isVisibleDuiPart(part) ||
      (part.name !== "render_ui" && VISIBLE_TOOL_NAMES.has(part.name)))
  );
}

/** Tools that stay on the thought timeline unless they need attention. */
export function isThoughtTool(part: MessagePart) {
  return (
    part.type === "tool" &&
    !isVisibleTool(part) &&
    part.state !== "error" &&
    part.state !== "pending-approval" &&
    part.state !== "approved" &&
    part.state !== "rejected"
  );
}

export type SplitMessage = {
  /** Reasoning blocks, in order. */
  reasoning: ReasoningPart[];
  /** Ordered thought stream: reasoning text interleaved with quiet tools. */
  thought: ThoughtPart[];
  /** Everything the visible answer renders. */
  content: MessagePart[];
  /** Total reasoning duration across blocks. */
  reasoningMs: number;
  /** True while a message streams and no visible text has landed yet. */
  thoughtStreaming: boolean;
};

export function splitMessage(
  parts: MessagePart[],
  options: { streaming?: boolean } = {},
): SplitMessage {
  const reasoning = parts.filter(
    (part): part is ReasoningPart => part.type === "reasoning",
  );
  const thought: ThoughtPart[] = [];
  for (const part of parts) {
    if (part.type === "reasoning") {
      if (part.text.trim()) thought.push({ type: "text", text: part.text });
      continue;
    }
    if (part.type === "tool" && isThoughtTool(part)) {
      thought.push({
        type: "tool",
        part: {
          id: part.id,
          toolName: part.name,
          state:
            part.state === "running"
              ? "running"
              : part.state === "error"
                ? "output-error"
                : "output-available",
          input: part.args,
          result: part.result,
          error: part.error,
        },
      });
    }
  }
  const content = parts.filter(
    (part) => part.type !== "reasoning" && !isThoughtTool(part),
  );
  return {
    reasoning,
    thought,
    content,
    reasoningMs: reasoning.reduce(
      (total, part) => total + (part.durationMs ?? 0),
      0,
    ),
    thoughtStreaming:
      Boolean(options.streaming) &&
      !content.some((part) => part.type === "text" && part.text.trim()),
  };
}

/** Index of the last text part, for the streaming caret. */
export function lastTextIndex(parts: MessagePart[]) {
  return parts.reduce(
    (last, part, index) => (part.type === "text" ? index : last),
    -1,
  );
}

/** Tools that send this agent's words to another agent. */
const OUTREACH_TOOL_NAMES = new Set([
  "message_agent",
  "consult_chief_of_staff",
  "swarm_member",
]);

/** Outreach sends that left (or are leaving) this agent — bubbles render these. */
export function outreachParts(message: { parts?: MessagePart[] }): ToolPart[] {
  return (message.parts ?? []).filter(
    (part): part is ToolPart =>
      part.type === "tool" &&
      OUTREACH_TOOL_NAMES.has(part.name) &&
      part.state !== "error" &&
      part.state !== "pending-approval" &&
      part.state !== "rejected",
  );
}

/** Recipients this turn actually messaged (failed/blocked sends excluded). */
export function outreachTargets(message: {
  parts?: MessagePart[];
}): string[] {
  const names: string[] = [];
  for (const part of outreachParts(message)) {
    const name = outreachName(part);
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** Display name of an outreach recipient. */
export function outreachName(part: ToolPart): string {
  const args = (part.args ?? {}) as Record<string, unknown>;
  const result = (part.result ?? {}) as Record<string, unknown>;
  return part.name === "consult_chief_of_staff"
    ? "Chief of Staff"
    : String(args.to ?? args.name ?? result.to ?? result.name ?? "").trim();
}

/**
 * Notes injected by other agents (direct messages and Chief handoffs) carry a
 * bracketed sender header.
 */
export function parseRelay(text: string) {
  // Scheduled and lifetime turns arrive as notes too, so they read as
  // automation rather than as something the user just typed.
  const automation =
    /^\[(Workflow|Lifetime) · ([^\]]+)\][ \t]*\n?([\s\S]*)$/.exec(text);
  if (automation) {
    return {
      sender: automation[1],
      topic: automation[2],
      body: automation[3].trim(),
    };
  }
  const match =
    /^\[(?:From|Handoff from) ([^\]]+?)(?:\s*·\s*([^\]]+))?\][ \t]*\n?([\s\S]*)$/.exec(
      text,
    );
  if (!match) return null;
  const [, sender, topic, body] = match;
  return { sender, topic, body: body.trim() };
}
