import type { Attachment } from "@/lib/ai/types";

const MAX_ATTACHMENTS = 6;
const MAX_TEXT_CHARS = 120_000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;

function stringValue(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export function parseAttachments(input: unknown): Attachment[] {
  if (!Array.isArray(input)) return [];
  const attachments: Attachment[] = [];
  let total = 0;
  for (const raw of input.slice(0, MAX_ATTACHMENTS)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const kind =
      item.kind === "image"
        ? "image"
        : item.kind === "audio"
          ? "audio"
          : item.kind === "text"
            ? "text"
            : null;
    if (!kind) continue;
    const name =
      stringValue(item.name, 200).trim() ||
      (kind === "image" ? "image.png" : kind === "audio" ? "audio.webm" : "file.txt");
    const mimeType =
      stringValue(item.mimeType, 100) ||
      (kind === "image" ? "image/png" : kind === "audio" ? "audio/webm" : "text/plain");
    const size = typeof item.size === "number" && Number.isFinite(item.size) ? item.size : 0;
    const dataUrl =
      kind === "text" ? undefined : stringValue(item.dataUrl, MAX_IMAGE_BYTES * 1.4);
    const text = kind === "text" ? stringValue(item.text, MAX_TEXT_CHARS) : undefined;
    const describedText =
      kind === "text" ? undefined : stringValue(item.describedText, MAX_TEXT_CHARS);
    if (
      (kind === "image" || kind === "audio") &&
      !dataUrl?.startsWith(`data:${kind}/`)
    ) {
      continue;
    }
    if (kind === "text" && !text?.trim()) continue;
    const bytes =
      kind === "text"
        ? (text?.length ?? 0) * 2
        : Math.ceil((dataUrl?.length ?? 0) * 0.75);
    if (bytes > MAX_IMAGE_BYTES) {
      throw new Error(`"${name}" is too large. Keep files under 2 MB.`);
    }
    total += bytes;
    if (total > MAX_TOTAL_BYTES) {
      throw new Error("Attachments are too large together. Keep them under 6 MB.");
    }
    attachments.push({
      id: stringValue(item.id, 80) || crypto.randomUUID(),
      name,
      mimeType,
      size: size || bytes,
      kind,
      ...(dataUrl ? { dataUrl } : {}),
      ...(text ? { text } : {}),
      ...(describedText ? { describedText } : {}),
    });
  }
  return attachments;
}
