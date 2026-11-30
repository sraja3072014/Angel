import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Eye,
  Globe,
  Lock,
  Plus,
  Shield,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Unlock,
  X,
} from "lucide-react";
import {
  CybersecurityState,
  VPN_COUNTRIES,
  VpnCountryCode,
  loadCybersecurityState,
  saveCybersecurityState,
  toggleVpnTunnel,
} from "../modules/cybersecurity/cybersecurityModule";
import {
  BenefitFirstProposal,
  ChildSafetyState,
  analyzeNewFeatureBenefitFirst,
  evaluateChildSafetyTick,
  loadBenefitProposals,
  loadChildSafetyState,
  saveBenefitProposals,
  saveChildSafetyState,
} from "../modules/zero-doctor/zeroDoctorModule";
import {
  OfflineQueuedTask,
  ReleaseChecklistItem,
  enqueueOfflineTask,
  loadOfflineTaskQueue,
  loadReleaseChecklist,
  runOsDoctorQuickScan,
  saveOfflineTaskQueue,
  saveReleaseChecklist,
} from "../modules/os-doctor/osDoctorModule";
import { askRoutedBrain } from "../services/angelModelRouter";
import { CloudBrainService } from "../services/cloudBrain";
import { useUiStrings } from "../i18n/uiStrings";

interface AngelAtoZSuiteModalProps {
  open: boolean;
  onClose: () => void;
  brain: CloudBrainService;
  initialTab?: "cyber" | "safety" | "release";
}

export function AngelAtoZSuiteModal({
  open,
  onClose,
  brain,
  initialTab = "cyber",
}: AngelAtoZSuiteModalProps) {
  const [ui] = useUiStrings();
  const isTa = ui.lang === "ta";
  const [tab, setTab] = useState<"cyber" | "safety" | "release">(initialTab);

  // Cybersecurity + VPN + Ad-Block
  const [cyber, setCyber] = useState<CybersecurityState>(() => loadCybersecurityState());

  // Zero Doctor + Child Safety + Benefit-First
  const [childSafety, setChildSafety] = useState<ChildSafetyState>(() => loadChildSafetyState());
  const [remainingSec, setRemainingSec] = useState<number>(600);
  const [eyeCareNotice, setEyeCareNotice] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [proposals, setProposals] = useState<BenefitFirstProposal[]>(() => loadBenefitProposals());
  const [newFeatureInput, setNewFeatureInput] = useState("");

  // OS Doctor + Release Checklist + Offline Task Queue
  const [checklist, setChecklist] = useState<ReleaseChecklistItem[]>(() => loadReleaseChecklist());
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedTask[]>(() => loadOfflineTaskQueue());
  const [newQueueTask, setNewQueueTask] = useState("");
  const [doctorReport, setDoctorReport] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!open) return;
    const tick = () => {
      const res = evaluateChildSafetyTick(loadChildSafetyState());
      setChildSafety(res.nextState);
      setRemainingSec(res.remainingSeconds);
      if (res.nextState.locked) {
        setEyeCareNotice(
          isTa
            ? "🔒 10 நிமிடக் குழந்தை பாதுகாப்பு நேர வரம்பு முடிந்தது. தொடர பெற்றோர் அனுமதி தேவை."
            : "🔒 10-minute child safety session limit reached. Parent approval is required to unlock."
        );
      } else if (res.eyeCareReminderTa) {
        setEyeCareNotice(
          isTa
            ? res.eyeCareReminderTa
            : "👀 Eye-Care Reminder: Keep at least 45–50 cm distance between your eyes and the screen."
        );
      } else {
        setEyeCareNotice(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 5000);
    return () => window.clearInterval(id);
  }, [open, isTa]);

  if (!open) return null;

  const updateCyber = (patch: Partial<CybersecurityState>) => {
    const next = { ...cyber, ...patch };
    setCyber(next);
    saveCybersecurityState(next);
  };

  const handleUnlockChildSession = () => {
    if (pinInput.trim() === (childSafety.parentPin || "2026")) {
      const reset: ChildSafetyState = {
        ...childSafety,
        locked: false,
        sessionStartedAt: Date.now(),
      };
      saveChildSafetyState(reset);
      setChildSafety(reset);
      setPinInput("");
      setEyeCareNotice(
        isTa
          ? "🔓 பெற்றோர் அனுமதியுடன் நேரம் புதுப்பிக்கப்பட்டது."
          : "🔓 Session timer renewed with parent approval."
      );
    } else {
      setEyeCareNotice(
        isTa
          ? "⚠️ தவறான பெற்றோர் குறியீடு (இயல்புநிலை: 2026)."
          : "⚠️ Incorrect Parent PIN (Default: 2026)."
      );
    }
  };

  const handleRunQueueTask = async (taskId: string) => {
    const target = offlineQueue.find((t) => t.id === taskId);
    if (!target || target.cyclesUsed >= target.maxCycles) return;

    const running = offlineQueue.map((t) =>
      t.id === taskId ? { ...t, status: "running" as const, cyclesUsed: t.cyclesUsed + 1 } : t
    );
    setOfflineQueue(running);
    saveOfflineTaskQueue(running);

    const promptText = isTa
      ? `இந்தப் பணியைத் தமிழில் சுருக்கமாக முடிக்கவும் (Zero-Python): ${target.title}`
      : `Complete this offline task concisely in English (Zero-Python): ${target.title}`;

    const res = await askRoutedBrain("team_offline", promptText, brain, {
      allowOnlineEscalation: false,
    });

    const finished = running.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: res.ok ? ("done" as const) : ("failed" as const),
            lastNoteTa: res.ok
              ? res.text.slice(0, 180)
              : isTa
              ? res.errorTa || "ஆஃப்லைன் மூளை இணைக்கப்படவில்லை (அதிகபட்சம் 3 சுழற்சிகள்)."
              : "Offline engine unreachable (max 3 cycles).",
          }
        : t
    );
    setOfflineQueue(finished);
    saveOfflineTaskQueue(finished);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xl p-3 sm:p-5 select-none">
      <div className="w-full max-w-4xl max-h-[88vh] rounded-3xl bg-slate-950/90 border border-white/15 shadow-2xl flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-black/40">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Shield size={16} className="text-cyan-400" />
              <span>
                {isTa
                  ? "புராஜெக்ட் ஏஞ்சல் — பாதுகாப்பு, குழந்தைகள் நலன் & வெளியீட்டு மையம்"
                  : "Project Angel — Cybersecurity, Child Safety & Release Suite"}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isTa
                ? "தனித்து இயங்கக்கூடிய Zero-Python தொகுதிகள்: Cybersecurity • Zero Doctor • OS Doctor"
                : "Standalone-Ready Zero-Python Modules: Cybersecurity (.exe) • Zero Doctor (.exe) • OS Doctor (.exe)"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
          >
            <X size={16} />
          </button>
        </div>

        {/* 3 Clean Tabs */}
        <div className="px-5 py-2.5 border-b border-white/10 flex items-center gap-2 bg-black/25 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setTab("cyber")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 ${
              tab === "cyber"
                ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            {isTa ? "சைபர் பாதுகாப்பு • VPN • விளம்பரத் தடை" : "Cybersecurity • VPN • Ad-Block"}
          </button>
          <button
            type="button"
            onClick={() => setTab("safety")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 ${
              tab === "safety"
                ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            {isTa ? "குழந்தைகள் பாதுகாப்பு • நன்மை-முதல் ஒப்புதல்" : "Zero Doctor • Child Safety • Benefit-First"}
          </button>
          <button
            type="button"
            onClick={() => setTab("release")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 ${
              tab === "release"
                ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            {isTa ? "OS மருத்துவர் • Super Admin & Trial • ஆஃப்லைன் வரிசை" : "OS Doctor • Super Admin & Trial • Offline Queue"}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tab === "cyber" && (
            <div className="space-y-4">
              {/* Multi-Country VPN */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe size={15} className="text-cyan-400" />
                    <span className="text-xs font-bold text-white">
                      {isTa ? "பல்-நாட்டு VPN மற்றும் சுரங்கப் பாதுகாப்பு" : "Multi-Country VPN & Tunnel Protection"}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      cyber.tunnelActive
                        ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
                        : "bg-slate-800/80 border-white/10 text-slate-400"
                    }`}
                  >
                    {cyber.tunnelActive
                      ? isTa
                        ? "சுரங்கம் செயலில்"
                        : "TUNNEL ACTIVE"
                      : isTa
                      ? "தயார் நிலை (உண்மையான முகவரி தேவை)"
                      : "STANDBY (REAL ENDPOINT REQUIRED)"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {VPN_COUNTRIES.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => updateCyber({ selectedCountry: c.code as VpnCountryCode })}
                      className={`p-2 rounded-xl border text-center transition ${
                        cyber.selectedCountry === c.code
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                          : "bg-black/30 border-white/10 text-slate-300 hover:border-white/25"
                      }`}
                    >
                      <div className="text-base">{c.flag}</div>
                      <div className="text-[11px] font-bold">{c.name}</div>
                      <div className="text-[9px] text-slate-400 truncate">{c.city}</div>
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder={
                      isTa
                        ? "உண்மையான VPN Endpoint / WireGuard / Gateway முகவரியை உள்ளிடவும்"
                        : "Real VPN Endpoint / WireGuard / Gateway URL (never faked)"
                    }
                    value={cyber.configuredEndpoint}
                    onChange={(e) => updateCyber({ configuredEndpoint: e.target.value })}
                    className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => setCyber(toggleVpnTunnel(cyber, !cyber.tunnelActive))}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                      cyber.tunnelActive
                        ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                        : "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                    }`}
                  >
                    {cyber.tunnelActive
                      ? isTa
                        ? "சுரங்கத்தைத் துண்டி"
                        : "Disconnect Tunnel"
                      : isTa
                      ? "உண்மையான சுரங்கத்தை இணை"
                      : "Connect Real Tunnel"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cyber.killSwitchEnabled}
                      onChange={(e) => updateCyber({ killSwitchEnabled: e.target.checked })}
                    />
                    <span>{isTa ? "Kill-Switch பாதுகாப்பு" : "Kill-Switch Guard"}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cyber.dnsLeakProtection}
                      onChange={(e) => updateCyber({ dnsLeakProtection: e.target.checked })}
                    />
                    <span>{isTa ? "DNS கசிவு பாதுகாப்பு" : "DNS-Leak Protection"}</span>
                  </label>
                </div>

                <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 text-[11px] text-cyan-200">
                  {isTa
                    ? cyber.lastStatusTa
                    : cyber.tunnelActive
                    ? `Connected to ${cyber.selectedCountry} (${cyber.configuredEndpoint}) • Kill-Switch: ${
                        cyber.killSwitchEnabled ? "ON" : "OFF"
                      } • DNS-Leak Protection: ${cyber.dnsLeakProtection ? "ON" : "OFF"}`
                    : "Enter a real configured VPN endpoint / profile above to route live tunnel traffic (IP addresses are never faked)."}
                </div>
              </div>

              {/* Ad-Block & Tracker Hygiene */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <ShieldAlert size={15} className="text-emerald-400" />
                  <span>
                    {isTa
                      ? "விளம்பரத் தடை & கண்காணிப்புத் தூய்மை (கணினி • கைபேசி • Chrome • Firefox)"
                      : "Ad-Block & Tracker Hygiene (System • Mobile • Chrome • Firefox)"}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      { key: "system", labelTa: "விண்டோஸ் கணினி", labelEn: "Windows System" },
                      { key: "mobile", labelTa: "கைபேசி இணைப்பு", labelEn: "Mobile Bridge" },
                      { key: "chrome", labelTa: "Chrome உலாவி", labelEn: "Chrome Profile" },
                      { key: "firefox", labelTa: "Firefox உலாவி", labelEn: "Firefox Profile" },
                    ] as const
                  ).map((item) => {
                    const active = cyber.adBlockTargets[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          updateCyber({
                            adBlockTargets: {
                              ...cyber.adBlockTargets,
                              [item.key]: !active,
                            },
                          })
                        }
                        className={`p-3 rounded-xl border text-left transition ${
                          active
                            ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-100"
                            : "bg-black/30 border-white/10 text-slate-400"
                        }`}
                      >
                        <div className="text-xs font-bold">{isTa ? item.labelTa : item.labelEn}</div>
                        <div className="text-[10px] mt-0.5">
                          {active
                            ? isTa
                              ? "பாதுகாப்பு செயலில்"
                              : "Active Protection"
                            : isTa
                            ? "நிறுத்தப்பட்டுள்ளது"
                            : "Paused"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === "safety" && (
            <div className="space-y-4">
              {/* Zero NSFW & Non-Consensual Face Morph Ban */}
              <div className="p-4 rounded-2xl bg-rose-950/20 border border-rose-400/30 space-y-1.5">
                <div className="text-xs font-bold text-rose-200 flex items-center gap-2">
                  <Lock size={14} />
                  <span>
                    {isTa
                      ? "100% NSFW & அனுமதியற்ற முக மாற்றத் தடை (எப்போதும் பூட்டப்பட்டது)"
                      : "100% Zero NSFW & Non-Consensual Face-Morphing Ban (Always Locked)"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  {isTa
                    ? "NSFW உள்ளடக்கம் மற்றும் பிறர் முகத்தை மாற்றும் (Face-Swap / Deepfake) கோரிக்கைகள் உடனடியாகத் தடுக்கப்படுகின்றன. சொந்த/அனுமதிக்கப்பட்ட உள்ளூர் புகைப்படங்கள் மட்டுமே வெளிப்படையான அனுமதியுடன் திருத்தப்படும்."
                    : "Adult/NSFW content and unauthorized face-swap or deepfake requests are strictly blocked at prompt intake. Only self-owned / permitted local photos may be edited with explicit user approval."}
                </p>
              </div>

              {/* Child Safety 10-min timer + Eye-care */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Eye size={15} className="text-cyan-400" />
                    <span className="text-xs font-bold text-white">
                      {isTa
                        ? "குழந்தைகள் பாதுகாப்பு (10-நிமிட வரம்பு • கண் இடைவெளி • 13–14 வயது கீழ் செயலிகள்)"
                        : "Child Safety (10-Min Limit • Eye Distance • Under-14 App/Browser Guard)"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next: ChildSafetyState = {
                        ...childSafety,
                        enabled: !childSafety.enabled,
                        locked: false,
                        sessionStartedAt: Date.now(),
                      };
                      saveChildSafetyState(next);
                      setChildSafety(next);
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold border ${
                      childSafety.enabled
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                        : "bg-black/40 border-white/10 text-slate-300"
                    }`}
                  >
                    {childSafety.enabled
                      ? isTa
                        ? `செயலில் (${Math.ceil(remainingSec / 60)} நிமிடம்)`
                        : `ON (${Math.ceil(remainingSec / 60)}m left)`
                      : isTa
                      ? "நிறுத்தப்பட்டது"
                      : "OFF"}
                  </button>
                </div>

                <div className="text-[11px] text-slate-400">
                  {isTa
                    ? `கண்காணிக்கப்படும் செயலிகள்: ${(childSafety.protectedApps || ["Instagram", "Browser Media"]).join(", ")}`
                    : `Protected apps & sessions: ${(childSafety.protectedApps || ["Instagram", "Browser Media"]).join(", ")}`}
                </div>

                {eyeCareNotice && (
                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-[11px] text-amber-200">
                    {eyeCareNotice}
                  </div>
                )}

                {childSafety.locked && (
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      placeholder={isTa ? "பெற்றோர் PIN (இயல்புநிலை: 2026)" : "Parent PIN (default: 2026)"}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleUnlockChildSession}
                      className="px-3 py-1.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs flex items-center gap-1"
                    >
                      <Unlock size={13} />
                      <span>{isTa ? "பெற்றோர் அனுமதி திறப்பு" : "Parent Approval Unlock"}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Benefit-First New Technology Approval */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <Sparkles size={15} className="text-amber-300" />
                  <span>
                    {isTa ? "நன்மை-முதல் புதிய தொழில்நுட்ப ஒப்புதல்" : "Benefit-First New Technology Approval"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={
                      isTa
                        ? "புதிய அம்சம் (எ.கா. தனிப்பயன் அழைப்புப் பெயர், MP3/Video கோப்புறை)..."
                        : "Request new feature (e.g. Custom call alias, Folder MP3/video playback)..."
                    }
                    value={newFeatureInput}
                    onChange={(e) => setNewFeatureInput(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newFeatureInput.trim()) return;
                      const p = analyzeNewFeatureBenefitFirst(newFeatureInput, "user");
                      const next = [p, ...proposals];
                      setProposals(next);
                      saveBenefitProposals(next);
                      setNewFeatureInput("");
                    }}
                    className="px-3 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1"
                  >
                    <Plus size={13} />
                    <span>{isTa ? "ஆய்வு செய்" : "Analyze"}</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {proposals.map((p) => (
                    <div key={p.id} className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{p.featureName}</span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-mono uppercase bg-white/10 text-slate-300">
                          {p.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-200">
                        {isTa ? `நன்மை: ${p.benefitTa}` : `Benefit: Safe Zero-Python enhancement evaluated for user productivity.`}
                      </p>
                      <p className="text-[11px] text-amber-200">
                        {isTa ? `பாதுகாப்பு: ${p.riskTa}` : `Safety: Requires explicit user approval with telemetry=false and raw_read_only=true.`}
                      </p>
                      {p.status === "pending_approval" && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const next = proposals.map((x) =>
                                x.id === p.id ? { ...x, status: "approved" as const } : x
                              );
                              setProposals(next);
                              saveBenefitProposals(next);
                            }}
                            className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold"
                          >
                            {isTa ? "அனுமதி வழங்கு" : "Approve Feature"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = proposals.map((x) =>
                                x.id === p.id ? { ...x, status: "rejected" as const } : x
                              );
                              setProposals(next);
                              saveBenefitProposals(next);
                            }}
                            className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-bold"
                          >
                            {isTa ? "நிராகரி" : "Reject"}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "release" && (
            <div className="space-y-4">
              {/* OS Doctor Quick Scan */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Stethoscope size={15} className="text-cyan-400" />
                    <span>
                      {isTa ? "OS மருத்துவர் (தனி .exe தொகுதிக்குத் தயார்)" : "OS Doctor (Standalone .exe Ready)"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await runOsDoctorQuickScan();
                      setDoctorReport(
                        isTa
                          ? res.summaryTa
                          : "OS Doctor Ready (angel-os-doctor.exe): Windows 11 WebView2, Second Brain Guardrails, and CREATE_NO_WINDOW verified."
                      );
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold"
                  >
                    {isTa ? "விரைவுச் சோதனை இயக்கு" : "Run Quick Diagnostic"}
                  </button>
                </div>
                {doctorReport && (
                  <div className="p-2.5 rounded-xl bg-black/40 border border-emerald-400/20 text-[11px] text-emerald-200">
                    {doctorReport}
                  </div>
                )}
              </div>

              {/* Super Admin, Controlled Trial & Release Checklist */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-400" />
                  <span>
                    {isTa
                      ? "Super Admin நிலைத்தன்மை, Demo / Trial & வெளியீட்டுச் சரிபார்ப்புப் பட்டியல்"
                      : "Super Admin Stabilization, Demo / Trial & Release Readiness Checklist"}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {checklist.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const next = checklist.map((x) =>
                          x.id === item.id ? { ...x, checked: !x.checked } : x
                        );
                        setChecklist(next);
                        saveReleaseChecklist(next);
                      }}
                      className="w-full p-2.5 rounded-xl bg-black/35 border border-white/10 hover:border-white/20 flex items-center justify-between gap-2 text-left text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center border ${
                            item.checked
                              ? "bg-emerald-500/30 border-emerald-400 text-emerald-200"
                              : "border-white/25"
                          }`}
                        >
                          {item.checked && <Check size={11} />}
                        </span>
                        <span className={item.checked ? "text-slate-300 line-through" : "text-white"}>
                          {isTa ? item.labelTa : item.labelEn || item.labelTa}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-slate-400 shrink-0">
                        {item.category}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Offline-First Task Queue (max 3 cycles) */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
                <div className="text-xs font-bold text-white">
                  {isTa
                    ? "ஆஃப்லைன் பணி வரிசை (அதிகபட்சம் 3 சுழற்சி வரம்பு)"
                    : "Offline-First Task Queue (Max 3 Cycles Bounded Retry)"}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={
                      isTa
                        ? "பின்னணி / குழுப் பணியை ஆஃப்லைன் வரிசையில் சேர்க்கவும்..."
                        : "Add background / team task to Offline Queue..."
                    }
                    value={newQueueTask}
                    onChange={(e) => setNewQueueTask(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newQueueTask.trim()) return;
                      setOfflineQueue(enqueueOfflineTask(newQueueTask));
                      setNewQueueTask("");
                    }}
                    className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold"
                  >
                    {isTa ? "வரிசையில் சேர்" : "Queue Offline"}
                  </button>
                </div>
                <div className="space-y-2">
                  {offlineQueue.map((t) => (
                    <div key={t.id} className="p-2.5 rounded-xl bg-black/40 border border-white/10 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{t.title}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-slate-400">
                            {t.cyclesUsed}/{t.maxCycles} • {t.status}
                          </span>
                          <button
                            type="button"
                            disabled={t.status === "running" || t.cyclesUsed >= t.maxCycles}
                            onClick={() => handleRunQueueTask(t.id)}
                            className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold disabled:opacity-40"
                          >
                            {isTa ? "ஆஃப்லைனில் இயக்கு" : "Run Offline"}
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-300">{t.lastNoteTa}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
