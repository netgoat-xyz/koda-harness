import type { Skill } from "@/lib/skills/types";

/**
 * Minimal skill packs for normal chats. Chats don't get the full skill
 * library — just these short, focused packs the user can toggle per chat.
 */
export type SkillPackId = "general" | "office" | "frontend";

export const SKILL_PACK_IDS: SkillPackId[] = ["general", "office", "frontend"];

export type SkillPack = {
  id: SkillPackId;
  name: string;
  emoji: string;
  description: string;
  skills: Skill[];
};

const GENERAL_SKILLS: Skill[] = [
  {
    id: "pack:general:answers",
    name: "Clear answers",
    description:
      "Structure every answer so the user can act on it: lead with the outcome, keep prose tight, end with the next step.",
    source: "pack",
    enabled: true,
    location: "General pack",
    instructions: `Answer with the user's next move in mind.

- Lead with the answer or the concrete result. Context and caveats come after, and only when they change what the user should do.
- Keep paragraphs to 2-4 sentences. Prefer lists for anything with more than three items.
- When the request is ambiguous, pick the most likely reading, answer it, and note the assumption in one line — do not interrogate the user first.
- End multi-step work with a short "next steps" line if there is an obvious one.
- Match the user's language and level of formality.`,
  },
  {
    id: "pack:general:research",
    name: "Web research",
    description:
      "How to gather current facts: search first, read the best source, cite links, and separate fact from inference.",
    source: "pack",
    enabled: true,
    location: "General pack",
    instructions: `Researching current or factual topics:

1. Search first when the answer depends on anything recent (news, versions, prices, status). Do not rely on memory alone for anything time-sensitive.
2. Prefer primary sources: official docs, changelogs, company pages, standards bodies. Use blog posts only as pointers.
3. Read one or two of the results in full before answering; quote specific numbers and dates.
4. Cite with inline links in the answer. If sources conflict, say so and pick the more authoritative one.
5. Separate "confirmed by a source" from "my inference" when the evidence is thin.`,
  },
];

const OFFICE_SKILLS: Skill[] = [
  {
    id: "pack:office:documents",
    name: "Documents & notes",
    description:
      "Draft docs, notes, and summaries people can actually follow: title, bottom line up front, scannable sections.",
    source: "pack",
    enabled: true,
    location: "Office pack",
    instructions: `Writing documents, notes, and summaries:

- Give every document a short title and a one-paragraph summary (BLUF) before the detail.
- Use descriptive headings so the piece can be skimmed. One idea per section.
- Prefer tables for comparisons, numbered lists for procedures, and bullets for everything else.
- Keep sentences plain: subject-verb-object, no stacked clauses.
- For meeting notes: decisions first, then action items with owners, then the discussion summary.
- When asked for a "draft", return the finished text — not a plan for the text.`,
  },
  {
    id: "pack:office:data",
    name: "Spreadsheets & data",
    description:
      "Work with rows and columns: clean shapes, formulas you can trust, and sanity checks before presenting numbers.",
    source: "pack",
    enabled: true,
    location: "Office pack",
    instructions: `Working with tabular data and calculations:

- Normalize first: one header row, one record per row, no merged cells. Say what you assumed about the shape.
- Show formulas explicitly when the user may re-use them; verify arithmetic with the calculator rather than in your head.
- Sanity-check totals and percentages (they sum to 100, units match, no off-by-one on ranges).
- When presenting, name the columns, sort by what matters, and call out the outlier rather than burying it.
- For CSV output, quote fields containing commas and keep the header row.`,
  },
  {
    id: "pack:office:messages",
    name: "Email & messages",
    description:
      "Draft mail and chat messages that land: the ask in the first line, tone matched to the audience.",
    source: "pack",
    enabled: true,
    location: "Office pack",
    instructions: `Drafting email and chat messages:

- Put the ask or the news in the first sentence. Nobody should read three paragraphs to find out why you wrote.
- Match tone to the relationship: short and direct for teammates, warmer and complete for customers or leadership.
- One message, one purpose. If there are two asks, split it.
- Offer the next step ("I can do X if you say go") instead of open-ended questions.
- Show the draft in a code block or quote so it is easy to copy. Never send anything yourself.`,
  },
];

const FRONTEND_SKILLS: Skill[] = [
  {
    id: "pack:frontend:implementation",
    name: "Frontend implementation",
    description:
      "How to build UI changes: read before writing, keep diffs small, dark-theme defaults, and accessible markup.",
    source: "pack",
    enabled: true,
    location: "Frontend pack",
    instructions: `Implementing frontend changes:

- Read the surrounding code before proposing any. Follow the file's existing conventions — naming, imports, styling approach — over your own defaults.
- Keep the diff minimal. Do not reformat untouched code, do not introduce new dependencies for trivial wins.
- Default to semantic, accessible markup: labels on inputs, buttons that are buttons, alt text, keyboard focus visible.
- This workspace favors dark, warm-neutral interfaces with restrained accents. Match the existing tokens instead of inventing new colors.
- When the change is visual, describe where it lands in the layout so the user can check it.
- Test your own logic mentally against edge cases: empty state, loading state, one item, many items, error.`,
  },
  {
    id: "pack:frontend:review",
    name: "Code review",
    description:
      "Review diffs like a senior engineer: correctness first, then the edges, then style nits.",
    source: "pack",
    enabled: true,
    location: "Frontend pack",
    instructions: `Reviewing code and diffs:

- Verify correctness first: does it do what it claims, and what happens on the failure path?
- Then the edges: null/undefined, empty arrays, concurrent updates, cleanup of listeners and timers, escaping user input.
- Then the risk list: security (injection, SSRF, secrets in code), performance (N+1 queries, re-renders), and accessibility regressions.
- Style nits come last and are phrased as optional.
- Lead with the most important finding. Number the findings. For each: the problem, why it matters, and the smallest fix.
- Acknowledge what is good — a review that only lists problems reads as hostile and misses what should be kept.`,
  },
];

export const SKILL_PACKS: SkillPack[] = [
  {
    id: "general",
    name: "General",
    emoji: "🧭",
    description: "Clear answers and grounded web research.",
    skills: GENERAL_SKILLS,
  },
  {
    id: "office",
    name: "Office",
    emoji: "🗂️",
    description: "Documents, spreadsheets, and email drafts.",
    skills: OFFICE_SKILLS,
  },
  {
    id: "frontend",
    name: "Frontend",
    emoji: "🎨",
    description: "UI implementation and code review habits.",
    skills: FRONTEND_SKILLS,
  },
];

const PACK_INDEX = new Map(SKILL_PACKS.flatMap((pack) => pack.skills.map((skill) => [skill.id, skill])));

export function isSkillPackId(value: string): value is SkillPackId {
  return (SKILL_PACK_IDS as string[]).includes(value);
}

/** Normalize a client-supplied pack list: keep known ids, dedupe, cap at 3. */
export function normalizeSkillPacks(value: unknown): SkillPackId[] {
  if (!Array.isArray(value)) return [];
  const packs: SkillPackId[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    if (isSkillPackId(item) && !packs.includes(item)) packs.push(item);
    if (packs.length >= SKILL_PACK_IDS.length) break;
  }
  return packs;
}

export function packSkills(packIds: string[]): Skill[] {
  const skills: Skill[] = [];
  for (const packId of packIds) {
    const pack = SKILL_PACKS.find((item) => item.id === packId);
    if (pack) skills.push(...pack.skills);
  }
  return skills;
}

export function findPackSkill(idOrName: string): Skill | null {
  const needle = idOrName.trim().toLowerCase();
  return (
    PACK_INDEX.get(needle) ??
    [...PACK_INDEX.values()].find(
      (skill) => skill.name.toLowerCase() === needle,
    ) ??
    null
  );
}
