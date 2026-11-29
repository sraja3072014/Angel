import { useEffect, useState } from "react";
import { Check, CheckCircle2, Cpu, Play, Save, ShieldAlert, ShieldCheck, Users, Wrench, X } from "lucide-react";
import { CloudBrainService } from "../services/cloudBrain";
import { angelAgentClient } from "../services/angelAgentClient";
import { runTeamOrchestrator, TeamRunState } from "../services/angelSwarmOrchestrator";
import { DEFAULT_DEV_TEAM_ROSTER, DevProposedAction, DevTeamRoleSpec, DevTeamRunState } from "../types/angelDevTeam";
import { runSoftwareDevTeam } from "../services/angelDevTeamBuilder";

interface AngelTeamBoardProps {
  onClose: () => void;
  brain: CloudBrainService;
  initialState?: TeamRunState | null;
}

export function AngelTeamBoard({ onClose, brain, initialState = null }: AngelTeamBoardProps) {
  const [boardMode, setBoardMode] = useState<"dev_team" | "swarm">("dev_team");
  const [roster, setRoster] = useState<DevTeamRoleSpec[]>(DEFAULT_DEV_TEAM_ROSTER);
  const [devState, setDevState] = useState<DevTeamRunState | null>(null);
  const [teamState, setTeamState] = useState<TeamRunState | null>(initialState);
  const [goalInput, setGoalInput] = useState("");
  const [running, setRunning] = useState(false);
  const [saveApprovalPending, setSaveApprovalPending] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  const [roleApprovalNotice, setRoleApprovalNotice] = useState<Record<string, string>>({});

  useEffect(() => {
    const onSwarmSync = (e: any) => {
      if (e?.detail) setTeamState(e.detail as TeamRunState);
    };
    const onDevSync = (e: any) => {
      if (e?.detail) setDevState(e.detail as DevTeamRunState);
    };
    window.addEventListener("angel-team-board-sync", onSwarmSync);
    window.addEventListener("angel-dev-team-sync", onDevSync);
    return () => {
      window.removeEventListener("angel-team-board-sync", onSwarmSync);
      window.removeEventListener("angel-dev-team-sync", onDevSync);
    };
  }, []);

  const toggleOptionalRole = (id: string) => {
    setRoster((prev) =>
      prev.map((r) => (!r.core && r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleLaunchTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim() || running) return;
    setRunning(true);
    setRoleApprovalNotice({});
    try {
      if (boardMode === "dev_team") {
        await runSoftwareDevTeam(goalInput.trim(), roster, brain, (st) => setDevState(st));
      } else {
        await runTeamOrchestrator(goalInput.trim(), brain, (st) => setTeamState(st));
      }
    } finally {
      setRunning(false);
    }
  };

  const handleApproveRoleAction = async (roleId: string, action: DevProposedAction) => {
    try {
      if (action.kind === "write_workspace") {
        const res = await angelAgentClient.writeWorkspaceFile(action.target, action.content || "", true);
        setRoleApprovalNotice((p) => ({ ...p, [roleId]: `அனுமதிக்கப்பட்டது • கோப்பு எழுதப்பட்டது: ${res}` }));
      } else if (action.kind === "write_research") {
        const res = await angelAgentClient.writeSecondBrainResearch(action.target, action.content || "", true);
        setRoleApprovalNotice((p) => ({ ...p, [roleId]: `அனுமதிக்கப்பட்டது • _research/ சேமிப்பு: ${res}` }));
      } else if (action.kind === "run_shell") {
        const res = await angelAgentClient.runShellCommand(action.target, true);
        setRoleApprovalNotice((p) => ({
          ...p,
          [roleId]: res.ok
            ? `வெற்றி (${res.duration_ms}ms): ${(res.stdout || "OK").slice(0, 120)}`
            : `தோல்வி (${res.exit_code}): ${(res.stderr || "Error").slice(0, 120)}`,
        }));
      }
    } catch (err: any) {
      setRoleApprovalNotice((p) => ({ ...p, [roleId]: `பிழை: ${err?.message || err}` }));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[86vh] rounded-3xl bg-slate-950/90 backdrop-blur-2xl border border-cyan-400/35 shadow-[0_25px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-500/15 border border-purple-400/40 text-purple-300">
              <Users size={18} />
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-wide flex items-center gap-2">
                <span>Angel Team Workspace</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                  {boardMode === "dev_team" ? devState?.phase || "Ready" : teamState?.phase || "Idle"}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Zero-Python • _raw RO • telemetry=false • Action Approval Gate
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBoardMode("dev_team")}
              className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition ${
                boardMode === "dev_team"
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                  : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
              }`}
            >
              Software Dev Team (7 Roles)
            </button>
            <button
              type="button"
              onClick={() => setBoardMode("swarm")}
              className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition ${
                boardMode === "swarm"
                  ? "bg-purple-500/20 border-purple-400 text-purple-200"
                  : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
              }`}
            >
              Coordinator + Builders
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

        {/* Optional Role Toggles (When in Software Dev Team Mode) */}
        {boardMode === "dev_team" && (
          <div className="px-5 py-2.5 border-b border-slate-800/60 flex flex-wrap items-center gap-1.5 shrink-0">
            {roster.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => toggleOptionalRole(role.id)}
                className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border flex items-center gap-1 transition ${
                  role.core || role.enabled
                    ? "bg-cyan-500/15 border-cyan-400/50 text-cyan-200"
                    : "bg-black/40 border-white/10 text-slate-400 hover:text-white"
                }`}
                title={role.core ? "Core Role (Always Active)" : "Optional Role (Click to Toggle)"}
              >
                <span>{role.shortTitle}</span>
                {!role.core && (
                  <span className="text-[9px] font-mono opacity-80">
                    {role.enabled ? "• ON" : "• As Needed"}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Launch Form */}
        <form onSubmit={handleLaunchTeam} className="px-5 py-3 border-b border-slate-800/60 flex gap-2 shrink-0">
          <input
            type="text"
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            placeholder="உருவாக்க வேண்டிய மென்பொருள் அம்சம் அல்லது பணியைத் தமிழில் / ஆங்கிலத்தில் உள்ளிடவும்..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={running || !goalInput.trim()}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition"
          >
            <Play size={13} />
            <span>{running ? "Running..." : "Start Team"}</span>
          </button>
        </form>

        {/* Body (Invisible Scrollbars) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {boardMode === "dev_team" ? (
            !devState ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {roster.map((r) => (
                  <div key={r.id} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{r.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono ${
                          r.core
                            ? "bg-emerald-500/20 text-emerald-300"
                            : r.enabled
                            ? "bg-cyan-500/20 text-cyan-300"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {r.core ? "CORE" : r.enabled ? "ACTIVE" : "AS NEEDED"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">{r.responsibilitiesTa}</div>
                    <div className="text-[10px] font-mono text-slate-500">Handoff → {r.handoffTarget}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {devState.outputs.map((o) => (
                  <div key={o.roleId} className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-cyan-200">{o.roleTitle}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                          o.status === "Needs Approval"
                            ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                            : o.status === "Working"
                            ? "bg-purple-500/20 border-purple-400/50 text-purple-200 animate-pulse"
                            : o.status === "Done"
                            ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
                            : "bg-slate-800 border-white/10 text-slate-400"
                        }`}
                      >
                        {o.status}
                      </span>
                    </div>

                    {o.summaryTa && (
                      <div className="text-xs text-slate-200 whitespace-pre-wrap">{o.summaryTa}</div>
                    )}

                    {o.proposedAction && !roleApprovalNotice[o.roleId] && (
                      <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/50 space-y-2">
                        <div className="text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
                          <ShieldAlert size={14} />
                          <span>Action Approval Required ({o.proposedAction.kind})</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-200 break-all">
                          {o.proposedAction.target}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleApproveRoleAction(o.roleId, o.proposedAction!)}
                            className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1"
                          >
                            <Check size={12} /> Allow Once
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRoleApprovalNotice((p) => ({
                                ...p,
                                [o.roleId]: "பயனர் அனுமதி மறுத்தார்.",
                              }))
                            }
                            className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 font-bold text-xs"
                          >
                            Deny
                          </button>
                        </div>
                      </div>
                    )}

                    {roleApprovalNotice[o.roleId] && (
                      <div className="text-[11px] font-mono text-emerald-300">
                        {roleApprovalNotice[o.roleId]}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : !teamState ? (
            <div className="p-8 rounded-2xl bg-white/5 border border-white/10 text-center text-xs text-slate-400 space-y-2">
              <Users size={28} className="mx-auto text-cyan-400/70" />
              <div>Coordinator + Builders + Checkers குழுவை இயக்க மேலே இலக்கை உள்ளிடவும்.</div>
            </div>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-cyan-950/30 border border-cyan-400/30 space-y-1.5">
                <div className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                  <Cpu size={14} />
                  <span>Coordinator (Lead Planner)</span>
                </div>
                <div className="text-xs text-slate-200">{teamState.coordinatorPlanTa}</div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {teamState.builders.map((b) => (
                  <div key={b.id} className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Wrench size={13} className="text-amber-300" />
                        <span>{b.title}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                        {b.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      <strong className="text-slate-300">Scope:</strong> {b.whatToBuild}
                    </div>
                    {b.output && (
                      <div className="p-2.5 rounded-xl bg-black/45 border border-white/10 text-[11px] text-slate-200 whitespace-pre-wrap max-h-40 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {b.output}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {teamState.checker && (
                <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-400/35 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <ShieldCheck size={15} />
                      <span>Checker Verification ({teamState.checker.verdict})</span>
                    </span>
                    <span className="text-[10px] font-mono text-emerald-200 flex items-center gap-1">
                      <CheckCircle2 size={12} /> _raw RO • Zero-Python • Approval Gate
                    </span>
                  </div>
                  <div className="text-xs text-slate-200">{teamState.checker.notesTa}</div>
                  {teamState.phase === "Completed" && !saveApprovalPending && (
                    <button
                      type="button"
                      onClick={() => setSaveApprovalPending(true)}
                      className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Save size={13} />
                      <span>Save Team Report to _research/ (Approval Gate)</span>
                    </button>
                  )}
                  {saveApprovalPending && (
                    <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-amber-200 font-bold">Allow write to Documents/Project_Angel_Brain/_research/?</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setSaveApprovalPending(false);
                            try {
                              const saved = await angelAgentClient.writeSecondBrainResearch(
                                `team_report_${Date.now()}.md`,
                                `# ${teamState.goal}\n\n${teamState.finalSummaryTa}`,
                                true
                              );
                              setSaveNotice(`சேமிக்கப்பட்டது: ${saved}`);
                            } catch (err: any) {
                              setSaveNotice(`பிழை: ${err?.message || err}`);
                            }
                          }}
                          className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                        >
                          Allow Once
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSaveApprovalPending(false);
                            setSaveNotice("அனுமதி மறுக்கப்பட்டது.");
                          }}
                          className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 font-bold"
                        >
                          Deny
                        </button>
                      </div>
                    </div>
                  )}
                  {saveNotice && <div className="text-[11px] font-mono text-cyan-300">{saveNotice}</div>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
