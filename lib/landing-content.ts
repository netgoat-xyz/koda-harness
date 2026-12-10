export const site = {
  name: "Koda",
  role: "The workspace staffed by agents",
  url: "https://koda.build",
  description:
    "Koda is a hosted workspace where a crew of small agents chat, build, review and remember alongside you. Your work is saved securely, so you can pick up anywhere.",
};

export type CrewMember = {
  id: string;
  role: string;
  name: string;
  line: string;
  color: string;
  shape: string;
  status: string;
};

export const crew: CrewMember[] = [
  { id: "nova", role: "Chief of Staff", name: "Nova", line: "Keeps the crew aligned and on schedule.", color: "#F43F5E", shape: "star", status: "Online" },
  { id: "steph", role: "Product Strategist", name: "Steph", line: "Turns rough ideas into a plan you can ship.", color: "#F43F5E", shape: "lightbulb", status: "Online" },
  { id: "taylor", role: "Frontend Engineer", name: "Taylor", line: "Ships the interface you are looking at.", color: "#F43F5E", shape: "paint-brush", status: "Building" },
  { id: "verity", role: "Assistant", name: "Verity", line: "Takes the small things off your plate.", color: "#22C55E", shape: "chat", status: "Online" },
  { id: "quinn", role: "Code Quality", name: "Quinn", line: "Reviews every diff before it lands.", color: "#F59E0B", shape: "magnifier", status: "Reviewing" },
  { id: "luna", role: "Community", name: "Luna", line: "Looks after your users and contributors.", color: "#8B5CF6", shape: "cat", status: "Online" },
  { id: "ryan", role: "DevOps / SRE", name: "Ryan", line: "Keeps the lights on and the deploys boring.", color: "#A16207", shape: "rocket", status: "On call" },
  { id: "pavel", role: "AI/ML Engineer", name: "Pavel", line: "Tunes the models behind the crew.", color: "#22C55E", shape: "brain", status: "Training" },
];

export const marquee = [
  "Chat with the whole crew",
  "Hire specialists",
  "Review every diff",
  "Remember what matters",
  "Pick up anywhere",
  "Ship the interface",
];

export type Chapter = {
  index: string;
  title: string;
  body: string;
  kind: "chat" | "agents" | "artifacts" | "memories";
};

export const chapters: Chapter[] = [
  {
    index: "01",
    title: "Talk to the whole crew at once.",
    body: "One composer reaches every agent. Ask a question and the right specialist picks it up, with the thread saved to your workspace.",
    kind: "chat",
  },
  {
    index: "02",
    title: "Hire specialists, not a single bot.",
    body: "Each agent has a role, a voice and a job. Add a reviewer, a researcher or a community manager in a click, and they show up in your sidebar.",
    kind: "agents",
  },
  {
    index: "03",
    title: "Every answer leaves a file behind.",
    body: "Plans, notes and summaries land as artifacts you can open, star and share. Nothing useful disappears into a scrollback.",
    kind: "artifacts",
  },
  {
    index: "04",
    title: "Koda remembers what matters.",
    body: "Preferences and decisions are saved as memories you can read, edit or delete. The crew gets better without getting nosy.",
    kind: "memories",
  },
];

export const artifacts = [
  { title: "Fluid design system", kind: "Spec", meta: "Updated 2h ago" },
  { title: "Q3 launch plan", kind: "Plan", meta: "Updated yesterday" },
  { title: "Onboarding rewrite", kind: "Draft", meta: "Updated 3d ago" },
];

export const memories = [
  "Prefers concise answers with a code-first explanation.",
  "Building Koda Harness, a hosted AI workspace.",
  "Likes dark interfaces and a single accent color.",
];

export const nav = [
  { label: "The crew", href: "#crew" },
  { label: "How it works", href: "#how" },
  { label: "Memory", href: "#memory" },
];
