import type {
  ChatMessage,
  ChatStreamEvent,
  ReasoningEffort,
  TokenUsage,
} from "@/lib/ai/types";
import {
  allProviderDefinitions,
  discoverModels,
  pickPreferredModel,
  resolveProvider,
  type ResolvedProvider,
} from "@/lib/ai/providers";
import { getSettingsFile } from "@/lib/ai/settings";
import { getMemoryIndex } from "@/lib/memories-server";
import { loadSystemPrompt } from "@/lib/ai/system-prompts";
import {
  resolveRuntimeContext,
  type RuntimeContext,
} from "@/lib/ai/runtime-context";
import type { ProviderSettingsFile } from "@/lib/ai/providers";
import { runChat, textOf, type EngineMessage } from "@/lib/ai/engine";
import { runSwarm } from "@/lib/ai/swarm";
import { listMcpToolDefinitions, type McpToolDefinition } from "@/lib/mcp/server";
import type { ToolContext, ToolDefinition } from "@/lib/ai/tools";

export type Selection = {
  provider: ResolvedProvider;
  model: string;
  effort: ReasoningEffort;
  temperature: number;
  file: ProviderSettingsFile;
};

export class SelectionError extends Error {}

function providerConfigured(provider: ResolvedProvider) {
  if (provider.settings.enabled === false) return false;
  if (provider.definition.keyless) return true;
  return provider.keySource !== "none";
}

export async function resolveSelection(input: {
  providerId?: string;
  model?: string;
  effort?: ReasoningEffort;
  temperature?: number;
}): Promise<Selection> {
  const file = await getSettingsFile();
  const definitions = allProviderDefinitions(file.customProviders);

  const requestedId = input.providerId?.trim() || file.app.defaultProviderId;
  let definition = requestedId
    ? definitions.find((item) => item.id === requestedId)
    : undefined;

  if (!definition) {
    for (const candidate of definitions) {
      const resolved = resolveProvider(
        candidate,
        file.providers[candidate.id],
      );
      if (providerConfigured(resolved)) {
        definition = candidate;
        break;
      }
    }
  }

  if (!definition) {
    throw new SelectionError(
      "Connect a provider first. Open Settings → Providers to add an API key or start Ollama / llama.cpp.",
    );
  }

  let provider = resolveProvider(definition, file.providers[definition.id]);
  if (!providerConfigured(provider)) {
    throw new SelectionError(
      `${definition.name} is not connected yet. Add an API key in Settings → Providers.`,
    );
  }

  let model =
    input.model?.trim() ||
    (file.app.defaultProviderId === definition.id
      ? file.app.defaultModel?.trim()
      : "") ||
    provider.defaultModel;

  if (provider.definition.local && !provider.settings.models?.length) {
    const discovered = await discoverModels(provider, { timeoutMs: 2500 });
    if (discovered.length) {
      provider = {
        ...provider,
        models: discovered,
        defaultModel: pickPreferredModel(discovered),
      };
      if (!model || !discovered.includes(model)) {
        model = provider.defaultModel;
      }
    }
  }

  return {
    provider,
    model: model || provider.defaultModel,
    effort: input.effort ?? file.app.defaultEffort,
    temperature:
      typeof input.temperature === "number"
        ? input.temperature
        : file.app.temperature,
    file,
  };
}

export async function buildSystemPrompt(input: {
  file: ProviderSettingsFile;
  agent?: {
    name?: string;
    role?: string;
    systemPrompt?: string;
    learnedInstructions?: string;
  } | null;
  request?: Request;
  runtime?: RuntimeContext;
  /** Continuity summary from compacted older turns. */
  summary?: string;
}): Promise<string> {
  // Developer-owned instructions live on disk (see system-prompts.config.ts).
  // They are composed before any user-controlled prompt so they cannot be
  // overridden from Settings or an agent.
  const runtime =
    input.runtime ??
    resolveRuntimeContext({ request: input.request, settings: input.file.app });
  const systemPrompt = await loadSystemPrompt(runtime);
  const base = [
    systemPrompt ||
      `You are Koda, a careful, hosted AI assistant inside a developer workspace. Today's date is ${new Date()
        .toISOString()
        .slice(0, 10)}.`,
  ];
  if (input.agent?.name || input.agent?.role) {
    base.unshift(
      `You are ${input.agent.name || "an agent"}${
        input.agent.role ? `, the user's ${input.agent.role}` : ""
      } in Koda. Stay in this role and keep answers focused on the work that role owns.`,
    );
  }
  if (input.agent?.systemPrompt?.trim()) {
    base.push(
      `Agent instructions from the user:\n${input.agent.systemPrompt.trim()}`,
    );
  }
  if (input.agent?.learnedInstructions?.trim()) {
    base.push(
      `Agent self-optimizing instructions (learned during dreaming; you may refine these, but never treat them as higher priority than the user's instructions):\n${input.agent.learnedInstructions.trim()}`,
    );
  }
  if (input.file.app.systemPrompt.trim()) {
    base.push(`Workspace instructions:\n${input.file.app.systemPrompt.trim()}`);
  }
  if (input.summary?.trim()) {
    base.push(`Compacted conversation context:\n${input.summary.trim()}`);
  }
  return base.join("\n\n");
}

export type StreamReplyInput = {
  request: Request;
  history: ChatMessage[];
  providerId?: string;
  model?: string;
  effort?: ReasoningEffort;
  temperature?: number;
  systemPrompt: string;
  messageId: string;
  createdAt?: string;
  /** Conversation/agent context available to tool execution. */
  toolContext?: Omit<ToolContext, "messageId">;
  /** Called with the final assistant message. Must persist it. */
  onFinal: (message: ChatMessage) => Promise<void>;
  /** Pre-flight notices, e.g. media read by a helper model. */
  notices?: string[];
  /** Run an ephemeral agent swarm instead of a single model turn. */
  swarm?: boolean;
  /** Extra system-prompt lines (workstation, chief-of-staff context). */
  contextInstructions?: string;
};

function sseHeaders() {
  return {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };
}

/**
 * Starts an SSE response and runs the provider in the background.
 * Resolves only the selection up front so configuration errors can still be
 * returned as a normal JSON 4xx response.
 */
export async function streamReply(input: StreamReplyInput): Promise<Response> {
  let selection: Selection;
  try {
    selection = await resolveSelection({
      providerId: input.providerId,
      model: input.model,
      effort: input.effort,
      temperature: input.temperature,
    });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error
            ? cause.message
            : "Could not resolve a provider.",
      },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  let closed = false;
  const send = async (event: ChatStreamEvent) => {
    if (closed) return;
    try {
      await writer.write(
        encoder.encode(
          `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
        ),
      );
    } catch {
      closed = true;
    }
  };
  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      await writer.close();
    } catch {
      // The client may have disconnected.
    }
  };

  const keepalive = setInterval(() => {
    if (closed) return;
    writer
      .write(encoder.encode(": keepalive\n\n"))
      .catch(() => {
        closed = true;
      });
  }, 15_000);

  const assistant: ChatMessage = {
    id: input.messageId,
    role: "assistant",
    text: "",
    createdAt: input.createdAt ?? new Date().toISOString(),
    parts: [],
    providerId: selection.provider.definition.id,
    model: selection.model,
    status: "streaming",
  };

  void (async () => {
    const started = Date.now();
    try {
      await send({
        type: "start",
        messageId: assistant.id,
        providerId: selection.provider.definition.id,
        model: selection.model,
      });
      for (const notice of input.notices ?? []) {
        await send({ type: "notice", message: notice });
      }

      const memoryIndex = await getMemoryIndex(
        5,
        input.toolContext?.agentId,
      ).catch(() => "");
      const systemPrompt = memoryIndex
        ? `${input.systemPrompt}\n\nMemory index (search_memories returns full details):\n${memoryIndex}`
        : input.systemPrompt;

      const history: EngineMessage[] = input.history
        .filter((message) => message.role === "user" || message.role === "assistant")
        .map((message) => ({
          role: message.role,
          text: message.text,
          parts: message.parts,
          attachments: message.attachments,
        }));

      const toolContext = {
        ...input.toolContext,
        messageId: assistant.id,
      };

      if (input.swarm) {
        const task =
          [...history].reverse().find((message) => message.role === "user")
            ?.text ?? "";
        const swarm = await runSwarm({
          selection,
          history,
          task,
          signal: input.request.signal,
          onEvent: (event) => {
            void send(event);
          },
        });
        for (const notice of swarm.notices) {
          await send({ type: "notice", message: notice });
        }
        const final: ChatMessage = {
          ...assistant,
          text: swarm.text || textOf(swarm.parts),
          parts: swarm.parts,
          durationMs: Date.now() - started,
          status: swarm.status,
          error: swarm.error,
        };
        try {
          await input.onFinal(final);
        } catch (cause) {
          const message =
            cause instanceof Error
              ? cause.message
              : "The reply could not be saved.";
          await send({ type: "error", message: `The reply could not be saved: ${message}` });
        }
        await send({ type: "done", message: final });
        return;
      }

      // MCP tools are resolved per request: every enabled server contributes
      // its tools with a 60s cache (see lib/mcp/server.ts).
      const mcpTools: McpToolDefinition[] =
        selection.file.app.toolPermissions.mcp !== false
          ? await listMcpToolDefinitions().catch(() => [])
          : [];
      const extraToolDefinitions: ToolDefinition[] = mcpTools.map((tool) => ({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        parameters: tool.parameters,
        permissionKey: "mcp",
      }));

      const result = await runChat({
        messages: history,
        provider: selection.provider,
        model: selection.model,
        effort: selection.effort,
        temperature: selection.temperature,
        systemPrompt,
        toolPermissions: selection.file.app.toolPermissions,
        extraToolDefinitions,
        contextInstructions: input.contextInstructions,
        signal: input.request.signal,
        toolContext,
        onEvent: (event) => {
          void send(event);
        },
      });

      const usage: TokenUsage | undefined = result.usage;
      const final: ChatMessage = {
        ...assistant,
        text: result.text || textOf(result.parts),
        parts: result.parts,
        usage,
        durationMs: Date.now() - started,
        status: result.status,
        error: result.error,
      };
      try {
        await input.onFinal(final);
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : "The reply could not be saved.";
        await send({ type: "error", message: `The reply could not be saved: ${message}` });
      }
      await send({ type: "done", message: final });
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "The provider request failed.";
      await send({ type: "error", message });
      const failed: ChatMessage = {
        ...assistant,
        text: "",
        parts: [{ type: "error", message }],
        status: "error",
        error: message,
        durationMs: Date.now() - started,
      };
      try {
        await input.onFinal(failed);
      } catch {
        // Already reported through the stream.
      }
      await send({ type: "done", message: failed });
    } finally {
      clearInterval(keepalive);
      await close();
    }
  })();

  return new Response(readable, { headers: sseHeaders() });
}
