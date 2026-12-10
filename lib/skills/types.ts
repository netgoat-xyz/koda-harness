export type SkillSource = "builtin" | "machine" | "app" | "agent" | "pack";

/** Who wrote a stored skill. */
export type SkillAuthor = "user" | "agent";

/**
 * Where a skill lives:
 * - global: workspace-wide app skill (Settings → Skills)
 * - agent:  owned by one agent (dreamed by it, or written for it)
 */
export type SkillScope = "global" | "agent";

/**
 * What kind of reusable procedure this is:
 * - skill:   a general workflow or guide
 * - routine: a recurring, repeatable check or small procedure an agent runs
 *            on a cadence (dreamed from repeated work)
 */
export type SkillKind = "skill" | "routine";

export type SkillIndexEntry = {
  id: string;
  name: string;
  description: string;
  source: SkillSource;
  enabled: boolean;
  /** Friendly location, e.g. ~/.agents/skills or Settings → Skills. */
  location?: string;
  updatedAt?: string;
  /** Present on agent-owned skills: who authored them. */
  author?: SkillAuthor;
  /** Present on stored skills: a workflow (skill) or recurring routine. */
  kind?: SkillKind;
  /** For routines: when it should run, in plain language. */
  trigger?: string;
  /** Lowercase topic tags for discovery. */
  tags?: string[];
  /** How many times this skill was loaded through use_skill. */
  useCount?: number;
  lastUsedAt?: string;
};

export type Skill = SkillIndexEntry & {
  instructions: string;
};

export type AppSkillView = SkillIndexEntry & {
  instructions: string;
};

export type SkillListPayload = {
  skills: SkillIndexEntry[];
  appSkills: AppSkillView[];
  roots: string[];
};

export type SkillLoadResult = {
  kind: "skill";
  id: string;
  name: string;
  description: string;
  source: SkillSource;
  instructions: string;
  truncated?: boolean;
  skillKind?: SkillKind;
  trigger?: string;
  tags?: string[];
};

export type SkillIndexResult = {
  kind: "skill-index";
  skills: Array<{
    id: string;
    name: string;
    description: string;
    source: SkillSource;
    skillKind?: SkillKind;
    trigger?: string;
    tags?: string[];
  }>;
};

export type SkillToolResult = SkillLoadResult | SkillIndexResult;

/**
 * Which skills a conversation can see. Chats get minimal packs; agents get
 * built-in + user-provided + the skills they authored themselves.
 */
export type SkillContext = {
  /** Present when an agent is talking: index its own skills. */
  agentId?: string;
  /** Present for normal chats: selected minimal packs (Office/Frontend/General). */
  chatPacks?: string[];
};
