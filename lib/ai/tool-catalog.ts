export type ToolCatalogEntry = {
  name: string;
  title: string;
  description: string;
};

export const TOOL_CATALOG: ToolCatalogEntry[] = [
  {
    name: "get_current_time",
    title: "Current time",
    description: "Real dates and times instead of guessing.",
  },
  {
    name: "calculate",
    title: "Calculator",
    description: "Precise arithmetic without arithmetic drift.",
  },
  {
    name: "search_memories",
    title: "Memory search",
    description:
      "Ranked, in-depth recall across global workspace memory and the agent's own single store.",
  },
  {
    name: "save_memory",
    title: "Save memory",
    description:
      "Save rich, durable context to the global store or an agent's private single store.",
  },
  {
    name: "fetch_url",
    title: "Read web pages",
    description: "Fetch public pages and cite the source.",
  },
  {
    name: "web_search",
    title: "Web search",
    description: "Search the live web with Exa, or a public fallback when Exa is unavailable.",
  },
  {
    name: "render_ui",
    title: "Interfaces",
    description:
      "Let answers become small interfaces: tables, plans, forms, charts, and agent runs.",
  },
  {
    name: "use_skill",
    title: "Skills",
    description:
      "Load reusable workflows and routines from the machine, Settings, or the agent's own dreams.",
  },
  {
    name: "propose_file_change",
    title: "File diffs",
    description: "Show a unified diff and ask before keeping it.",
  },
  {
    name: "run_code",
    title: "Run code",
    description:
      "Execute code in a sandboxed container. Chats get an ephemeral runtime with a short idle timeout; agents get their own persistent workstation.",
  },
  {
    name: "push_artifact",
    title: "Push artifacts",
    description:
      "File deliverables straight into the Artifacts archive from any chat or agent.",
  },
  {
    name: "consult_chief_of_staff",
    title: "Chief of Staff",
    description:
      "Let agents hand work off to the tagged Chief of Staff with a note in its chat.",
  },
  {
    name: "message_agent",
    title: "Agent messages",
    description:
      "Let agents talk to each other directly — a message lands in the teammate's chat and their reply comes back.",
  },
  {
    name: "manage_schedules",
    title: "Schedules",
    description:
      "Let agents create, pause, resume, or cancel recurring work for themselves or a teammate.",
  },
  {
    name: "create_agent",
    title: "Hire agents",
    description:
      "Let the Chief of Staff create new workspace agents with their own role, chat, and memory.",
  },
  {
    name: "close_chat",
    title: "Risky request guard",
    description:
      "Let the assistant flag a clearly risky request and close the chat automatically when it is at least 85% confident.",
  },
];
