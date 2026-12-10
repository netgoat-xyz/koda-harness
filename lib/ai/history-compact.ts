/**
 * Token thrift for the model path.
 *
 * The UI result of a tool call is kept verbatim for the user; the model only
 * needs a working summary — and past turns need even less than the current
 * one. These helpers shrink what the provider actually receives, so history
 * stops compounding: full pages, skill bodies, memory details, and code
 * output no longer replay on every round and every future turn.
 */

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clip(value: unknown, max: number): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const text = value.slice(0, max);
  return text.length < value.length ? `${text}…` : text;
}

function count(value: unknown): number | undefined {
  return Array.isArray(value) ? value.length : undefined;
}

function compactSources(result: Record<string, unknown>, contentMax: number) {
  const sources = Array.isArray(result.sources)
    ? result.sources.slice(0, 8).map((raw) => {
        const source = asRecord(raw);
        return {
          title: typeof source.title === "string" ? source.title : "",
          url: typeof source.url === "string" ? source.url : "",
          snippet: clip(source.snippet, 180),
        };
      })
    : undefined;
  // Page links are cheap and often the reason fetch_url was called.
  const links = Array.isArray(result.links)
    ? result.links
        .slice(0, 10)
        .map((raw) => {
          const link = asRecord(raw);
          return {
            title: clip(link.title, 120),
            url: typeof link.url === "string" ? link.url : "",
          };
        })
        .filter((link) => link.url)
    : [];
  // Multi-source results (web search) already carry the same text in their
  // snippets; only a single-source page read needs the body.
  const keepContent = (sources?.length ?? 0) <= 1;
  return {
    ...(sources?.length ? { sources } : {}),
    ...(keepContent && typeof result.content === "string" && result.content
      ? {
          content: clip(result.content, contentMax),
          ...(result.content.length > contentMax ? { truncated: true } : {}),
        }
      : {}),
    ...(links.length ? { links } : {}),
  };
}

function compactMemories(
  result: Record<string, unknown>,
  limit: number,
  history: boolean,
) {
  const memories = Array.isArray(result.memories)
    ? result.memories.slice(0, limit).map((raw) => {
        const memory = asRecord(raw);
        return {
          id: typeof memory.id === "string" ? memory.id : "",
          title: typeof memory.title === "string" ? memory.title : "",
          summary: clip(memory.summary, 240),
          // The current turn needs enough detail to reason; replays do not.
          ...(history ? {} : { details: clip(memory.details ?? memory.text, 1_200) }),
          kind: typeof memory.kind === "string" ? memory.kind : undefined,
          tags: Array.isArray(memory.tags) ? memory.tags.slice(0, 4) : undefined,
          confidence:
            typeof memory.confidence === "number" ? memory.confidence : undefined,
        };
      })
    : [];
  return {
    kind: "memories" as const,
    memories: memories.filter((memory) => memory.title || memory.summary),
    // `context` duplicates the memory list verbatim; the list is enough.
    ...(history
      ? {
          note: "Details omitted for token economy; call search_memories again if you need them.",
        }
      : {}),
  };
}

/**
 * Compact a tool result for the model. `history` marks results replayed from
 * past turns, which get tighter caps than the result the model just received.
 */
export function compactToolResult(
  name: string,
  result: unknown,
  options: { history?: boolean } = {},
): unknown {
  if (result === undefined || result === null) return result;
  const record = asRecord(result);
  const kind = typeof record.kind === "string" ? record.kind : "";
  const history = Boolean(options.history);

  // Skills: the model needed the instructions once. A replay note suffices.
  if (name === "use_skill") {
    if (history) {
      return {
        kind: "skill",
        id: record.id,
        name: record.name,
        note: "Skill instructions were loaded in an earlier turn and are omitted here. Call use_skill again with this id if you need to re-read them.",
      };
    }
    return result;
  }

  switch (kind) {
    case "sources":
      return compactSources(record, history ? 1_500 : 6_000);
    case "memories":
      return compactMemories(record, history ? 4 : 6, history);
    case "execution": {
      const out = {
        kind: "execution" as const,
        language: record.language,
        exitCode: record.exitCode,
        ...(record.timedOut ? { timedOut: true } : {}),
        durationMs: record.durationMs,
        stdout: clip(record.stdout, history ? 800 : 2_500),
        stderr: clip(record.stderr, history ? 400 : 1_200),
        ...(record.exitCode !== 0
          ? {
              instruction:
                "The code failed. Read stderr, fix it, and run again with a fresh run_code call.",
            }
          : {}),
      };
      return out;
    }
    case "mcp": {
      return {
        kind: "mcp" as const,
        server: record.server,
        ...(record.isError ? { isError: true } : {}),
        text: clip(record.text, history ? 1_500 : 4_000),
      };
    }
    case "memory-saved":
      return {
        kind: "memory-saved" as const,
        id: record.id,
        title: record.title,
        summary: clip(record.summary, 200),
      };
    case "artifact-saved":
      return {
        kind: "artifact-saved" as const,
        id: record.id,
        title: record.title,
        artifactKind: record.artifactKind,
        ...(record.bytes ? { bytes: record.bytes } : {}),
        instruction:
          "The artifact is saved in the user's Artifacts archive. Mention it briefly; do not repeat its content.",
      };
    case "swarm-member":
      return {
        kind: "swarm-member" as const,
        name: record.name,
        role: record.role,
        status: record.status,
        contribution: clip(record.contribution, history ? 400 : 1_500),
      };
    case "agent-message":
      return {
        kind: "agent-message" as const,
        to: record.to,
        ...(record.topic ? { topic: record.topic } : {}),
        ...(typeof record.reply === "string" && record.reply.trim()
          ? { reply: clip(record.reply, history ? 1_200 : 3_000) }
          : { delivered: true }),
        ...(record.replyError ? { replyError: clip(record.replyError, 200) } : {}),
      };
    case "chief-message":
      return {
        kind: "chief-message" as const,
        chiefName: record.chiefName,
        topic: record.topic,
        delivered: true,
      };
    case "chat-closed":
      return record;
    case "table":
      // The rows already travelled in the render_table arguments and are on
      // screen; echoing them back doubles the payload for no information.
      return {
        kind: "table" as const,
        ok: true,
        title: record.title,
        rows: count(record.rows),
        note: "The table is rendered to the user. Do not repeat its rows in prose.",
      };
    case "tasks":
      return {
        kind: "tasks" as const,
        ok: true,
        title: record.title,
        tasks: count(record.tasks),
        note: "The task list is rendered to the user. Do not repeat it in prose.",
      };
    case "diff":
      return {
        kind: "diff" as const,
        path: record.path,
        summary: record.summary,
        diff: clip(record.diff, history ? 1_200 : 6_000),
      };
    case "workflow":
      return {
        kind: "workflow" as const,
        id: record.id,
        name: record.name,
        agent: record.agent,
        cadence: record.cadence,
        nextRunAt: record.nextRunAt,
        ...(record.cancelled ? { cancelled: true } : {}),
        ...(record.enabled !== undefined ? { enabled: record.enabled } : {}),
      };
    case "workflow-list":
      return {
        kind: "workflow-list" as const,
        workflows: Array.isArray(record.workflows)
          ? record.workflows.slice(0, 8).map((raw) => {
              const workflow = asRecord(raw);
              return {
                id: workflow.id,
                name: workflow.name,
                agent: workflow.agent,
                cadence: workflow.cadence,
                nextRunAt: workflow.nextRunAt,
                enabled: workflow.enabled,
              };
            })
          : [],
      };
    case "stand-down":
      return { kind: "stand-down" as const, reason: record.reason };
    case "dui":
      // The renderer keeps the full document; the model only needs an ack.
      return { kind: "dui", ok: true, surfaceId: record.surfaceId };
    default: {
      // Unknown kinds: keep small primitives, drop bulky blobs.
      const compacted: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(record)) {
        if (typeof value === "string") {
          const kept = clip(value, history ? 400 : 2_000);
          if (kept !== undefined) compacted[key] = kept;
        } else if (
          typeof value === "number" ||
          typeof value === "boolean" ||
          value === null
        ) {
          compacted[key] = value;
        } else if (Array.isArray(value) && value.length <= 8) {
          compacted[key] = value;
        }
      }
      return Object.keys(compacted).length ? compacted : { ok: true };
    }
  }
}

/**
 * Tool-call arguments are replayed as part of the assistant message on every
 * later round. Bodies of code, diffs, and long messages shrink to descriptors.
 */
export function compactToolArgs(
  name: string,
  args: Record<string, unknown>,
  options: { history?: boolean } = {},
): Record<string, unknown> {
  if (name === "render_ui") return args; // handled by the engine's DUI compaction
  const history = Boolean(options.history);
  const out: Record<string, unknown> = { ...args };

  if (name === "run_code" && typeof out.code === "string") {
    out.code =
      history
        ? `(${out.code.split("\n").length} lines, omitted from replay)`
        : clip(out.code, 4_000);
    return out;
  }
  if (name === "render_table" && history && Array.isArray(out.rows)) {
    out.rows = `(${(out.rows as unknown[]).length} rows, already rendered)`;
    return out;
  }
  if (name === "push_artifact" && typeof out.content === "string") {
    out.content =
      history
        ? `(${out.content.length} chars, saved to Artifacts)`
        : clip(out.content, 2_000);
    return out;
  }
  if (name === "propose_file_change" && typeof out.diff === "string") {
    out.diff = history ? clip(out.diff, 800) : clip(out.diff, 6_000);
    return out;
  }
  for (const key of ["message", "instructions"]) {
    if (typeof out[key] === "string" && history) {
      out[key] = clip(out[key], 200);
    }
  }
  if (history && typeof out.code === "string") {
    out.code = clip(out.code, 200);
  }
  return out;
}
