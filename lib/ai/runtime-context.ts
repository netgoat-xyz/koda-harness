import type { AppSettings } from "@/lib/ai/types";

/**
 * Resolves the placeholders used by `system_prompts/03-context.md`.
 *
 * Precedence is: explicit workspace settings → request hints (headers) →
 * nothing. Missing values are never guessed: they render as "not provided"
 * and times fall back to UTC, which the prompt explicitly tells the model not
 * to treat as the user's timezone.
 */

export type RuntimeContext = {
  date: string;
  isoDate: string;
  year: string;
  time: string;
  timezone: string;
  locale: string;
  language: string;
  location: string;
};

const NOT_PROVIDED = "not provided";

function headerValue(headers: Headers | undefined, name: string) {
  return headers?.get(name)?.trim() || "";
}

function firstLanguageTag(value: string) {
  return value
    .split(",")[0]
    ?.trim()
    .replace(/;.*$/, "")
    .trim() || "";
}

function validTimeZone(value: string) {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function languageName(locale: string) {
  const tag = locale.split("-")[0]?.toLowerCase();
  if (!tag) return "";
  try {
    return (
      new Intl.DisplayNames([tag], { type: "language" }).of(tag) ?? tag
    );
  } catch {
    return tag;
  }
}

function regionName(code: string) {
  try {
    return (
      new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ??
      code.toUpperCase()
    );
  } catch {
    return code.toUpperCase();
  }
}

function clockParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.get("year")}-${values.get("month")}-${values.get("day")}`,
    time: `${values.get("hour")}:${values.get("minute")}`,
    year: values.get("year") ?? "",
  };
}

export function resolveRuntimeContext(input: {
  request?: Request;
  settings?: Pick<AppSettings, "runtime"> | null;
  now?: Date;
}): RuntimeContext {
  const now = input.now ?? new Date();
  const headers = input.request?.headers;
  const configured = input.settings?.runtime;

  const requestedZone =
    configured?.timezone?.trim() ||
    headerValue(headers, "x-timezone") ||
    headerValue(headers, "x-vercel-ip-timezone");
  const timezone = validTimeZone(requestedZone) ? requestedZone : "";

  const locale =
    configured?.locale?.trim() ||
    firstLanguageTag(headerValue(headers, "accept-language"));

  const city = headerValue(headers, "x-vercel-ip-city");
  const country =
    headerValue(headers, "x-vercel-ip-country") ||
    headerValue(headers, "cf-ipcountry");
  const inferredLocation = city
    ? `${decodeURIComponent(city)}, ${regionName(country)}`
    : country
      ? regionName(country)
      : "";
  const location = configured?.location?.trim() || inferredLocation;

  const zone = timezone || "UTC";
  const clock = clockParts(now, zone);

  return {
    date: clock.date,
    isoDate: now.toISOString(),
    year: clock.year,
    time: `${clock.time} ${zone}`,
    timezone: timezone || `UTC (no user timezone provided)`,
    locale: locale || NOT_PROVIDED,
    language: languageName(locale) || NOT_PROVIDED,
    location: location || NOT_PROVIDED,
  };
}
