export interface MemoryMessageLike {
  role: "user" | "assistant" | string;
  text: string;
}

const SESSION_SUMMARIES_KEY = "angel_session_summaries";
const USER_FACTS_KEY = "angel_user_facts";

const DEFAULT_USER_FACTS: Record<string, string> = {
  name: "Raja",
  business: "King Of King Software and Solutions",
  stack: "React/TS/Tauri/Capacitor",
  architecture: "Zero-Python",
};

export function loadUserFacts(): Record<string, string> {
  try {
    const raw = localStorage.getItem(USER_FACTS_KEY);
    if (!raw) {
      localStorage.setItem(USER_FACTS_KEY, JSON.stringify(DEFAULT_USER_FACTS));
      return { ...DEFAULT_USER_FACTS };
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return { ...DEFAULT_USER_FACTS, ...parsed };
    }
  } catch {}
  return { ...DEFAULT_USER_FACTS };
}

export function upsertUserFact(key: string, value: string): void {
  const cleanKey = key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  const cleanVal = value.trim().slice(0, 160);
  if (!cleanKey || !cleanVal) return;
  const facts = loadUserFacts();
  facts[cleanKey] = cleanVal;
  try {
    localStorage.setItem(USER_FACTS_KEY, JSON.stringify(facts));
  } catch {}
}

export function extractAndPersistFactsFromPrompt(prompt: string): void {
  const p = prompt.trim();
  const projectMatch = p.match(/\b(?:working on|my project is|project called)\s+([A-Za-z0-9 _-]{3,40})/i);
  if (projectMatch?.[1]) {
    upsertUserFact("active_project", projectMatch[1]);
  }
  const locationMatch = p.match(/\b(?:i live in|my location is|from)\s+([A-Za-z ,]{3,40})/i);
  if (locationMatch?.[1]) {
    upsertUserFact("location", locationMatch[1]);
  }
}

export function loadSessionSummaries(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SESSION_SUMMARIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function compressOlderTurnsToSummary(older: MemoryMessageLike[]): string {
  const userTopics = older
    .filter((m) => m.role === "user" && m.text.trim())
    .slice(-4)
    .map((m) => `- User: ${m.text.replace(/\s+/g, " ").trim().slice(0, 95)}`);
  const assistantTopics = older
    .filter((m) => m.role === "assistant" && m.text.trim())
    .slice(-2)
    .map((m) => `- Angel: ${m.text.replace(/\s+/g, " ").trim().slice(0, 95)}`);

  return [...userTopics, ...assistantTopics].slice(0, 4).join("\n");
}

/**
 * Tier 1 — Working Memory: keeps only the last 8 messages of the active chat session.
 */
export function getWorkingMemoryMessages<T extends MemoryMessageLike>(messages: T[]): T[] {
  if (messages.length <= 8) return messages;
  return messages.slice(-8);
}

/**
 * Tier 1 (Working, last 8) + Tier 2 (Episodic Summary when >10 msgs) + Tier 3 (Semantic Facts).
 */
export function buildMemoryContext(
  messages: MemoryMessageLike[],
  sessionId = "default"
): string {
  const facts = loadUserFacts();
  const factsLines = Object.entries(facts)
    .slice(0, 8)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  const summaries = loadSessionSummaries();
  if (messages.length > 10) {
    const older = messages.slice(0, messages.length - 8);
    const compressed = compressOlderTurnsToSummary(older);
    if (compressed) {
      summaries[sessionId] = compressed;
      try {
        localStorage.setItem(SESSION_SUMMARIES_KEY, JSON.stringify(summaries));
      } catch {}
    }
  }
  const sessionSummary = summaries[sessionId] || "";

  const workingWindow = getWorkingMemoryMessages(messages)
    .map((m) => `${m.role === "user" ? "User" : "Angel"}: ${m.text.replace(/\s+/g, " ").trim().slice(0, 180)}`)
    .join("\n");

  const sections: string[] = [
    `[TIER 3 — SEMANTIC USER FACTS]\n${factsLines}`,
  ];
  if (sessionSummary) {
    sections.push(`[TIER 2 — EPISODIC SESSION SUMMARY]\n${sessionSummary}`);
  }
  if (workingWindow) {
    sections.push(`[TIER 1 — WORKING MEMORY (LAST ${Math.min(8, messages.length)} TURNS)]\n${workingWindow}`);
  }

  return sections.join("\n\n");
}
