import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseSkillFile } from "@/lib/skills/frontmatter";
import type { Skill } from "@/lib/skills/types";

const MAX_FILES = 160;
const MAX_CHARS = 80_000;
const CACHE_MS = 15_000;

type MachineCache = {
  at: number;
  skills: Skill[];
  roots: string[];
};

let cache: MachineCache | null = null;

function expandHome(value: string) {
  if (value === "~") return os.homedir();
  if (value.startsWith("~/")) return path.join(os.homedir(), value.slice(2));
  return value;
}

function skillRoots() {
  const configured = (process.env.KODA_SKILLS_DIR ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map(expandHome);
  const roots = [
    ...configured,
    path.join(os.homedir(), ".agents", "skills"),
    path.join(os.homedir(), ".claude", "skills"),
    path.join(os.homedir(), ".config", "opencode", "skills"),
    path.join(os.homedir(), ".agents", "skills"),
    path.join(process.cwd(), ".agents", "skills"),
    path.join(process.cwd(), ".claude", "skills"),
    path.join(process.cwd(), ".opencode", "skills"),
    path.join(process.cwd(), ".koda", "skills"),
  ];
  return [...new Set(roots.map((root) => path.resolve(root)))];
}

function friendlyPath(root: string) {
  const home = os.homedir();
  return root.startsWith(home) ? `~${root.slice(home.length)}` : root;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

async function readSkillFile(file: string): Promise<Skill | null> {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > MAX_CHARS) return null;
    const raw = await fs.readFile(file, "utf8");
    const parsed = parseSkillFile(raw);
    const folder = path.basename(path.dirname(file));
    const name = (parsed.name || folder || path.basename(file, ".md")).slice(0, 80);
    if (!name) return null;
    const instructions = parsed.body.slice(0, 60_000);
    if (!instructions.trim()) return null;
    return {
      id: "",
      name,
      description:
        parsed.description ||
        instructions.replace(/[#*_`>[\]]/g, "").trim().slice(0, 240) ||
        "A machine skill.",
      source: "machine",
      enabled: true,
      location: friendlyPath(file),
      updatedAt: stat.mtime.toISOString(),
      instructions,
    };
  } catch {
    return null;
  }
}

async function scanRoot(root: string): Promise<Skill[]> {
  const found: Skill[] = [];
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (found.length >= MAX_FILES) break;
    if (entry.isSymbolicLink()) continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      for (const filename of ["SKILL.md", "skill.md", "SKILLS.md"]) {
        const candidate = path.join(full, filename);
        const skill = await readSkillFile(candidate);
        if (skill) {
          found.push(skill);
          break;
        }
      }
      continue;
    }
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      const skill = await readSkillFile(full);
      if (skill) found.push(skill);
    }
  }
  return found;
}

/**
 * Reads skills installed on the host. Only fixed roots (plus KODA_SKILLS_DIR)
 * are scanned; symlinks and files above the size cap are ignored.
 */
export async function listMachineSkills(
  options: { fresh?: boolean } = {},
): Promise<{
  skills: Skill[];
  roots: string[];
}> {
  const now = Date.now();
  if (!options.fresh && cache && now - cache.at < CACHE_MS) {
    return { skills: cache.skills, roots: cache.roots };
  }
  const roots = skillRoots();
  const results = await Promise.all(roots.map((root) => scanRoot(root)));
  const seen = new Map<string, number>();
  const skills: Skill[] = [];
  for (const skill of results.flat()) {
    const base = `machine:${slugify(skill.name) || "skill"}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    skills.push({
      ...skill,
      id: count === 1 ? base : `${base}-${count}`,
    });
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: now, skills, roots: roots.map(friendlyPath) };
  return { skills, roots: cache.roots };
}
