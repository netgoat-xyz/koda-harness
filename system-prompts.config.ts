/**
 * Configuration for Koda's built-in system prompts.
 *
 * These prompts are developer-owned: they are read from disk at runtime and
 * can only be changed by editing files in this repository. They are not
 * exposed in Settings, so the user-controlled workspace prompt and agent
 * prompts stay separate from the system's own instructions.
 *
 * Edit the files in `./system_prompts/` to iterate on the system prompt — no
 * code change or server restart is required (see `cacheMs`).
 */
export type SystemPromptsConfig = {
  /** Glob of prompt files to load. A trailing `/*` is supported. */
  source: string;
  /** Special prompt (relative to the source directory) used for chat titles. */
  titleFile: string;
  /** Special prompt used when older conversation turns are compacted. */
  compactionFile: string;
  /** Special prompt used by background memory consolidation. */
  dreamingFile: string;
  /** Special prompt used when memories are refreshed from chat history. */
  memoryRefreshFile: string;
  /** Files that are documentation rather than prompt content. */
  ignore: string[];
  /** Maximum age of the on-disk snapshot before it is re-read, in milliseconds. */
  cacheMs: number;
  /** Safety limit for the composed system prompt, in characters. */
  maxChars: number;
};

export const systemPromptsConfig: SystemPromptsConfig = {
  source: "./system_prompts/*",
  titleFile: "title.md",
  compactionFile: "compaction.md",
  dreamingFile: "dreaming.md",
  memoryRefreshFile: "memory-refresh.md",
  ignore: ["README.md", "compaction.md", "dreaming.md", "memory-refresh.md"],
  cacheMs: 1000,
  maxChars: 24_000,
};
