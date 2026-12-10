export const NOTIFICATIONS_UPDATED = "koda:notifications-updated";
export const CHATS_UPDATED = "koda:chats-updated";
export const AGENTS_UPDATED = "koda:agents-updated";
export const AGENTS_EMPTY = "koda:agents-empty";
export const AGENTS_CREATED = "koda:agents-created";
export const AGENT_CHANGED = "koda:agent-changed";
export const CHANNELS_UPDATED = "koda:channels-updated";

export function announceAgentChange(detail: {
  id: string;
  role?: string;
  name?: string;
  deleted?: boolean;
}) {
  window.dispatchEvent(new CustomEvent(AGENT_CHANGED, { detail }));
}

export function announce(eventName: string) {
  window.dispatchEvent(new Event(eventName));
}
