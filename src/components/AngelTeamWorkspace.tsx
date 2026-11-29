import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Cpu,
  Layers,
  Package,
  Palette,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { CloudBrainService } from "../services/cloudBrain";
import { angelAgentClient } from "../services/angelAgentClient";
import { UI_DESIGN_STYLES, UiDesignStyle } from "../constants/uiDesignStyles";
import {
  approveDesignAndRunTechLoop,
  buildPackagingIdempotencyKey,
  PmWorkflowState,
  preparePackagingCommand,
  ProjectTargetKind,
  startPmPlanningAndDesign,
} from "../services/angelTeamWorkflow";

interface AngelTeamWorkspaceProps {
  onClose: () => void;
  brain: CloudBrainService;
}

export function AngelTeamWorkspace({ onClose, brain }: AngelTeamWorkspaceProps) {
  const [projectKind, setProjectKind] = useState<ProjectTargetKind>("angel_zero_python");
  const [selectedStyle, setSelectedStyle] = useState<UiDesignStyle>(UI_DESIGN_STYLES[0]);
  const [goalInput, setGoalInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [wfState, setWfState] = useState<PmWorkflowState | null>(null);
  const [pendingPkgTarget, setPendingPkgTarget] = useState<"exe" | "apk" | null>(null);
  const [pkgOutput, setPkgOutput] = useState("");

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim() || busy) return;
    setBusy(true);
    setPkgOutput("");
    try {
      await startPmPlanningAndDesign(goalInput.trim(), projectKind, selectedStyle, brain, (s) =>
        setWfState(s)
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDesign = async () => {
    if (!wfState || busy) return;
    setBusy(true);
    try {
      await approveDesignAndRunTechLoop(wfState, brain, (s) => setWfState(s));
    } finally {
      setBusy(false);
    }
  };

  const handleExecutePackaging = async () => {
    if (!pendingPkgTarget) return;
    const cmd = preparePackagingCommand(projectKind, pendingPkgTarget);
    const target = pendingPkgTarget;
    const idempotencyKey = buildPackagingIdempotencyKey(
      projectKind,
      target,
      wfState?.goal || goalInput || "angel"
    );
    setPendingPkgTarget(null);
    setBusy(true);
    try {
      const res = await angelAgentClient.runShellCommand(cmd, true, idempotencyKey);
      setPkgOutput(
        res.ok
          ? `${target.toUpperCase()} பொதியாக்கம் வெற்றி (${res.duration_ms}ms) [Key: ${idempotencyKey}]: ${(res.stdout || "Done").slice(0, 180)}`
          : `${target.toUpperCase()} பிழை (${res.exit_code}): ${(res.stderr || "Failed").slice(0, 180)}`
      );
      setWfState((prev) => (prev ? { ...prev, phase: "Completed", packagingTarget: target, packagingCommand: cmd } : prev));
    } catch (err: any) {
      setPkgOutput(`பிழை: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  const handleEscalateToOnline = async () => {
    if (!wfState || busy) return;
    setBusy(true);
    try {
      if (wfState.phase === "PM Planning & Research/Security" || !wfState.uiuxProposalTa) {
        await startPmPlanningAndDesign(
          wfState.goal,
          wfState.projectKind,
          wfState.selectedStyle,
          brain,
          (s) => setWfState(s),
          true
        );
      } else {
        await approveDesignAndRunTechLoop(wfState, brain, (s) => setWfState(s), true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[88vh] rounded-3xl bg-slate-950/90 backdrop-blur-2xl border border-cyan-400/35 shadow-[0_25px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
              <Users size={18} />
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-wide flex items-center gap-2">
                <span>Project Manager Team Workspace</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                  {wfState?.phase || "Ready"}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                PM → UI/UX (User Approval) → Tech Team → Dev &amp; Software Engineer QA → .exe / .apk
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setProjectKind("angel_zero_python")}
              className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition ${
                projectKind === "angel_zero_python"
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                  : "bg-white/5 border-white/10 text-slate-400"
              }`}
            >
              Project Angel (Zero-Python)
            </button>
            <button
              type="button"
              onClick={() => setProjectKind("external_any_stack")}
              className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition ${
                projectKind === "external_any_stack"
                  ? "bg-purple-500/20 border-purple-400 text-purple-200"
                  : "bg-white/5 border-white/10 text-slate-400"
              }`}
            >
              New Project (Python / Any Stack)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-300 hover:text-rose-200 transition"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Morphism & UI/UX Style Library Selector */}
        <div className="px-5 py-2.5 border-b border-slate-800/60 space-y-1.5 shrink-0">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
            <Palette size={12} />
            <span>Morphism &amp; UI/UX Design Style Library ({UI_DESIGN_STYLES.length} Presets)</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {UI_DESIGN_STYLES.map((style) => (
              <button
                key={style.id}
                type="button"
                onClick={() => setSelectedStyle(style)}
                title={style.description}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 transition ${
                  selectedStyle.id === style.id
                    ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                    : "bg-black/40 border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                {style.name}
              </button>
            ))}
          </div>
        </div>

        {/* Goal Input Bar */}
        <form onSubmit={handleStart} className="px-5 py-3 border-b border-slate-800/60 flex gap-2 shrink-0">
          <input
            type="text"
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            placeholder="உருவாக்க வேண்டிய செயலி / அம்சத்தைத் தமிழில் அல்லது ஆங்கிலத்தில் உள்ளிடவும்..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={busy || !goalInput.trim()}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition"
          >
            <Play size={13} />
            <span>{busy ? "Working..." : "Start PM Workflow"}</span>
          </button>
        </form>

        {/* Scrollable Body (Invisible Scrollbars) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {!wfState ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className={`p-4 rounded-2xl border ${selectedStyle.previewClass} space-y-1.5`}>
                <div className="font-extrabold flex items-center gap-1.5">
                  <Layers size={14} />
                  <span>Selected Style: {selectedStyle.name}</span>
                </div>
                <div className="text-[11px] opacity-90">{selectedStyle.description}</div>
                <div className="text-[10px] font-mono opacity-75">Tokens: {selectedStyle.tokens}</div>
              </div>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1.5 text-slate-300">
                <div className="font-extrabold text-white">Team Handoff Flow</div>
                <div className="text-[11px]">
                  1. Project Manager + Research Team + Security Team
                  <br />
                  2. UI/UX Designer (waits for User Approval)
                  <br />
                  3. Tech Team (Front Lead, Front-End, Back-End)
                  <br />
                  4. Dev Engineer &amp; Software Engineer QA + Checker (max 3 retries) → `.exe` / `.apk`
                </div>
              </div>
            </div>
          ) : (
            <>
              {wfState.escalationRequired && (
                <div className="p-3.5 rounded-2xl bg-amber-950/45 border border-amber-400/50 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="text-amber-200">
                    <span className="font-extrabold">Offline Brain Notice: </span>
                    {wfState.escalationMessageTa}
                  </div>
                  <button
                    type="button"
                    onClick={handleEscalateToOnline}
                    disabled={busy}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] transition"
                  >
                    Approve Online Brain Escalation
                  </button>
                </div>
              )}

              {/* Row 1: PM + Research + Security */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-cyan-950/30 border border-cyan-400/30 space-y-1.5">
                  <div className="font-extrabold text-cyan-300 flex items-center gap-1.5">
                    <Cpu size={14} /> <span>Project Manager (Angel)</span>
                  </div>
                  <div className="text-slate-200 whitespace-pre-wrap text-[11.5px]">{wfState.pmPlanTa}</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                  <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
                    <Search size={14} /> <span>Research Team</span>
                  </div>
                  <div className="text-slate-300 text-[11px]">{wfState.researchReportTa}</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-400/30 space-y-1.5">
                  <div className="font-extrabold text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck size={14} /> <span>Security Team</span>
                  </div>
                  <div className="text-slate-300 text-[11px]">{wfState.securityAuditTa}</div>
                </div>
              </div>

              {/* Row 2: UI/UX Designer Proposal + Explicit User Approval Gate */}
              {wfState.uiuxProposalTa && (
                <div className="p-4 rounded-2xl bg-purple-950/25 border border-purple-400/35 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-purple-200 flex items-center gap-1.5">
                      <Palette size={14} /> UI/UX Designer ({wfState.selectedStyle.name})
                    </span>
                    {wfState.phase === "UI/UX Design (Awaiting User Approval)" && (
                      <button
                        type="button"
                        onClick={handleApproveDesign}
                        disabled={busy}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition"
                      >
                        <Check size={13} />
                        <span>Approve Design &amp; Start Tech Team</span>
                      </button>
                    )}
                  </div>
                  <div className="text-slate-200 whitespace-pre-wrap text-[11.5px]">{wfState.uiuxProposalTa}</div>
                </div>
              )}

              {/* Row 3: Tech Team (Front Lead, Front-End, Back-End) */}
              {wfState.techOutputs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  {wfState.techOutputs.map((t) => (
                    <div key={t.role} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-cyan-200">{t.role}</span>
                        <span className="text-[10px] font-mono text-emerald-300">{t.status}</span>
                      </div>
                      <div className="text-[11px] text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {t.summaryTa}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Row 4: Dev & Software Engineer QA + .exe/.apk Packaging Gate */}
              {wfState.qaTestReportTa && (
                <div className="p-4 rounded-2xl bg-slate-900/80 border border-emerald-400/35 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 size={15} /> Developer &amp; Software Engineer QA ({wfState.revisionCount}/{wfState.maxRevisions})
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingPkgTarget("exe")}
                        className="px-3 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 font-bold flex items-center gap-1"
                      >
                        <Package size={13} /> Package .exe
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingPkgTarget("apk")}
                        className="px-3 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold flex items-center gap-1"
                      >
                        <Package size={13} /> Package .apk
                      </button>
                    </div>
                  </div>
                  <div className="text-[11.5px] text-slate-200 whitespace-pre-wrap">{wfState.qaTestReportTa}</div>
                  {wfState.checkerReportTa && (
                    <div className="p-2.5 rounded-xl bg-cyan-950/35 border border-cyan-400/30 text-[11px] text-cyan-100 whitespace-pre-wrap">
                      <span className="font-bold text-cyan-300">Checker Verification: </span>
                      {wfState.checkerReportTa}
                    </div>
                  )}

                  {pendingPkgTarget && (
                    <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-400/50 space-y-2">
                      <div className="font-bold text-amber-200 flex items-center gap-1.5">
                        <ShieldAlert size={14} /> Action Approval Required: Package .{pendingPkgTarget}
                      </div>
                      <div className="font-mono text-[11px] text-slate-200">
                        {preparePackagingCommand(projectKind, pendingPkgTarget)}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleExecutePackaging}
                          className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                        >
                          Allow Once
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingPkgTarget(null)}
                          className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 font-bold"
                        >
                          Deny
                        </button>
                      </div>
                    </div>
                  )}

                  {pkgOutput && <div className="text-[11px] font-mono text-cyan-300">{pkgOutput}</div>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
