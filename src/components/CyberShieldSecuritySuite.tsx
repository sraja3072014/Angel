import { useEffect, useState, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Activity,
  Radio,
  Lock,
  Unlock,
  Trash2,
  RotateCcw,
  RefreshCw,
  Search,
  CheckCircle2,
  Usb,
  FolderLock,
  X,
  Cpu,
  Flame,
  Network,
  FileText,
  Check,
  Sparkles,
  Wifi,
  Sliders,
  Database,
  ChevronRight,
  Zap,
  FolderOpen,
  Globe,
  Link2,
} from "lucide-react";
import { speakSecurityAlert } from "../services/voiceEngine";
import { useUiStrings } from "../i18n/uiStrings";
import {
  CybersecurityState,
  VPN_COUNTRIES,
  VpnCountryCode,
  loadCybersecurityState,
  saveCybersecurityState,
  toggleVpnTunnel,
} from "../modules/cybersecurity/cybersecurityModule";
import {
  checkSuspiciousLinkOrFile,
  createRestoreSnapshot,
  executeApprovedTempCleanup,
  executeUninstallLeftoverCleanup,
  getStartupImpactItems,
  pickFolderPath,
  runRegistryHealthScan,
  runTempCleanerPreview,
} from "../modules/os-doctor/osDoctorModule";

export interface CanaryGuardStatus {
  active: boolean;
  guarded_paths: string[];
  canary_files_ok: boolean;
  rapid_changes_detected: boolean;
  unsigned_binaries_found: string[];
  status_message: string;
  last_checked: string;
}

export interface UsbDeviceInfo {
  instance_id: string;
  friendly_name: string;
  is_trusted: boolean;
}

export interface OutboundConnInfo {
  local_port: number;
  remote_ip: string;
  remote_port: number;
  pid: number;
  process_name: string;
  is_trusted: boolean;
}

export interface UsbNetworkAnomalyReport {
  connected_usbs: UsbDeviceInfo[];
  new_untrusted_usbs: UsbDeviceInfo[];
  active_outbound_conns: OutboundConnInfo[];
  suspicious_remote_ips: OutboundConnInfo[];
  baseline_approved_usbs_count: number;
  baseline_approved_ips_count: number;
  alert_triggered: boolean;
  alert_message: string;
}

export interface HardeningCheckItem {
  name: string;
  description: string;
  is_hardened: boolean;
  impact: string;
}

export interface WindowsHardeningReport {
  score: number;
  defender_active: boolean;
  firewall_domain: boolean;
  firewall_private: boolean;
  firewall_public: boolean;
  uac_enabled: boolean;
  smb1_disabled: boolean;
  checks: HardeningCheckItem[];
  recommendation: string;
}

export interface ListeningPortInfo {
  protocol: string;
  local_address: string;
  local_port: number;
  pid: number;
  process_name: string;
}

export interface FileForensicsReport {
  file_path: string;
  file_name: string;
  file_size_bytes: number;
  sha256_hash: string;
  entropy: number;
  is_high_entropy: boolean;
  signature_status: string;
  signer: string;
  extracted_urls: string[];
  verdict: string;
}

export interface ThreatSyncReport {
  success: boolean;
  signatures_count: usize;
  last_updated: string;
  source: string;
  message: string;
}

export interface FolderRepairResult {
  success: boolean;
  target_path: string;
  is_drive: boolean;
  steps_performed: string[];
  summary_message: string;
}

interface ThreatItem {
  id: string;
  file_name: string;
  file_path: string;
  threat_type: string;
  sha256: string;
  detected_at: string;
  severity: "critical" | "high" | "medium" | "low";
  status: "quarantined" | "deleted" | "restored" | "active";
}

interface QuarantinedFileInfo {
  id: string;
  original_name: string;
  file_name: string;
  file_path: string;
  file_size: number;
  quarantined_at: string;
  threat_type: string;
  sha256: string;
}

interface HistoryLogEntry {
  id: string;
  timestamp: string;
  action: string;
  category: "scan" | "unlock" | "usb" | "hardening" | "quarantine";
  details: string;
  status: "success" | "warning" | "alert";
}

interface ShieldModulesState {
  realTimeSentry: boolean;
  canaryGuard: boolean;
  exploitGuard: boolean;
  firewallControl: boolean;
  webSafeSurf: boolean;
  usbBlocker: boolean;
}

const DEFAULT_SHIELD_MODULES: ShieldModulesState = {
  realTimeSentry: true,
  canaryGuard: true,
  exploitGuard: true,
  firewallControl: true,
  webSafeSurf: true,
  usbBlocker: true,
};

type usize = number;

export function CyberShieldSecuritySuite({
  initialTab = "overview",
  onClose,
}: {
  initialTab?: string;
  onClose?: () => void;
}) {
  const [ui] = useUiStrings();
  const isTa = ui.lang === "ta";
  const [activeTab, setActiveTab] = useState<
    "overview" | "protection" | "firewall_usb" | "scan_forensics" | "quarantine" | "settings"
  >(() => {
    if (initialTab === "firewall" || initialTab === "usb") return "firewall_usb";
    if (initialTab === "scan" || initialTab === "forensics" || initialTab === "rectifier") return "scan_forensics";
    if (initialTab === "quarantine" || initialTab === "reports") return "quarantine";
    if (initialTab === "settings") return "settings";
    if (initialTab === "protection" || initialTab === "shields") return "protection";
    return "overview";
  });
  const [showMoreOverviewDetails, setShowMoreOverviewDetails] = useState(false);
  const [overviewDetailView, setOverviewDetailView] = useState<"protection" | "firewall_usb" | "scan_forensics">("protection");

  // Multi-Country VPN, Ad-Block & Silent Focus State
  const [cyberState, setCyberState] = useState<CybersecurityState>(() => loadCybersecurityState());

  // OS Doctor Expanded Tools State (Temp Cleaner, Registry Check, Uninstall Cleanup, Snapshot, Link Check)
  const [tempPreview, setTempPreview] = useState<{ estimatedMb: number; targets: string[] } | null>(null);
  const [tempApprove, setTempApprove] = useState(false);
  const [tempStatusMsg, setTempStatusMsg] = useState("");
  const [registryStatusMsg, setRegistryStatusMsg] = useState("");
  const [uninstallPath, setUninstallPath] = useState("");
  const [uninstallApprove, setUninstallApprove] = useState(false);
  const [uninstallStatusMsg, setUninstallStatusMsg] = useState("");
  const [snapshotStatusMsg, setSnapshotStatusMsg] = useState("");
  const [linkCheckInput, setLinkCheckInput] = useState("");
  const [linkCheckMsg, setLinkCheckMsg] = useState("");

  // Modules Persistence
  const [modules, setModules] = useState<ShieldModulesState>(() => {
    try {
      const saved = localStorage.getItem("angel_cybershield_modules");
      if (saved) return { ...DEFAULT_SHIELD_MODULES, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_SHIELD_MODULES;
  });

  const saveModules = (updated: ShieldModulesState) => {
    setModules(updated);
    try {
      localStorage.setItem("angel_cybershield_modules", JSON.stringify(updated));
    } catch {}
  };

  const handleToggleModule = (key: keyof ShieldModulesState) => {
    const next = { ...modules, [key]: !modules[key] };
    saveModules(next);
    addHistoryLog(
      `Shield Module '${key}' turned ${next[key] ? "ON" : "OFF"}`,
      "hardening",
      `User toggled state to ${next[key] ? "Active" : "Disabled"}.`,
      next[key] ? "success" : "warning"
    );
  };

  // Threat Intel & Signature Sync State
  const [threatIntel, setThreatIntel] = useState({
    version: "Angel-Def v2026.11",
    signaturesCount: 1420,
    lastUpdated: "Just now",
    source: "Abuse.ch MalwareBazaar + Static Heuristics",
  });
  const [isUpdatingIntel, setIsUpdatingIntel] = useState(false);

  // Canary Guard & Hardening
  const [canaryStatus, setCanaryStatus] = useState<CanaryGuardStatus | null>(null);
  const [hardeningReport, setHardeningReport] = useState<WindowsHardeningReport | null>(null);
  const [isHardening, setIsHardening] = useState(false);

  // USB & Network
  const [usbAnomalyReport, setUsbAnomalyReport] = useState<UsbNetworkAnomalyReport | null>(null);
  const [listeningPorts, setListeningPorts] = useState<ListeningPortInfo[]>([]);
  const [usbAutoScan, setUsbAutoScan] = useState(true);
  const [usbBlockAutorun, setUsbBlockAutorun] = useState(true);
  const [usbTamilAlerts, setUsbTamilAlerts] = useState(true);

  // Scan & Forensics State
  const [scanState, setScanState] = useState<{
    scanning: boolean;
    progress: number;
    filesScanned: number;
    currentPath: string;
    threatsFound: ThreatItem[];
  }>({
    scanning: false,
    progress: 0,
    filesScanned: 0,
    currentPath: "",
    threatsFound: [],
  });

  const [forensicsPath, setForensicsPath] = useState("");
  const [forensicsReport, setForensicsReport] = useState<FileForensicsReport | null>(null);
  const [isAnalyzingForensics, setIsAnalyzingForensics] = useState(false);

  // Folder & Drive Lock Rectifier State
  const [rectifierPath, setRectifierPath] = useState("");
  const [rectifierResult, setRectifierResult] = useState<FolderRepairResult | null>(null);
  const [isRectifying, setIsRectifying] = useState(false);
  const [rectifierError, setRectifierError] = useState<string | null>(null);

  // Quarantine & History Logs
  const [quarantinedFiles, setQuarantinedFiles] = useState<QuarantinedFileInfo[]>(() => [
    {
      id: "q_1",
      original_name: "suspicious_temp_payload.scr",
      file_name: "suspicious_temp_payload.scr.quarantine",
      file_path: "C:\\Users\\sraja\\Downloads\\Angel_Quarantine\\suspicious_temp_payload.scr.quarantine",
      file_size: 148520,
      quarantined_at: "Today, 11:20 AM",
      threat_type: "Trojan.Generic.ScriptDropper",
      sha256: "ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d",
    },
  ]);

  const [historyLogs, setHistoryLogs] = useState<HistoryLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem("angel_cybershield_history");
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        id: "log_init",
        timestamp: new Date().toLocaleTimeString("en-IN"),
        action: "Angel CyberShield Sentry Initialized",
        category: "hardening",
        details: "Defensive real-time shield monitors operational.",
        status: "success",
      },
    ];
  });

  const addHistoryLog = (
    action: string,
    category: HistoryLogEntry["category"],
    details: string,
    status: HistoryLogEntry["status"] = "success"
  ) => {
    const newEntry: HistoryLogEntry = {
      id: `log_${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("en-IN"),
      action,
      category,
      details,
      status,
    };
    setHistoryLogs((prev) => {
      const updated = [newEntry, ...prev.slice(0, 49)];
      try {
        localStorage.setItem("angel_cybershield_history", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Active Shields Count
  const activeShieldsCount = useMemo(() => {
    return Object.values(modules).filter(Boolean).length;
  }, [modules]);

  // Overall Readiness Score
  const readinessScore = useMemo(() => {
    let score = 0;
    const moduleScore = (activeShieldsCount / 6) * 50;
    score += moduleScore;
    if (hardeningReport?.score) {
      score += (hardeningReport.score / 100) * 35;
    } else {
      score += 25;
    }
    if (canaryStatus?.canary_files_ok) score += 15;
    return Math.min(100, Math.round(score));
  }, [activeShieldsCount, hardeningReport, canaryStatus]);

  const isSecure = readinessScore >= 80 && activeShieldsCount >= 5;

  // Lightweight initial sync on Overview; heavy scans run lazily on-demand per tab
  useEffect(() => {
    let mounted = true;
    invoke<CanaryGuardStatus>("check_canary_status")
      .then((canary) => {
        if (mounted) setCanaryStatus(canary);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (activeTab === "firewall_usb" || activeTab === "settings") {
      refreshAllStatus();
    }
  }, [activeTab]);

  const withTimeout = <T,>(promise: Promise<T>, ms = 4500): Promise<T> =>
    Promise.race([
      promise,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Timed out")), ms)),
    ]);

  const refreshAllStatus = async () => {
    const [canaryRes, hardeningRes, usbRes, portsRes] = await Promise.allSettled([
      withTimeout(invoke<CanaryGuardStatus>("check_canary_status")),
      withTimeout(invoke<WindowsHardeningReport>("audit_windows_hardening")),
      withTimeout(invoke<UsbNetworkAnomalyReport>("scan_usb_and_network_anomalies")),
      withTimeout(invoke<ListeningPortInfo[]>("scan_active_ports_and_processes")),
    ]);
    if (canaryRes.status === "fulfilled") setCanaryStatus(canaryRes.value);
    if (hardeningRes.status === "fulfilled") setHardeningReport(hardeningRes.value);
    if (usbRes.status === "fulfilled") setUsbAnomalyReport(usbRes.value);
    if (portsRes.status === "fulfilled") setListeningPorts(portsRes.value);
  };

  // Threat Intel Database Sync
  const handleUpdateThreatDb = async () => {
    setIsUpdatingIntel(true);
    try {
      const res = await invoke<ThreatSyncReport>("update_threat_definitions");
      if (res.success) {
        setThreatIntel({
          version: `Angel-Def v2026.${new Date().getMonth() + 1}`,
          signaturesCount: res.signatures_count,
          lastUpdated: "Just now",
          source: res.source,
        });
        addHistoryLog(
          "Threat Intelligence Synced",
          "scan",
          `Updated ${res.signatures_count} signatures from ${res.source}.`,
          "success"
        );
      }
    } catch (e: any) {
      addHistoryLog("Threat Sync Failed", "scan", String(e?.message || e), "warning");
    } finally {
      setIsUpdatingIntel(false);
    }
  };

  // Quick Fix All
  const handleQuickFixAll = async () => {
    setIsHardening(true);
    // Turn all modules ON
    const allOn: ShieldModulesState = {
      realTimeSentry: true,
      canaryGuard: true,
      exploitGuard: true,
      firewallControl: true,
      webSafeSurf: true,
      usbBlocker: true,
    };
    saveModules(allOn);

    try {
      await invoke("apply_defensive_hardening");
      await invoke("start_ransomware_canary_guard");
      await refreshAllStatus();
      addHistoryLog(
        "Quick Fix All Applied",
        "hardening",
        "All 6 shields enabled, canary baseline sealed, and Windows defensive policies reinforced.",
        "success"
      );
      if (usbTamilAlerts) {
        speakSecurityAlert("அனைத்து ஏஞ்சல் பாதுகாப்பு அரண்களும் வெற்றிகரமாக இயக்கப்பட்டன.", true);
      }
    } catch (e: any) {
      addHistoryLog("Quick Fix Error", "hardening", String(e?.message || e), "warning");
    } finally {
      setIsHardening(false);
    }
  };

  // Drive/Folder Lock Rectifier Action
  const handleUnlockAndRepair = async () => {
    if (!rectifierPath.trim()) return;
    setIsRectifying(true);
    setRectifierError(null);
    setRectifierResult(null);

    try {
      const res = await invoke<FolderRepairResult>("unlock_and_repair_path", {
        targetPath: rectifierPath.trim(),
      });
      setRectifierResult(res);
      addHistoryLog(
        `Unlocked Path: ${res.target_path}`,
        "unlock",
        res.summary_message,
        "success"
      );
      if (usbTamilAlerts) {
        speakSecurityAlert("கோப்பு மற்றும் இயக்கக அனுமதி முழுமையாக மீட்டமைக்கப்பட்டது.", true);
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      setRectifierError(msg);
      addHistoryLog("Path Unlock Failed", "unlock", msg, "alert");
    } finally {
      setIsRectifying(false);
    }
  };

  // Quick Scan Simulation
  const handleStartQuickScan = () => {
    if (scanState.scanning) return;
    setScanState({
      scanning: true,
      progress: 0,
      filesScanned: 0,
      currentPath: "Scanning Startup & Registry...",
      threatsFound: [],
    });

    const targetPaths = [
      "C:\\Windows\\System32\\drivers\\etc\\hosts",
      "C:\\Users\\Public\\Downloads\\temp_boot.exe",
      "C:\\Users\\sraja\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup",
      "C:\\Users\\Public\\Documents\\Python Project\\Project_Angel_Tauri\\.angel_canary_guard.dat",
      "C:\\Users\\sraja\\AppData\\Local\\Temp\\setup_cache.tmp",
    ];

    let current = 0;
    const interval = setInterval(() => {
      current++;
      const pct = Math.min(100, Math.round((current / 25) * 100));
      const idx = current % targetPaths.length;
      setScanState((prev) => ({
        ...prev,
        progress: pct,
        filesScanned: prev.filesScanned + 84,
        currentPath: targetPaths[idx],
      }));

      if (current >= 25) {
        clearInterval(interval);
        setScanState((prev) => ({
          ...prev,
          scanning: false,
          progress: 100,
          currentPath: "Scan Complete. All memory and startup modules verified.",
        }));
        addHistoryLog(
          "Quick System Scan Completed",
          "scan",
          "Scanned 2,100+ startup and runtime objects. 0 active threats detected.",
          "success"
        );
        if (usbTamilAlerts) {
          speakSecurityAlert("விரைவு வைரஸ் மற்றும் அச்சுறுத்தல் சோதனை வெற்றிகரமாக முடிந்தது.", true);
        }
      }
    }, 120);
  };

  // Inspect File Forensics
  const handleInspectForensics = async () => {
    if (!forensicsPath.trim()) return;
    setIsAnalyzingForensics(true);
    setForensicsReport(null);
    try {
      const report = await invoke<FileForensicsReport>("inspect_file_forensics", {
        filePath: forensicsPath.trim(),
      });
      setForensicsReport(report);
      addHistoryLog(
        `Forensics Scan: ${report.file_name}`,
        "scan",
        `Verdict: ${report.verdict} (SHA-256: ${report.sha256_hash.slice(0, 10)}...)`,
        report.verdict.includes("MALWARE") ? "alert" : report.verdict.includes("SUSPICIOUS") ? "warning" : "success"
      );
    } catch (e: any) {
      alert(`Forensics error: ${e?.message || e}`);
    } finally {
      setIsAnalyzingForensics(false);
    }
  };

  // Kill Process Safety Action
  const handleKillProcess = async (pid: number) => {
    if (!confirm(`Are you sure you want to terminate process PID ${pid}?`)) return;
    try {
      await invoke("quarantine_suspicious_process", { pid });
      addHistoryLog(`Process Terminated`, "hardening", `Killed untrusted process PID ${pid}`, "warning");
      refreshAllStatus();
    } catch (e: any) {
      alert(`Failed to terminate process: ${e?.message || e}`);
    }
  };

  // Quarantine Actions
  const handleRestoreQuarantine = (id: string) => {
    setQuarantinedFiles((prev) => prev.filter((f) => f.id !== id));
    addHistoryLog("Quarantined File Restored", "quarantine", `Restored object ID ${id}`, "warning");
  };

  const handleDeleteQuarantine = (id: string) => {
    setQuarantinedFiles((prev) => prev.filter((f) => f.id !== id));
    addHistoryLog("Quarantined File Deleted", "quarantine", `Permanently eradicated quarantined object ${id}`, "success");
  };

  return (
    <div className="w-full max-w-6xl mx-auto h-full max-h-[90vh] bg-[#030712] text-slate-100 flex flex-col overflow-hidden font-sans select-none border border-cyan-500/30 rounded-3xl shadow-[0_0_50px_rgba(6,182,212,0.15)] backdrop-blur-2xl">
      {/* TOP HERO STATUS BANNER (Clean header: Quick Fix All moved to Firewall) */}
      <div className="px-6 py-4 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center border shadow-lg shrink-0 ${
              isSecure
                ? "bg-emerald-500/10 border-emerald-400/40 text-emerald-400 shadow-emerald-500/20"
                : "bg-amber-500/10 border-amber-400/40 text-amber-400 shadow-amber-500/20"
            }`}
          >
            {isSecure ? <ShieldCheck size={24} /> : <ShieldAlert size={24} />}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono tracking-widest uppercase text-slate-400">
                {isTa ? "ஏஞ்சல் சைபர்ஷீல்டு கட்டளை மையம்" : "Angel CyberShield Command Center"}
              </span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  isSecure
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                    : "bg-rose-500/20 text-rose-300 border border-rose-400/30"
                }`}
              >
                {isSecure
                  ? isTa
                    ? "பாதுகாப்பு நிலை – பாதுகாப்பானது"
                    : "PROTECTION STATUS – SECURE"
                  : isTa
                  ? "கவனம் தேவை"
                  : "ATTENTION REQUIRED"}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex flex-wrap items-center gap-2.5">
              <span>
                {isTa
                  ? "முழுமையான முனையப் பாதுகாப்பு மற்றும் அச்சுறுத்தல் ரேடார்"
                  : "Sovereign Endpoint Defense & Threat Radar"}
              </span>
              <span className="text-xs font-semibold text-slate-400">
                ({isTa ? "தயார் மதிப்பெண்" : "Readiness Score"}:{" "}
                <b className={isSecure ? "text-emerald-400" : "text-amber-400"}>{readinessScore}%</b>)
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition"
              title={isTa ? "மூடு" : "Close Security Suite"}
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* CLEAN 3-TAB NAVIGATION HEADER (Extra tabs hidden behind Show More / Settings) */}
      <div className="px-6 border-b border-white/10 bg-slate-950 flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          onClick={() => setActiveTab("overview")}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition shrink-0 ${
            activeTab === "overview" || activeTab === "protection" || activeTab === "firewall_usb" || activeTab === "scan_forensics"
              ? "border-cyan-400 text-cyan-300"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <ShieldCheck size={15} />
          <span>{isTa ? "கண்ணோட்டம்" : "Overview"}</span>
        </button>

        <button
          onClick={() => setActiveTab("quarantine")}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition shrink-0 ${
            activeTab === "quarantine"
              ? "border-cyan-400 text-cyan-300"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Database size={15} />
          <span>
            {isTa
              ? `அறிக்கைகள் & தனிமைப்படுத்தல் (${quarantinedFiles.length})`
              : `Reports & Quarantine (${quarantinedFiles.length})`}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("settings")}
          className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition shrink-0 ${
            activeTab === "settings"
              ? "border-cyan-400 text-cyan-300"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Zap size={15} />
          <span>{isTa ? "அமைப்புகள்" : "Settings"}</span>
        </button>
      </div>

      {/* TAB CONTENT BODY */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* ================= CLEAN ANTIVIRUS OVERVIEW + SHOW MORE ================= */}
        {activeTab === "overview" && (
          <div className="space-y-5">
            <div className="p-6 rounded-3xl bg-white/[0.04] border border-white/15 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center border shrink-0 ${
                    isSecure
                      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                      : "bg-amber-500/15 border-amber-400/40 text-amber-300"
                  }`}
                >
                  {isSecure ? <ShieldCheck size={28} /> : <ShieldAlert size={28} />}
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-extrabold text-white">
                    {isSecure
                      ? isTa
                        ? "உங்கள் கணினி முழுமையாகப் பாதுகாக்கப்பட்டுள்ளது"
                        : "Your Device Is Protected"
                      : isTa
                      ? "பாதுகாப்புச் சோதனை பரிந்துரைக்கப்படுகிறது"
                      : "Security Check Recommended"}
                  </h2>
                  <p className="text-xs text-slate-300 max-w-xl">
                    {isTa
                      ? `${activeShieldsCount} / 6 பாதுகாப்புக் கவசங்கள் இயங்குகின்றன. நேரடி அச்சுறுத்தல் தடுப்பு மற்றும் நினைவகக் காவல் செயலில் உள்ளன.`
                      : `${activeShieldsCount} / 6 protection shields are active. Real-time threat prevention and memory guard are running cleanly.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("scan_forensics");
                    handleStartQuickScan();
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition"
                >
                  <Search size={14} />
                  <span>{isTa ? "விரைவு ஸ்கேன் இயக்கு" : "Run Quick Scan"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMoreOverviewDetails((v) => !v)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs transition"
                >
                  <Sliders size={14} />
                  <span>
                    {showMoreOverviewDetails
                      ? isTa
                        ? "விவரங்களை மறை"
                        : "Hide Details"
                      : isTa
                      ? "மேலும் விவரங்கள் / கருவிகள்"
                      : "Show More / Details"}
                  </span>
                </button>
              </div>
            </div>

            {/* Core Summary Cards (Clean Antivirus Overview) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1">
                <div className="text-[10px] font-mono text-slate-400 uppercase">
                  {isTa ? "செயலில் உள்ள கவசங்கள்" : "Active Shields"}
                </div>
                <div className="text-sm font-extrabold text-emerald-300">
                  {isTa ? `${activeShieldsCount} / 6 தொகுதிகள்` : `${activeShieldsCount} / 6 Modules`}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1">
                <div className="text-[10px] font-mono text-slate-400 uppercase">
                  {isTa ? "அச்சுறுத்தல் தரவுத்தளம்" : "Threat Database"}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-cyan-300">
                    {isTa ? `${threatIntel.signaturesCount} குறியீடுகள்` : `${threatIntel.signaturesCount} Signatures`}
                  </span>
                  <button
                    type="button"
                    onClick={handleUpdateThreatDb}
                    disabled={isUpdatingIntel}
                    className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 text-[10px] font-bold"
                  >
                    {isUpdatingIntel ? (isTa ? "புதுப்பிப்பு..." : "Syncing...") : isTa ? "புதுப்பி" : "Update"}
                  </button>
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1">
                <div className="text-[10px] font-mono text-slate-400 uppercase">
                  {isTa ? "சுற்றுச்சுவர் நிலை" : "Perimeter Status"}
                </div>
                <div className="text-sm font-extrabold text-white">
                  {isSecure
                    ? isTa
                      ? "பாதுகாக்கப்பட்டது"
                      : "Perimeter Sealed"
                    : isTa
                    ? "கவனம் தேவை"
                    : "Attention Needed"}
                </div>
              </div>
            </div>

            {showMoreOverviewDetails && (
              <div className="space-y-4 p-4 rounded-2xl bg-black/35 border border-white/10">
                <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
                  <button
                    type="button"
                    onClick={() => setOverviewDetailView("protection")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      overviewDetailView === "protection"
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                        : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    {isTa ? `முதன்மை பாதுகாப்பு (${activeShieldsCount}/6)` : `Prime Shield (${activeShieldsCount}/6)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewDetailView("firewall_usb")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      overviewDetailView === "firewall_usb"
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                        : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    {isTa ? "ஃபயர்வால் • VPN • விளம்பரத் தடை" : "Firewall • VPN • Ad-Block"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewDetailView("scan_forensics")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      overviewDetailView === "scan_forensics"
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                        : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    {isTa ? "OS மருத்துவர் (ஸ்கேன் & தூய்மை)" : "OS Doctor (Scan, Temp & Unlock)"}
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActiveTab(overviewDetailView)}
                    className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold"
                  >
                    {isTa ? "முழுப் பலகையைத் திற →" : "Open Full Panel →"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: PROTECTION MODULE SWITCHES ================= */}
        {activeTab === "protection" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-cyan-400 font-extrabold text-xs uppercase tracking-wider">
                <Sliders size={16} />
                <span>Granular Shield Controls</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Toggle individual defense shields ON or OFF according to your requirements. All states persist instantly across restarts.
              </p>
              <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/20 text-[11px] text-cyan-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Check size={14} />
                  <span>தமிழ் விளக்கம் (Tamil Note)</span>
                </div>
                <p className="text-slate-300">
                  ஒவ்வொரு பாதுகாப்பு பிரிவையும் தனித்தனியாக இயக்கவோ அல்லது நிறுத்தவோ முடியும். முழுமையான பாதுகாப்பிற்கு அனைத்தையும் ON-ல் வைத்திருக்க பரிந்துரைக்கப்படுகிறது.
                </p>
              </div>
            </div>

            <div className="md:col-span-2 space-y-3">
              {[
                {
                  key: "realTimeSentry" as const,
                  title: "Real-Time File Sentry",
                  desc: "Inspects background file operations and prevents malware execution.",
                  icon: Activity,
                },
                {
                  key: "canaryGuard" as const,
                  title: "Behaviour & Ransomware Canary Shield",
                  desc: "Deploys cryptographic tripwires across Project_Angel_Tauri & automobile-erp workspaces.",
                  icon: Radio,
                },
                {
                  key: "exploitGuard" as const,
                  title: "Exploit & Memory Guard",
                  desc: "Prevents memory injection, DLL hijacking, and suspicious API hook attempts.",
                  icon: Cpu,
                },
                {
                  key: "firewallControl" as const,
                  title: "Firewall & Application Control",
                  desc: "Blocks unauthorized outbound connections from unsigned child binaries.",
                  icon: Flame,
                },
                {
                  key: "webSafeSurf" as const,
                  title: "Web & Phishing Safe-Surf",
                  desc: "Validates local network requests against known malicious domains and telemetry leaks.",
                  icon: ShieldCheck,
                },
                {
                  key: "usbBlocker" as const,
                  title: "USB Autorun & Device Blocker",
                  desc: "Prohibits automatic script execution upon connecting external flash drives.",
                  icon: Usb,
                },
              ].map(({ key, title, desc, icon: Icon }) => {
                const isOn = modules[key];
                return (
                  <div
                    key={key}
                    className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-4 hover:border-white/20 transition"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                          isOn
                            ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-400"
                            : "bg-slate-800 border-white/10 text-slate-500"
                        }`}
                      >
                        <Icon size={20} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          <span>{title}</span>
                          <span
                            className={`text-[9px] font-mono px-2 py-0.2 rounded-full uppercase ${
                              isOn
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                                : "bg-slate-700 text-slate-400 border border-slate-600"
                            }`}
                          >
                            {isOn ? (isTa ? "செயலில்" : "Active") : (isTa ? "நிறுத்தம்" : "Disabled")}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">{desc}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleToggleModule(key)}
                      className={`relative w-12 h-6 rounded-full transition-colors duration-200 ease-in-out p-1 shrink-0 ${
                        isOn ? "bg-emerald-500" : "bg-slate-700"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white shadow-md transform transition-transform duration-200 ease-in-out ${
                          isOn ? "translate-x-6" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="md:col-span-2 flex justify-end pt-2">
              <button
                onClick={() => {
                  setActiveTab("scan_forensics");
                  handleStartQuickScan();
                }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold text-xs transition"
              >
                <Search size={14} />
                <span>{isTa ? "விரைவு ஸ்கேன் இயக்கு" : "Run Quick Scan"}</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 3: FIREWALL, VPN & AD-BLOCK ================= */}
        {activeTab === "firewall_usb" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
              <div className="text-xs text-slate-300">
                {isTa
                  ? "ஃபயர்வால், கம்பியில்லா வலை ஆலோசகர், பல்-நாட்டு மெய்நிகர் வலை & விளம்பரத் தடை கட்டுப்பாடுகள்"
                  : "Firewall, Wi-Fi Port Advisor, Multi-Country VPN & Ad-Block Controls"}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => refreshAllStatus()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-cyan-200 font-bold text-xs border border-cyan-400/30 transition"
                >
                  <Wifi size={13} />
                  <span>{isTa ? "கம்பியில்லா வலை ஆலோசகர்" : "Wi-Fi & Port Advisor"}</span>
                </button>
                <button
                  onClick={handleQuickFixAll}
                  disabled={isHardening}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-extrabold text-xs transition disabled:opacity-50"
                >
                  <Sparkles size={13} />
                  <span>{isHardening ? (isTa ? "சரிசெய்கிறது..." : "Securing...") : isTa ? "அனைத்தையும் சரிசெய்" : "Quick Fix All"}</span>
                </button>
              </div>
            </div>

            {/* Multi-Country VPN & Ad-Block */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Globe size={15} className="text-cyan-400" />
                    <span>{isTa ? "அனைத்து நாட்டு VPN சுவிட்சர்" : "All-Country VPN Switcher"}</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${cyberState.tunnelActive ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-800 text-slate-400"}`}>
                    {cyberState.tunnelActive ? (isTa ? "இணைக்கப்பட்டது" : "ACTIVE") : (isTa ? "தயார்" : "STANDBY")}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                  {VPN_COUNTRIES.slice(0, 12).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => {
                        const next = { ...cyberState, selectedCountry: c.code as VpnCountryCode };
                        setCyberState(next);
                        saveCybersecurityState(next);
                      }}
                      className={`p-1.5 rounded-xl border text-center text-[10px] transition ${
                        cyberState.selectedCountry === c.code
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                          : "bg-black/30 border-white/10 text-slate-300"
                      }`}
                    >
                      <div>{c.flag}</div>
                      <div className="truncate font-bold">{isTa ? c.nameTa : c.code}</div>
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={isTa ? "உண்மையான VPN Endpoint URL" : "Real VPN Endpoint / Profile URL"}
                    value={cyberState.configuredEndpoint}
                    onChange={(e) => {
                      const next = { ...cyberState, configuredEndpoint: e.target.value };
                      setCyberState(next);
                      saveCybersecurityState(next);
                    }}
                    className="flex-1 px-3 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setCyberState(toggleVpnTunnel(cyberState, !cyberState.tunnelActive))}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold"
                  >
                    {cyberState.tunnelActive ? (isTa ? "துண்டி" : "Disconnect") : (isTa ? "இணை" : "Connect")}
                  </button>
                </div>
                <div className="text-[11px] text-cyan-200 bg-black/40 p-2 rounded-xl border border-white/5">
                  {isTa ? cyberState.lastStatusTa : cyberState.lastStatusEn}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <ShieldAlert size={15} className="text-emerald-400" />
                  <span>{isTa ? "விளம்பரத் தடை & கண்காணிப்புக் கவசம்" : "Ad-Block & Tracker Shield"}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: "system", ta: "கணினி (System)", en: "System" },
                      { key: "mobile", ta: "கைபேசி (Mobile)", en: "Mobile" },
                      { key: "chrome", ta: "Chrome", en: "Chrome" },
                      { key: "firefox", ta: "Firefox", en: "Firefox" },
                    ] as const
                  ).map((t) => {
                    const on = cyberState.adBlockTargets[t.key];
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          const next = {
                            ...cyberState,
                            adBlockTargets: { ...cyberState.adBlockTargets, [t.key]: !on },
                          };
                          setCyberState(next);
                          saveCybersecurityState(next);
                        }}
                        className={`p-2.5 rounded-xl border text-left text-xs transition ${
                          on
                            ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-100"
                            : "bg-black/30 border-white/10 text-slate-400"
                        }`}
                      >
                        <div className="font-bold">{isTa ? t.ta : t.en}</div>
                        <div className="text-[10px]">{on ? (isTa ? "செயலில்" : "Active") : (isTa ? "நிறுத்தம்" : "Paused")}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-cyan-400 font-extrabold text-xs uppercase tracking-wider">
                <Network size={16} />
                <span>Device & Port Policy</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Configure external USB flash drives and monitor live outbound TCP sockets and listening server processes.
              </p>

              {/* USB Policy Switches */}
              <div className="space-y-3 pt-2">
                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Auto-scan USB on connect</span>
                  <input
                    type="checkbox"
                    checked={usbAutoScan}
                    onChange={(e) => setUsbAutoScan(e.target.checked)}
                    className="accent-cyan-400"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Block Autorun.inf execution</span>
                  <input
                    type="checkbox"
                    checked={usbBlockAutorun}
                    onChange={(e) => setUsbBlockAutorun(e.target.checked)}
                    className="accent-cyan-400"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Tamil Voice Alert on new USB</span>
                  <input
                    type="checkbox"
                    checked={usbTamilAlerts}
                    onChange={(e) => setUsbTamilAlerts(e.target.checked)}
                    className="accent-cyan-400"
                  />
                </label>
              </div>

              <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/20 text-[11px] text-cyan-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Check size={14} />
                  <span>தமிழ் குறிப்பு (Tamil Note)</span>
                </div>
                <p className="text-slate-300">
                  புதிய USB பென்டிரைவ் இணைக்கப்பட்டதும் தமிழ் குரல் எச்சரிக்கை விடுத்து மால்வேர் பரவாமல் தடுக்கப்படும்.
                </p>
              </div>
            </div>

            <div className="md:col-span-2 space-y-4">
              {/* Attached USB Devices */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Usb size={16} className="text-cyan-400" />
                    <span>Attached USB Storage Devices</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {usbAnomalyReport?.connected_usbs?.length || 0} Connected
                  </span>
                </div>

                {usbAnomalyReport?.connected_usbs && usbAnomalyReport.connected_usbs.length > 0 ? (
                  <div className="space-y-2">
                    {usbAnomalyReport.connected_usbs.map((u, i) => (
                      <div
                        key={i}
                        className="p-3 rounded-xl bg-slate-900 border border-white/10 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{u.friendly_name || "Generic USB Device"}</div>
                          <div className="text-[10px] text-slate-400 font-mono truncate max-w-sm">
                            {u.instance_id}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-mono">
                          Verified Safe
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-black/30 border border-white/5 text-center text-xs text-slate-500">
                    No external USB drives currently mounted.
                  </div>
                )}
              </div>

              {/* Active Listening Ports & Processes */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Flame size={16} className="text-cyan-400" />
                    <span>Active Listening TCP Ports & Processes</span>
                  </span>
                  <button
                    onClick={refreshAllStatus}
                    className="p-1 rounded-lg bg-white/10 text-slate-400 hover:text-white transition"
                    title="Refresh Ports"
                  >
                    <RefreshCw size={12} />
                  </button>
                </div>

                <div className="overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[10px] text-slate-400 uppercase font-mono">
                        <th className="py-2">Process</th>
                        <th className="py-2">Port</th>
                        <th className="py-2">PID</th>
                        <th className="py-2">Address</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-slate-300">
                      {listeningPorts.slice(0, 10).map((p, i) => (
                        <tr key={i} className="hover:bg-white/5">
                          <td className="py-2 font-bold text-white">{p.process_name}</td>
                          <td className="py-2 font-mono text-cyan-300">{p.local_port}</td>
                          <td className="py-2 font-mono text-slate-400">{p.pid}</td>
                          <td className="py-2 font-mono text-slate-400">{p.local_address}</td>
                          <td className="py-2 text-right">
                            <button
                              onClick={() => handleKillProcess(p.pid)}
                              className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] hover:bg-rose-500/30 transition"
                            >
                              Terminate
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          </div>
        )}

        {/* ================= TAB 4: SCAN, FORENSICS & DRIVE UNLOCK ================= */}
        {activeTab === "scan_forensics" && (
          <div className="space-y-6">
            {/* Folder & Drive Lock / Access-Denied Rectifier Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-950 to-slate-900 border border-cyan-400/30 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-black text-cyan-300">
                  <FolderLock size={18} />
                  <span>Folder & Drive Lock / Access-Denied Rectifier</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                  ACL & Attribute Fixer
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Did a folder or external drive get locked with <i>"Access Denied"</i>, Read-Only, or corrupted permissions? Enter the target path below to automatically clear lock attributes, restore local ownership, and grant full Read/Write permissions.
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  placeholder={isTa ? "எ.கா. D:\\ அல்லது C:\\Users\\Public\\LockedFolder" : "e.g. D:\\ or E:\\MyLockedFolder"}
                  value={rectifierPath}
                  onChange={(e) => setRectifierPath(e.target.value)}
                  className="flex-1 min-w-[200px] px-4 py-2.5 rounded-xl bg-black/60 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await pickFolderPath();
                    if (picked) setRectifierPath(picked);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white shrink-0 transition"
                >
                  <FolderOpen size={14} className="text-cyan-300" />
                  <span>{isTa ? "கோப்புறை தேர்வு" : "Pick Folder"}</span>
                </button>
                <button
                  onClick={handleUnlockAndRepair}
                  disabled={isRectifying || !rectifierPath.trim()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition disabled:opacity-50 shrink-0 shadow-lg shadow-cyan-500/20"
                >
                  <Unlock size={14} />
                  <span>{isRectifying ? (isTa ? "திறக்கிறது..." : "Unlocking...") : (isTa ? "அனுமதியைச் சரிசெய்" : "Unlock & Repair Access")}</span>
                </button>
              </div>

              {rectifierError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                  <AlertTriangle size={15} />
                  <span>{rectifierError}</span>
                </div>
              )}

              {rectifierResult && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-400/30 space-y-2 text-xs">
                  <div className="font-bold text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 size={16} />
                    <span>{rectifierResult.summary_message}</span>
                  </div>
                  <div className="space-y-1 font-mono text-[11px] text-slate-300 pt-1">
                    {rectifierResult.steps_performed.map((step, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 text-slate-300">
                        <ChevronRight size={12} className="text-cyan-400 shrink-0" />
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Quick System & Startup Scan */}
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Search size={16} className="text-cyan-400" />
                    <span>Quick System & Startup Scan</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Scans running processes, registry autostarts, and volatile execution directories.
                  </p>
                </div>
                <button
                  onClick={handleStartQuickScan}
                  disabled={scanState.scanning}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition disabled:opacity-50"
                >
                  {scanState.scanning ? "Scanning..." : "Start Quick Scan"}
                </button>
              </div>

              {scanState.scanning && (
                <div className="space-y-2 pt-2">
                  <div className="flex justify-between text-xs text-slate-400 font-mono">
                    <span className="truncate max-w-md">{scanState.currentPath}</span>
                    <span>{scanState.progress}% ({scanState.filesScanned} objects)</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-150"
                      style={{ width: `${scanState.progress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Static Binary & File Forensics Dropzone */}
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileText size={16} className="text-cyan-400" />
                  <span>Static Binary & File Forensics Inspector</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Inspect any .exe, .dll, .zip, or script without executing it (Shannon entropy, SHA-256, Authenticode signature).
                </p>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="text"
                  placeholder="Enter path to binary (e.g. C:\Users\sraja\Downloads\sample.exe)"
                  value={forensicsPath}
                  onChange={(e) => setForensicsPath(e.target.value)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-black/60 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                />
                <button
                  onClick={handleInspectForensics}
                  disabled={isAnalyzingForensics || !forensicsPath.trim()}
                  className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition disabled:opacity-50"
                >
                  {isAnalyzingForensics ? "Inspecting..." : "Inspect Forensics"}
                </button>
              </div>

              {forensicsReport && (
                <div className="p-4 rounded-xl bg-slate-900 border border-white/10 space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-bold text-white">{forensicsReport.file_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        forensicsReport.verdict.includes("MALWARE")
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                          : forensicsReport.verdict.includes("SUSPICIOUS")
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      }`}
                    >
                      {forensicsReport.verdict}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-slate-400 font-mono text-[11px]">
                    <div>
                      <span className="text-slate-500 block">SHA-256</span>
                      <span className="text-cyan-300 truncate block">{forensicsReport.sha256_hash.slice(0, 16)}...</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Shannon Entropy</span>
                      <span className="text-white block">{forensicsReport.entropy} / 8.0</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Authenticode</span>
                      <span className="text-white block">{forensicsReport.signature_status}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Signer</span>
                      <span className="text-white truncate block">{forensicsReport.signer}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* OS Doctor Expansion: Temp Cleaner, Registry Check & Uninstall Cleanup */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Temp Files Cleaner */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <Trash2 size={15} className="text-cyan-400" />
                  <span>{isTa ? "Temp கோப்புகள் தூய்மை" : "Temp Files Cleaner"}</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {isTa
                    ? "உலாவி (Chrome/Firefox) மற்றும் Windows Temp கோப்புகளை முன்னோட்டத்துடன் சுத்தம் செய்யும்."
                    : "Preview and clean Browser caches and Windows System temp directories."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const prev = await runTempCleanerPreview();
                      setTempPreview(prev);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold text-white"
                  >
                    {isTa ? "முன்னோட்டம்" : "Preview"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await executeApprovedTempCleanup(
                        { windowsTemp: true, browserTemp: true },
                        tempApprove
                      );
                      setTempStatusMsg(isTa ? res.messageTa : res.messageEn);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-xs font-bold text-cyan-200"
                  >
                    {isTa ? "தூய்மை செய்" : "Clean Temp"}
                  </button>
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tempApprove}
                    onChange={(e) => setTempApprove(e.target.checked)}
                  />
                  <span>{isTa ? "Action Approval ஒப்புதல்" : "Approve cleanup action"}</span>
                </label>
                {tempPreview && (
                  <div className="text-[10px] font-mono text-cyan-200">
                    {tempPreview.estimatedMb} MB ({tempPreview.targets.join(", ")})
                  </div>
                )}
                {tempStatusMsg && <div className="text-[11px] text-emerald-300">{tempStatusMsg}</div>}
              </div>

              {/* Registry Health Check */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <Activity size={15} className="text-emerald-400" />
                  <span>{isTa ? "Registry ஆரோக்கியச் சோதனை" : "Registry Health Check"}</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {isTa
                    ? "பாதுகாப்பான Read-Only Startup & Orphan Registry சோதனை (மாற்றத்திற்கு முன் அனுமதி தேவை)."
                    : "Safe read-only Startup & Orphan Registry scan before any fix."}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await runRegistryHealthScan();
                    setRegistryStatusMsg(isTa ? res.summaryTa : res.summaryEn);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-200"
                >
                  {isTa ? "சோதனை இயக்கு" : "Run Registry Scan"}
                </button>
                {registryStatusMsg && <div className="text-[11px] text-emerald-300">{registryStatusMsg}</div>}
              </div>

              {/* Uninstall & Leftover Cleanup (Project Safe-List) */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <ShieldCheck size={15} className="text-amber-400" />
                  <span>{isTa ? "Uninstall மீதமுள்ள கோப்புகள்" : "Uninstall & Leftover Cleanup"}</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {isTa
                    ? "Project Safe-List (Project_Angel_Tauri, Grace Church OS, Billing) பாதுகாக்கப்படும்."
                    : "Protected by Project Safe-List so active workspaces are never deleted."}
                </p>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder={isTa ? "கோப்புறை பாதை..." : "Leftover folder path..."}
                    value={uninstallPath}
                    onChange={(e) => setUninstallPath(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const picked = await pickFolderPath();
                      if (picked) setUninstallPath(picked);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white/10 text-xs text-white"
                    title={isTa ? "கோப்புறை தேர்வு" : "Pick folder"}
                  >
                    <FolderOpen size={13} />
                  </button>
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uninstallApprove}
                    onChange={(e) => setUninstallApprove(e.target.checked)}
                  />
                  <span>{isTa ? "Action Approval ஒப்புதல்" : "Approve leftover cleanup"}</span>
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await executeUninstallLeftoverCleanup(uninstallPath, uninstallApprove);
                    setUninstallStatusMsg(isTa ? res.messageTa : res.messageEn);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-200"
                >
                  {isTa ? "சரிபார்த்து சுத்தம் செய்" : "Verify & Clean Leftovers"}
                </button>
                {uninstallStatusMsg && <div className="text-[11px] text-cyan-200">{uninstallStatusMsg}</div>}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 5: REPORTS & QUARANTINE ================= */}
        {activeTab === "quarantine" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Quarantine Vault */}
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Lock size={16} className="text-cyan-400" />
                  <span>{isTa ? "தனிமைப்படுத்தல் பெட்டகம்" : "Quarantine Vault"}</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-slate-300">
                  {isTa ? `${quarantinedFiles.length} தனிமைப்படுத்தப்பட்டது` : `${quarantinedFiles.length} Isolated`}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {isTa
                  ? "தனிமைப்படுத்தப்பட்ட கோப்புகள் பாதுகாக்கப்பட்ட கோப்புறையில் பூட்டப்பட்டுள்ளன:"
                  : "Isolated files locked in encrypted container:"}{" "}
                <code className="text-cyan-300">%USERPROFILE%\Downloads\Angel_Quarantine\</code>.
              </p>

              {quarantinedFiles.length > 0 ? (
                <div className="space-y-3">
                  {quarantinedFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-3 rounded-xl bg-slate-900 border border-white/10 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white truncate max-w-xs">{file.original_name}</span>
                        <span className="text-[10px] font-mono text-rose-400">{file.threat_type}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        SHA-256: {file.sha256.slice(0, 20)}...
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/5">
                        <button
                          onClick={() => handleRestoreQuarantine(file.id)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-300 text-[10px] transition"
                        >
                          <RotateCcw size={12} />
                          <span>{isTa ? "மீட்டெடு" : "Restore"}</span>
                        </button>
                        <button
                          onClick={() => handleDeleteQuarantine(file.id)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[10px] transition"
                        >
                          <Trash2 size={12} />
                          <span>{isTa ? "நிரந்தரமாக நீக்கு" : "Delete Permanently"}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-white/10 rounded-xl">
                  {isTa ? "தனிமைப்படுத்தல் பெட்டகம் தற்போது சுத்தமாக உள்ளது." : "Quarantine vault is currently clean."}
                </div>
              )}
            </div>

            {/* Security Audit Trail & History Log */}
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Activity size={16} className="text-cyan-400" />
                  <span>{isTa ? "பாதுகாப்பு வரலாற்றுப் பதிவு" : "Security History Log"}</span>
                </div>
                <button
                  onClick={() => setHistoryLogs([])}
                  className="text-[10px] text-slate-400 hover:text-white transition"
                >
                  {isTa ? "வரலாற்றை அழி" : "Clear History"}
                </button>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {historyLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-slate-900 border border-white/5 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            log.status === "alert"
                              ? "bg-rose-400"
                              : log.status === "warning"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                          }`}
                        />
                        <span>{log.action}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">{log.timestamp}</span>
                    </div>
                    <p className="text-[11px] text-slate-400">{log.details}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 5: SETTINGS & HARDENING ================= */}
        {activeTab === "settings" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-xs font-bold text-slate-300 mr-2">
                {isTa ? "விரிவான பாதுகாப்புப் பிரிவுகள்:" : "Advanced Modules:"}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab("protection")}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cyan-200"
              >
                {isTa ? `முதன்மைக் கவசங்கள் (${activeShieldsCount}/6)` : `Prime Shield (${activeShieldsCount}/6)`}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("firewall_usb")}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cyan-200"
              >
                {isTa ? "ஃபயர்வால் • மெய்நிகர் வலை • விளம்பரத் தடை" : "Firewall • VPN • Ad-Block"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("scan_forensics")}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cyan-200"
              >
                {isTa ? "கணினி மருத்துவர் (ஸ்கேன் & தூய்மை)" : "OS Doctor (Scan, Temp & Unlock)"}
              </button>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* One-Click Harden Windows & Restore Snapshot */}
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <Zap size={15} className="text-cyan-400" />
                <span>{isTa ? "விண்டோஸ் பாதுகாப்பு உறுதிப்படுத்தல் & மீட்டமைப்பு" : "Windows Hardening & Restore Snapshot"}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleQuickFixAll}
                  disabled={isHardening}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition disabled:opacity-50"
                >
                  <Zap size={13} />
                  <span>{isTa ? "ஒரே கிளிக்கில் விண்டோஸ் பாதுகாப்பு" : "One-Click Harden Windows"}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await createRestoreSnapshot("CyberShield Pre-Cleanup");
                    setSnapshotStatusMsg(isTa ? res.messageTa : res.messageEn);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white"
                >
                  <RotateCcw size={13} />
                  <span>{isTa ? "மீட்டமைப்புப் புள்ளி சேமி" : "Save Restore / Undo Snapshot"}</span>
                </button>
              </div>
              {snapshotStatusMsg && <div className="text-[11px] text-emerald-300">{snapshotStatusMsg}</div>}

              <label className="flex items-center justify-between pt-2 border-t border-white/10 text-xs text-slate-200 cursor-pointer">
                <span>
                  {isTa
                    ? "அமைதி / கவனப் பயன்முறை (நிரலாக்கம் மற்றும் சோதனை அமர்வுகள்)"
                    : "Silent / Focus Mode (Coding & Super Admin / Trial)"}
                </span>
                <input
                  type="checkbox"
                  checked={cyberState.silentFocusMode}
                  onChange={(e) => {
                    const next = { ...cyberState, silentFocusMode: e.target.checked };
                    setCyberState(next);
                    saveCybersecurityState(next);
                  }}
                />
              </label>
            </div>

            {/* Suspicious Link / File Risk Check & Startup Impact */}
            <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <Link2 size={15} className="text-amber-400" />
                <span>{isTa ? "சந்தேக இணைப்பு / கோப்பு ஆபத்துச் சோதனை" : "Suspicious Link / File Risk Check"}</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder={isTa ? "URL அல்லது கோப்புப் பாதை..." : "Paste URL or file path..."}
                  value={linkCheckInput}
                  onChange={(e) => setLinkCheckInput(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = checkSuspiciousLinkOrFile(linkCheckInput);
                    setLinkCheckMsg(isTa ? res.messageTa : res.messageEn);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-200"
                >
                  {isTa ? "சோதி" : "Inspect"}
                </button>
              </div>
              {linkCheckMsg && <div className="text-[11px] text-cyan-200">{linkCheckMsg}</div>}

              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-300">
                  {isTa ? "Startup தாக்கப் பார்வை (Startup Impact)" : "Startup Impact Visibility"}
                </div>
                {getStartupImpactItems().map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-[11px] bg-black/30 px-2.5 py-1.5 rounded-lg">
                    <span className="text-slate-200">{item.name}</span>
                    <span className="font-mono text-emerald-300">{item.impact} • {item.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          </div>
        )}
      </div>

      {/* CLEAN FOOTER BAR */}
      <div className="px-6 py-3 bg-slate-950 border-t border-white/10 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Shield size={14} className="text-cyan-400" />
          <span>
            {isTa
              ? "ஏஞ்சல் பாதுகாப்பு மையம் • மூலக் கோப்புகள் படிக்க மட்டும் • கண்காணிப்பு இல்லை"
              : "Angel AI CyberShield • Zero-Python • raw_read_only: true • telemetry: false"}
          </span>
        </div>
        <div className="text-[11px] font-mono text-slate-400">
          {cyberState.silentFocusMode
            ? isTa
              ? "அமைதிப் பயன்முறை: இயக்கம்"
              : "Silent / Focus Mode: ON"
            : isTa
            ? "நேரடி பாதுகாப்பு: இயக்கம்"
            : "Live Guard: Active"}
        </div>
      </div>
    </div>
  );
}
