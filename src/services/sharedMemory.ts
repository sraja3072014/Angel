export type MemoryScope = "chat" | "coding" | "vision" | "studio" | "preference";

export interface SharedMemoryEntry {
  id: string;
  scope: MemoryScope;
  key: string;
  value: string;
  updatedAt: string;
}

const SHARED_MEMORY_KEY = "angel_cross_agent_memory";

export function loadSharedMemory(): SharedMemoryEntry[] {
  try {
    const raw = localStorage.getItem(SHARED_MEMORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSharedMemory(entries: SharedMemoryEntry[]): void {
  try {
    localStorage.setItem(SHARED_MEMORY_KEY, JSON.stringify(entries.slice(0, 40)));
    window.dispatchEvent(new CustomEvent("angel-shared-memory-updated"));
  } catch {}
}

export function upsertSharedMemory(scope: MemoryScope, key: string, value: string): SharedMemoryEntry[] {
  const cleanKey = key.trim();
  const cleanVal = value.trim();
  if (!cleanKey || !cleanVal) return loadSharedMemory();

  const existing = loadSharedMemory();
  const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const idx = existing.findIndex(
    (m) => m.scope === scope && m.key.toLowerCase() === cleanKey.toLowerCase()
  );

  const entry: SharedMemoryEntry = {
    id: idx >= 0 ? existing[idx].id : `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    scope,
    key: cleanKey,
    value: cleanVal.slice(0, 240),
    updatedAt: now,
  };

  const next =
    idx >= 0
      ? [entry, ...existing.filter((_, i) => i !== idx)]
      : [entry, ...existing];
  saveSharedMemory(next);
  return next;
}

export function deleteSharedMemory(id: string): SharedMemoryEntry[] {
  const next = loadSharedMemory().filter((m) => m.id !== id);
  saveSharedMemory(next);
  return next;
}

export function clearSharedMemory(): void {
  saveSharedMemory([]);
}

/**
 * Automatically extract and persist active project names, preferences, or recent task context
 * across Chat, Coding, Screen Vision, and AnyCraft 3D Studio.
 */
export function recordContextFromPrompt(scope: MemoryScope, prompt: string): void {
  const clean = prompt.trim();
  if (!clean || clean.length < 4) return;

  const projectMatch = clean.match(
    /\b(Project_Angel_Tauri|Project Angel|Grace Church|automobile-erp|[a-zA-Z0-9_-]+\.(?:tsx?|rs|json|apk))\b/i
  );
  if (projectMatch) {
    upsertSharedMemory("preference", "Active Project", projectMatch[1]);
  }

  const labelByScope: Record<MemoryScope, string> = {
    chat: "Recent Chat Context",
    coding: "Recent Coding Task",
    vision: "Recent Screen Vision",
    studio: "Recent AnyCraft Studio",
    preference: "User Preference",
  };
  upsertSharedMemory(scope, labelByScope[scope], clean.slice(0, 140));
}

export function formatSharedMemoryPrompt(): string {
  const entries = loadSharedMemory().slice(0, 10);
  if (entries.length === 0) return "";
  const lines = entries.map((e) => `- [${e.scope}] ${e.key}: ${e.value}`);
  return `[Shared Cross-Agent Memory]\n${lines.join("\n")}`;
}
