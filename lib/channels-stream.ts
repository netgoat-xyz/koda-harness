import type { AgentDoc, ChannelDoc, ChannelMessageDoc } from "@/lib/data";
import type {
  AgentProfile,
  ChannelMessage,
  ChannelStreamEvent,
} from "@/lib/types";
import { CHIEF_OF_STAFF_TAG } from "@/lib/types";
import { agentProfile } from "@/lib/data";
import { getMemoryIndex } from "@/lib/memories-server";
import { getSettingsFile } from "@/lib/ai/settings";
import {
  buildSystemPrompt,
  resolveSelection,
} from "@/lib/ai/stream-route";
import { runChat, textOf, type EngineMessage } from "@/lib/ai/engine";
import { listMcpToolDefinitions } from "@/lib/mcp/server";
import type { ToolDefinition } from "@/lib/ai/tools";
import { resolveUiScope } from "@/lib/dui/scopes";
import {
  appendChannelAssistantMessage,
  channelContextInstructions,
  channelHistoryFor,
} from "@/lib/channels-server";

function sseHeaders() {
  return {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };
}

/**
 * Streams a shared channel turn. Every responding agent runs concurrently;
 * each event is tagged with its agent id so the client can keep the replies
 * in separate, independently streaming bubbles.
 */
export async function streamChannelReply(input: {
  request: Request;
  channel: ChannelDoc;
  agents: AgentDoc[];
  recipients: AgentDoc[];
}): Promise<Response> {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  let closed = false;
  const send = async (event: ChannelStreamEvent) => {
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
  const keepalive = setInterval(() => {
    if (closed) return;
    writer.write(encoder.encode(": keepalive\n\n")).catch(() => {
      closed = true;
    });
  }, 15_000);

  const runAgent = async (agent: AgentDoc) => {
    const agentId = agent._id.toString();
    const profile: AgentProfile = agentProfile(agent);
    const messageId = crypto.randomUUID();
    const started = Date.now();
    let selection;
    try {
      selection = await resolveSelection({
        providerId: agent.providerId,
        model: agent.model,
        effort: agent.effort,
        temperature: agent.temperature,
      });
    } catch (cause) {
      await send({
        type: "error",
        agentId,
        message:
          cause instanceof Error
            ? cause.message
            : `${agent.name} could not resolve a provider.`,
      });
      return;
    }

    const settings = await getSettingsFile();
    const memoryIndex = await getMemoryIndex(5, agentId).catch(() => "");
    const systemPrompt = (
      await buildSystemPrompt({
        file: settings,
        request: input.request,
        agent: {
          name: agent.name,
          role: agent.role,
          systemPrompt: agent.systemPrompt,
          learnedInstructions: agent.learnedInstructions,
        },
      })
    ) + (memoryIndex ? `\n\nMemory index:\n${memoryIndex}` : "");

    const history: EngineMessage[] = channelHistoryFor(
      agentId,
      input.channel.messages ?? [],
    );
    const contextInstructions = [
      agent.container?.enabled
        ? `You have a personal workstation: a persistent Linux container (${agent.container.image}) reachable through run_code. Keep work-in-progress there between messages.`
        : "",
      agent.tags?.includes(CHIEF_OF_STAFF_TAG)
        ? "You are the workspace's Chief of Staff: the coordination point for the team. Keep the channel moving and delegate when another role owns the next step."
        : "",
      channelContextInstructions({
        channel: input.channel,
        agent,
        agents: input.agents,
        addressedDirectly:
          input.recipients.length === 1 && input.agents.length > 1,
      }),
    ]
      .filter(Boolean)
      .join("\n\n");

    const mcpTools =
      settings.app.toolPermissions.mcp !== false
        ? await listMcpToolDefinitions().catch(() => [])
        : [];
    const extraToolDefinitions: ToolDefinition[] = mcpTools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      parameters: tool.parameters,
      permissionKey: "mcp",
    }));

    await send({ type: "agent-start", agentId, messageId, agent: profile });

    try {
      const result = await runChat({
        messages: history,
        provider: selection.provider,
        model: selection.model,
        effort: selection.effort,
        temperature: selection.temperature,
        systemPrompt,
        toolPermissions: settings.app.toolPermissions,
        extraToolDefinitions,
        contextInstructions,
        signal: input.request.signal,
        toolContext: {
          agentId,
          agentName: agent.name,
          agentTags: agent.tags ?? [],
          scope: resolveUiScope(`${agent.role} ${agent.systemPrompt ?? ""}`),
          ...(agent.container?.enabled
            ? { containerImage: agent.container.image }
            : {}),
        },
        onEvent: (event) => {
          void send({ type: "agent-event", agentId, event });
        },
      });

      const message: ChannelMessage = {
        id: messageId,
        role: "assistant",
        text: result.text || textOf(result.parts),
        createdAt: new Date().toISOString(),
        parts: result.parts,
        usage: result.usage,
        durationMs: Date.now() - started,
        status: result.status,
        ...(result.error ? { error: result.error } : {}),
        providerId: selection.provider.definition.id,
        model: selection.model,
        agentId,
        agentName: agent.name,
      };
      await appendChannelAssistantMessage(
        input.channel._id.toString(),
        toStored(message),
      );
      await send({ type: "done", agentId, message });
    } catch (cause) {
      const text =
        cause instanceof Error ? cause.message : "The agent could not reply.";
      const message: ChannelMessage = {
        id: messageId,
        role: "assistant",
        text: "",
        createdAt: new Date().toISOString(),
        parts: [{ type: "error", message: text }],
        status: "error",
        error: text,
        agentId,
        agentName: agent.name,
      };
      await appendChannelAssistantMessage(
        input.channel._id.toString(),
        toStored(message),
      );
      await send({ type: "error", agentId, message: text });
      await send({ type: "done", agentId, message });
    }
  };

  void (async () => {
    try {
      await Promise.allSettled(input.recipients.map((agent) => runAgent(agent)));
    } finally {
      clearInterval(keepalive);
      await send({ type: "channel-done" });
      if (!closed) {
        closed = true;
        await writer.close().catch(() => undefined);
      }
    }
  })();

  return new Response(readable, { headers: sseHeaders() });
}

function toStored(message: ChannelMessage): ChannelMessageDoc {
  return {
    ...message,
    createdAt: new Date(message.createdAt),
  };
}
