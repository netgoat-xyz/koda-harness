const KEY = "koda.workspace";

export function getActiveWorkspace() {
  try {
    return window.sessionStorage.getItem(KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function setActiveWorkspace(name: string) {
  try {
    window.sessionStorage.setItem(KEY, name);
  } catch {
    // Storage can be unavailable; the server falls back to the first workspace.
  }
}
