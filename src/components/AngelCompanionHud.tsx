import { useEffect, useState } from "react";
import {
  Brain,
  Check,
  Database,
  History,
  Play,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
  Minimize2,
  Maximize2,
} from "lucide-react";
import { angelAgentClient, BrainOverview } from "../services/angelAgentClient";
import { resolveExistingGeminiApiKey, TamilLiveProposal } from "../services/angelTamilLive";
import { AngelHudState } from "../hooks/useAngelVoice";

interface ApprovalLogEntry {
  id: string;
  kind: string;
  target: string;
  decision: "Allowed Once" | "Denied";
  resultSummary: string;
  time: string;
}

const STATE_BADGE_STYLE: Record<AngelHudState, string> = {
  Ready: "bg-cyan-500/15 border-cyan-400/40 text-cyan-200",
  "Listening (Tamil)": "bg-rose-500/20 border-rose-400/50 text-rose-200",
  "Converting to Text": "bg-amber-500/20 border-amber-400/50 text-amber-200",
  Thinking: "bg-purple-500/20 border-purple-400/50 text-purple-200",
  Speaking: "bg-emerald-500/20 border-emerald-400/50 text-emerald-200",
  "Awaiting Approval": "bg-amber-500/25 border-amber-400/60 text-amber-200",
};

export function AngelCompanionHud() {
  const [expanded, setExpanded] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<"none" | "brain" | "history">("none");
  const [pendingProposal, setPendingProposal] = useState<TamilLiveProposal | null>(null);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalLogEntry[]>([]);
  const [brainOverview, setBrainOverview] = useState<BrainOverview | null>(null);
  const [researchTitle, setResearchTitle] = useState("tamil_session_note.md");
  const [researchBody, setResearchBody] = useState("");

  const [hudState, setHudState] = useState<AngelHudState>("Ready");
  const [waveformLevel, setWaveformLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [assistantReplyTa, setAssistantReplyTa] = useState("");
  const [samplePlaying, setSamplePlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(() => localStorage.getItem("angel_voice_muted") === "true");
  const [hasLiveKey, setHasLiveKey] = useState(() => Boolean(resolveExistingGeminiApiKey()));

  const refreshBrain = async () => {
    try {
      const ov = await angelAgentClient.getSecondBrainOverview();
      setBrainOverview(ov);
    } catch {}
  };

  useEffect(() => {
    refreshBrain();
    const onHudSync = (e: any) => {
      const d = e?.detail || {};
      if (d.hudState) setHudState(d.hudState);
      if (typeof d.waveformLevel === "number") setWaveformLevel(d.waveformLevel);
      if (typeof d.liveTranscript === "string") setLiveTranscript(d.liveTranscript);
      if (typeof d.assistantReplyTa === "string") setAssistantReplyTa(d.assistantReplyTa);
      if (typeof d.samplePlaying === "boolean") setSamplePlaying(d.samplePlaying);
      if (d.proposal) {
        setPendingProposal(d.proposal);
        setExpanded(true);
      }
    };
    const onKeyUpdate = () => setHasLiveKey(Boolean(resolveExistingGeminiApiKey()));
    window.addEventListener("angel-voice-hud-sync", onHudSync);
    window.addEventListener("angel-models-updated", onKeyUpdate);
    window.addEventListener("angel-model-changed", onKeyUpdate);
    return () => {
      window.removeEventListener("angel-voice-hud-sync", onHudSync);
      window.removeEventListener("angel-models-updated", onKeyUpdate);
      window.removeEventListener("angel-model-changed", onKeyUpdate);
    };
  }, []);

  const handleApproveOnce = async () => {
    if (!pendingProposal) return;
    const prop = pendingProposal;
    setPendingProposal(null);

    let resultSummary = "";
    try {
      if (prop.kind === "write_research") {
        const path = await angelAgentClient.writeSecondBrainResearch(
          prop.target || "research_note.md",
          prop.content || "",
          true
        );
        resultSummary = `சேமிக்கப்பட்டது: ${path}`;
        await refreshBrain();
      } else if (prop.kind === "write_workspace") {
        const path = await angelAgentClient.writeWorkspaceFile(prop.target, prop.content || "", true);
        resultSummary = `கோப்பு எழுதப்பட்டது: ${path}`;
      } else if (prop.kind === "run_shell") {
        const res = await angelAgentClient.runShellCommand(prop.target, true);
        resultSummary = res.ok
          ? `வெற்றி (${res.duration_ms}ms): ${(res.stdout || "OK").slice(0, 120)}`
          : `தோல்வி (${res.exit_code}): ${(res.stderr || "Error").slice(0, 120)}`;
      }
    } catch (err: any) {
      resultSummary = `பிழை: ${err?.message || err}`;
    }

    setApprovalHistory((prev) => [
      {
        id: `apr-${Date.now()}`,
        kind: prop.kind,
        target: prop.target,
        decision: "Allowed Once",
        resultSummary,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
      ...prev,
    ]);
    setHudState("Ready");
  };

  const handleDenyProposal = () => {
    if (!pendingProposal) return;
    const prop = pendingProposal;
    setPendingProposal(null);
    setApprovalHistory((prev) => [
      {
        id: `den-${Date.now()}`,
        kind: prop.kind,
        target: prop.target,
        decision: "Denied",
        resultSummary: "பயனர் அனுமதி மறுத்தார்",
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
      ...prev,
    ]);
    setHudState("Ready");
  };

  const barHeights = [0.35, 0.7, 1.0, 0.85, 0.55, 0.9, 0.45].map((mul) =>
    Math.max(4, Math.round(4 + waveformLevel * 20 * mul))
  );

  if (!expanded) {
    return (
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2 select-none">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="px-3.5 py-2.5 rounded-2xl bg-slate-950/75 backdrop-blur-xl border border-slate-800/70 hover:border-cyan-400/50 shadow-2xl flex items-center gap-2.5 text-xs text-white transition"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              hudState === "Listening (Tamil)"
                ? "bg-rose-400 animate-ping"
                : hudState === "Speaking"
                ? "bg-emerald-400 animate-pulse"
                : hudState === "Awaiting Approval"
                ? "bg-amber-400 animate-ping"
                : "bg-cyan-400"
            }`}
          />
          <span className="font-bold tracking-wide text-cyan-200">Angel தமிழ் HUD</span>
          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATE_BADGE_STYLE[hudState]}`}>
            {hudState}
          </span>
          <Maximize2 size={13} className="text-slate-400" />
        </button>
      </div>
    );
  }

  return (
    <aside className="fixed bottom-6 right-6 z-40 w-[348px] max-h-[78vh] rounded-3xl bg-slate-950/75 backdrop-blur-xl border border-slate-800/70 shadow-[0_20px_60px_rgba(0,0,0,0.65)] text-white flex flex-col overflow-hidden select-none">
      {/* Header + State Badge (No Separate Voice Box) */}
      <div className="px-4 py-3 border-b border-slate-800/70 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="relative w-8 h-8 rounded-full bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
            <Brain size={15} className="text-cyan-300" />
            {(hudState === "Listening (Tamil)" || hudState === "Speaking") && (
              <span className="absolute inset-0 rounded-full border border-cyan-400/60 animate-ping" />
            )}
          </div>
          <div>
            <div className="text-xs font-extrabold tracking-wide text-white flex items-center gap-1.5">
              <span>Angel Companion HUD</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] font-mono ${
                  hasLiveKey ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-800 text-slate-400"
                }`}
              >
                {hasLiveKey ? "LIVE KEY" : "NO KEY"}
              </span>
            </div>
            <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATE_BADGE_STYLE[hudState]}`}>
              {hudState}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded(false)}
          title="Minimize HUD"
          className="p-1.5 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white transition"
        >
          <Minimize2 size={14} />
        </button>
      </div>

      {/* Waveform Monitor + Utility Controls */}
      <div className="px-4 py-2.5 border-b border-slate-800/60 space-y-2.5 shrink-0">
        <div className="h-7 px-3 rounded-xl bg-black/40 border border-slate-800/70 flex items-center justify-between">
          <span className="text-[10px] font-mono text-slate-400">MAIN PROMPT VOICE • ta-IN</span>
          <div className="flex items-center gap-1 h-5">
            {barHeights.map((h, i) => (
              <span
                key={i}
                style={{ height: `${h}px` }}
                className="w-1 rounded-full bg-gradient-to-t from-cyan-500 to-emerald-300 transition-all duration-75"
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5 text-[10px] font-bold">
          <button
            type="button"
            onClick={() => {
              setIsMuted((m) => !m);
              window.dispatchEvent(new CustomEvent("angel-voice-control", { detail: { action: "toggle_mute" } }));
            }}
            className={`py-1.5 rounded-xl border flex flex-col items-center gap-0.5 transition ${
              isMuted
                ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                : "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
            }`}
          >
            {isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            <span>{isMuted ? "Muted" : "Audio"}</span>
          </button>

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("angel-voice-control", { detail: { action: "barge_in" } }))}
            title="Barge-in Interrupt"
            className="py-1.5 rounded-xl border bg-white/5 border-white/10 hover:bg-rose-500/20 hover:border-rose-400/50 text-slate-200 flex flex-col items-center gap-0.5 transition"
          >
            <Square size={12} />
            <span>Barge-in</span>
          </button>

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("angel-voice-control", { detail: { action: "play_sample" } }))}
            title="Play /audio/angel_voice.wav"
            className={`py-1.5 rounded-xl border flex flex-col items-center gap-0.5 transition ${
              samplePlaying
                ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-200"
                : "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
            }`}
          >
            <Play size={13} />
            <span>Sample</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = activeDrawer === "brain" ? "none" : "brain";
              setActiveDrawer(next);
              if (next === "brain") refreshBrain();
            }}
            className={`py-1.5 rounded-xl border flex flex-col items-center gap-0.5 transition ${
              activeDrawer === "brain"
                ? "bg-cyan-500/25 border-cyan-400/60 text-cyan-200"
                : "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
            }`}
          >
            <Database size={13} />
            <span>Brain</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === "history" ? "none" : "history"))}
            className={`py-1.5 rounded-xl border flex flex-col items-center gap-0.5 transition ${
              activeDrawer === "history"
                ? "bg-cyan-500/25 border-cyan-400/60 text-cyan-200"
                : "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
            }`}
          >
            <History size={13} />
            <span>History</span>
          </button>
        </div>
      </div>

      {/* Scrollable Body (Invisible Scrollbars) */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(liveTranscript || assistantReplyTa) && (
          <div className="space-y-2 text-xs">
            {liveTranscript && (
              <div className="p-2.5 rounded-2xl bg-cyan-500/10 border border-cyan-400/25 text-cyan-100 select-text">
                <div className="text-[10px] font-bold text-cyan-300 mb-0.5">நேரடி தமிழ் உரை:</div>
                <div>{liveTranscript}</div>
              </div>
            )}
            {assistantReplyTa && (
              <div className="p-2.5 rounded-2xl bg-slate-900/80 border border-slate-800/80 text-slate-100 select-text whitespace-pre-wrap">
                <div className="text-[10px] font-bold text-emerald-300 mb-0.5">✦ ஏஞ்சல் பதில்:</div>
                <div>{assistantReplyTa}</div>
              </div>
            )}
          </div>
        )}

        {/* Action Approval Gate Card */}
        {pendingProposal && (
          <div className="p-3 rounded-2xl bg-amber-950/50 border border-amber-400/60 space-y-2.5 animate-in fade-in duration-150">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-200">
              <ShieldAlert size={15} className="text-amber-400 shrink-0" />
              <span>Action Approval Required</span>
            </div>
            <div className="text-[11px] text-slate-200">{pendingProposal.reasonTa}</div>
            <div className="px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/10 font-mono text-[10.5px] text-amber-200 break-all">
              [{pendingProposal.kind}] {pendingProposal.target}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleApproveOnce}
                className="flex-1 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1 transition"
              >
                <Check size={13} />
                <span>Allow Once</span>
              </button>
              <button
                type="button"
                onClick={handleDenyProposal}
                className="flex-1 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 font-bold text-xs flex items-center justify-center gap-1 transition"
              >
                <X size={13} />
                <span>Deny</span>
              </button>
            </div>
          </div>
        )}

        {/* Second Brain Viewer & _research/ Writer Drawer */}
        {activeDrawer === "brain" && (
          <div className="p-3 rounded-2xl bg-slate-900/85 border border-cyan-400/30 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-400" />
                <span>Second Brain Vault</span>
              </span>
              <span className="text-[9.5px] font-mono text-emerald-300">
                _raw RO: {String(brainOverview?.safety.raw_read_only ?? true)} • telemetry: false
              </span>
            </div>
            <div className="text-[10.5px] font-mono text-slate-400 truncate">
              {brainOverview?.root_path || "Documents/Project_Angel_Brain"}
            </div>
            <div className="text-[11px] text-slate-300">
              _research/:{" "}
              <span className="font-mono text-cyan-200">
                {brainOverview?.research_files.length ? brainOverview.research_files.join(", ") : "empty"}
              </span>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <input
                type="text"
                value={researchTitle}
                onChange={(e) => setResearchTitle(e.target.value)}
                placeholder="note_name.md"
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-[11px] font-mono text-white focus:outline-none focus:border-cyan-400"
              />
              <textarea
                rows={2}
                value={researchBody}
                onChange={(e) => setResearchBody(e.target.value)}
                placeholder="_research/ குறிப்பை இங்கே எழுதவும்..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-[11px] text-white focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => {
                  if (!researchBody.trim()) return;
                  setPendingProposal({
                    kind: "write_research",
                    target: researchTitle.trim() || "note.md",
                    content: researchBody.trim(),
                    reasonTa: `Second Brain _research/ கோப்புறையில் "${researchTitle.trim()}" சேமிக்க அனுமதி தேவை.`,
                  });
                  setHudState("Awaiting Approval");
                }}
                className="w-full py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 font-bold text-[11px]"
              >
                Propose Write to _research/
              </button>
            </div>
          </div>
        )}

        {/* Action Approval History Drawer */}
        {activeDrawer === "history" && (
          <div className="p-3 rounded-2xl bg-slate-900/85 border border-slate-800 space-y-2 text-xs">
            <div className="font-bold text-slate-200">Action Approval History</div>
            {approvalHistory.length === 0 ? (
              <div className="text-[11px] text-slate-400">இன்னும் செயல்கள் பதிவு செய்யப்படவில்லை.</div>
            ) : (
              <div className="space-y-1.5">
                {approvalHistory.map((item) => (
                  <div key={item.id} className="p-2 rounded-xl bg-black/40 border border-white/10 text-[10.5px]">
                    <div className="flex justify-between font-bold">
                      <span className={item.decision === "Allowed Once" ? "text-emerald-300" : "text-rose-300"}>
                        {item.decision} • {item.kind}
                      </span>
                      <span className="text-slate-500 font-mono">{item.time}</span>
                    </div>
                    <div className="text-slate-300 truncate">{item.target}</div>
                    <div className="text-slate-400">{item.resultSummary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
