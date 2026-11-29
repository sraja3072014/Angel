import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Compass,
  FileSearch,
  Layers,
  Play,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { CloudBrainService } from "../services/cloudBrain";
import {
  CATALOG_42_TOOLS,
  OPEN_ALTERNATIVES_DIRECTORY,
  OpenAlternativeItem,
  REPLICA_PIPELINE_STAGES,
  ReplicaStageId,
  runCodeReviewChecker,
  runReplicaStage,
  runSecurityVaptAudit,
  saveOpenAlternativeResearchNote,
  ToolDepartment,
  VAPT_CHECKLIST_CATEGORIES,
} from "../services/angelReplicaAndTools";

type SuiteTab = "replica" | "catalog42" | "checker" | "vapt" | "openalt";

export function AngelToolsSuite({
  onClose,
  brain,
}: {
  onClose: () => void;
  brain: CloudBrainService;
}) {
  const [activeTab, setActiveTab] = useState<SuiteTab>("replica");
  const [busy, setBusy] = useState(false);

  // 1. Replica Pipeline state
  const [replicaIdea, setReplicaIdea] = useState("");
  const [currentStageIdx, setCurrentStageIdx] = useState(0);
  const [replicaOutputs, setReplicaOutputs] = useState<Partial<Record<ReplicaStageId, string>>>({});
  const [replicaEscalation, setReplicaEscalation] = useState<string>("");
  const [replicaAwaitingApproval, setReplicaAwaitingApproval] = useState(false);

  // 2. 42 Tools Catalog state
  const [deptFilter, setDeptFilter] = useState<"ALL" | ToolDepartment>("ALL");
  const [toolSearch, setToolSearch] = useState("");

  // 3. Code Review / Checker state
  const [reviewInput, setReviewInput] = useState("");
  const [reviewAttempt, setReviewAttempt] = useState(1);
  const [reviewOutput, setReviewOutput] = useState("");
  const [reviewEscalation, setReviewEscalation] = useState("");

  // 4. Security / VAPT state
  const [vaptTarget, setVaptTarget] = useState("");
  const [vaptOutput, setVaptOutput] = useState("");
  const [vaptEscalation, setVaptEscalation] = useState("");

  // 5. OpenAlternative state
  const [altSearch, setAltSearch] = useState("");
  const [pendingResearchItem, setPendingResearchItem] = useState<OpenAlternativeItem | null>(null);
  const [researchSaveStatus, setResearchSaveStatus] = useState("");

  const filteredTools = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    return CATALOG_42_TOOLS.filter((t) => {
      if (deptFilter !== "ALL" && t.department !== deptFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.toolType.toLowerCase().includes(q)
      );
    });
  }, [deptFilter, toolSearch]);

  const filteredAlternatives = useMemo(() => {
    const q = altSearch.trim().toLowerCase();
    return OPEN_ALTERNATIVES_DIRECTORY.filter((item) => {
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.replaces.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [altSearch]);

  const executeReplicaStage = async (idx: number, allowOnline = false) => {
    const stage = REPLICA_PIPELINE_STAGES[idx];
    if (!stage || !replicaIdea.trim()) return;
    setBusy(true);
    setReplicaEscalation("");
    setReplicaAwaitingApproval(false);
    try {
      const res = await runReplicaStage(stage, replicaIdea.trim(), brain, allowOnline);
      if (!res.ok && res.needsEscalationApproval) {
        setReplicaEscalation(res.outputTa);
        return;
      }
      setReplicaOutputs((prev) => ({ ...prev, [stage.id]: res.outputTa }));
      if (stage.requiresUserApproval && idx < REPLICA_PIPELINE_STAGES.length - 1) {
        setReplicaAwaitingApproval(true);
      } else if (idx < REPLICA_PIPELINE_STAGES.length - 1) {
        setCurrentStageIdx(idx + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunChecker = async (allowOnline = false) => {
    if (!reviewInput.trim() || busy) return;
    setBusy(true);
    setReviewEscalation("");
    try {
      const res = await runCodeReviewChecker(reviewInput.trim(), reviewAttempt, brain, allowOnline);
      if (!res.ok && res.needsEscalationApproval) {
        setReviewEscalation(res.outputTa);
        return;
      }
      setReviewOutput(res.outputTa);
      if (/NEEDS_FIX/i.test(res.outputTa) && reviewAttempt < 3) {
        setReviewAttempt((a) => Math.min(a + 1, 3));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunVapt = async (allowOnline = false) => {
    if (!vaptTarget.trim() || busy) return;
    setBusy(true);
    setVaptEscalation("");
    try {
      const res = await runSecurityVaptAudit(vaptTarget.trim(), brain, allowOnline);
      if (!res.ok && res.needsEscalationApproval) {
        setVaptEscalation(res.outputTa);
        return;
      }
      setVaptOutput(res.outputTa);
    } finally {
      setBusy(false);
    }
  };

  const handleApproveSaveResearch = async () => {
    if (!pendingResearchItem) return;
    const item = pendingResearchItem;
    setPendingResearchItem(null);
    setBusy(true);
    try {
      const savedPath = await saveOpenAlternativeResearchNote(item, true);
      setResearchSaveStatus(`சேமிக்கப்பட்டது: ${savedPath}`);
    } catch (err: any) {
      setResearchSaveStatus(`பிழை: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: SuiteTab; label: string; icon: typeof Layers }> = [
    { id: "replica", label: "Replica Pipeline", icon: Layers },
    { id: "catalog42", label: `42 Tools (${CATALOG_42_TOOLS.length})`, icon: Wrench },
    { id: "checker", label: "Code Review / Checker", icon: FileSearch },
    { id: "vapt", label: "Security / VAPT", icon: ShieldCheck },
    { id: "openalt", label: "OpenAlternative", icon: Compass },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[88vh] rounded-3xl bg-slate-950/92 backdrop-blur-2xl border border-cyan-400/35 shadow-[0_25px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="text-sm font-extrabold tracking-wide text-white flex items-center gap-2">
              <span>Angel Tools Suite (Clean-Room &amp; Offline-First)</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
                Zero-Python Core
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              Replica Workflow · 42 Tools Catalog · Code Review / Checker · Security / VAPT · OpenAlternative
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-300 hover:text-rose-200 transition"
          >
            <X size={15} />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-5 py-2.5 border-b border-slate-800/60 flex items-center gap-2 overflow-x-auto shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 shrink-0 transition ${
                  active
                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                    : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body (Invisible Scrollbars) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* 1. REPLICA PIPELINE */}
          {activeTab === "replica" && (
            <div className="space-y-4">
              <div className="p-3 rounded-2xl bg-cyan-950/25 border border-cyan-400/25 text-[11px] text-cyan-100">
                Clean-Room விதி: எந்தவொரு தனியுரிமைக் குறியீட்டையும் அல்லது வர்த்தக முத்திரையையும் நகலெடுக்காமல், பயனர் ஓட்டத்தை (user flow) புதிதாக உருவாக்கும் 8-நிலை கட்டமைப்பு (Offline Brain First).
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={replicaIdea}
                  onChange={(e) => setReplicaIdea(e.target.value)}
                  placeholder="புதிதாக உருவாக்க வேண்டிய செயலி/அம்ச யோசனையை உள்ளிடவும்..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  disabled={busy || !replicaIdea.trim()}
                  onClick={() => executeReplicaStage(currentStageIdx, false)}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-extrabold flex items-center gap-1.5"
                >
                  <Play size={13} />
                  <span>Run Stage {currentStageIdx + 1}</span>
                </button>
              </div>

              {replicaEscalation && (
                <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-amber-200">{replicaEscalation}</span>
                  <button
                    type="button"
                    onClick={() => executeReplicaStage(currentStageIdx, true)}
                    className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold"
                  >
                    Approve Online Escalation
                  </button>
                </div>
              )}

              {replicaAwaitingApproval && (
                <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-400/50 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-emerald-200">
                    Stage {currentStageIdx + 1} ({REPLICA_PIPELINE_STAGES[currentStageIdx]?.label}) பயனர் ஒப்புதலுக்காகக் காத்திருக்கிறது.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReplicaAwaitingApproval(false);
                      setCurrentStageIdx((i) => Math.min(i + 1, REPLICA_PIPELINE_STAGES.length - 1));
                    }}
                    className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold flex items-center gap-1"
                  >
                    <Check size={12} /> Approve &amp; Next Stage
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {REPLICA_PIPELINE_STAGES.map((st, idx) => {
                  const out = replicaOutputs[st.id];
                  const isCurrent = idx === currentStageIdx;
                  return (
                    <div
                      key={st.id}
                      onClick={() => setCurrentStageIdx(idx)}
                      className={`p-3 rounded-2xl border cursor-pointer transition space-y-1 ${
                        isCurrent
                          ? "bg-cyan-950/35 border-cyan-400/50"
                          : "bg-white/5 border-white/10 hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{st.label}</span>
                        <span className="text-[10px] font-mono text-cyan-300">
                          {out ? "Done" : st.requiresUserApproval ? "Approval Gate" : "Ready"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">{st.summaryTa}</div>
                      {out && (
                        <div className="text-[11px] text-slate-200 whitespace-pre-wrap pt-1 border-t border-white/10">
                          {out}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. 42 TOOLS CATALOG */}
          {activeTab === "catalog42" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(["ALL", "BUILD", "DESIGN", "GROW", "MAKE", "RUN"] as const).map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setDeptFilter(dept)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        deptFilter === dept
                          ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                          : "bg-white/5 border-white/10 text-slate-400"
                      }`}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
                <div className="relative w-64">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    value={toolSearch}
                    onChange={(e) => setToolSearch(e.target.value)}
                    placeholder="Search 42 tools..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-white">{tool.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono bg-cyan-500/15 text-cyan-200">
                        {tool.department}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 text-[9.5px] font-mono">
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                        {tool.toolType}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded ${
                          tool.angelZeroPythonCompatible
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-purple-500/20 text-purple-200"
                        }`}
                      >
                        {tool.angelZeroPythonCompatible ? "Zero-Python OK" : tool.multiStackNote}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">{tool.description}</div>
                    <div className="text-[10px] text-slate-500">{tool.setupNotes}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. CODE REVIEW / CHECKER */}
          {activeTab === "checker" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <CheckCircle2 size={15} /> Code Review / Checker (Max 3 Revision Loops · P0/P1/P2)
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 font-mono text-[10.5px]">
                  Attempt {reviewAttempt}/3
                </span>
              </div>
              <textarea
                rows={4}
                value={reviewInput}
                onChange={(e) => setReviewInput(e.target.value)}
                placeholder="சரிபார்க்க வேண்டிய கோப்புப் பெயர், diff, அல்லது அம்ச விளக்கத்தை உள்ளிடவும்..."
                className="w-full p-3 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy || !reviewInput.trim()}
                  onClick={() => handleRunChecker(false)}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-extrabold"
                >
                  Run Offline Checker
                </button>
                <button
                  type="button"
                  onClick={() => setReviewAttempt(1)}
                  className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300"
                >
                  Reset Loop Counter
                </button>
              </div>
              {reviewEscalation && (
                <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-amber-200">{reviewEscalation}</span>
                  <button
                    type="button"
                    onClick={() => handleRunChecker(true)}
                    className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold"
                  >
                    Approve Online Escalation
                  </button>
                </div>
              )}
              {reviewOutput && (
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 whitespace-pre-wrap text-slate-200">
                  {reviewOutput}
                </div>
              )}
            </div>
          )}

          {/* 4. SECURITY / VAPT */}
          {activeTab === "vapt" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {VAPT_CHECKLIST_CATEGORIES.map((cat) => (
                  <div
                    key={cat.id}
                    className="p-3.5 rounded-2xl bg-emerald-950/20 border border-emerald-400/25 space-y-1.5"
                  >
                    <div className="font-bold text-emerald-300">{cat.title}</div>
                    <div className="text-[11px] text-slate-400">{cat.focus}</div>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-200">
                      {cat.checks.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={vaptTarget}
                  onChange={(e) => setVaptTarget(e.target.value)}
                  placeholder="அங்கீகரிக்கப்பட்ட Security / VAPT தணிக்கை இலக்கை உள்ளிடவும் (எ.கா. Local Endpoints, Auth Guardrails)..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  disabled={busy || !vaptTarget.trim()}
                  onClick={() => handleRunVapt(false)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold"
                >
                  Run Security Audit
                </button>
              </div>
              {vaptEscalation && (
                <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-amber-200">{vaptEscalation}</span>
                  <button
                    type="button"
                    onClick={() => handleRunVapt(true)}
                    className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold"
                  >
                    Approve Online Escalation
                  </button>
                </div>
              )}
              {vaptOutput && (
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 whitespace-pre-wrap text-slate-200">
                  {vaptOutput}
                </div>
              )}
            </div>
          )}

          {/* 5. OPENALTERNATIVE EXPLORER */}
          {activeTab === "openalt" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative w-72">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    value={altSearch}
                    onChange={(e) => setAltSearch(e.target.value)}
                    placeholder="Search open-source alternatives..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                {researchSaveStatus && (
                  <span className="text-[11px] font-mono text-emerald-300">{researchSaveStatus}</span>
                )}
              </div>

              {pendingResearchItem && (
                <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-amber-200 flex items-center gap-1.5">
                    <ShieldAlert size={14} />
                    <span>
                      Action Approval Gate: Save <b>{pendingResearchItem.name}</b> to{" "}
                      <code>Documents/Project_Angel_Brain/_research/</code>?
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleApproveSaveResearch}
                      className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                    >
                      Allow Once
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingResearchItem(null)}
                      className="px-3 py-1 rounded-lg bg-white/10 text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredAlternatives.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-extrabold text-white">{item.name}</span>{" "}
                        <span className="text-[10.5px] text-slate-400">
                          (Replaces {item.replaces})
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono bg-emerald-500/20 text-emerald-300">
                        {item.license}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">{item.summaryTa}</div>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex gap-1">
                        {item.tags.map((t) => (
                          <span key={t} className="px-1.5 py-0.5 rounded bg-white/10 text-[9.5px] text-slate-400">
                            #{t}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingResearchItem(item)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[10.5px] font-bold flex items-center gap-1"
                      >
                        <Save size={11} /> Save to _research
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
