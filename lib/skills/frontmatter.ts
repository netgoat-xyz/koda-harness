export type ParsedSkill = {
  name?: string;
  description?: string;
  body: string;
};

function stripQuotes(value: string) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function firstParagraph(markdown: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const paragraph: string[] = [];
  let started = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (started && paragraph.length) break;
      continue;
    }
    if (/^#{1,6}\s/.test(trimmed) || /^```/.test(trimmed)) {
      if (started && paragraph.length) break;
      continue;
    }
    started = true;
    paragraph.push(trimmed.replace(/^[-*+]\s+/, ""));
  }
  return paragraph.join(" ").replace(/\s+/g, " ").slice(0, 320);
}

/** Parses a SKILL.md file with optional YAML frontmatter. */
export function parseSkillFile(input: string): ParsedSkill {
  const content = input.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = content.split("\n");
  const frontmatter: Record<string, string> = {};
  let bodyStart = 0;

  if (lines[0]?.trim() === "---") {
    let end = -1;
    for (let index = 1; index < lines.length; index += 1) {
      if (lines[index].trim() === "---") {
        end = index;
        break;
      }
    }
    if (end > 0) {
      bodyStart = end + 1;
      for (let index = 1; index < end; index += 1) {
        const line = lines[index];
        const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
        if (!match) continue;
        const key = match[1].toLowerCase();
        let value = match[2].trim();
        if (value === ">" || value === "|") {
          const collected: string[] = [];
          while (index + 1 < end) {
            const next = lines[index + 1];
            if (next.trim() && !/^\s+/.test(next)) break;
            collected.push(next.trim());
            index += 1;
          }
          value = collected.join(" ").trim();
        }
        if (key === "name" || key === "description") {
          frontmatter[key] = stripQuotes(value);
        }
      }
    }
  }

  const body = lines.slice(bodyStart).join("\n").trim();
  const name = frontmatter.name?.trim().slice(0, 80) || undefined;
  const description =
    frontmatter.description?.trim().slice(0, 320) ||
    firstParagraph(body) ||
    undefined;

  return { name, description, body };
}

/** Used by app skill creation and the editor preview. */
export function skillDescriptionFrom(input: {
  description?: string;
  instructions: string;
}) {
  return (
    input.description?.trim().slice(0, 320) ||
    parseSkillFile(input.instructions).description ||
    "A custom workspace skill."
  );
}
