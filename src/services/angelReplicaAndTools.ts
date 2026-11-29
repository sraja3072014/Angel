import { angelAgentClient } from "./angelAgentClient";
import { askRoutedBrain } from "./angelModelRouter";
import { CloudBrainService } from "./cloudBrain";

export type ReplicaStageId =
  | "recon"
  | "architect"
  | "design"
  | "build"
  | "test"
  | "diff_checker"
  | "brand"
  | "launch";

export interface ReplicaStageSpec {
  id: ReplicaStageId;
  label: string;
  requiresUserApproval: boolean;
  summaryTa: string;
}

export const REPLICA_PIPELINE_STAGES: ReplicaStageSpec[] = [
  { id: "recon", label: "1. Recon", requiresUserApproval: false, summaryTa: "பயனர் தேவை & workflow ஆய்வு (Clean-Room)" },
  { id: "architect", label: "2. Architect", requiresUserApproval: false, summaryTa: "தரவு அமைப்பு & Zero-Python / Stack வடிவமைப்பு" },
  { id: "design", label: "3. Design (Approval)", requiresUserApproval: true, summaryTa: "Morphism / UI/UX வடிவமைப்பு + User Approval" },
  { id: "build", label: "4. Build", requiresUserApproval: false, summaryTa: "சுத்தமான Clean-Room குறியீடு உருவாக்கம்" },
  { id: "test", label: "5. Test", requiresUserApproval: false, summaryTa: "பில்ட் & செயல்பாட்டுச் சோதனை" },
  { id: "diff_checker", label: "6. Diff / Checker", requiresUserApproval: false, summaryTa: "AGENTS.md & P0/P1/P2 தரச் சரிபார்ப்பு" },
  { id: "brand", label: "7. Brand", requiresUserApproval: false, summaryTa: "சுய பிராண்டிங் & தமிழ் UI உறுதிப்படுத்தல்" },
  { id: "launch", label: "8. Launch", requiresUserApproval: true, summaryTa: ".exe / .apk வெளியீடு (Action Approval Gate)" },
];

export type ToolDepartment = "BUILD" | "DESIGN" | "GROW" | "MAKE" | "RUN";
export type ToolKind = "Skill/Plugin" | "MCP" | "CLI/Local" | "Web/API";

export interface CatalogToolItem {
  id: string;
  name: string;
  department: ToolDepartment;
  toolType: ToolKind;
  description: string;
  setupNotes: string;
  angelZeroPythonCompatible: boolean;
  multiStackNote: string;
}

export const CATALOG_42_TOOLS: CatalogToolItem[] = [
  // BUILD (9)
  { id: "b1", name: "Rust + Tauri v2 Core", department: "BUILD", toolType: "CLI/Local", description: "Native desktop shell, IPC commands, and Windows process control.", setupNotes: "Requires Rust cargo + Tauri CLI; uses CREATE_NO_WINDOW.", angelZeroPythonCompatible: true, multiStackNote: "Core Angel Stack" },
  { id: "b2", name: "React 19 + TypeScript", department: "BUILD", toolType: "CLI/Local", description: "Strict typed frontend components and reactive HUD state.", setupNotes: "Verify via tsc -b && vite build.", angelZeroPythonCompatible: true, multiStackNote: "Core Angel Stack" },
  { id: "b3", name: "Angel Coding Tools", department: "BUILD", toolType: "Skill/Plugin", description: "Workspace file read/search/write and guarded shell execution.", setupNotes: "Enforces _raw read-only & Action Approval Gate.", angelZeroPythonCompatible: true, multiStackNote: "Rust IPC backed" },
  { id: "b4", name: "Second Brain Guard", department: "BUILD", toolType: "CLI/Local", description: "Idempotency keys & persistent audit_log.json vault.", setupNotes: "Stored in Documents/Project_Angel_Brain/.", angelZeroPythonCompatible: true, multiStackNote: "Zero-Python Rust" },
  { id: "b5", name: "MCP Client Bridge", department: "BUILD", toolType: "MCP", description: "Connect external Model Context Protocol servers cleanly.", setupNotes: "Configure endpoints in Control Center.", angelZeroPythonCompatible: true, multiStackNote: "Protocol agnostic" },
  { id: "b6", name: "Ollama Local Runner", department: "BUILD", toolType: "Web/API", description: "Offline Brain inference for Teams, Research, and Checker.", setupNotes: "Default http://127.0.0.1:11434.", angelZeroPythonCompatible: true, multiStackNote: "Local LLM HTTP" },
  { id: "b7", name: "OpenAI-Compatible Gateway", department: "BUILD", toolType: "Web/API", description: "Custom local/private endpoint routing for team tasks.", setupNotes: "Supports optional API key + health check.", angelZeroPythonCompatible: true, multiStackNote: "Any local server" },
  { id: "b8", name: "Python External Builder", department: "BUILD", toolType: "CLI/Local", description: "Optional Python/FastAPI/PyInstaller stack for NEW external projects.", setupNotes: "Never used inside Project Angel itself.", angelZeroPythonCompatible: false, multiStackNote: "External Projects Only" },
  { id: "b9", name: "Android APK / Capacitor", department: "BUILD", toolType: "CLI/Local", description: "Package cross-platform Android builds with Gradle.", setupNotes: "Requires Action Approval Gate before running.", angelZeroPythonCompatible: true, multiStackNote: "Mobile Packaging" },

  // DESIGN (8)
  { id: "d1", name: "Glass / Jazz Office Preset", department: "DESIGN", toolType: "Skill/Plugin", description: "Signature dark frosted workspace with cyan/amber accents.", setupNotes: "Built into uiDesignStyles.ts.", angelZeroPythonCompatible: true, multiStackNote: "Tailwind v4 tokens" },
  { id: "d2", name: "Morphism Style Library", department: "DESIGN", toolType: "Skill/Plugin", description: "Glass, Skeuo, Neu, Clay, and Liquid Glass presets.", setupNotes: "Select inside Team Workspace before build.", angelZeroPythonCompatible: true, multiStackNote: "CSS / Tailwind" },
  { id: "d3", name: "UI/UX Model Presets", department: "DESIGN", toolType: "Skill/Plugin", description: "Flat 2.0, Minimalism, Brutalism, Bento, Material, Bauhaus, Cyberpunk.", setupNotes: "8 structured design models.", angelZeroPythonCompatible: true, multiStackNote: "CSS / Tailwind" },
  { id: "d4", name: "Lucide Vector Icons", department: "DESIGN", toolType: "CLI/Local", description: "Crisp SVG iconography with zero runtime overhead.", setupNotes: "Already bundled in package.json.", angelZeroPythonCompatible: true, multiStackNote: "React / Web" },
  { id: "d5", name: "Invisible Scrollbar System", department: "DESIGN", toolType: "Skill/Plugin", description: "100% hidden scrollbars across containers and modals.", setupNotes: "Uses scrollbar-width:none & ::-webkit-scrollbar.", angelZeroPythonCompatible: true, multiStackNote: "Global CSS" },
  { id: "d6", name: "UI/UX Approval Gate", department: "DESIGN", toolType: "Skill/Plugin", description: "Pauses workflow until User explicitly approves UI mockup.", setupNotes: "Prevents unwanted code churn.", angelZeroPythonCompatible: true, multiStackNote: "Workflow Gate" },
  { id: "d7", name: "Canvas Image Studio", department: "DESIGN", toolType: "Web/API", description: "Generate and inspect visual assets on demand.", setupNotes: "Uses configured Gemini / Image service.", angelZeroPythonCompatible: true, multiStackNote: "Web Canvas" },
  { id: "d8", name: "Screen View Analyzer", department: "DESIGN", toolType: "Skill/Plugin", description: "Captures current screen snapshot for Tamil visual Q&A.", setupNotes: "Triggered via prompt bar eye action.", angelZeroPythonCompatible: true, multiStackNote: "Tauri + Vision" },

  // GROW (8)
  { id: "g1", name: "Tamil-First Voice Pipeline", department: "GROW", toolType: "Web/API", description: "ta-IN SpeechRecognition + Gemini Live natural Tamil replies.", setupNotes: "Integrated directly in main prompt bar.", angelZeroPythonCompatible: true, multiStackNote: "Web Speech + Live API" },
  { id: "g2", name: "Koduvai Live Telemetry", department: "GROW", toolType: "Web/API", description: "Real-time Asia/Kolkata clock & Koduvai weather context.", setupNotes: "Powers Research Team & quickUtilities.", angelZeroPythonCompatible: true, multiStackNote: "Browser / Rust" },
  { id: "g3", name: "Live Atlas & Satellite Map", department: "GROW", toolType: "Skill/Plugin", description: "On-demand interactive map, camera, and weather dashboard.", setupNotes: "Opened from bottom Satellite Map pill.", angelZeroPythonCompatible: true, multiStackNote: "React / Web" },
  { id: "g4", name: "Second Brain _research", department: "GROW", toolType: "CLI/Local", description: "Save structured research & OpenAlternative notes locally.", setupNotes: "Requires Action Approval unless allow_actions=true.", angelZeroPythonCompatible: true, multiStackNote: "Markdown Vault" },
  { id: "g5", name: "OpenAlternative Explorer", department: "GROW", toolType: "Skill/Plugin", description: "Browse self-hosted & open-source software alternatives.", setupNotes: "Built into AngelToolsSuite.", angelZeroPythonCompatible: true, multiStackNote: "Offline Directory" },
  { id: "g6", name: "Vector Memory Vault", department: "GROW", toolType: "CLI/Local", description: "Semantic recall of user preferences and past context.", setupNotes: "Local TypeScript store + Second Brain.", angelZeroPythonCompatible: true, multiStackNote: "Local Memory" },
  { id: "g7", name: "Church & Community Co-Pilot", department: "GROW", toolType: "Skill/Plugin", description: "Specialized Tamil community presentation & notes helper.", setupNotes: "Available in studio services.", angelZeroPythonCompatible: true, multiStackNote: "React / Tauri" },
  { id: "g8", name: "GitHub End-of-Day Backup", department: "GROW", toolType: "CLI/Local", description: "Explicitly user-confirmed end-of-day repository backup.", setupNotes: "Never auto-pushes after tasks.", angelZeroPythonCompatible: true, multiStackNote: "Git CLI" },

  // MAKE (8)
  { id: "m1", name: "Clean-Room Replica Engine", department: "MAKE", toolType: "Skill/Plugin", description: "8-stage pipeline (Recon -> Launch) without copying proprietary code.", setupNotes: "Runs Offline Brain First.", angelZeroPythonCompatible: true, multiStackNote: "Any Target Stack" },
  { id: "m2", name: "PM Team Orchestrator", department: "MAKE", toolType: "Skill/Plugin", description: "Coordinates PM, Research, Security, UI/UX, Tech, QA & Checker.", setupNotes: "Triggered via Team / டீம்.", angelZeroPythonCompatible: true, multiStackNote: "Offline-First" },
  { id: "m3", name: "Workshop Showpiece Builder", department: "MAKE", toolType: "Skill/Plugin", description: "Generates interactive single-file / component prototypes.", setupNotes: "Uses WorkshopStagePanel.", angelZeroPythonCompatible: true, multiStackNote: "React / Web" },
  { id: "m4", name: "Plugin Forge (Rust)", department: "MAKE", toolType: "CLI/Local", description: "Compile and scaffold modular plugins safely in Rust.", setupNotes: "Managed by plugin_forge.rs.", angelZeroPythonCompatible: true, multiStackNote: "Rust / JS" },
  { id: "m5", name: "Tauri Windows .exe Packager", department: "MAKE", toolType: "CLI/Local", description: "Produces signed/unsigned Windows installer via npm run tauri build.", setupNotes: "Idempotency-guarded + Approval Gate.", angelZeroPythonCompatible: true, multiStackNote: "Windows Desktop" },
  { id: "m6", name: "PyInstaller External Packager", department: "MAKE", toolType: "CLI/Local", description: "Packages external Python projects into standalone .exe.", setupNotes: "External projects only; gated.", angelZeroPythonCompatible: false, multiStackNote: "External Python Only" },
  { id: "m7", name: "Skill Engine Transpiler", department: "MAKE", toolType: "Skill/Plugin", description: "Converts reusable skill definitions into executable steps.", setupNotes: "Managed in skillEngine.ts.", angelZeroPythonCompatible: true, multiStackNote: "TypeScript" },
  { id: "m8", name: "Device Sync & Call Bridge", department: "MAKE", toolType: "Web/API", description: "Cross-device relay between Windows and Android companion.", setupNotes: "Configured in Control Center.", angelZeroPythonCompatible: true, multiStackNote: "Supabase / Relay" },

  // RUN (9)
  { id: "r1", name: "Code Review / Checker", department: "RUN", toolType: "Skill/Plugin", description: "P0/P1/P2 severity audit, AGENTS.md check, max 3 loops.", setupNotes: "Runs on checker_security_offline route.", angelZeroPythonCompatible: true, multiStackNote: "Offline-First QA" },
  { id: "r2", name: "Security / VAPT Advisor", department: "RUN", toolType: "Skill/Plugin", description: "Authorized Recon, Web/API, Auth/Secrets & Dependency hygiene.", setupNotes: "Mapped to Security Team + Approval Gate.", angelZeroPythonCompatible: true, multiStackNote: "Audit Reference" },
  { id: "r3", name: "CyberShield Smart Firewall", department: "RUN", toolType: "CLI/Local", description: "Download sentry, quarantine vault & network lockdown.", setupNotes: "Backed by smart_firewall.rs & aegis_av.rs.", angelZeroPythonCompatible: true, multiStackNote: "Rust Native" },
  { id: "r4", name: "OS Doctor & Diagnostics", department: "RUN", toolType: "CLI/Local", description: "System health, runtime checks & environment verification.", setupNotes: "Backed by os_doctor.rs.", angelZeroPythonCompatible: true, multiStackNote: "Windows Native" },
  { id: "r5", name: "Action Idempotency Guard", department: "RUN", toolType: "CLI/Local", description: "Prevents duplicate builds, writes, and shell executions.", setupNotes: "Uses audit_log.json idempotency_key.", angelZeroPythonCompatible: true, multiStackNote: "Rust Guard" },
  { id: "r6", name: "Action Approval Gate", department: "RUN", toolType: "Skill/Plugin", description: "Default allow_actions=false; requires Allow Once per side effect.", setupNotes: "Enforced in Rust & UI modals.", angelZeroPythonCompatible: true, multiStackNote: "Safety Invariant" },
  { id: "r7", name: "Scheduler & Reminders", department: "RUN", toolType: "CLI/Local", description: "Background local task scheduler without Python.", setupNotes: "Backed by scheduler.rs.", angelZeroPythonCompatible: true, multiStackNote: "Rust Async" },
  { id: "r8", name: "Model Router & Health Check", department: "RUN", toolType: "Web/API", description: "Separates Online Main Angel from Offline Teams + Custom URLs.", setupNotes: "Configured in AI Brain Control Center.", angelZeroPythonCompatible: true, multiStackNote: "Gemini / Ollama / Local" },
  { id: "r9", name: "Local Clock & Date Utility", department: "RUN", toolType: "Skill/Plugin", description: "Zero-latency deterministic Tamil & English time/date replies.", setupNotes: "Handled in quickUtilities.ts.", angelZeroPythonCompatible: true, multiStackNote: "Zero-API Cost" },
];

export interface VaptChecklistCategory {
  id: string;
  title: string;
  focus: string;
  checks: string[];
}

export const VAPT_CHECKLIST_CATEGORIES: VaptChecklistCategory[] = [
  {
    id: "recon",
    title: "1. Authorized Recon & Attack Surface",
    focus: "Scope boundaries, exposed ports, local endpoints, and Second Brain _raw read-only integrity.",
    checks: [
      "Verify target scope & explicit authorization before scanning any endpoint.",
      "Ensure local Ollama/custom endpoints bind to 127.0.0.1 unless intentionally exposed.",
      "Confirm telemetry=false and raw_read_only=true in safety.json.",
    ],
  },
  {
    id: "web_api",
    title: "2. Web, IPC & API Hygiene",
    focus: "Input validation, path traversal blocking, SSRF/custom endpoint URL checks, and prompt-injection defense.",
    checks: [
      "Block '..' path traversal and absolute paths outside workspace/Second Brain.",
      "Sanitize shell arguments and reject destructive disk/system commands.",
      "Validate custom endpoint baseUrl schemes (http/https only).",
    ],
  },
  {
    id: "auth_secrets",
    title: "3. Auth, Secrets & Key Protection",
    focus: "API key storage, masked UI inputs, zero hardcoded credentials in source or logs.",
    checks: [
      "Never log Gemini or custom endpoint API keys into audit_log.json or chat output.",
      "Reuse existing AI Brain keys securely without duplicating secrets in plain markdown.",
      "Require explicit Action Approval Gate for every sensitive write or packaging command.",
    ],
  },
  {
    id: "config_deps",
    title: "4. Config, Dependencies & Idempotency",
    focus: "Zero-Python compliance inside Angel, Cargo/npm hygiene, and duplicate-execution protection.",
    checks: [
      "Confirm Zero-Python inside Project_Angel_Tauri (Rust + Tauri + React/TS only).",
      "Assign unique/deterministic idempotency_key to builds, file writes, and shell runs.",
      "Verify tsc -b, vite build, and cargo check pass with zero errors.",
    ],
  },
];

export interface OpenAlternativeItem {
  id: string;
  name: string;
  replaces: string;
  category: string;
  license: string;
  selfHosted: boolean;
  tags: string[];
  summaryTa: string;
}

export const OPEN_ALTERNATIVES_DIRECTORY: OpenAlternativeItem[] = [
  { id: "oa1", name: "Ollama", replaces: "Cloud LLM APIs", category: "Local AI", license: "MIT", selfHosted: true, tags: ["llm", "offline", "local"], summaryTa: "உங்கள் கணினியிலேயே Offline Brain மாடல்களை இயக்க உதவும் இலவச open-source கருவி." },
  { id: "oa2", name: "Tauri v2", replaces: "Electron", category: "Desktop Framework", license: "MIT / Apache-2.0", selfHosted: true, tags: ["rust", "desktop", "lightweight"], summaryTa: "Rust அடிப்படையில் மிகக் குறைந்த RAM-ல் இயங்கும் பாதுகாப்பான டெஸ்க்டாப் செயலி கட்டமைப்பு." },
  { id: "oa3", name: "Supabase", replaces: "Firebase", category: "Backend / Auth", license: "Apache-2.0", selfHosted: true, tags: ["postgres", "auth", "realtime"], summaryTa: "PostgreSQL அடிப்படையிலான open-source தரவுத்தளம் மற்றும் அங்கீகார சேவை." },
  { id: "oa4", name: "Penpot", replaces: "Figma", category: "UI/UX Design", license: "MPL-2.0", selfHosted: true, tags: ["design", "ui", "svg"], summaryTa: "Self-host செய்யக்கூடிய open-source UI/UX வடிவமைப்பு & prototyping தளம்." },
  { id: "oa5", name: "n8n", replaces: "Zapier", category: "Automation", license: "Sustainable Use", selfHosted: true, tags: ["workflow", "automation", "mcp"], summaryTa: "தனிப்பட்ட сервер/கணினியில் workflow-களை இணைக்கும் self-hosted தானியங்கி கருவி." },
  { id: "oa6", name: "Gitea / Forgejo", replaces: "GitHub Enterprise", category: "Code Hosting", license: "MIT / GPL-3.0", selfHosted: true, tags: ["git", "ci", "lightweight"], summaryTa: "குறைந்த வளத்தில் இயங்கும் தனிப்பட்ட Git சேவையகம்." },
  { id: "oa7", name: "OpenStreetMap + Leaflet", replaces: "Google Maps API", category: "Maps & Telemetry", license: "BSD-2-Clause / ODbL", selfHosted: true, tags: ["map", "satellite", "gis"], summaryTa: "API கட்டணமின்றி வரைபடம் மற்றும் இருப்பிடத் தகவல்களைக் காட்டும் open-source தீர்வு." },
  { id: "oa8", name: "Coolify", replaces: "Vercel / Heroku", category: "Deployment", license: "Apache-2.0", selfHosted: true, tags: ["docker", "hosting", "paas"], summaryTa: "உங்கள் சொந்த VPS-ல் செயலிகளை எளிதாக deploy செய்ய உதவும் open-source PaaS." },
];

export interface ReplicaRunResult {
  ok: boolean;
  needsEscalationApproval: boolean;
  outputTa: string;
}

export async function runReplicaStage(
  stage: ReplicaStageSpec,
  targetIdea: string,
  brain: CloudBrainService,
  allowOnlineEscalation = false
): Promise<ReplicaRunResult> {
  const res = await askRoutedBrain(
    "team_offline",
    `You are executing Clean-Room Replica Pipeline Stage "${stage.label}".
Target Feature/App Idea: ${targetIdea}
STRICT CLEAN-ROOM RULE: Rebuild user flows and architecture cleanly from scratch. NEVER copy proprietary code, trademarks, or unauthorized assets.
For Project Angel itself: Zero-Python (Rust + Tauri v2 + React 19 + TS). For new external projects: any required stack is allowed.
Provide concise, actionable Tamil output for this stage.`,
    brain,
    { allowOnlineEscalation }
  );

  if (!res.ok) {
    return {
      ok: false,
      needsEscalationApproval: res.needsEscalationApproval,
      outputTa: res.errorTa || "ஆஃப்லைன் மூளை கிடைக்கவில்லை.",
    };
  }
  return { ok: true, needsEscalationApproval: false, outputTa: res.text };
}

export async function runCodeReviewChecker(
  snippetOrGoal: string,
  revisionAttempt: number,
  brain: CloudBrainService,
  allowOnlineEscalation = false
): Promise<ReplicaRunResult> {
  const boundedAttempt = Math.min(Math.max(revisionAttempt, 1), 3);
  const res = await askRoutedBrain(
    "checker_security_offline",
    `You are the Code Review / Checker Role (Revision ${boundedAttempt}/3 max cap).
Review Target: ${snippetOrGoal}
Check:
1. Bug risks & edge cases
2. TypeScript / Rust build & type health
3. Scope adherence & AGENTS.md / _raw read-only compliance
Tag findings strictly with [P0], [P1], or [P2] and give a clear Tamil PASS / NEEDS_FIX verdict.`,
    brain,
    { allowOnlineEscalation }
  );
  if (!res.ok) {
    return {
      ok: false,
      needsEscalationApproval: res.needsEscalationApproval,
      outputTa: res.errorTa || "Checker ஆஃப்லைன் மூளை கிடைக்கவில்லை.",
    };
  }
  return { ok: true, needsEscalationApproval: false, outputTa: res.text };
}

export async function runSecurityVaptAudit(
  auditTarget: string,
  brain: CloudBrainService,
  allowOnlineEscalation = false
): Promise<ReplicaRunResult> {
  const res = await askRoutedBrain(
    "checker_security_offline",
    `You are the Security / VAPT Advisor for authorized defensive auditing.
Target / Scope: ${auditTarget}
Evaluate against: Recon & local binding, Web/API & path traversal safety, Auth/Secret hygiene (no exposed API keys), and Dependency/Idempotency/Action Approval Gate guardrails.
Reply concisely in natural TAMIL with safe defensive recommendations.`,
    brain,
    { allowOnlineEscalation }
  );
  if (!res.ok) {
    return {
      ok: false,
      needsEscalationApproval: res.needsEscalationApproval,
      outputTa: res.errorTa || "Security/VAPT ஆஃப்லைன் மூளை கிடைக்கவில்லை.",
    };
  }
  return { ok: true, needsEscalationApproval: false, outputTa: res.text };
}

export async function saveOpenAlternativeResearchNote(
  item: OpenAlternativeItem,
  allowOnce: boolean
): Promise<string> {
  const fileName = `openalternative_${item.id}.md`;
  const content = `# ${item.name} (Replaces ${item.replaces})\n\n- Category: ${item.category}\n- License: ${item.license}\n- Self-Hosted: ${item.selfHosted}\n- Tags: ${item.tags.join(", ")}\n\n## Tamil Summary\n${item.summaryTa}\n`;
  const key = `research_write_${item.id}`;
  return angelAgentClient.writeSecondBrainResearch(fileName, content, allowOnce, key);
}
