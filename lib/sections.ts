import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Bot,
  CircleHelp,
  CodeXml,
  FolderKanban,
  Globe,
  LayoutGrid,
  PlugIcon,
  ScrollText,
  Store,
  UserRound,
} from "lucide-react";

export type SectionKey =
  | "agents"
  | "marketplace"
  | "plugins"
  | "developers"
  | "logs"
  | "status"
  | "docs"
  | "account"
  | "help"
  | "products"
  | "projects";

type SectionCard = {
  title: string;
  body: string;
  meta?: string;
  href?: string;
  linkLabel?: string;
};

type SectionData = {
  title: string;
  description: string;
  icon: LucideIcon;
  cards: SectionCard[];
};

export const SECTION_DATA: Record<SectionKey, SectionData> = {
  agents: {
    title: "Agents",
    description:
      "Specialized assistants that can work with your chats, memories, and artifacts.",
    icon: Bot,
    cards: [
      {
        title: "Research agent",
        body: "Collects sources and summarizes findings into an artifact.",
        meta: "Ready",
        href: "/app",
        linkLabel: "Start a chat",
      },
      {
        title: "Coding agent",
        body: "Reads the workspace, proposes patches, and explains the diff.",
        meta: "Ready",
        href: "/app",
        linkLabel: "Start a chat",
      },
      {
        title: "Writing agent",
        body: "Turns notes and memories into a polished draft.",
        meta: "Ready",
        href: "/app/memories",
        linkLabel: "Review memories",
      },
    ],
  },
  marketplace: {
    title: "Marketplace",
    description:
      "Premade agents and MCP servers from the community catalog. Install one in a click.",
    icon: Store,
    cards: [
      {
        title: "Agent crew",
        body: "Research, engineering, design, operations, and more, ready to hire.",
        meta: "Community",
        href: "/app/marketplace",
        linkLabel: "Browse agents",
      },
      {
        title: "MCP servers",
        body: "Google, Microsoft, GitHub, Figma, Vercel, and many more tools.",
        meta: "Community",
        href: "/app/marketplace",
        linkLabel: "Browse servers",
      },
    ],
  },
  plugins: {
    title: "Plugins",
    description:
      "Skills and MCP servers extend what Koda knows and what it can do. Connect them once and every chat and agent can use them.",
    icon: PlugIcon,
    cards: [
      {
        title: "Skills",
        body: "Reusable markdown playbooks read from this machine or saved in the workspace.",
        meta: "Extensions",
        href: "/app/plugins",
        linkLabel: "Manage skills",
      },
      {
        title: "MCP servers",
        body: "Model Context Protocol servers add live tools for files, APIs, and data.",
        meta: "Extensions",
        href: "/app/plugins",
        linkLabel: "Manage servers",
      },
    ],
  },
  developers: {
    title: "Developers",
    description:
      "Inspect the API routes and the server-managed workspace.",
    icon: CodeXml,
    cards: [
      {
        title: "Health endpoint",
        body: "Returns storage connectivity and workspace record counts.",
        meta: "GET /api/health",
        href: "/api/health",
        linkLabel: "Open endpoint",
      },
      {
        title: "Chats API",
        body: "Create chats, append messages, rename, and delete conversations.",
        meta: "GET /api/chats",
        href: "/api/chats",
        linkLabel: "Inspect chats",
      },
      {
        title: "Memories API",
        body: "List, create, edit, and remove saved memories.",
        meta: "GET /api/memories",
        href: "/api/memories",
        linkLabel: "Inspect memories",
      },
    ],
  },
  logs: {
    title: "Logs",
    description:
      "Activity from your workspace. Every write goes through the backend.",
    icon: ScrollText,
    cards: [
      {
        title: "Chat activity",
        body: "New chats and messages are written to the chats collection.",
        meta: "Backend",
        href: "/app/projects",
        linkLabel: "Open projects",
      },
      {
        title: "Memory changes",
        body: "Memory edits and deletions are reflected immediately in the sidebar.",
        meta: "Backend",
        href: "/app/memories",
        linkLabel: "Open memories",
      },
      {
        title: "Inbox events",
        body: "Unread notification counts are derived from the notifications collection.",
        meta: "Backend",
        href: "/app/inbox",
        linkLabel: "Open inbox",
      },
    ],
  },
  status: {
    title: "Status",
    description:
      "Live health of the workspace and its backend storage.",
    icon: Globe,
    cards: [],
  },
  docs: {
    title: "Docs",
    description:
      "Short references for the parts of the workspace you can use right now.",
    icon: BookOpen,
    cards: [
      {
        title: "Start a chat",
        body: "Send a message from the New Chat screen. The thread is saved to your workspace and appears in the sidebar.",
        meta: "Guide",
        href: "/app",
        linkLabel: "Open New Chat",
      },
      {
        title: "Save a memory",
        body: "Open Memories & notes, add a preference, and edit or delete it later.",
        meta: "Guide",
        href: "/app/memories",
        linkLabel: "Open memories",
      },
      {
        title: "Read notifications",
        body: "The inbox marks notifications as read and updates the unread badge.",
        meta: "Guide",
        href: "/app/inbox",
        linkLabel: "Open inbox",
      },
    ],
  },
  account: {
    title: "Account",
    description:
      "Your local demo profile and workspace access. No sign-in is required.",
    icon: UserRound,
    cards: [
      {
        title: "Local profile",
        body: "Signed in as duckeydev on the Pro workspace.",
        meta: "Pro",
      },
      {
        title: "Storage",
        body: "Your data is stored server-side and managed by the backend. There is nothing to configure here.",
        meta: "Managed",
        href: "/app/status",
        linkLabel: "View status",
      },
      {
        title: "Memories",
        body: "Review the preferences Koda keeps for this workspace.",
        meta: "Private",
        href: "/app/memories",
        linkLabel: "Manage memories",
      },
    ],
  },
  help: {
    title: "Help & docs",
    description:
      "Find your way around the workspace, or jump straight to a section.",
    icon: CircleHelp,
    cards: [
      {
        title: "Getting started",
        body: "Start a chat, save memories, and check the inbox.",
        meta: "Guide",
        href: "/app/docs",
        linkLabel: "Read docs",
      },
      {
        title: "Storage status",
        body: "Check workspace storage and see record counts.",
        meta: "Diagnostics",
        href: "/app/status",
        linkLabel: "Open status",
      },
      {
        title: "Projects",
        body: "Browse every conversation grouped by project.",
        meta: "Workspace",
        href: "/app/projects",
        linkLabel: "Open projects",
      },
    ],
  },
  products: {
    title: "All products",
    description:
      "Every surface in the workspace, in one place.",
    icon: LayoutGrid,
    cards: [
      {
        title: "Chat",
        body: "Ask questions and shape the answer as an interface.",
        meta: "Chat",
        href: "/app",
        linkLabel: "Open chat",
      },
      {
        title: "Artifacts",
        body: "Review generated documents, notes, and datasets.",
        meta: "Files",
        href: "/app/artifacts",
        linkLabel: "Open artifacts",
      },
      {
        title: "Memories & notes",
        body: "Manage the preferences Koda remembers.",
        meta: "Personalization",
        href: "/app/memories",
        linkLabel: "Open memories",
      },
      {
        title: "Inbox",
        body: "See unread updates from runs and workspace events.",
        meta: "Updates",
        href: "/app/inbox",
        linkLabel: "Open inbox",
      },
    ],
  },
  projects: {
    title: "Projects",
    description:
      "Browse every conversation in the current workspace.",
    icon: FolderKanban,
    cards: [],
  },
};

export const SECTION_KEYS = Object.keys(SECTION_DATA) as SectionKey[];

export const SECTION_VIEWS = Object.fromEntries(
  SECTION_KEYS.map((key) => [
    `/app/${key}`,
    { id: key, label: SECTION_DATA[key].title, href: `/app/${key}` },
  ]),
) as Record<string, { id: SectionKey; label: string; href: string }>;

export function isSectionKey(value: string): value is SectionKey {
  return value in SECTION_DATA;
}
