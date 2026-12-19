import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  GitBranch,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  AgencySpecialist,
  deleteCustomSpecialist,
  fetchAndImportGithubSpecialist,
  fetchGithubAgencyMarkdownIndex,
  getAllSpecialists,
  GithubMarkdownFileEntry,
  importCustomMarkdownSpecialist,
  isAutoMatchSpecialistEnabled,
  loadCachedGithubIndex,
  setActiveSpecialist,
  setAutoMatchSpecialistEnabled,
} from "../services/agencyAgentsService";
import { CloudBrainService } from "../services/cloudBrain";

interface AgencyHubModalProps {
  open: boolean;
  onClose: () => void;
  activeSpecialist: AgencySpecialist | null;
  onSpecialistActivated: (s: AgencySpecialist | null) => void;
  onSendPipelineResultToChat?: (summary: string) => void;
  brain: CloudBrainService;
}

export function AgencyHubModal({
  open,
  onClose,
  activeSpecialist,
  onSpecialistActivated,
  onSendPipelineResultToChat,
  brain,
}: AgencyHubModalProps) {
  const [tab, setTab] = useState<"roster" | "pipeline" | "import">("roster");
  const [specialists, setSpecialists] = useState<AgencySpecialist[]>(() => getAllSpecialists());
  const [cachedIndex, setCachedIndex] = useState<GithubMarkdownFileEntry[]>(() =>
    loadCachedGithubIndex()
  );
  const [autoMatch, setAutoMatch] = useState<boolean>(() => isAutoMatchSpecialistEnabled());
  const [syncingIndex, setSyncingIndex] = useState(false);
  const [activatingPath, setActivatingPath] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [previewRole, setPreviewRole] = useState<AgencySpecialist | null>(null);

  // Multi-Agent Pipeline State (Approval-First: allow_actions = false)
  const [pipelineRoles, setPipelineRoles] = useState<AgencySpecialist[]>([]);
  const [pipelineBrief, setPipelineBrief] = useState("");
  const [pipelineStepIdx, setPipelineStepIdx] = useState<number>(-1);
  const [pipelineOutputs, setPipelineOutputs] = useState<Array<{ role: string; output: string }>>([]);
  const [pipelineBusy, setPipelineBusy] = useState(false);
  const [awaitingStepApproval, setAwaitingStepApproval] = useState(false);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  // Import .md & GitHub Repo Fetch State
  const [pasteName, setPasteName] = useState("");
  const [pasteCategory, setPasteCategory] = useState("Custom");
  const [pasteMarkdown, setPasteMarkdown] = useState("");
  const [githubRepo, setGithubRepo] = useState("msitarzewski/agency-agents");
  const [githubFiles, setGithubFiles] = useState<GithubMarkdownFileEntry[]>([]);
  const [loadingGithub, setLoadingGithub] = useState(false);
  const [importingPath, setImportingPath] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const categories = useMemo(() => {
    const cats = new Set<string>(["All"]);
    for (const s of specialists) cats.add(s.category);
    for (const entry of cachedIndex) cats.add(entry.category);
    return Array.from(cats);
  }, [specialists, cachedIndex]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return specialists.filter((s) => {
      if (selectedCategory !== "All" && s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [specialists, search, selectedCategory]);

  const filteredRemote = useMemo(() => {
    const importedPaths = new Set(specialists.map((s) => s.repoPath).filter(Boolean));
    const q = search.trim().toLowerCase();
    return cachedIndex
      .filter((entry) => !importedPaths.has(`${entry.repoSlug || "msitarzewski/agency-agents"}/${entry.path}`))
      .filter((entry) => {
        if (selectedCategory !== "All" && entry.category !== selectedCategory) return false;
        if (!q) return true;
        return (
          entry.name.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q) ||
          entry.path.toLowerCase().includes(q)
        );
      })
      .slice(0, 80);
  }, [cachedIndex, specialists, search, selectedCategory]);

  if (!open) return null;

  const refreshList = () => setSpecialists(getAllSpecialists());

  const runPipelineStep = async (stepIndex: number, accumulatedOutputs: Array<{ role: string; output: string }>) => {
    const role = pipelineRoles[stepIndex];
    if (!role) return;
    setPipelineBusy(true);
    setAwaitingStepApproval(false);
    setPipelineError(null);
    setPipelineStepIdx(stepIndex);

    try {
      const priorContext =
        accumulatedOutputs.length > 0
          ? `\n\nPrevious Specialist Outputs:\n${accumulatedOutputs
              .map((o) => `### ${o.role}\n${o.output}`)
              .join("\n\n")}`
          : "";

      const reply = await brain.askGemini(
        `Project Brief: ${pipelineBrief}${priorContext}\n\nExecute your specialist role (${role.name}) concisely and deliver actionable output.`,
        {
          skipCache: true,
          systemInstructionOverride: role.markdown,
        }
      );

      const nextOutputs = [...accumulatedOutputs, { role: role.name, output: reply }];
      setPipelineOutputs(nextOutputs);

      if (stepIndex + 1 < pipelineRoles.length) {
        // Approval-first gate before transitioning to the next specialist
        setAwaitingStepApproval(true);
      } else {
        setPipelineStepIdx(-1);
        setAwaitingStepApproval(false);
      }
    } catch (err: any) {
      setPipelineError(err?.message || String(err));
    } finally {
      setPipelineBusy(false);
    }
  };

  const handleStartPipeline = async () => {
    if (!pipelineBrief.trim() || pipelineRoles.length === 0 || pipelineBusy) return;
    setPipelineOutputs([]);
    await runPipelineStep(0, []);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#04070D]/95 backdrop-blur-2xl flex flex-col text-white pt-[max(env(safe-area-inset-top),24px)] pb-[max(env(safe-area-inset-bottom),12px)]">
      {/* Sticky Top Header with ← Back */}
      <header className="px-4 py-3 border-b border-white/10 bg-slate-950/75 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-cyan-200 transition cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <div className="flex items-center gap-2">
            <Users size={16} className="text-cyan-400" />
            <span className="text-xs sm:text-sm font-black tracking-wide">
              Agency Specialists Hub (Markdown AI Roles)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "roster", label: "Specialists" },
              { id: "pipeline", label: `Pipeline (${pipelineRoles.length})` },
              { id: "import", label: "Import .md / GitHub" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                tab === t.id
                  ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                  : "bg-white/5 border-white/10 text-slate-300 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 max-w-5xl w-full mx-auto space-y-4">
        {activeSpecialist && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
              <span>
                Active Persona: <strong className="text-emerald-200">{activeSpecialist.name}</strong> ({activeSpecialist.category})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveSpecialist(null);
                onSpecialistActivated(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-200 cursor-pointer"
            >
              Clear Persona
            </button>
          </div>
        )}

        {tab === "roster" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-white/[0.03] border border-white/10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoMatch;
                    setAutoMatch(next);
                    setAutoMatchSpecialistEnabled(next);
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-extrabold transition cursor-pointer ${
                    autoMatch
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                      : "bg-white/5 border-white/15 text-slate-300"
                  }`}
                >
                  Auto-Match Expert: {autoMatch ? "ON" : "OFF"}
                </button>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Automatically picks the right specialist for coding, SEO, marketing, or QA
                </span>
              </div>
              <button
                type="button"
                disabled={syncingIndex}
                onClick={async () => {
                  setSyncingIndex(true);
                  try {
                    const entries = await fetchGithubAgencyMarkdownIndex(githubRepo);
                    setCachedIndex(entries);
                  } catch (err: any) {
                    setImportStatus(err?.message || String(err));
                  } finally {
                    setSyncingIndex(false);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {syncingIndex ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                <span>
                  {cachedIndex.length > 0
                    ? `Synced (${cachedIndex.length} Roles)`
                    : "Load 230+ GitHub Roles"}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search specialists (e.g., Content Creator, SEO, Frontend)..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border transition cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                        : "bg-white/5 border-white/10 text-slate-300"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filtered.map((role) => {
                const isActive = activeSpecialist?.id === role.id;
                const inPipeline = pipelineRoles.some((p) => p.id === role.id);
                return (
                  <div
                    key={role.id}
                    className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-3 transition ${
                      isActive
                        ? "bg-emerald-500/15 border-emerald-400/50"
                        : "bg-white/[0.04] border-white/10 hover:border-cyan-400/35"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-extrabold text-white">{role.name}</div>
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 text-[9.5px] font-mono shrink-0">
                          {role.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 line-clamp-2">{role.description}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSpecialist(role);
                          onSpecialistActivated(role);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[10.5px] font-black cursor-pointer"
                      >
                        {isActive ? "Active" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!inPipeline) setPipelineRoles((prev) => [...prev, role]);
                          setTab("pipeline");
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-bold text-slate-200 cursor-pointer"
                      >
                        {inPipeline ? "In Pipeline" : "+ Pipeline"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewRole(previewRole?.id === role.id ? null : role)}
                        className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        .md
                      </button>
                      {role.source !== "builtin" && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteCustomSpecialist(role.id);
                            refreshList();
                          }}
                          className="ml-auto p-1 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                          title="Delete custom role"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>

                    {previewRole?.id === role.id && (
                      <pre className="p-2 rounded-xl bg-black/60 border border-white/10 text-[10px] font-mono text-cyan-100 whitespace-pre-wrap max-h-36 overflow-auto">
                        {role.markdown}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredRemote.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  On-Demand GitHub Registry ({filteredRemote.length} shown of {cachedIndex.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {filteredRemote.map((entry) => {
                    const key = `${entry.repoSlug || githubRepo}/${entry.path}`;
                    const busy = activatingPath === key;
                    return (
                      <div
                        key={key}
                        className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate capitalize">
                            {entry.name}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {entry.category}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setActivatingPath(key);
                            try {
                              const loaded = await fetchAndImportGithubSpecialist(
                                entry.repoSlug || githubRepo,
                                entry.path,
                                entry.category
                              );
                              refreshList();
                              setActiveSpecialist(loaded);
                              onSpecialistActivated(loaded);
                              onClose();
                            } finally {
                              setActivatingPath(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-100 text-[10.5px] font-bold shrink-0 cursor-pointer"
                        >
                          {busy ? "..." : "Fetch & Use"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "pipeline" && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-cyan-400/30 space-y-3">
              <div className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                <Sparkles size={14} />
                <span>Multi-Agent Workflow Pipeline (Approval-First Gated)</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {pipelineRoles.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    Add specialists from the Specialists tab (e.g., Content Creator → Frontend Developer → SEO Specialist).
                  </span>
                ) : (
                  pipelineRoles.map((r, i) => (
                    <div
                      key={`${r.id}_${i}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-[11px] font-bold text-cyan-100"
                    >
                      <span>
                        {i + 1}. {r.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPipelineRoles((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-cyan-300 hover:text-white"
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>

              <textarea
                rows={3}
                value={pipelineBrief}
                onChange={(e) => setPipelineBrief(e.target.value)}
                placeholder="Enter project brief for the chained specialists..."
                className="w-full rounded-xl bg-black/50 border border-white/15 p-3 text-xs text-white focus:outline-none focus:border-cyan-400"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pipelineBusy || pipelineRoles.length === 0 || !pipelineBrief.trim()}
                  onClick={handleStartPipeline}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {pipelineBusy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  <span>{pipelineBusy ? `Running Step ${pipelineStepIdx + 1}...` : "Start Pipeline"}</span>
                </button>
              </div>

              {pipelineError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200">
                  {pipelineError}
                </div>
              )}

              {awaitingStepApproval && pipelineStepIdx + 1 < pipelineRoles.length && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/45 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-200">
                    Step {pipelineStepIdx + 1} complete. Approve transition to Step {pipelineStepIdx + 2}:{" "}
                    <strong>{pipelineRoles[pipelineStepIdx + 1].name}</strong>?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => runPipelineStep(pipelineStepIdx + 1, pipelineOutputs)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black cursor-pointer"
                    >
                      [ APPROVE &amp; RUN NEXT STEP ]
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAwaitingStepApproval(false);
                        setPipelineStepIdx(-1);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/10 text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      [ STOP ]
                    </button>
                  </div>
                </div>
              )}
            </div>

            {pipelineOutputs.length > 0 && (
              <div className="space-y-2.5">
                {pipelineOutputs.map((out, idx) => (
                  <div
                    key={`${out.role}_${idx}`}
                    className="p-3.5 rounded-2xl bg-black/50 border border-white/15 space-y-1.5"
                  >
                    <div className="text-xs font-extrabold text-cyan-300">
                      Step {idx + 1}: {out.role}
                    </div>
                    <div className="text-xs text-slate-200 whitespace-pre-wrap">{out.output}</div>
                  </div>
                ))}
                {onSendPipelineResultToChat && !awaitingStepApproval && !pipelineBusy && (
                  <button
                    type="button"
                    onClick={() => {
                      const combined = pipelineOutputs
                        .map((o, i) => `**Step ${i + 1} (${o.role}):**\n${o.output}`)
                        .join("\n\n");
                      onSendPipelineResultToChat(combined);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black cursor-pointer"
                  >
                    Send Full Pipeline Output to Main Chat
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "import" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* GitHub Repo Fetch */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-cyan-400/30 space-y-3">
              <div className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                <GitBranch size={14} />
                <span>Fetch Roles from GitHub Repo (.md)</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="owner/repo (e.g. msitarzewski/agency-agents)"
                  className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={loadingGithub}
                  onClick={async () => {
                    setLoadingGithub(true);
                    setImportStatus(null);
                    try {
                      const list = await fetchGithubAgencyMarkdownIndex(githubRepo);
                      setGithubFiles(list);
                      setImportStatus(`Found ${list.length} Markdown role files in ${githubRepo}.`);
                    } catch (err: any) {
                      setImportStatus(`GitHub fetch error: ${err?.message || err}`);
                    } finally {
                      setLoadingGithub(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                >
                  {loadingGithub ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  <span>Fetch Index</span>
                </button>
              </div>
              {importStatus && <div className="text-[11px] text-emerald-300">{importStatus}</div>}
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {githubFiles.map((gf) => (
                  <div
                    key={gf.path}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-black/45 border border-white/10 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{gf.name}</div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">{gf.path}</div>
                    </div>
                    <button
                      type="button"
                      disabled={importingPath === gf.path}
                      onClick={async () => {
                        setImportingPath(gf.path);
                        try {
                          const imported = await fetchAndImportGithubSpecialist(githubRepo, gf.path, gf.category);
                          refreshList();
                          setImportStatus(`Imported "${imported.name}"!`);
                        } catch (err: any) {
                          setImportStatus(`Import error: ${err?.message || err}`);
                        } finally {
                          setImportingPath(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-[10.5px] font-bold shrink-0 cursor-pointer"
                    >
                      {importingPath === gf.path ? "..." : "Import"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Paste / Import .md Role */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/15 space-y-3">
              <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                <FileText size={14} />
                <span>Paste or Upload Custom .md Role</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={pasteName}
                  onChange={(e) => setPasteName(e.target.value)}
                  placeholder="Role Name (optional)"
                  className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                />
                <input
                  type="text"
                  value={pasteCategory}
                  onChange={(e) => setPasteCategory(e.target.value)}
                  placeholder="Category"
                  className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                />
              </div>
              <textarea
                rows={7}
                value={pasteMarkdown}
                onChange={(e) => setPasteMarkdown(e.target.value)}
                placeholder="# Role Title&#10;Paste Markdown specialist instructions here..."
                className="w-full rounded-xl bg-black/50 border border-white/15 p-3 text-xs font-mono text-white"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 cursor-pointer">
                  Upload .md File
                  <input
                    type="file"
                    accept=".md,.txt,text/markdown"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      f.text().then((txt) => {
                        setPasteMarkdown(txt);
                        if (!pasteName) setPasteName(f.name.replace(/\.md$/i, ""));
                      });
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={!pasteMarkdown.trim()}
                  onClick={() => {
                    const added = importCustomMarkdownSpecialist(
                      pasteMarkdown,
                      pasteName.trim() || undefined,
                      pasteCategory.trim() || "Custom"
                    );
                    refreshList();
                    setPasteMarkdown("");
                    setPasteName("");
                    setImportStatus(`Saved "${added.name}" to Agency Specialists!`);
                    setTab("roster");
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Save Specialist</span>
                </button>
              </div>
            </div>

            {filteredRemote.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  On-Demand GitHub Registry ({filteredRemote.length} shown of {cachedIndex.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {filteredRemote.map((entry) => {
                    const key = `${entry.repoSlug || githubRepo}/${entry.path}`;
                    const busy = activatingPath === key;
                    return (
                      <div
                        key={key}
                        className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate capitalize">
                            {entry.name}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {entry.category}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setActivatingPath(key);
                            try {
                              const loaded = await fetchAndImportGithubSpecialist(
                                entry.repoSlug || githubRepo,
                                entry.path,
                                entry.category
                              );
                              refreshList();
                              setActiveSpecialist(loaded);
                              onSpecialistActivated(loaded);
                              onClose();
                            } finally {
                              setActivatingPath(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-100 text-[10.5px] font-bold shrink-0 cursor-pointer"
                        >
                          {busy ? "..." : "Fetch & Use"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
