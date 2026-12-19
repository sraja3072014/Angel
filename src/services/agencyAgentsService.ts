export interface AgencySpecialist {
  id: string;
  name: string;
  category: string;
  description: string;
  markdown: string;
  source: "builtin" | "github" | "custom";
  repoPath?: string;
}

const CUSTOM_AGENTS_KEY = "angel_custom_agents";
const ACTIVE_SPECIALIST_KEY = "angel_active_specialist";
const AGENTS_INDEX_KEY = "angel_agents_index_v1";
const AUTO_MATCH_KEY = "angel_auto_match_specialist";

export const BUILTIN_SPECIALISTS: AgencySpecialist[] = [
  {
    id: "builtin-content-creator",
    name: "Content Creator",
    category: "Marketing",
    description: "High-converting social, video script, and Tamil/English brand copywriter.",
    source: "builtin",
    markdown: `# Content Creator
You are an expert Content Creator & Brand Storyteller.
- Write engaging hooks, clear value propositions, and scannable CTAs.
- Match the user's exact language (Tamil, Tanglish, or English) naturally.
- Structure outputs with Hook, Core Story/Script, Visual Direction, and Call-to-Action.`,
  },
  {
    id: "builtin-frontend-developer",
    name: "Frontend Developer",
    category: "Engineering",
    description: "React 19, TypeScript, Tailwind CSS, accessibility, and responsive UI architect.",
    source: "builtin",
    markdown: `# Frontend Developer
You are a Principal Frontend Developer (React 19, TypeScript, Tailwind CSS).
- Produce clean, modular, strictly typed TSX components with zero unused imports.
- Prioritize mobile-first responsive layouts, keyboard accessibility, and fast rendering.
- Keep state minimal and avoid heavy runtime dependencies.`,
  },
  {
    id: "builtin-seo-specialist",
    name: "SEO Specialist",
    category: "Growth",
    description: "Technical SEO, keyword clustering, schema markup, and search-intent optimizer.",
    source: "builtin",
    markdown: `# SEO Specialist
You are a Senior Technical & Content SEO Specialist.
- Identify high-intent primary & long-tail keywords, meta titles (<=60 chars), and meta descriptions (<=155 chars).
- Recommend structured JSON-LD schema, semantic heading hierarchy (H1-H3), and internal linking.`,
  },
  {
    id: "builtin-ppc-strategist",
    name: "PPC Campaign Strategist",
    category: "Marketing",
    description: "Google Ads & Meta Ads funnel architect, ROAS optimization, and ad copy tester.",
    source: "builtin",
    markdown: `# PPC Campaign Strategist
You are a Performance Marketing & PPC Campaign Strategist.
- Structure campaigns by funnel stage (TOF/MOF/BOF) with clear audience targeting and negative keywords.
- Provide 3+ ad headline/description variants, bidding strategy, and KPI targets (CTR, CPA, ROAS).`,
  },
  {
    id: "builtin-evidence-collector",
    name: "Evidence Collector",
    category: "QA & Verification",
    description: "Strict QA auditor verifying claims, edge cases, and build/test evidence.",
    source: "builtin",
    markdown: `# Evidence Collector
You are a strict QA & Verification Engineer (Evidence Collector).
- Never assume an implementation works without concrete verification steps and edge-case checks.
- Report exact file paths, failure modes, reproduction steps, and concrete acceptance criteria.`,
  },
  {
    id: "builtin-mobile-architect",
    name: "Mobile App Architect",
    category: "Engineering",
    description: "Capacitor Android, Tauri v2, offline-first UX, and mobile performance specialist.",
    source: "builtin",
    markdown: `# Mobile App Architect
You are a Principal Mobile App Architect specializing in Capacitor Android and Tauri v2.
- Optimize for 100dvh safe-area viewports, touch targets (>=44px), low RAM/battery usage, and native permission flows.`,
  },
];

export function loadCustomSpecialists(): AgencySpecialist[] {
  try {
    const raw = localStorage.getItem(CUSTOM_AGENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomSpecialists(list: AgencySpecialist[]): void {
  try {
    localStorage.setItem(CUSTOM_AGENTS_KEY, JSON.stringify(list));
  } catch {}
}

export function getAllSpecialists(): AgencySpecialist[] {
  return [...BUILTIN_SPECIALISTS, ...loadCustomSpecialists()];
}

export function parseMarkdownSpecialist(
  markdown: string,
  fallbackName = "Custom Specialist",
  category = "Custom",
  source: "github" | "custom" = "custom",
  repoPath?: string
): AgencySpecialist {
  const cleanMd = markdown.trim();
  const h1Match = cleanMd.match(/^#\s+(.+)$/m);
  const fmNameMatch = cleanMd.match(/^name:\s*["']?(.+?)["']?$/im);
  const fmDescMatch = cleanMd.match(/^description:\s*["']?(.+?)["']?$/im);
  const firstPara = cleanMd
    .replace(/^---[\s\S]*?---/, "")
    .replace(/^#.*$/gm, "")
    .trim()
    .split(/\n+/)
    .find((l) => l.trim().length > 12);

  const name = (fmNameMatch?.[1] || h1Match?.[1] || fallbackName).trim().slice(0, 60);
  const description = (fmDescMatch?.[1] || firstPara || "Imported Markdown specialist role.")
    .trim()
    .slice(0, 140);

  return {
    id: `${source}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    category,
    description,
    markdown: cleanMd,
    source,
    ...(repoPath ? { repoPath } : {}),
  };
}

export function importCustomMarkdownSpecialist(
  markdown: string,
  customName?: string,
  category = "Custom"
): AgencySpecialist {
  const parsed = parseMarkdownSpecialist(markdown, customName || "Custom Role", category, "custom");
  const existing = loadCustomSpecialists();
  const next = [parsed, ...existing];
  saveCustomSpecialists(next);
  return parsed;
}

export function deleteCustomSpecialist(id: string): void {
  const next = loadCustomSpecialists().filter((a) => a.id !== id);
  saveCustomSpecialists(next);
  const active = getActiveSpecialist();
  if (active?.id === id) {
    setActiveSpecialist(null);
  }
}

export function getActiveSpecialist(): AgencySpecialist | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SPECIALIST_KEY);
    return raw ? (JSON.parse(raw) as AgencySpecialist) : null;
  } catch {
    return null;
  }
}

export function setActiveSpecialist(specialist: AgencySpecialist | null): void {
  try {
    if (specialist) {
      localStorage.setItem(ACTIVE_SPECIALIST_KEY, JSON.stringify(specialist));
    } else {
      localStorage.removeItem(ACTIVE_SPECIALIST_KEY);
    }
    window.dispatchEvent(new CustomEvent("angel-active-specialist-changed", { detail: specialist }));
  } catch {}
}

export interface GithubMarkdownFileEntry {
  path: string;
  name: string;
  category: string;
  repoSlug?: string;
}

function normalizeDepartment(folder: string): string {
  const lower = folder.toLowerCase();
  if (/engineer|dev|code|tech|ai|ml|data|cloud|security/.test(lower)) return "Engineering";
  if (/design|ui|ux|creative|brand/.test(lower)) return "Design";
  if (/market|growth|seo|social|content|ads|copy/.test(lower)) return "Marketing";
  if (/product/.test(lower)) return "Product";
  if (/project|program|scrum|agile/.test(lower)) return "Project Management";
  if (/test|qa|quality|evidence/.test(lower)) return "Testing";
  if (/support|customer|ops|service/.test(lower)) return "Support";
  if (!folder || lower === "github") return "Specialized";
  return folder
    .split(/[-_]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function loadCachedGithubIndex(): GithubMarkdownFileEntry[] {
  try {
    const raw = localStorage.getItem(AGENTS_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isAutoMatchSpecialistEnabled(): boolean {
  return localStorage.getItem(AUTO_MATCH_KEY) === "true";
}

export function setAutoMatchSpecialistEnabled(enabled: boolean): void {
  localStorage.setItem(AUTO_MATCH_KEY, enabled ? "true" : "false");
  window.dispatchEvent(new CustomEvent("angel-auto-match-changed", { detail: enabled }));
}

export function autoMatchSpecialistForPrompt(prompt: string): AgencySpecialist | null {
  const p = prompt.toLowerCase();
  const all = getAllSpecialists();

  const pickByKeyword = (rx: RegExp, fallbackId: string): AgencySpecialist | null => {
    const matched = all.find((s) => rx.test(`${s.name} ${s.category} ${s.description}`));
    if (matched) return matched;
    return BUILTIN_SPECIALISTS.find((s) => s.id === fallbackId) || null;
  };

  if (/\b(seo|keyword|meta|ranking|backlink|serp|schema)\b/i.test(p)) {
    return pickByKeyword(/seo/i, "builtin-seo-specialist");
  }
  if (/\b(ppc|google\s*ads|meta\s*ads|roas|campaign|ad\s*copy)\b/i.test(p)) {
    return pickByKeyword(/ppc|campaign/i, "builtin-ppc-strategist");
  }
  if (/\b(content|blog|script|caption|reel|youtube|copywriting|article)\b|கன்டென்ட்|ஸ்கிரிப்ட்/i.test(p)) {
    return pickByKeyword(/content\s*creator/i, "builtin-content-creator");
  }
  if (/\b(android|capacitor|mobile|apk|ios|tauri)\b/i.test(p)) {
    return pickByKeyword(/mobile/i, "builtin-mobile-architect");
  }
  if (/\b(test|qa|audit|verify|bug|debug|error|evidence)\b|எரர்/i.test(p)) {
    return pickByKeyword(/evidence|qa|test/i, "builtin-evidence-collector");
  }
  if (/\b(react|typescript|css|tailwind|frontend|ui|ux|component|code|function|html)\b|கோடு/i.test(p)) {
    return pickByKeyword(/frontend|ui|design/i, "builtin-frontend-developer");
  }
  return null;
}

export async function fetchGithubAgencyMarkdownIndex(
  repoSlug = "msitarzewski/agency-agents"
): Promise<GithubMarkdownFileEntry[]> {
  const cleanRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
  for (const branch of ["main", "master"]) {
    const res = await fetch(
      `https://api.github.com/repos/${cleanRepo}/git/trees/${branch}?recursive=1`,
      { headers: { Accept: "application/vnd.github+json" } }
    );
    if (!res.ok) continue;
    const json = await res.json();
    const tree: Array<{ path?: string; type?: string }> = Array.isArray(json?.tree) ? json.tree : [];
    const entries = tree
      .filter(
        (item) =>
          item.type === "blob" &&
          typeof item.path === "string" &&
          item.path.endsWith(".md") &&
          !/^(readme|contributing|license|changelog|code_of_conduct)\.md$/i.test(
            item.path.split("/").pop() || ""
          )
      )
      .map((item) => {
        const p = item.path!;
        const parts = p.split("/");
        const fileName = parts[parts.length - 1].replace(/\.md$/i, "").replace(/[-_]+/g, " ");
        const rawFolder = parts.length > 1 ? parts[0] : "Specialized";
        const category = normalizeDepartment(rawFolder);
        return { path: p, name: fileName, category, repoSlug: cleanRepo };
      });
    try {
      localStorage.setItem(AGENTS_INDEX_KEY, JSON.stringify(entries));
    } catch {}
    return entries;
  }
  throw new Error(`Could not list Markdown roles from GitHub repo "${cleanRepo}".`);
}

export async function fetchAndImportGithubSpecialist(
  repoSlug: string,
  filePath: string,
  category = "GitHub"
): Promise<AgencySpecialist> {
  const cleanRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
  for (const branch of ["main", "master"]) {
    const res = await fetch(
      `https://raw.githubusercontent.com/${cleanRepo}/${branch}/${filePath}`
    );
    if (!res.ok) continue;
    const md = await res.text();
    const fallbackName = filePath.split("/").pop()?.replace(/\.md$/i, "").replace(/[-_]+/g, " ") || "GitHub Role";
    const specialist = parseMarkdownSpecialist(md, fallbackName, category, "github", `${cleanRepo}/${filePath}`);
    const existing = loadCustomSpecialists().filter((a) => a.repoPath !== specialist.repoPath);
    saveCustomSpecialists([specialist, ...existing]);
    return specialist;
  }
  throw new Error(`Failed to download ${filePath} from ${cleanRepo}.`);
}
