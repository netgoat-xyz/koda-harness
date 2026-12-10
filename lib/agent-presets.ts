export type AgentSuggestion = {
  id: string;
  role: string;
  name: string;
  blurb: string;
  message: string;
  color: string;
  shape: string;
};

export const SUGGESTED_AGENTS: AgentSuggestion[] = [
  {
    id: "research",
    role: "Research Engineer",
    name: "Scout",
    blurb: "Turns vague questions into sourced briefs with the open questions called out.",
    message: "Ask me a question and I’ll come back with a short, sourced brief.",
    color: "#F43F5E",
    shape: "camera",
  },
  {
    id: "frontend",
    role: "Frontend Engineer",
    name: "Patch",
    blurb: "Implements the screen, keeps the diff small, and explains the tradeoffs.",
    message: "Show me the screen or the bug and I’ll take the first pass.",
    color: "#F59E0B",
    shape: "paint-brush",
  },
  {
    id: "writer",
    role: "Documentation Engineer",
    name: "Quill",
    blurb: "Turns decisions and threads into pages someone can actually follow.",
    message: "Send me the decisions and I’ll turn them into a page the team can follow.",
    color: "#8B5CF6",
    shape: "book",
  },
  {
    id: "assistant",
    role: "Assistant",
    name: "Echo",
    blurb: "Handles the small things, keeps context, and tells you what needs attention.",
    message: "What should I take off your plate first?",
    color: "#22C55E",
    shape: "chat",
  },
];
