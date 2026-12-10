import { resolveAuxiliary } from "@/lib/ai/auxiliary";
import { modelComplete } from "@/lib/ai/completion";
import type { ResolvedProvider } from "@/lib/ai/providers";
import type { Attachment, AuxiliaryModelRef } from "@/lib/ai/types";

const DESCRIBE_INSTRUCTIONS = [
  "You describe media for another AI assistant that cannot see or hear it.",
  "Report only what is actually present: objects, people, text, layout, charts, and meaningful details.",
  "Transcribe visible or spoken words verbatim when legible, and say when something is unclear.",
  "Write a dense, self-contained description. Do not answer a question or add speculation.",
].join(" ");

function imageUserContent(
  provider: ResolvedProvider,
  attachment: Attachment,
  dataUrl: string,
): unknown[] {
  const text = `Describe this image (file: ${attachment.name}). ${DESCRIBE_INSTRUCTIONS}`;
  if (provider.definition.kind === "anthropic") {
    const parsed = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
    if (!parsed) throw new Error("Image data could not be read.");
    return [
      { type: "text", text },
      {
        type: "image",
        source: {
          type: "base64",
          media_type: parsed[1],
          data: parsed[2],
        },
      },
    ];
  }
  return [
    { type: "text", text },
    { type: "image_url", image_url: { url: dataUrl } },
  ];
}

async function transcribeAudio(
  provider: ResolvedProvider,
  model: string,
  attachment: Attachment,
): Promise<string> {
  if (provider.definition.kind === "anthropic") {
    throw new Error("This provider has no audio transcription endpoint.");
  }
  const parsed = /^data:([^;]+);base64,(.+)$/.exec(attachment.dataUrl ?? "");
  if (!parsed) throw new Error("Audio data could not be read.");
  const bytes = Buffer.from(parsed[2], "base64");
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes], { type: parsed[1] || attachment.mimeType }),
    attachment.name || "audio",
  );
  form.append("model", model);
  const headers: Record<string, string> = {};
  if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  for (const [key, value] of Object.entries(provider.headers)) {
    if (!/^(content-type|accept)$/i.test(key)) headers[key] = value;
  }
  const response = await fetch(`${provider.baseUrl}/audio/transcriptions`, {
    method: "POST",
    headers,
    body: form,
    signal: AbortSignal.timeout(45_000),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Transcription failed (${response.status}): ${body.slice(0, 240)}`);
  }
  const data = (await response.json()) as { text?: string };
  return (data.text ?? "").trim();
}

function asTextAttachment(attachment: Attachment, text: string, label: string): Attachment {
  return {
    id: `${attachment.id}-${label}`,
    name: `${attachment.name} (${label})`,
    mimeType: "text/plain",
    size: text.length * 2,
    kind: "text",
    text: `[${label}: ${attachment.name}]\n${text}`.slice(0, 60_000),
  };
}

export type DescribedMedia = {
  attachmentId: string;
  text: string;
};

/**
 * Turn images/audio into text for the chat model. Descriptions are cached on
 * the attachment so later turns reuse them instead of re-sending raw media to
 * a text-only model (which providers reject with a 400).
 */
export async function prepareMediaForModel(input: {
  attachments: Attachment[] | undefined;
  ref: AuxiliaryModelRef;
}): Promise<{
  attachments: Attachment[] | undefined;
  notices: string[];
  described: DescribedMedia[];
}> {
  const attachments = input.attachments ?? [];
  const media = attachments.filter(
    (item) => item.kind === "image" || item.kind === "audio",
  );
  if (!media.length) {
    return { attachments: input.attachments, notices: [], described: [] };
  }

  const notices: string[] = [];
  const described: DescribedMedia[] = [];
  const prepared: Attachment[] = attachments
    .filter((item) => item.kind === "text")
    .map((item) => ({ ...item }));
  const kept: Attachment[] = [];
  const uncached: Attachment[] = [];

  for (const attachment of media) {
    const label = attachment.kind === "audio" ? "transcribed" : "described";
    const cached = attachment.describedText?.trim();
    if (cached) {
      prepared.push(asTextAttachment(attachment, cached, label));
    } else {
      uncached.push(attachment);
    }
  }

  if (uncached.length) {
    const selection = await resolveAuxiliary(input.ref).catch(() => null);
    if (!selection) {
      for (const attachment of uncached) {
        if (attachment.kind === "audio") {
          notices.push(
            "Audio needs a describe & transcribe model in Settings → Models. The audio was not read.",
          );
        } else {
          // Without a helper, leave images for a vision-capable chat model.
          kept.push(attachment);
        }
      }
    } else {
      for (const attachment of uncached) {
        const label = attachment.kind === "audio" ? "transcribed" : "described";
        try {
          let text = "";
          if (attachment.kind === "image" && attachment.dataUrl) {
            text = await modelComplete({
              provider: selection.provider,
              model: selection.model,
              system: DESCRIBE_INSTRUCTIONS,
              messages: [
                {
                  role: "user",
                  content: imageUserContent(
                    selection.provider,
                    attachment,
                    attachment.dataUrl,
                  ),
                },
              ],
              maxTokens: 1200,
            });
          } else if (attachment.kind === "audio") {
            text = await transcribeAudio(
              selection.provider,
              selection.model,
              attachment,
            );
          }
          if (!text.trim()) throw new Error("No description was returned.");
          described.push({ attachmentId: attachment.id, text });
          prepared.push(asTextAttachment(attachment, text, label));
        } catch (cause) {
          const detail = cause instanceof Error ? cause.message : "unknown error";
          notices.push(
            `Could not read "${attachment.name}" with ${selection.model}: ${detail}. Use a vision/audio-capable describe model in Settings → Models.`,
          );
          // Do not send raw media on: the chat model is likely text-only.
        }
      }
    }
  }

  return { attachments: [...kept, ...prepared], notices, described };
}

/**
 * Earlier turns do not need their media re-read every request. A cached
 * description is reused as text; otherwise the attachment becomes a short
 * placeholder so raw base64 images and audio stop riding along in history.
 */
function historyAttachments(attachments: Attachment[]): Attachment[] {
  return attachments.map((attachment) => {
    if (attachment.kind === "text") return attachment;
    const label = attachment.kind === "audio" ? "transcribed" : "described";
    const cached = attachment.describedText?.trim();
    if (cached) return asTextAttachment(attachment, cached, label);
    return {
      id: `${attachment.id}-elided`,
      name: attachment.name,
      mimeType: "text/plain",
      size: 0,
      kind: "text",
      text: `[Earlier ${attachment.kind} "${attachment.name}" omitted from history to save tokens. Ask the user to re-attach it if you need it again.]`,
    };
  });
}

/**
 * Prepare the latest user turn's media for the model. Older turns keep their
 * cached descriptions as text (or a placeholder) instead of replaying media.
 */
export async function prepareHistoryMedia<
  T extends { id: string; role: string; attachments?: Attachment[] },
>(input: {
  history: T[];
  ref: AuxiliaryModelRef;
  onDescribed?: (messageId: string, described: DescribedMedia[]) => Promise<void>;
}): Promise<{ history: T[]; notices: string[] }> {
  const notices: string[] = [];
  const history = [...input.history];
  const lastUserIndex = history.reduce(
    (latest, message, index) => (message.role === "user" ? index : latest),
    -1,
  );
  for (let index = 0; index < history.length; index++) {
    const message = history[index];
    if (message.role !== "user" || !message.attachments?.length) continue;
    if (index !== lastUserIndex) {
      history[index] = {
        ...message,
        attachments: historyAttachments(message.attachments),
      };
      continue;
    }
    const prepared = await prepareMediaForModel({
      attachments: message.attachments,
      ref: input.ref,
    });
    notices.push(...prepared.notices);
    if (prepared.attachments !== message.attachments) {
      history[index] = { ...message, attachments: prepared.attachments };
    }
    if (prepared.described.length && input.onDescribed) {
      await input.onDescribed(message.id, prepared.described);
    }
  }
  return { history, notices };
}
