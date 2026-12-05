import { Suspense, lazy, memo, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  Plus,
  Sparkles,
  Upload,
  HardDrive,
  ChevronRight,
  ChevronDown,
  Mic,
  Image,
  Video,
  Music,
  Code,
  BookOpen,
  User,
  Layout,
  Eye,
  Volume2,
  VolumeX,
  Copy,
  Check,
  X,
  Smartphone,
  AlertTriangle,
  Minus,
  MessageCircleDashed,
  MessageSquare,
  Cpu,
  Boxes,
  Send,
  Square,
  Satellite,
  Users,
  Wrench,
  Settings,
  Download,
} from "lucide-react";
import "./App.css";
import {
  CloudBrainService,
  fetchGeminiLiveModels,
  getVerifiedDashboardModels,
  incrementUsageTelemetry,
  loadAIProviders,
  saveAIProviders,
  VerifiedDashboardModel,
} from "./services/cloudBrain";
import { useUiStrings } from "./i18n/uiStrings";
import { AngelVoiceEngine } from "./services/voiceEngine";
import {
  AngelWorkspaceProfile,
  resolveLocalFallbackProfile,
  signInWithGmail,
  signOutWorkspace,
  subscribeToAuthWorkspace,
} from "./services/supabaseAuth";
const MenuControlCenterWindow = lazy(() =>
  import("./components/MenuControlCenterWindow").then((m) => ({ default: m.MenuControlCenterWindow }))
);
import {
  activate24CharKeyWithSuperAdmin,
  heartbeatSuperAdminLicense,
  SuperAdminLicenseState,
} from "./services/superAdminLicense";
import { HoloEarthStage } from "./components/HoloEarthStage";
import { GeminiSidebar, ChatSession } from "./components/GeminiSidebar";
import { WorkshopStagePanel } from "./components/WorkshopStagePanel";
import { PermissionGateModal, PermissionRequest } from "./components/PermissionGateModal";
import { ToolStoreModal } from "./components/ToolStoreModal";
import { ArcadeTab } from "./components/arcade/ArcadeTab";
import { DesktopCallBridgePopup } from "./components/DesktopCallBridgePopup";
import { LibraryModal } from "./components/LibraryModal";
import { GlobalSearchModal } from "./components/GlobalSearchModal";
import { angelMcpClient } from "./services/mcpClient";
import { detectStudioIntent, spawnStudio } from "./services/studioRouter";
import { deviceSyncService } from "./services/deviceSyncService";
import {
  detectPhysicalBuildPrompt,
  WORKSHOP_BUILDER_SYSTEM_PROMPT,
  parseWorkshopProtocolStream,
  WorkshopBuildState,
  saveWorkshopBuild,
  getSavedWorkshopBuilds,
} from "./services/workshopBuilder";
import { ActionPayload, executeActionIntent } from "./services/actionExecutor";
import { ActionResultCard } from "./components/ActionResultCard";
import { AgentStepLog, runAutonomousAgent, shouldUseAutonomousAgent, UiActionArgs } from "./services/autonomousAgent";
import { useAngelVoice } from "./hooks/useAngelVoice";
import { generatePosterOrImage } from "./services/imageGen";
import type { VisionFixResult } from "./components/VisionFixHUD";
const VisionFixHUD = lazy(() =>
  import("./components/VisionFixHUD").then((m) => ({ default: m.VisionFixHUD }))
);
const AngelLiveAtlasModule = lazy(() =>
  import("./components/AngelLiveAtlasModule").then((m) => ({ default: m.AngelLiveAtlasModule }))
);
const AngelTeamWorkspace = lazy(() =>
  import("./components/AngelTeamWorkspace").then((m) => ({ default: m.AngelTeamWorkspace }))
);
const AngelToolsSuite = lazy(() =>
  import("./components/AngelToolsSuite").then((m) => ({ default: m.AngelToolsSuite }))
);
const AngelToolsHub = lazy(() =>
  import("./components/AngelToolsHub").then((m) => ({ default: m.AngelToolsHub }))
);
const AngelAtoZSuiteModal = lazy(() =>
  import("./components/AngelAtoZSuiteModal").then((m) => ({ default: m.AngelAtoZSuiteModal }))
);
import {
  checkContentAndLikenessSafety,
  evaluateChildSafetyTick,
  loadChildSafetyState,
} from "./modules/zero-doctor/zeroDoctorModule";
import { AngelTopLeftWeatherClock } from "./components/AngelTopLeftWeatherClock";
import {
  loadMorningYoutubeRoutine,
  saveMorningYoutubeRoutine,
  triggerMorningYoutubeRoutine,
} from "./services/angelYoutubeRoutine";
import {
  executeGatedWindowsHelper,
  WINDOWS_MOD_PATTERNS,
  WINDOWS_QUICK_SHORTCUTS,
  WindowsModPattern,
} from "./services/angelWindowsPatterns";
import { runInvestigationResearch, runTeamOrchestrator, shouldActivateTeamOrchestrator } from "./services/angelSwarmOrchestrator";
import { shouldUsePmTeamWorkflow } from "./services/angelTeamWorkflow";
import { syncMainAngelSelectionToRouting } from "./services/angelModelRouter";
import { tryHandleLocalTimeOrDate } from "./utils/quickUtilities";
import { SupportContactCard } from "./components/SupportContactCard";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  actionExecuted?: string;
  actionPayload?: ActionPayload;
  agentStep?: string;
  agentLogs?: AgentStepLog[];
  generatedImageUrl?: string;
  generatedImagePrompt?: string;
}

const brain = new CloudBrainService();

const MemoizedChatMessage = memo(function MemoizedChatMessage({
  msg,
  isStreamingPlaceholder,
  copied,
  onSpeak,
  onCopy,
}: {
  msg: ChatMessage;
  isStreamingPlaceholder: boolean;
  copied: boolean;
  onSpeak: (text: string) => void;
  onCopy: (id: string, text: string) => void;
}) {
  return (
    <div
      className={`flex flex-col ${
        msg.role === "user" ? "items-end" : "items-start"
      } space-y-1`}
    >
      <div
        className={`p-4 rounded-3xl text-xs sm:text-sm leading-relaxed max-w-[85%] select-text backdrop-blur-2xl ${
          msg.role === "user"
            ? "bg-cyan-500/15 border border-cyan-400/30 text-cyan-50 shadow-md"
            : "bg-white/[0.04] border border-white/15 text-slate-100 shadow-lg"
        }`}
      >
        {msg.role === "assistant" && (
          <div className="flex flex-wrap items-center gap-2 mb-2 pb-1.5 border-b border-white/10">
            <span className="text-cyan-400 font-extrabold text-xs">✦ Angel AI</span>
            {msg.agentStep && (
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-[10px] font-mono font-bold text-cyan-200">
                {msg.agentStep}
              </span>
            )}
            {msg.actionExecuted && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-300">
                {msg.actionExecuted}
              </span>
            )}
          </div>
        )}

        <p className="whitespace-pre-wrap">{msg.text || (isStreamingPlaceholder ? "Thinking..." : "")}</p>

        {msg.role === "assistant" && msg.agentLogs && msg.agentLogs.length > 0 && (
          <div className="mt-2.5 space-y-1 rounded-xl bg-black/35 border border-white/10 p-2.5 text-[11px] font-mono">
            {msg.agentLogs.map((l) => (
              <div key={`${l.step}-${l.tool}`} className="flex items-start gap-2">
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                    l.status === "error"
                      ? "bg-rose-500/20 text-rose-300"
                      : l.status === "running"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  {l.tool}
                </span>
                <span className="text-slate-300 break-all">{l.summary}</span>
              </div>
            ))}
          </div>
        )}

        {msg.role === "assistant" && msg.actionPayload && (
          <ActionResultCard payload={msg.actionPayload} />
        )}

        {msg.role === "assistant" && msg.generatedImageUrl && (
          <div className="mt-3 space-y-2">
            <img
              src={msg.generatedImageUrl}
              alt={msg.generatedImagePrompt || "Generated image"}
              className="w-full max-w-md rounded-2xl border border-white/15 shadow-lg object-contain bg-black/40"
            />
            <div>
              <a
                href={msg.generatedImageUrl}
                download={`angel_image_${Date.now()}.png`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold transition"
              >
                <Download size={13} />
                <span>Download PNG</span>
              </a>
            </div>
          </div>
        )}

        {msg.role === "assistant" && msg.text && (
          <div className="flex items-center gap-2 mt-2 pt-1 border-t border-white/10 text-slate-400 text-xs">
            <button
              onClick={() => onSpeak(msg.text)}
              title="Speak reply"
              className="p-1 rounded hover:text-cyan-300 transition"
            >
              <Volume2 size={13} />
            </button>
            <button
              onClick={() => onCopy(msg.id, msg.text)}
              title="Copy text"
              className="p-1 rounded hover:text-cyan-300 transition"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            </button>
          </div>
        )}
      </div>
      <span className="text-[10px] text-slate-500 font-mono px-2">{msg.timestamp}</span>
    </div>
  );
});

export default function App() {
  const voiceRef = useRef<AngelVoiceEngine | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Layout & Navigation State (Collapsed by default for clean 3D Satellite Earth view)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [activeModal, setActiveModal] = useState<{ type: "menu"; tab: string } | null>(null);
  const [licenseState, setLicenseState] = useState<SuperAdminLicenseState | null>(null);
  const [licenseKeyInput, setLicenseKeyInput] = useState("");
  const [licenseMsg, setLicenseMsg] = useState<string | null>(null);
  const [showGetAppModal, setShowGetAppModal] = useState(false);
  const [temporaryChat, setTemporaryChat] = useState(false);
  const [workspaceProfile, setWorkspaceProfile] = useState<AngelWorkspaceProfile>(() =>
    resolveLocalFallbackProfile()
  );
  useEffect(() => {
    invoke("set_companion_visible", { visible: false }).catch(() => {});
    invoke("toggle_angel_pet", { visible: false }).catch(() => {});
  }, []);
  const [isSignedInSession, setIsSignedInSession] = useState(false);
  const [showToolStore, setShowToolStore] = useState(false);
  const [showArcadeTab, setShowArcadeTab] = useState(false);
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showAtlasModule, setShowAtlasModule] = useState(false);
  const [showTeamBoard, setShowTeamBoard] = useState(false);
  const [showToolsSuite, setShowToolsSuite] = useState(false);
  const [showResourcesHub, setShowResourcesHub] = useState(false);
  const [showAtoZSuite, setShowAtoZSuite] = useState<{
    open: boolean;
    tab: "safety" | "release";
  }>({ open: false, tab: "safety" });
  const [pendingWinMod, setPendingWinMod] = useState<WindowsModPattern | null>(null);
  const [winModOutput, setWinModOutput] = useState("");

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSearchModal(true);
      } else if (e.altKey && e.key.toLowerCase() === "w") {
        e.preventDefault();
        setWorkspaceMode("workshop");
      } else if (e.altKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        setShowTeamBoard(true);
      } else if (e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setShowAtlasModule(true);
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  // Daily Morning YouTube Audio Routine Scheduler (Auto-trigger at configured HH:MM)
  useEffect(() => {
    const checkRoutine = () => {
      const cfg = loadMorningYoutubeRoutine();
      if (!cfg.enabled || !cfg.triggerTime) return;
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      if (`${hh}:${mm}` === cfg.triggerTime && cfg.lastTriggeredDate !== todayKey) {
        saveMorningYoutubeRoutine({ ...cfg, lastTriggeredDate: todayKey });
        triggerMorningYoutubeRoutine(cfg, brain).catch(() => {});
      }
    };
    checkRoutine();
    const id = window.setInterval(checkRoutine, 30_000);
    return () => window.clearInterval(id);
  }, []);
  const [dashboardTheme, setDashboardTheme] = useState<"dark" | "light">(() => {
    return localStorage.getItem("angel_dashboard_theme") === "light" ? "light" : "dark";
  });
  const [ecoMode] = useState<boolean>(() => {
    return localStorage.getItem("angel_eco_mode_offline") === "true";
  });
  const [closeBackupPrompt, setCloseBackupPrompt] = useState<{ count: number; busy: boolean; error?: string } | null>(null);
  const [pendingPermission, setPendingPermission] = useState<{
    req: PermissionRequest;
    resolve: (decision: "allow_once" | "allow_session" | "deny") => void;
  } | null>(null);

  useEffect(() => {
    angelMcpClient.setPermissionHandler((req) => {
      return new Promise((resolve) => {
        setPendingPermission({ req, resolve });
      });
    });
    return () => {
      angelMcpClient.setPermissionHandler(null);
    };
  }, []);

  useEffect(() => {
    let disconnectSync = () => {};
    const unsub = subscribeToAuthWorkspace((prof, session) => {
      setWorkspaceProfile(prof);
      setIsSignedInSession(Boolean(session));
      disconnectSync();
      disconnectSync = deviceSyncService.connectRealtime(prof);
    });
    const unlistenPet = listen<string>("angel-pet-action", (event) => {
      if (event.payload === "remove_bg") {
        setWorkspaceMode("chat");
      } else if (event.payload === "arcade") {
        setShowArcadeTab(true);
      }
    });
    return () => {
      unsub();
      disconnectSync();
      unlistenPet.then((f) => f());
    };
  }, []);

  // Workspace Mode: "chat" vs "task" vs "workshop"
  const [workspaceMode, setWorkspaceMode] = useState<"chat" | "task" | "workshop">("chat");
  const isAndroidPlatform = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 || /android/i.test(navigator.userAgent) : false
  );
  const [mobileNavTab, setMobileNavTab] = useState<"chat" | "voice" | "tools" | "settings">("chat");
  const [visionHudResult, setVisionHudResult] = useState<VisionFixResult | null>(null);
  const [pendingWhatsappConfirm, setPendingWhatsappConfirm] = useState<{
    recipient: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768 || isAndroidPlatform;
      setIsMobileViewport(mobile);
      if (mobile) {
        setWorkspaceMode((prev) => (prev === "workshop" ? "chat" : prev));
      }
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isAndroidPlatform]);
  const [workshopSubTab, setWorkshopSubTab] = useState<"viewport" | "tools" | "satellite" | "team">("viewport");
  const [activeWorkshopBuild, setActiveWorkshopBuild] = useState<WorkshopBuildState | null>(null);

  // AI Voice Global Mute State
  const [voiceMuted, setVoiceMuted] = useState<boolean>(() => {
    return localStorage.getItem("angel_voice_muted") === "true";
  });

  // Focus & Break Coach (pairs with angel_wellness_break_mins)
  useEffect(() => {
    const minsStr = localStorage.getItem("angel_wellness_break_mins") || "45";
    const mins = parseInt(minsStr, 10);
    let intervalId: number | undefined;
    if (!isNaN(mins) && mins > 0 && minsStr !== "off") {
      intervalId = window.setInterval(() => {
        if (!voiceMuted) {
          voiceRef.current?.speak(
            `Raja, it has been ${mins} minutes. Time for a quick stretch and water break!`
          );
        }
      }, mins * 60 * 1000);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [voiceMuted]);

  const handleToggleVoiceMute = () => {
    const next = !voiceMuted;
    setVoiceMuted(next);
    localStorage.setItem("angel_voice_muted", next.toString());
    if (voiceRef.current) {
      voiceRef.current.setMuted(next);
    }
  };

  // Ambient Earth Opacity (defaults to 50%)
  const [earthOpacity, setEarthOpacity] = useState<number>(() => {
    const v = localStorage.getItem("angel_earth_opacity");
    return v ? parseFloat(v) : 0.5;
  });

  useEffect(() => {
    const handleEarthConfig = (e: any) => {
      if (e.detail?.opacity !== undefined) {
        setEarthOpacity(e.detail.opacity);
      }
    };
    window.addEventListener("angel-earth-config", handleEarthConfig);
    return () => window.removeEventListener("angel-earth-config", handleEarthConfig);
  }, []);

  // AI Model Ladder Selector (Live Verified Models Only)
  const [ui] = useUiStrings();
  const [verifiedModels, setVerifiedModels] = useState<VerifiedDashboardModel[]>(() =>
    getVerifiedDashboardModels()
  );
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    const models = getVerifiedDashboardModels();
    const savedProvider = localStorage.getItem("angel_active_provider") || "";
    const savedModel = localStorage.getItem("angel_primary_model") || "";
    const exactMatch = models.find(
      (m) =>
        (savedProvider && m.providerId === savedProvider && m.modelId === savedModel) ||
        (savedProvider && m.id === savedProvider) ||
        (savedModel && (m.id === savedModel || m.modelId === savedModel))
    );
    if (exactMatch) {
      return exactMatch.id;
    }
    const fallback = models[0]?.id || "auto";
    localStorage.setItem("angel_active_provider", models[0]?.providerId || "auto");
    localStorage.setItem("angel_primary_model", models[0]?.modelId || "auto-smart");
    return fallback;
  });
  const [showModelDropdown, setShowModelDropdown] = useState(false);

  useEffect(() => {
    const syncModels = () => {
      const nextModels = getVerifiedDashboardModels();
      setVerifiedModels(nextModels);
      setSelectedModel((cur) => {
        const savedProvider = localStorage.getItem("angel_active_provider") || "";
        const savedModel = localStorage.getItem("angel_primary_model") || "";
        const match =
          nextModels.find((m) => m.id === cur) ||
          nextModels.find((m) => savedProvider && m.providerId === savedProvider && m.modelId === savedModel) ||
          nextModels.find((m) => savedProvider && m.id === savedProvider) ||
          nextModels.find((m) => savedModel && m.modelId === savedModel);
        if (match) return match.id;
        const fallback = nextModels[0]?.id || "auto";
        localStorage.setItem("angel_active_provider", nextModels[0]?.providerId || "auto");
        localStorage.setItem("angel_primary_model", nextModels[0]?.modelId || "auto-smart");
        return fallback;
      });
    };
    const handleModelChange = (e: any) => {
      const nextModels = getVerifiedDashboardModels();
      setVerifiedModels(nextModels);
      const prov = e.detail?.provider;
      const mod = e.detail?.model;
      const match =
        nextModels.find((m) => prov && mod && m.providerId === prov && m.modelId === mod) ||
        nextModels.find((m) => prov && m.id === prov) ||
        nextModels.find((m) => mod && (m.id === mod || m.modelId === mod));
      if (match) {
        setSelectedModel(match.id);
      } else if (mod) {
        setSelectedModel(mod);
      }
      syncModels();
    };
    const handleRoutingUpdated = (e: any) => {
      const mainCfg = e?.detail?.main_angel_online;
      if (mainCfg) {
        if (!mainCfg.modelName || mainCfg.modelName === "Auto") {
          localStorage.setItem("angel_active_provider", "auto");
          localStorage.setItem("angel_primary_model", "auto-smart");
        } else {
          localStorage.setItem("angel_primary_model", mainCfg.modelName);
          if (mainCfg.mode === "offline") {
            localStorage.setItem("angel_active_provider", "ollama");
          }
        }
      }
      syncModels();
    };
    window.addEventListener("angel-model-changed", handleModelChange);
    window.addEventListener("angel-models-updated", syncModels);
    window.addEventListener("angel-model-routing-updated", handleRoutingUpdated);
    window.addEventListener("storage", syncModels);

    // Live model discovery on startup when Gemini key is present
    const currentProviders = loadAIProviders();
    const gemProv = currentProviders.find((p) => p.id === "gemini");
    const gemKey = gemProv?.apiKey?.trim() || localStorage.getItem("angel_gemini_key")?.trim() || "";
    if (gemKey && gemProv) {
      fetchGeminiLiveModels(gemKey)
        .then((res) => {
          if (res.models.length > 0) {
            const updated = currentProviders.map((p) =>
              p.id === "gemini"
                ? {
                    ...p,
                    availableModels: res.models,
                    defaultModel: res.models.includes(p.defaultModel) ? p.defaultModel : res.autoSelected,
                    status: "ready" as const,
                  }
                : p
            );
            saveAIProviders(updated);
            syncModels();
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener("angel-model-changed", handleModelChange);
      window.removeEventListener("angel-models-updated", syncModels);
      window.removeEventListener("angel-model-routing-updated", handleRoutingUpdated);
      window.removeEventListener("storage", syncModels);
    };
  }, []);

  // Left Plus Menu Popovers
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showMoreUploads, setShowMoreUploads] = useState(false);

  // Chat & Conversation State
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const raw = localStorage.getItem("angel_chat_sessions");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const saveSessions = (updated: ChatSession[]) => {
    setSessions(updated);
    try {
      localStorage.setItem("angel_chat_sessions", JSON.stringify(updated));
    } catch {}
  };

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Voice & Audio State
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [, setAudioLevel] = useState<number>(0);
  const [micErrorMessage, setMicErrorMessage] = useState<string | null>(null);

  // Clock
  const [now, setNow] = useState<Date>(new Date());
  useEffect(() => {
    const clockTimer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(clockTimer);
  }, []);

  const formattedTime = now.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  // Auto-scroll on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isProcessing]);

  // Voice Engine Setup
  useEffect(() => {
    voiceRef.current = new AngelVoiceEngine(
      () => {
        setListening(true);
        setMicErrorMessage(null);
      },
      (recognizedCmd: string) => {
        handleSendMessage(recognizedCmd);
      },
      (status: string, isList: boolean) => {
        setListening(isList);
        if (status.includes("Unable to access the microphone")) {
          setMicErrorMessage("Unable to access the microphone. Please check settings.");
        }
      },
      (level: number) => {
        setAudioLevel(level);
      }
    );

    // Cross-Device Relay Listener (commands sent from Android companion)
    brain.startMobileRelayListener((mobileCmd) => {
      handleSendMessage(mobileCmd);
    });
  }, []);

  // Super Admin Unified Licensing Heartbeat (ANGEL_OS: 90-day TRIAL_OPEN <-> KEY_ENFORCED)
  useEffect(() => {
    heartbeatSuperAdminLicense("ANGEL_OS", "3.1.0")
      .then((res) => setLicenseState(res))
      .catch(() => {});
  }, []);

  // Launch standalone Angel CyberShield Suite executable cleanly
  const handleLaunchCyberShieldSuite = async () => {
    try {
      const res = await invoke<string>("launch_cybershield_suite");
      if (res === "NOT_BUILT") {
        setMicErrorMessage(
          "Standalone Angel CyberShield Suite is not built yet. Build Angel_CyberShield_Suite to launch it."
        );
      }
    } catch (err: any) {
      setMicErrorMessage(`CyberShield launcher error: ${err?.message || err}`);
    }
  };

  const handleSendMessageRef = useRef<((textToSend?: string, screenB64?: string) => Promise<void>) | null>(null);
  const lastVoiceDraftRef = useRef<string>("");

  // Main Prompt Box Live Tamil Voice Discussion ("Stop Discussion" -> Text Flow)
  const {
    hudState: mainVoiceState,
    isListening: mainVoiceListening,
    liveTranscript: mainVoiceTranscript,
    waveformLevel: mainWaveformLevel,
    continuousMode,
    setContinuousMode,
    rearmAfterTts,
    toggleTamilListening: toggleMainVoiceDiscussion,
    stopDiscussionAndFinalize,
    interruptAndBargeIn,
  } = useAngelVoice({
    onListeningStart: () => {
      if (lastVoiceDraftRef.current) {
        const draftToClear = lastVoiceDraftRef.current.trim();
        lastVoiceDraftRef.current = "";
        setInput((prev) => (prev.trim() === draftToClear ? "" : prev));
      }
    },
    onTranscriptFinalized: (finalText) => {
      const cleanNew = finalText.trim();
      if (cleanNew) {
        setInput((prev) => {
          const cleanPrev = prev.trim();
          const next = !cleanPrev
            ? cleanNew
            : cleanPrev === cleanNew || cleanPrev.endsWith(cleanNew)
              ? cleanPrev
              : `${cleanPrev} ${cleanNew}`.trim();
          lastVoiceDraftRef.current = next;
          return next;
        });
      }
    },
    onAutoSend: (finalText) => {
      const cleanNew = finalText.trim();
      if (cleanNew) {
        lastVoiceDraftRef.current = "";
        const sendPromise = handleSendMessageRef.current?.(cleanNew);
        if (sendPromise) {
          void sendPromise.then(rearmAfterTts, rearmAfterTts);
        } else {
          rearmAfterTts();
        }
      }
    },
  });

  // The composer mic starts continuous conversation and remains the stop control between turns.
  const handleToggleMicrophone = async () => {
    setMicErrorMessage(null);
    interruptAndBargeIn();
    if (speaking) {
      voiceRef.current?.stopSpeaking();
      setSpeaking(false);
    }

    if (mainVoiceListening || continuousMode) {
      stopDiscussionAndFinalize();
    } else {
      toggleMainVoiceDiscussion();
    }
  };

  // Send Message Handler
  const handleSendMessage = async (textToSend?: string, screenB64?: string) => {
    const prompt = (textToSend ?? input).trim();
    if (!prompt || isProcessing) return;

    setInput("");
    setShowPlusMenu(false);
    
    setShowModelDropdown(false);
    setMicErrorMessage(null);

    // Non-Negotiable 100% Zero NSFW & Non-Consensual Face-Morphing Ban
    const contentSafety = checkContentAndLikenessSafety(prompt);
    if (!contentSafety.allowed) {
      const blockedUserMsg: ChatMessage = {
        id: `user_${Date.now()}`,
        role: "user",
        text: prompt,
        timestamp: formattedTime,
      };
      const blockedBotMsg: ChatMessage = {
        id: `assistant_${Date.now() + 1}`,
        role: "assistant",
        text: contentSafety.messageTa,
        actionExecuted: "Zero NSFW / Likeness Ban",
        timestamp: formattedTime,
      };
      setMessages((prev) => [...prev, blockedUserMsg, blockedBotMsg]);
      return;
    }

    // Child Safety 10-Min Session Lock Gate
    const childCheck = evaluateChildSafetyTick(loadChildSafetyState());
    if (childCheck.nextState.locked) {
      setShowAtoZSuite({ open: true, tab: "safety" });
      const lockBotMsg: ChatMessage = {
        id: `assistant_${Date.now() + 1}`,
        role: "assistant",
        text: "🔒 குழந்தை பாதுகாப்பு நேர வரம்பு முடிந்துள்ளது. தொடர பெற்றோர் அனுமதி (Parent Approval Unlock) வழங்கவும்.",
        actionExecuted: "Child Safety Lock",
        timestamp: formattedTime,
      };
      setMessages((prev) => [...prev, lockBotMsg]);
      return;
    }

    // Continuous Conversation Mode Wake / Exit Triggers
    if (
      /\b(hey\s*angel,?\s*keep\s*talking|angel\s*keep\s*talking|keep\s*talking|continue\s*listening)\b|என்னோட\s*தொடர்ந்து\s*பேசிட்டு\s*இரு|தொடர்ந்து\s*பேசிட்டு\s*இரு|தொடர்ந்து\s*பேசு|தொடர்ந்து\s*கேளு|நான்\s*பேசுறத\s*கேளு|ஏஞ்சல்\s*தொடர்ந்து\s*பேசு/i.test(
        prompt
      )
    ) {
      setContinuousMode(true);
    } else if (/\b(stop\s*talking|angel\s*stop)\b|போதும்\s*ஏஞ்சல்|போதும்|நிறுத்து/i.test(prompt)) {
      setContinuousMode(false);
    }

    // Screen Context & Vision Assistant triggers (exclude UI-add commands like "ஸ்கிரீன்ல ஆட் பண்ணு" / "add to screen")
    const isUiScreenEditCmd =
      /ஸ்கிரீன்(?:ல|ல்).*(?:ஆட்|சேர்|போடு)|\b(add|put|show)\s+(?:it\s+)?(?:on|to)\s+(?:the\s+)?screen\b/i.test(
        prompt
      );
    if (
      !isUiScreenEditCmd &&
      (/ஸ்கிரீன்ல\s*என்ன\s*தெரியுது|திரையைப்\s*பார்|பிரவுசர்\s*விண்டோ(?:வைப்\s*பார்|\s*ஷேர்)?|இந்த\s*ஸ்கிரீனைப்\s*பார்|இந்த கோடு எரரைச் சரிசெய்|\b(look at (?:my )?screen|check (?:my )?screen|fix this error|explain this screen|what is on my screen)\b/i.test(
        prompt
      ))
    ) {
      const visionUserMsg: ChatMessage = {
        id: `user_${Date.now()}`,
        role: "user",
        text: prompt,
        timestamp: formattedTime,
      };
      setMessages((prev) => [...prev, visionUserMsg]);
      setIsProcessing(true);
      try {
        const b64 = screenB64 || (await invoke<string>("capture_screen_base64"));
        const analysis = await brain.askGemini(prompt, { screenBase64: b64, skipCache: true });
        setVisionHudResult({ prompt, answer: analysis, timestamp: formattedTime });
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant_${Date.now() + 1}`,
            role: "assistant",
            text: analysis,
            actionExecuted: "Screen Vision Assistant",
            timestamp: formattedTime,
          },
        ]);
        if (!voiceMuted) {
          voiceRef.current?.speak(analysis, () => setSpeaking(true), () => {
            setSpeaking(false);
            rearmAfterTts();
          });
        }
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant_${Date.now() + 1}`,
            role: "assistant",
            text: `Screen capture failed: ${err?.message || err}`,
            timestamp: formattedTime,
          },
        ]);
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    // Real Image / Poster Generation when user asks to convert prompt/flyer to an image
    if (
      /இமேஜா.*கன்வெர்ட்|போட்டோவா.*(?:மாத்து|கொடு)|இமேஜ்.*பண்ணு|\b(convert.*(?:to\s*)?(?:image|photo)|generate\s*(?:an?\s*)?(?:image|poster|flyer)|create\s*(?:an?\s*)?(?:image|poster))\b/i.test(
        prompt
      )
    ) {
      const imgUserMsg: ChatMessage = {
        id: `user_${Date.now()}`,
        role: "user",
        text: prompt,
        timestamp: formattedTime,
      };
      setMessages((prev) => [...prev, imgUserMsg]);
      setIsProcessing(true);
      try {
        const lastAssistantText = [...messages].reverse().find((m) => m.role === "assistant" && m.text)?.text || "";
        const refersToPrevious =
          /நம்ம\s*குடுத்த|மேலே\s*உள்ள|above\s*prompt|that\s*(?:poster|flyer|prompt|layout)/i.test(prompt) ||
          prompt.length < 70;
        const rawSource = refersToPrevious && lastAssistantText ? `${lastAssistantText}\n\nRequest: ${prompt}` : prompt;
        let visualPrompt = rawSource;
        try {
          visualPrompt = await brain.askGemini(
            `Convert this into a concise, vivid English image generation prompt (under 60 words, high quality poster/photo description). Output ONLY the prompt:\n\n${rawSource}`,
            { skipCache: true }
          );
        } catch {}
        const generated = await generatePosterOrImage(visualPrompt || prompt);
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant_${Date.now() + 1}`,
            role: "assistant",
            text: `உங்கள் படம் தயாராகிவிட்டது! (${generated.usedEngine})`,
            actionExecuted: `Image Generated (${generated.usedEngine})`,
            generatedImageUrl: generated.imageUrl,
            generatedImagePrompt: visualPrompt,
            timestamp: formattedTime,
          },
        ]);
        if (!voiceMuted) {
          voiceRef.current?.speak("உங்கள் படம் தயாராகிவிட்டது, ராஜா!", () => setSpeaking(true), () => {
            setSpeaking(false);
            rearmAfterTts();
          });
        }
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant_${Date.now() + 1}`,
            role: "assistant",
            text: `Image generation failed: ${err?.message || err}`,
            timestamp: formattedTime,
          },
        ]);
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    // n8n WhatsApp Voice Automation trigger
    const taWhatsappMatch = prompt.match(/WhatsApp-?ல\s+(.+?)-?க்கு\s+(.+?)\s*(அனுப்பு|சென்ட்\s*பண்ணு)/i);
    const enWhatsappMatch = prompt.match(/send\s+whatsapp\s+(?:message\s+)?to\s+([^\s:]+(?:\s+[^\s:]+)?)\s*(?:saying|:|-)?\s*(.+)/i);
    if (taWhatsappMatch || enWhatsappMatch || /\bsend\s+whatsapp\s+message\b/i.test(prompt)) {
      const recipient = (taWhatsappMatch?.[1] || enWhatsappMatch?.[1] || "Contact").trim();
      const message = (taWhatsappMatch?.[2] || enWhatsappMatch?.[2] || prompt).trim();
      if (!(localStorage.getItem("angel_n8n_webhook_url") || "").trim()) {
        setMessages((prev) => [
          ...prev,
          { id: `user_${Date.now()}`, role: "user", text: prompt, timestamp: formattedTime },
          {
            id: `assistant_${Date.now() + 1}`,
            role: "assistant",
            text: "WhatsApp அனுப்ப n8n Webhook URL அமைக்கப்படவில்லை. Settings & Support-ல் உள்ள n8n WhatsApp Webhook URL புலத்தில் உங்கள் Webhook URL-ஐ ஒட்டவும்.",
            timestamp: formattedTime,
          },
        ]);
        return;
      }
      setPendingWhatsappConfirm({ recipient, message });
      setMessages((prev) => [
        ...prev,
        { id: `user_${Date.now()}`, role: "user", text: prompt, timestamp: formattedTime },
        {
          id: `assistant_${Date.now() + 1}`,
          role: "assistant",
          text: `WhatsApp-ல ${recipient}-க்கு "${message}" அனுப்பலாமா? கீழே Confirm செய்யவும்.`,
          actionExecuted: "n8n WhatsApp Confirmation",
          timestamp: formattedTime,
        },
      ]);
      return;
    }

    // On-Demand CyberShield / Child Safety trigger
    if (/\b(multi-?country\s*vpn|ad-?block|cybershield|os\s*doctor)\b/i.test(prompt)) {
      handleLaunchCyberShieldSuite();
    } else if (/\b(child\s*safety|release\s*checklist|grace\s*church\s*os\s*checklist)\b/i.test(prompt)) {
      const targetTab = /child\s*safety/i.test(prompt) ? "safety" : "release";
      setShowAtoZSuite({ open: true, tab: targetTab });
    }

    // Phase 3 Conversational Intent Router: spawn dedicated Acrylic Studio sub-window if matched
    const photoEnhanceIntent =
      /colori[sz]e\s*(?:a\s*)?(?:black\s*and\s*white\s*)?photo|black\s*and\s*white\s*photo.*colou?r|photo\s*quality\s*(?:increase|improve)|image\s*quality\s*(?:increase|improve)|quality\s*upscale|enhance.*(?:photo|image)|பிளாக்.*ஒயிட்.*போட்டோ.*கலர/i.test(
        prompt
      );
    const studioIntent = detectStudioIntent(prompt);
    if (studioIntent.matched && studioIntent.studioType && !photoEnhanceIntent) {
      spawnStudio(studioIntent.studioType, prompt).catch(() => {});
    }

    const userMsgId = `user_${Date.now()}`;
    const userMsg: ChatMessage = {
      id: userMsgId,
      role: "user",
      text: prompt,
      timestamp: formattedTime,
    };

    const updatedUserMsgs = [...messages, userMsg];
    setMessages(updatedUserMsgs);
    setIsProcessing(true);

    let activeSessionId = currentSessionId;
    if (!activeSessionId) {
      activeSessionId = `session_${Date.now()}`;
      setCurrentSessionId(activeSessionId);
      const title = prompt.trim().slice(0, 36) + (prompt.length > 36 ? "..." : "");
      const newSession: ChatSession = {
        id: activeSessionId,
        title,
        timestamp: "Just now",
        messages: updatedUserMsgs,
      };
      saveSessions([newSession, ...sessions.filter((s) => s.id !== activeSessionId)]);
    }

    const assistantMsgId = `assistant_${Date.now()}`;
    const initialAssistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      text: "",
      timestamp: formattedTime,
    };

    setMessages([...updatedUserMsgs, initialAssistantMsg]);

    // 0A. Direct Prompt / Voice Theme Toggle ("light mode", "dark mode", "டார்க் ஆ இருக்கு லைட் கலருக்கு மாத்து")
    const isLightCmd = /லைட்|light\s*(mode|theme|color)|bright\s*theme/i.test(prompt);
    const isDarkCmd = /டார்க்\s*(மோடு|கலர்|theme)|dark\s*(mode|theme|color)/i.test(prompt) && !isLightCmd;
    if (isLightCmd || isDarkCmd) {
      const nextTheme: "light" | "dark" = isLightCmd ? "light" : "dark";
      setDashboardTheme(nextTheme);
      localStorage.setItem("angel_dashboard_theme", nextTheme);
      const confirmMsg =
        nextTheme === "light"
          ? "சரி ராஜா! டேஷ்போர்டு தீம் Light Mode-க்கு மாற்றப்பட்டுவிட்டது."
          : "சரி ராஜா! டேஷ்போர்டு தீம் Dark Mode-க்கு மாற்றப்பட்டுவிட்டது.";
      setMessages([
        ...updatedUserMsgs,
        {
          id: assistantMsgId,
          role: "assistant",
          text: confirmMsg,
          actionExecuted: `Dashboard Theme -> ${nextTheme.toUpperCase()}`,
          timestamp: formattedTime,
        },
      ]);
      setIsProcessing(false);
      voiceRef.current?.speak(confirmMsg, () => setSpeaking(true), () => setSpeaking(false));
      return;
    }

    if (photoEnhanceIntent) {
      try {
        await spawnStudio("anycraft", prompt);
        const studioReply =
          "நிச்சயமாக! உங்கள் கருப்பு-வெள்ளை புகைப்படத்தை வண்ணமயமாக்கவும் (Colorize), தரத்தை உயர்த்தவும் (HD Enhance) AnyCraft Photo Studio-வைத் திறந்துள்ளேன். அங்கே படத்தை அப்லோட் செய்யுங்கள்.";
        setMessages([
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant",
            text: studioReply,
            actionExecuted: "AnyCraft Photo Studio Launched",
            timestamp: formattedTime,
          },
        ]);
        setIsProcessing(false);
        if (!voiceMuted) {
          voiceRef.current?.speak(studioReply, () => setSpeaking(true), () => setSpeaking(false));
        }
      } catch (error: any) {
        setMessages([
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant",
            text: `AnyCraft Photo Studio-வைத் திறக்க முடியவில்லை: ${error?.message || error}`,
            timestamp: formattedTime,
          },
        ]);
        setIsProcessing(false);
      }
      return;
    }

    // 0B. Direct Prompt Create Image ("இமேஜ் கிரியேட் பண்ணு", "create image", "generate image")
    if (/இமேஜ்\s*கிரியேட்|படம்\s*உருவாக்கு|create\s*(an?\s*)?image|generate\s*(an?\s*)?image/i.test(prompt)) {
      spawnStudio("anycraft", prompt).catch(() => {});
      const imgConfirm = `சரி ராஜா! "${prompt}" என்பதற்கான **AnyCraft Image Studio** திறக்கப்பட்டுவிட்டது. அங்கே உங்கள் படத்தை உருவாக்கி திருத்தலாம்!`;
      setMessages([
        ...updatedUserMsgs,
        {
          id: assistantMsgId,
          role: "assistant",
          text: imgConfirm,
          actionExecuted: "AnyCraft Image Studio Launched",
          timestamp: formattedTime,
        },
      ]);
      setIsProcessing(false);
      voiceRef.current?.speak(imgConfirm, () => setSpeaking(true), () => setSpeaking(false));
      return;
    }

    try {
      const promptLower = prompt.toLowerCase();

      // Instant 3D Workshop Voice & Chat Triggers
      if (
        promptLower.includes("open 3d workshop") ||
        promptLower.includes("open workshop") ||
        promptLower.includes("start 3d workshop") ||
        promptLower.includes("3d workshop") ||
        promptLower.includes("3d பட்டறை")
      ) {
        setWorkspaceMode("workshop");
        const replyText = "Opening 3D Workshop Studio Stage. Two showpieces ready: Turbofan Jet Engine and Live Gaming PC Hardware Twin.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "3D Workshop Launched", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("pull it apart") || promptLower.includes("explode model") || promptLower.includes("பிரித்துப் பார்")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "TOGGLE_EXPLODE" }, "*");
        const replyText = "Disassembling 3D assembly into component layers.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "3D Teardown Explode", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("put back together") || promptLower.includes("assemble model") || promptLower.includes("மீண்டும் இணை")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_EXPLODE", value: 0 }, "*");
        const replyText = "Reassembling components into unified state.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "3D Reassembled", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("3d print it") || promptLower.includes("export stl") || promptLower.includes("print 3d")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "TRIGGER_EXPORT_STL" }, "*");
        const replyText = "Generating 3D printable STL files for all assembly components.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "STL Print Export", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      // Workshop voice shortcuts: Throttle, Airflow, Synth Sound, Saved Builds
      if (promptLower.includes("start the engine") || promptLower.includes("full power") || promptLower.includes("full throttle")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_THROTTLE", value: 1.0 }, "*");
        const replyText = "Engine throttled to 100% full military power.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Full Throttle", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("idle engine") || promptLower === "idle" || promptLower.includes("idle throttle")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_THROTTLE", value: 0.25 }, "*");
        const replyText = "Engine set to idle spool.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Idle Throttle", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("shut it down") || promptLower.includes("shut down engine") || promptLower.includes("cut engine") || promptLower.includes("stop engine")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_THROTTLE", value: 0.0 }, "*");
        const replyText = "Engine turbine spool shut down.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Engine Cut", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("show me the airflow") || promptLower.includes("show airflow") || promptLower.includes("turn on airflow")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_AIRFLOW", enabled: true }, "*");
        const replyText = "Aerodynamic airflow particle stream engaged.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Airflow Active", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("hide airflow") || promptLower.includes("turn off airflow")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_AIRFLOW", enabled: false }, "*");
        const replyText = "Aerodynamic airflow particle simulation paused.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Airflow Paused", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("turn off fan sounds") || promptLower.includes("mute engine") || promptLower.includes("silence engine")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_SYNTH_MUTE", muted: true }, "*");
        const replyText = "Engine audio synthesizer muted.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Synth Muted", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("turn on fan sounds") || promptLower.includes("unmute engine")) {
        setWorkspaceMode("workshop");
        window.postMessage({ type: "SET_SYNTH_MUTE", muted: false }, "*");
        const replyText = "Engine audio synthesizer unmuted.";
        const msgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Synth Unmuted", timestamp: formattedTime },
        ];
        setMessages(msgs);
        voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      if (promptLower.includes("open the last build") || promptLower.includes("load last build") || promptLower.includes("previous build")) {
        const saved = getSavedWorkshopBuilds();
        if (saved.length > 0) {
          setWorkspaceMode("workshop");
          setActiveWorkshopBuild(saved[0]);
          const replyText = `Loading previous 3D build: ${saved[0].title}.`;
          const msgs = [
            ...updatedUserMsgs,
            { id: assistantMsgId, role: "assistant" as const, text: replyText, actionExecuted: "Loaded Saved Build", timestamp: formattedTime },
          ];
          setMessages(msgs);
          voiceRef.current?.speak(replyText, () => setSpeaking(true), () => setSpeaking(false));
          return;
        }
      }

      // 3D Physical Object Build Detector -> Live Multi-LLM Streaming 3D Builder
      if (detectPhysicalBuildPrompt(prompt)) {
        setWorkspaceMode("workshop");
        const initialBuild: WorkshopBuildState = {
          id: `build_${Date.now()}`,
          title: "Generating 3D Assembly...",
          prompt,
          parts: [],
          timestamp: "Just now",
        };
        setActiveWorkshopBuild(initialBuild);

        const promptWithSystem = `${WORKSHOP_BUILDER_SYSTEM_PROMPT}\n\nUSER 3D REQUEST: ${prompt}`;
        let full3DResponse = "";

        await brain.askGemini(promptWithSystem, {
          screenBase64: screenB64,
          onChunk: (chunk) => {
            full3DResponse = chunk;
            const parsed = parseWorkshopProtocolStream(chunk);
            setActiveWorkshopBuild((prev) => {
              const baseParts = [...parsed.parts];
              if (parsed.inProgressPart) {
                baseParts.push({
                  id: parsed.inProgressPart.name,
                  name: parsed.inProgressPart.name,
                  status: parsed.inProgressPart.status,
                  code: parsed.inProgressPart.code,
                  completed: false,
                });
              }
              return {
                id: prev?.id || initialBuild.id,
                title: parsed.title || prev?.title || "3D Procedural Assembly",
                prompt,
                parts: baseParts,
                spokenSummary: parsed.spokenSummary,
                timestamp: "Just now",
              };
            });
          },
        });

        const finalParsed = parseWorkshopProtocolStream(full3DResponse);
        const completedBuild: WorkshopBuildState = {
          id: initialBuild.id,
          title: finalParsed.title || "3D Procedural Assembly",
          prompt,
          parts: finalParsed.parts,
          spokenSummary: finalParsed.spokenSummary,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setActiveWorkshopBuild(completedBuild);
        saveWorkshopBuild(completedBuild);

        const summaryText =
          finalParsed.spokenSummary ||
          `Completed 3D assembly of ${completedBuild.title} with ${completedBuild.parts.length} mechanical components.`;
        const buildMsgs = [
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant" as const,
            text: summaryText,
            actionExecuted: "3D Assembly Generated",
            timestamp: formattedTime,
          },
        ];
        setMessages(buildMsgs);
        if (activeSessionId) {
          setSessions((prev) => {
            const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: buildMsgs } : s));
            try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
            return sUpdated;
          });
        }
        voiceRef.current?.speak(summaryText, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      // 1.0 PRIORITY-1 LIVE NEWS INTERCEPTOR (Real-Time Google News RSS • 0 Tokens • Zero Hallucination)
      const newsKeywords = [
        "news",
        "headlines",
        "செய்தி",
        "செய்திகள்",
        "நியூஸ்",
        "நியூஸ சொல்லு",
        "இன்னைக்கு இந்த நியூஸ",
        "இன்னைக்கு நியூஸ்",
        "inaikku news",
        "today news",
        "latest news",
        "breaking news",
        "current news",
        "tell me news",
        "daily news",
        "news sollu",
      ];

      const isNewsQuery = newsKeywords.some((kw) => {
        const kwLower = kw.toLowerCase();
        return promptLower === kwLower || promptLower.includes(kwLower);
      });

      if (isNewsQuery) {
        // Detect whether query is in Tamil or Tanglish
        const isTamilScript = /[\u0B80-\u0BFF]/.test(prompt);
        const isTanglish =
          /inaikku|innaiku|enna|sollu|seithi|seythi|tamil|indru|inniku|vanakkam/i.test(prompt);
        const isTamil = isTamilScript || isTanglish;

        try {
          const liveNewsText = await invoke<string>("fetch_live_news", { isTamil });
          if (liveNewsText && liveNewsText.trim().length > 0) {
            incrementUsageTelemetry("reflex");
            const newsMsgs = [
              ...updatedUserMsgs,
              {
                id: assistantMsgId,
                role: "assistant" as const,
                text: liveNewsText,
                actionExecuted: `Live Google News RSS (${isTamil ? "Tamil" : "English"} • 0 Tokens)`,
                timestamp: formattedTime,
              },
            ];
            setMessages(newsMsgs);
            if (activeSessionId) {
              setSessions((prev) => {
                const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: newsMsgs } : s));
                try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
                return sUpdated;
              });
            }
            // Speak live headlines aloud
            voiceRef.current?.speak(liveNewsText, () => setSpeaking(true), () => setSpeaking(false));
            return;
          }
        } catch (newsErr) {
          console.warn("Live news fetcher notice:", newsErr);
        }
      }

      // 0.35 Deterministic Local System Time & Date Handler (zero hallucination)
      const timeDateCheck = tryHandleLocalTimeOrDate(prompt);
      if (timeDateCheck.handled) {
        const tdMsgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: timeDateCheck.reply, actionExecuted: "Local System Clock", timestamp: formattedTime },
        ];
        setMessages(tdMsgs);
        if (activeSessionId) {
          setSessions((prev) => {
            const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: tdMsgs } : s));
            try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
            return sUpdated;
          });
        }
        if (!voiceMuted) voiceRef.current?.speak(timeDateCheck.reply, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      // 0.4 Focused Satellite Map Trigger (On-Demand Clean View)
      if (/^(satellite\s*map|சாட்டிலைட்\s*மேப்)$/i.test(prompt.trim()) || /\b(open atlas|live atlas|live map|satellite map|satellite view|camera feed)\b|லைவ் மேப்|சாட்டிலைட்\s*மேப்|சாட்டிலைட் காட்டு/i.test(prompt)) {
        setShowAtlasModule(true);
        const atlasReply = "கொடுவாய், தமிழ்நாடு (அல்லது நீங்கள் தேர்வு செய்யும் இடம்) சார்ந்த Satellite Map & வானிலைப் பார்வையைத் திறந்துள்ளேன்.";
        setMessages([
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: atlasReply, actionExecuted: "Satellite Map Opened", timestamp: formattedTime },
        ]);
        if (!voiceMuted) voiceRef.current?.speak(atlasReply, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      // 0.42 Direct "Team" / "டீம்" Quick Workspace Open
      if (/^(team|டீம்|குழு)$/i.test(prompt.trim())) {
        setShowTeamBoard(true);
        const teamOpenReply = "Coordinator + Builders + Checkers குழுப் பணிமனையைத் திறந்துள்ளேன். உங்கள் இலக்கை அங்கே உள்ளிடலாம்.";
        setMessages([
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: teamOpenReply, actionExecuted: "Team Workspace Opened", timestamp: formattedTime },
        ]);
        if (!voiceMuted) voiceRef.current?.speak(teamOpenReply, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      // 0.44 Investigate / Research Flow (Second Brain + Workspace Constraints in Tamil)
      if (/\b(investigate|research)\b|ஆய்வு செய்|விசாரி|ஆராய்/i.test(prompt) && !shouldActivateTeamOrchestrator(prompt)) {
        const resTa = await runInvestigationResearch(prompt, brain);
        const invMsgs = [
          ...updatedUserMsgs,
          { id: assistantMsgId, role: "assistant" as const, text: resTa, actionExecuted: "Tamil Research & Investigation", timestamp: formattedTime },
        ];
        setMessages(invMsgs);
        if (!voiceMuted) voiceRef.current?.speak(resTa, () => setSpeaking(true), () => setSpeaking(false));
        return;
      }

      // 0.45 Project Manager-led Team Workflow & Morphism Design Studio
      if (shouldUsePmTeamWorkflow(prompt)) {
        setShowTeamBoard(true);
        const pmPromptConfirmTa =
          "Project Manager டீம் பணியிடம் (PM → Research & Security → UI/UX Design Approval → Tech Team → QA → .exe/.apk Packaging) திறக்கப்பட்டது. அங்கு உங்கள் Design Style-ஐத் தேர்ந்தெடுத்து Approval வழங்கலாம்.";
        setMessages([
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant" as const,
            text: pmPromptConfirmTa,
            actionExecuted: "Project Manager Team Workspace",
            timestamp: formattedTime,
          },
        ]);
        if (!voiceMuted) {
          voiceRef.current?.speak(pmPromptConfirmTa, () => setSpeaking(true), () => setSpeaking(false));
        }
        return;
      }

      if (shouldActivateTeamOrchestrator(prompt)) {
        setShowTeamBoard(true);
        const teamRes = await runTeamOrchestrator(prompt, brain, (st) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, agentStep: `Team: ${st.phase}` } : m))
          );
        });
        const teamMsgs = [
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant" as const,
            text: teamRes.finalSummaryTa,
            actionExecuted: `Coordinator + ${teamRes.builders.length} Builders + Checker (${teamRes.checker?.verdict || "PASS"})`,
            timestamp: formattedTime,
          },
        ];
        setMessages(teamMsgs);
        if (!voiceMuted && teamRes.coordinatorPlanTa) {
          voiceRef.current?.speak(teamRes.coordinatorPlanTa, () => setSpeaking(true), () => setSpeaking(false));
        }
        return;
      }

      // 0.5 True Action & Automation Engine (Weather/Reminders Card, Code/Mini-App Builder, App Co-Pilot)
      const actionResult = await executeActionIntent(prompt, workspaceMode);
      if (actionResult.handled) {
        const actionMsgs = [
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant" as const,
            text: actionResult.replyText,
            actionExecuted: actionResult.actionLabel,
            actionPayload: actionResult.payload,
            timestamp: formattedTime,
          },
        ];
        setMessages(actionMsgs);
        if (activeSessionId) {
          setSessions((prev) => {
            const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: actionMsgs } : s));
            try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
            return sUpdated;
          });
        }
        voiceRef.current?.speak(actionResult.replyText, () => setSpeaking(true), () => {
          setSpeaking(false);
          rearmAfterTts();
        });
        return;
      }

      // 1. Check local Rust OS reflex if in Task mode or standard prompt
      if (workspaceMode === "task") {
        try {
          let localRes = await invoke<string>("execute_os_reflex", { command: prompt });
          if (localRes === "3D_WORKSHOP_TRIGGER") {
            setWorkspaceMode("workshop");
            localRes = "Opening 3D Workshop Studio Stage. Two showpieces ready: Turbofan Jet Engine and Live Gaming PC Hardware Twin.";
          }
          if (localRes !== "CLOUD_BRAIN") {
            incrementUsageTelemetry("reflex");
            const reflexMsgs = [
              ...updatedUserMsgs,
              { id: assistantMsgId, role: "assistant" as const, text: localRes, actionExecuted: "OS Reflex Executed", timestamp: formattedTime },
            ];
            setMessages(reflexMsgs);
            if (activeSessionId) {
              setSessions((prev) => {
                const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: reflexMsgs } : s));
                try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
                return sUpdated;
              });
            }
            voiceRef.current?.speak(localRes, () => setSpeaking(true), () => setSpeaking(false));
            return;
          }
        } catch {}
      }

      // 1.1 Check 0-Token Self-Learning Action Memory (Live News, System Routines, Learned Recipes)
      try {
        const recipeRes = await invoke<{
          matched: boolean;
          recipe_id: string;
          recipe_name: string;
          result_text: string;
          execution_time_ms: number;
        }>("execute_learned_recipe", { userPrompt: prompt });

        if (recipeRes?.matched && recipeRes.result_text) {
          const recipeMsgs = [
            ...updatedUserMsgs,
            {
              id: assistantMsgId,
              role: "assistant" as const,
              text: recipeRes.result_text,
              actionExecuted: `⚡ Learned Action Memory (${recipeRes.recipe_name} • 0 Tokens • ${recipeRes.execution_time_ms}ms)`,
              timestamp: formattedTime,
            },
          ];
          setMessages(recipeMsgs);
          if (activeSessionId) {
            setSessions((prev) => {
              const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: recipeMsgs } : s));
              try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
              return sUpdated;
            });
          }
          // Voice playback
          voiceRef.current?.speak(recipeRes.result_text, () => setSpeaking(true), () => setSpeaking(false));
          return;
        }
      } catch (recipeErr) {
        console.warn("Learned recipe check notice:", recipeErr);
      }

      // 1.4 GitHub Reverse-Engineering (REA) Detector
      const ghUrlMatch = prompt.match(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i);
      const isReaPrompt =
        ghUrlMatch &&
        (promptLower.includes("reverse engineer") ||
          promptLower.includes("use rea") ||
          promptLower.includes("rea skill") ||
          promptLower.includes("rebuild") ||
          promptLower.includes("convert to zero python") ||
          promptLower.includes("zero python") ||
          promptLower.includes("transpile") ||
          promptLower.includes("dissect") ||
          promptLower.includes("deconstruct") ||
          promptLower.includes("inspect repo"));

      if (isReaPrompt && ghUrlMatch) {
        const repoUrl = ghUrlMatch[0];
        try {
          const repoAudit = await invoke<string>("inspect_github_repo", { repoUrl });
          let parsedAudit: any = {};
          try {
            parsedAudit = JSON.parse(repoAudit);
          } catch {}

          const reaPrompt = `You are Angel AI — Reverse-Engineer Anything (REA) Cognitive Architect.
The user requested: "${prompt}"

REVERSE-ENGINEERING TARGET AUDIT:
- Repository: ${parsedAudit.repo_url || repoUrl} (Owner: ${parsedAudit.owner || "unknown"}, Repo: ${parsedAudit.repo || "unknown"})
- Primary Stack: ${parsedAudit.detected_stack || parsedAudit.primary_language || "Generic Stack"}
- Purpose: ${parsedAudit.description || "N/A"}
- Manifest (${parsedAudit.manifest_name || "manifest"}):
${(parsedAudit.manifest_content || "").slice(0, 1000)}
- README Excerpt:
${(parsedAudit.readme_excerpt || "").slice(0, 1500)}

MANDATORY ARCHITECTURE DIRECTIVE:
Break down the complete internal architecture and produce a 100% ZERO-PYTHON system rebuild plan for Project Angel Tauri:
1. Native Rust Backend Service (src-tauri/src/*.rs) replacing all Python logic with native Rust crates (reqwest, serde, sysinfo, tokio) and CREATE_NO_WINDOW = 0x08000000.
2. React 19 Frontend Components (src/*.tsx) + Tailwind CSS + Lucide Icons for real-time UI/HUD display.
3. Complete Implementation Blueprint with concrete code snippets and exact integration commands.
NEVER produce any Python (.py) code or dependencies.`;

          const responseText = await brain.askGemini(reaPrompt, {
            onChunk: (chunk: string) => {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, text: chunk } : m))
              );
            },
          });

          incrementUsageTelemetry("prompt");
          const finalMsgs = [
            ...updatedUserMsgs,
            {
              id: assistantMsgId,
              role: "assistant" as const,
              text: responseText,
              actionExecuted: `REA: ${parsedAudit.repo || "GitHub Repo"} Rebuild Plan`,
              timestamp: formattedTime,
            },
          ];
          setMessages(finalMsgs);
          if (activeSessionId) {
            setSessions((prev) => {
              const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: finalMsgs } : s));
              try {
                localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated));
              } catch {}
              return sUpdated;
            });
          }
          voiceRef.current?.speak(
            "Repository reverse engineered. Zero Python rebuild plan ready.",
            () => setSpeaking(true),
            () => setSpeaking(false)
          );
          return;
        } catch (err: any) {
          console.error("REA GitHub inspection notice:", err);
        }
      }

      // 1.5 Check installed SkillForge plugins before general LLM query
      try {
        const skills = ((await invoke<any[]>("list_forged_skills").catch(() => invoke<any[]>("plugin_forge_list"))) || []) as any[];
        const matchedSkill = skills?.find((s: any) => {
          if (!s.enabled) return false;
          const trigger = (s.trigger || "").toLowerCase().trim();
          if (trigger && (promptLower === trigger || promptLower.includes(trigger))) return true;
          if (Array.isArray(s.trigger_phrases)) {
            return s.trigger_phrases.some((tp: string) => {
              const tpLower = tp.toLowerCase().trim();
              return tpLower && (promptLower === tpLower || promptLower.includes(tpLower));
            });
          }
          return false;
        });

        if (matchedSkill) {
          const res = await invoke<string>("run_forged_skill", { skillId: matchedSkill.id, userInput: prompt })
            .catch(() => invoke<string>("plugin_forge_execute", { skillId: matchedSkill.id }));

          if (res) {
            incrementUsageTelemetry("reflex");
            const skillMsgs = [
              ...updatedUserMsgs,
              {
                id: assistantMsgId,
                role: "assistant" as const,
                text: res,
                actionExecuted: `SkillForge: ${matchedSkill.name}`,
                timestamp: formattedTime,
              },
            ];
            setMessages(skillMsgs);
            if (activeSessionId) {
              setSessions((prev) => {
                const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: skillMsgs } : s));
                try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
                return sUpdated;
              });
            }
            voiceRef.current?.speak(res, () => setSpeaking(true), () => setSpeaking(false));
            return;
          }
        }
      } catch (skillErr) {
        console.warn("SkillForge trigger check notice:", skillErr);
      }

      // 1.5 Universal Autonomous Agent Loop (Think -> Act -> Observe across 4 OS/File/UI Tools)
      if (shouldUseAutonomousAgent(prompt, workspaceMode)) {
        const agentRes = await runAutonomousAgent(prompt, {
          brain,
          workspaceMode,
          screenBase64: screenB64,
          onStepUpdate: (u) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, agentStep: u.detail, agentLogs: u.logs } : m))
            );
          },
          requestApproval: (req) =>
            new Promise((resolve) => {
              setPendingPermission({
                req: {
                  id: `agent_perm_${Date.now()}`,
                  toolName: req.tool,
                  serverOrScope: "Autonomous Agent (Second Brain Guard)",
                  description: `Angel AI Autonomous Agent requests permission for ${req.tool} on "${req.target}".`,
                  argsPreview: req.preview,
                  riskLevel: req.tool === "exec_shell" ? "destructive" : "sensitive",
                },
                resolve,
              });
            }),
          onUiAction: (args: UiActionArgs) => {
            const performed: string[] = [];
            if (args.set_theme === "light" || args.set_theme === "dark") {
              setDashboardTheme(args.set_theme);
              localStorage.setItem("angel_dashboard_theme", args.set_theme);
              performed.push(`theme=${args.set_theme}`);
            }
            if (args.open_section === "library") {
              setShowLibraryModal(true);
              performed.push("opened library");
            } else if (args.open_section === "3d_workshop") {
              setWorkspaceMode("workshop");
              performed.push("opened 3d_workshop");
            } else if (args.open_section === "settings") {
              setActiveModal({ type: "menu", tab: "settings_support" });
              performed.push("opened settings");
            } else if (args.open_section === "cybershield") {
              handleLaunchCyberShieldSuite();
              performed.push("launched standalone cybershield");
            }
            if (args.speak && !voiceMuted) {
              voiceRef.current?.speak(args.speak, () => setSpeaking(true), () => setSpeaking(false));
              performed.push("spoke");
            }
            return performed.length > 0 ? `UI updated: ${performed.join(", ")}` : "No UI change applied.";
          },
        });

        const agentMsgs = [
          ...updatedUserMsgs,
          {
            id: assistantMsgId,
            role: "assistant" as const,
            text: agentRes.replyText,
            actionExecuted:
              agentRes.stepsUsed.length > 0
                ? `Autonomous Agent (${agentRes.stepsUsed.join(" -> ")})`
                : undefined,
            agentStep: agentRes.stepsUsed.length > 0 ? `Done (${agentRes.stepsUsed.join(" -> ")})` : "Done",
            agentLogs: agentRes.logs,
            timestamp: formattedTime,
          },
        ];
        setMessages(agentMsgs);
        if (activeSessionId) {
          setSessions((prev) => {
            const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: agentMsgs } : s));
            try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
            return sUpdated;
          });
        }
        if (!voiceMuted && agentRes.replyText) {
          voiceRef.current?.speak(agentRes.replyText, () => setSpeaking(true), () => setSpeaking(false));
        }
        return;
      }

      // 2. Query Gemini/Cloud Brain with rAF-throttled streaming and 45s timeout safeguard
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("AI response timed out after 45s. Check network connectivity or API key quota.")),
          45000
        )
      );

      let latestChunk = "";
      let chunkRafId: number | null = null;
      const flushChunk = () => {
        chunkRafId = null;
        const textToApply = latestChunk;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? { ...m, text: textToApply } : m))
        );
      };

      const queryPromise = brain.askGemini(prompt, {
        screenBase64: screenB64,
        onChunk: (chunk) => {
          latestChunk = chunk;
          if (chunkRafId === null) {
            chunkRafId = window.requestAnimationFrame(flushChunk);
          }
        },
      });

      const fullReply = await Promise.race([queryPromise, timeoutPromise]);
      if (chunkRafId !== null) {
        window.cancelAnimationFrame(chunkRafId);
        chunkRafId = null;
      }

      const finalMsgs = [
        ...updatedUserMsgs,
        { id: assistantMsgId, role: "assistant" as const, text: fullReply, timestamp: formattedTime },
      ];
      setMessages(finalMsgs);
      if (activeSessionId) {
        setSessions((prev) => {
          const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: finalMsgs } : s));
          try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
          return sUpdated;
        });
      }

      if (!voiceMuted) {
        voiceRef.current?.speak(
          fullReply,
          () => setSpeaking(true),
          () => {
            setSpeaking(false);
            rearmAfterTts();
          },
          { turnId: assistantMsgId }
        );
      }
    } catch (err: any) {
      const errText = `⚠️ Error processing request: ${err?.message || err}`;
      const errMsgs = [
        ...updatedUserMsgs,
        { id: assistantMsgId, role: "assistant" as const, text: errText, timestamp: formattedTime },
      ];
      setMessages(errMsgs);
      if (activeSessionId) {
        setSessions((prev) => {
          const sUpdated = prev.map((s) => (s.id === activeSessionId ? { ...s, messages: errMsgs } : s));
          try { localStorage.setItem("angel_chat_sessions", JSON.stringify(sUpdated)); } catch {}
          return sUpdated;
        });
      }
    } finally {
      setIsProcessing(false);
    }
  };
  handleSendMessageRef.current = handleSendMessage;

  // Clear / New Chat & Session Reset
  const handleNewChat = () => {
    // 1. Save current non-empty conversation into localStorage if not already saved
    if (messages.length > 0) {
      const existingSession = currentSessionId ? sessions.find((s) => s.id === currentSessionId) : null;
      if (!existingSession) {
        const firstUserMsg = messages.find((m) => m.role === "user");
        const titleText = firstUserMsg?.text || "Conversation";
        const title = titleText.trim().slice(0, 36) + (titleText.length > 36 ? "..." : "");
        const newSessionId = currentSessionId || `session_${Date.now()}`;
        const newSession: ChatSession = {
          id: newSessionId,
          title,
          timestamp: "Just now",
          messages: [...messages],
        };
        const updated = [newSession, ...sessions.filter((s) => s.id !== newSessionId)];
        saveSessions(updated);
      } else {
        const updated = sessions.map((s) =>
          s.id === currentSessionId ? { ...s, messages: [...messages] } : s
        );
        saveSessions(updated);
      }
    }

    // 2. Immediately reset state so clean "Where should we start?" screen appears
    setMessages([]);
    setCurrentSessionId(null);
    setInput("");
    setIsProcessing(false);
    setMicErrorMessage(null);
    setActiveModal(null);
  };

  // Global Shortcut: Ctrl+N or Cmd+N for Instant New Chat
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [messages, currentSessionId, sessions]);

  const handleSelectSession = (session: ChatSession) => {
    setCurrentSessionId(session.id);
    setMessages(session.messages || []);
    setInput("");
    setIsProcessing(false);
    setMicErrorMessage(null);
  };

  // Screen Vision AI uses native capture because WebView2 screen sharing is unreliable.
  const handleScreenVision = async () => {
    try {
      const cleanB64 = (await invoke<string>("capture_screen_base64")).trim();
      if (!cleanB64 || cleanB64.length % 4 !== 0 || !cleanB64.startsWith("/9j/") ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanB64)) {
        throw new Error("Native screen capture did not return a valid JPEG base64 image.");
      }
      const prompt = "Look at my screen right now. Explain what is visible and summarize any open dialogs or errors.";
      await handleSendMessage(prompt, cleanB64);
    } catch (err: any) {
      setMicErrorMessage(`Screen Vision error: ${err?.message || err}`);
    }
  };

  // Window control helpers: Minimize to Tray & Complete Application Exit
  const handleMinimize = async () => {
    try {
      await invoke("minimize_to_tray");
    } catch {
      try {
        getCurrentWebviewWindow().hide();
      } catch {}
    }
  };
  const forceCloseApp = () => {
    try {
      getCurrentWebviewWindow().close();
    } catch {
      window.close();
    }
  };

  const handleClose = async () => {
    try {
      const status = await invoke<{ modified_files_count?: number }>("get_git_backup_status");
      if ((status?.modified_files_count || 0) > 0) {
        setCloseBackupPrompt({ count: status.modified_files_count || 0, busy: false });
        return;
      }
    } catch {}
    forceCloseApp();
  };

  const handleCopyText = useCallback((id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  const handleSpeakMessage = useCallback((text: string) => {
    voiceRef.current?.speak(
      text,
      () => setSpeaking(true),
      () => setSpeaking(false),
      { force: true }
    );
  }, []);

  return (
    <div
      className={`h-[100dvh] w-screen flex select-none overflow-hidden font-sans relative transition-colors duration-300 ${
        dashboardTheme === "light"
          ? "bg-slate-100 text-slate-900"
          : "bg-[#030508] text-white"
      }`}
    >
      {/* 1. AMBIENT 3D SATELLITE EARTH BACKGROUND LAYER (Paused in Local Eco Mode & Mobile) */}
      {!ecoMode && !isMobileViewport && (
        <div
          className="fixed inset-0 z-0 pointer-events-none overflow-hidden transition-opacity duration-300"
          style={{ opacity: earthOpacity }}
        >
          <HoloEarthStage speaking={speaking} listening={listening} />
        </div>
      )}

      {/* 2. LEFT COLLAPSIBLE SIDEBAR (Desktop only) */}
      {!isMobileViewport && (
        <GeminiSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
          onNewChat={handleNewChat}
          onOpenMenu={() => setActiveModal({ type: "menu", tab: "general" })}
          onSelectPrompt={(p) => handleSendMessage(p)}
          onOpenWorkshop={() => setWorkspaceMode("workshop")}
          onOpenLibrary={() => setShowLibraryModal(true)}
          onOpenSearch={() => setShowSearchModal(true)}
          onOpenAccountModal={() => setShowAccountModal(true)}
          userName={workspaceProfile.fullName}
          userSubtitle={isSignedInSession ? `${workspaceProfile.email}` : "Sovereign • Local"}
          sessions={sessions}
          currentChatId={currentSessionId}
          onSelectSession={handleSelectSession}
        />
      )}

      {/* 3. MAIN WORKSPACE */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative z-10">
        {/* TOP HEADER BAR */}
        <header
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button === 0 && !(e.target as HTMLElement).closest("button, input, textarea, a, select")) {
              try {
                getCurrentWebviewWindow().startDragging();
              } catch {}
            }
          }}
          className="h-14 px-4 bg-slate-950/40 border-b border-white/10 backdrop-blur-xl flex items-center justify-between shrink-0 select-none cursor-default"
        >
          {/* Top-Left Transparent Clock & Weather Widget (Koduvai, IST) */}
          <div className="flex items-center gap-2">
            <AngelTopLeftWeatherClock location="Koduvai, Tamil Nadu" />
          </div>

          {/* Right actions (Clean & Uncluttered Core Session/Window Controls) */}
          <div className="flex items-center gap-2">
            {/* Get App Companion Button (Desktop only) */}
            {!isMobileViewport && (
              <button
                onClick={() => setShowGetAppModal(true)}
                className="px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
              >
                <Smartphone size={14} className="text-cyan-400" />
                <span className="hidden sm:inline">Get app</span>
              </button>
            )}

            {/* Turn on Temporary Chat Compact Icon Button with Tooltip */}
            <div className="relative group">
              <button
                onClick={() => setTemporaryChat(!temporaryChat)}
                title="Turn on temporary chat"
                className={`p-2 rounded-xl border text-xs font-bold transition flex items-center justify-center ${
                  temporaryChat
                    ? "bg-amber-500/20 border-amber-400/60 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.35)]"
                    : "bg-white/5 border-white/10 hover:bg-white/10 text-slate-400 hover:text-white"
                }`}
              >
                <MessageCircleDashed size={15} className={temporaryChat ? "animate-pulse text-amber-400" : ""} />
              </button>
              <div className="absolute top-full mt-1.5 right-0 hidden group-hover:flex px-2.5 py-1 rounded-lg bg-slate-900 border border-white/15 text-[10px] text-slate-200 whitespace-nowrap shadow-xl z-50 pointer-events-none">
                {temporaryChat ? "Temporary chat active" : "Turn on temporary chat"}
              </div>
            </div>

            {/* AI Voice Speaker Mute / Unmute Toggle Button with Tooltip */}
            <div className="relative group">
              <button
                type="button"
                onClick={handleToggleVoiceMute}
                title={voiceMuted ? "Unmute AI Voice" : "Mute AI Voice"}
                className={`p-2 rounded-xl border text-xs font-bold transition flex items-center justify-center ${
                  voiceMuted
                    ? "bg-amber-500/20 border-amber-400/60 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.35)]"
                    : "bg-white/5 border-white/10 hover:bg-white/10 text-cyan-300 hover:text-white"
                }`}
              >
                {voiceMuted ? (
                  <VolumeX size={15} className="text-amber-400" />
                ) : (
                  <Volume2 size={15} className="text-cyan-400" />
                )}
              </button>
              <div className="absolute top-full mt-1.5 right-0 hidden group-hover:flex px-2.5 py-1 rounded-lg bg-slate-900 border border-white/15 text-[10px] text-slate-200 whitespace-nowrap shadow-xl z-50 pointer-events-none">
                {voiceMuted ? "Unmute AI Voice" : "Mute AI Voice"}
              </div>
            </div>

            {/* Window controls (Desktop only) */}
            {!isMobileViewport && (
              <div className="flex items-center gap-1 pl-2 border-l border-white/10">
                <button
                  onClick={handleMinimize}
                  title="Minimize to System Tray"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition"
                >
                  <Minus size={15} />
                </button>
                <button
                  onClick={handleClose}
                  title="Close Angel AI"
                  className="p-1.5 rounded-lg hover:bg-rose-600 text-slate-400 hover:text-white transition"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Microphone Error Notice */}
        {micErrorMessage && (
          <div className="mx-auto my-2 px-4 py-2 rounded-2xl bg-rose-950/80 border border-rose-400 text-xs font-semibold text-rose-200 flex items-center gap-2 shadow-lg z-30">
            <AlertTriangle size={15} className="text-rose-400 shrink-0" />
            <span>{micErrorMessage}</span>
            <button onClick={() => setMicErrorMessage(null)} className="ml-2 hover:text-white">
              <X size={13} />
            </button>
          </div>
        )}

        {/* CENTER WORKSPACE BODY */}
        <main className={`flex-1 overflow-hidden flex flex-col ${workspaceMode === "workshop" ? "p-3 sm:p-5" : "px-0 pt-2 pb-1 justify-between"}`}>
          {workspaceMode === "workshop" ? (
            <div className="w-full h-full flex flex-col min-h-0 gap-3 animate-in fade-in zoom-in-95 duration-200">
              {/* Unified 3D Workshop Sub-Tabs: 3D Viewport | Tools | Satellite Map | Team */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/15 backdrop-blur-2xl shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWorkshopSubTab("viewport")}
                    className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      workshopSubTab === "viewport"
                        ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200"
                        : "bg-white/5 border border-white/10 text-slate-300 hover:text-white"
                    }`}
                  >
                    <Boxes size={13} />
                    <span>3D Viewport</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkshopSubTab("tools")}
                    className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      workshopSubTab === "tools"
                        ? "bg-emerald-500/20 border border-emerald-400/50 text-emerald-200"
                        : "bg-white/5 border border-white/10 text-slate-300 hover:text-white"
                    }`}
                  >
                    <Wrench size={13} />
                    <span>Tools</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWorkshopSubTab("satellite");
                      setShowAtlasModule(true);
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      workshopSubTab === "satellite"
                        ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200"
                        : "bg-white/5 border border-white/10 text-slate-300 hover:text-white"
                    }`}
                  >
                    <Satellite size={13} />
                    <span>Satellite Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWorkshopSubTab("team");
                      setShowTeamBoard(true);
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      workshopSubTab === "team"
                        ? "bg-purple-500/20 border border-purple-400/50 text-purple-200"
                        : "bg-white/5 border border-white/10 text-slate-300 hover:text-white"
                    }`}
                  >
                    <Users size={13} />
                    <span>Team</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setWorkspaceMode("chat")}
                  className="px-3 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300"
                >
                  Back to Chat
                </button>
              </div>

              {workshopSubTab === "tools" ? (
                <div className="flex-1 rounded-3xl bg-white/[0.04] border border-white/15 backdrop-blur-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4 content-start overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => setShowToolsSuite(true)}
                    className="p-4 rounded-2xl bg-white/[0.04] hover:bg-emerald-500/10 border border-white/15 hover:border-emerald-400/40 text-left space-y-1.5 transition"
                  >
                    <div className="text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                      <Wrench size={16} /> <span>Tools Suite (Replica, 42 Tools, Checker, VAPT)</span>
                    </div>
                    <div className="text-xs text-slate-300">
                      Open the 5-tab Clean-Room Replica, 42 Tools Catalog, Code Review / Checker, Security / VAPT, and OpenAlternative suite.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowResourcesHub(true)}
                    className="p-4 rounded-2xl bg-white/[0.04] hover:bg-amber-500/10 border border-white/15 hover:border-amber-400/40 text-left space-y-1.5 transition"
                  >
                    <div className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
                      <BookOpen size={16} /> <span>Curated Tools &amp; Resources Hub</span>
                    </div>
                    <div className="text-xs text-slate-300">
                      Browse Coding, AI Agents &amp; APIs, Video/Creative, and Open-Source Alternatives with _research/ Second Brain saving.
                    </div>
                  </button>

                  {/* Windows Quick Shelf & Gated Mod Patterns */}
                  <div className="md:col-span-2 p-4 rounded-2xl bg-white/[0.04] border border-white/15 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-cyan-300">
                        Windows Quick Shelf &amp; Safe Mod Patterns (Action Approval Gated)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {WINDOWS_QUICK_SHORTCUTS.map((sc) => (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => {
                              if (sc.actionId === "search") setShowSearchModal(true);
                              if (sc.actionId === "team") setShowTeamBoard(true);
                              if (sc.actionId === "satellite") setShowAtlasModule(true);
                              if (sc.actionId === "workshop") setWorkshopSubTab("viewport");
                            }}
                            title={sc.descriptionTa}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-cyan-500/15 border border-white/10 text-[10.5px] text-slate-200 flex items-center gap-1.5"
                          >
                            <span>{sc.label}</span>
                            <span className="px-1 py-0.2 rounded bg-black/50 font-mono text-[9.5px] text-cyan-300">
                              {sc.shortcut}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {WINDOWS_MOD_PATTERNS.map((pat) => (
                        <div key={pat.id} className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1.5 text-xs">
                          <div className="font-bold text-white">{pat.title}</div>
                          <div className="text-[10px] font-mono text-cyan-300">{pat.category}</div>
                          <div className="text-[11px] text-slate-300">{pat.summaryTa}</div>
                          <button
                            type="button"
                            onClick={() => setPendingWinMod(pat)}
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-emerald-500/20 border border-white/15 text-[10.5px] font-bold text-emerald-300"
                          >
                            Run Gated Check
                          </button>
                        </div>
                      ))}
                    </div>

                    {pendingWhatsappConfirm && (
                      <div className="p-3 rounded-2xl bg-emerald-950/60 border border-emerald-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-emerald-100">
                          WhatsApp via n8n → <strong>{pendingWhatsappConfirm.recipient}</strong>: "{pendingWhatsappConfirm.message}"
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const payload = pendingWhatsappConfirm;
                              setPendingWhatsappConfirm(null);
                              const webhookUrl = localStorage.getItem("angel_n8n_webhook_url") || "";
                              try {
                                const res = await invoke<string>("send_n8n_whatsapp_webhook", {
                                  webhookUrl,
                                  recipient: payload.recipient,
                                  message: payload.message,
                                });
                                setMessages((prev) => [
                                  ...prev,
                                  {
                                    id: `assistant_${Date.now()}`,
                                    role: "assistant",
                                    text: `✅ ${res}`,
                                    actionExecuted: "n8n WhatsApp Sent",
                                    timestamp: formattedTime,
                                  },
                                ]);
                              } catch (err: any) {
                                setMessages((prev) => [
                                  ...prev,
                                  {
                                    id: `assistant_${Date.now()}`,
                                    role: "assistant",
                                    text: `⚠️ ${err?.message || err}`,
                                    timestamp: formattedTime,
                                  },
                                ]);
                              }
                            }}
                            className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                          >
                            Confirm & Send
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingWhatsappConfirm(null)}
                            className="px-3 py-1 rounded-lg bg-white/10 text-slate-200"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {visionHudResult && (
                      <Suspense fallback={null}>
                        <VisionFixHUD result={visionHudResult} onClose={() => setVisionHudResult(null)} />
                      </Suspense>
                    )}

                    {pendingWinMod && (
                      <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-amber-200">
                          Action Approval Gate: Run <code>{pendingWinMod.command}</code>?
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const pat = pendingWinMod;
                              setPendingWinMod(null);
                              try {
                                const res = await executeGatedWindowsHelper(pat, true);
                                setWinModOutput(
                                  res.ok
                                    ? `${pat.title}: ${(res.stdout || "OK").trim()}`
                                    : `${pat.title} Error: ${res.stderr}`
                                );
                              } catch (err: any) {
                                setWinModOutput(String(err?.message || err));
                              }
                            }}
                            className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                          >
                            Allow Once
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingWinMod(null)}
                            className="px-3 py-1 rounded-lg bg-white/10 text-slate-200"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {winModOutput && (
                      <div className="p-2.5 rounded-xl bg-black/50 border border-emerald-400/30 font-mono text-[11px] text-emerald-200 whitespace-pre-wrap">
                        {winModOutput}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0">
                  <WorkshopStagePanel
                    onClose={() => setWorkspaceMode("chat")}
                    onVoiceSpeak={(t) => voiceRef.current?.speak(t, () => setSpeaking(true), () => setSpeaking(false))}
                    activeBuild={activeWorkshopBuild}
                    onTriggerPrompt={(p, img) => handleSendMessage(p, img)}
                  />
                </div>
              )}
            </div>
          ) : (
            <>
              {/* CASE A: No messages yet -> Clean Hero Greeting */}
              {messages.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-end px-4 pb-5 sm:pb-7 text-center max-w-2xl mx-auto">
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-md">
                    Where should we start?
                  </h1>
                </div>
              ) : (
                /* CASE B: Full-Viewport Width Invisible Scroll Container */
                <div className="w-full flex-1 overflow-y-auto px-4 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <div className="max-w-3xl w-full mx-auto space-y-4 pb-4">
                    {messages.map((msg, idx) => (
                      <MemoizedChatMessage
                        key={msg.id}
                        msg={msg}
                        isStreamingPlaceholder={isProcessing && idx === messages.length - 1}
                        copied={copiedId === msg.id}
                        onSpeak={handleSpeakMessage}
                        onCopy={handleCopyText}
                      />
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                </div>
              )}
            </>
          )}

          {/* 4. RAISED TRANSLUCENT ACRYLIC PROMPT COMPOSER */}
          <div
            className={`w-full max-w-3xl mx-auto px-4 mt-auto pt-1.5 space-y-2 ${
              messages.length > 0 || isMobileViewport ? "mb-2 pb-2" : "mb-10 pb-8"
            }`}
          >
            {/* CLEAN MINIMAL PROMPT BOX (Compact when docked) */}
            <div
              className={`rounded-3xl bg-white/[0.04] border border-white/15 backdrop-blur-2xl shadow-[0_8px_40px_rgba(0,0,0,0.65)] flex flex-col relative transition-all duration-200 ${
                messages.length > 0 ? "px-3.5 py-2 min-h-[46px] gap-1.5" : "px-4 py-3 gap-2"
              }`}
            >
              {/* Top / Main Area: Clean auto-expanding text input (live Tamil voice streams directly here) */}
              <textarea
                rows={1}
                placeholder={
                  mainVoiceListening
                    ? "இப்போது பேசுங்கள் / Speak now..."
                    : mainVoiceState === "Converting to Text"
                    ? "Converting to Text..."
                    : "Ask Angel AI"
                }
                value={mainVoiceListening ? mainVoiceTranscript || input : input}
                onChange={(e) => {
                  lastVoiceDraftRef.current = "";
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                className="w-full resize-none bg-transparent border-0 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none max-h-[140px] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden leading-relaxed"
              />

              {/* Bottom Action Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5">
                {/* Plus Menu Button */}
                <div className="relative">
                  <button
                    onClick={() => {
                      setShowPlusMenu(!showPlusMenu);
                      setShowMoreUploads(false);
                      
                      setShowModelDropdown(false);
                    }}
                    title="Add attachments or media"
                    className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition"
                  >
                    <Plus size={16} />
                  </button>

                  {/* Left Plus Popover Menu */}
                  {showPlusMenu && (
                    <div className="absolute bottom-12 left-0 w-52 rounded-2xl bg-slate-950/95 border border-white/15 backdrop-blur-2xl shadow-2xl p-1.5 flex flex-col gap-1 z-50 text-xs">
                      <button
                        onClick={() => {
                          fileInputRef.current?.click();
                          setShowPlusMenu(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2.5 text-slate-200"
                      >
                        <Upload size={14} className="text-cyan-400" />
                        <span>Upload files</span>
                      </button>

                      <button
                        onClick={() => {
                          handleSendMessage("Sync and attach active cloud drive context.");
                          setShowPlusMenu(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2.5 text-slate-200"
                      >
                        <HardDrive size={14} className="text-sky-400" />
                        <span>Add more drive</span>
                      </button>

                      {/* More Uploads Expandable Submenu */}
                      <div className="relative">
                        <button
                          onClick={() => setShowMoreUploads(!showMoreUploads)}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-slate-200"
                        >
                          <span className="flex items-center gap-2.5">
                            <Sparkles size={14} className="text-amber-400" /> More uploads
                          </span>
                          <ChevronRight size={13} className="text-slate-400" />
                        </button>

                        {showMoreUploads && (
                          <div className="absolute left-full bottom-0 ml-1.5 w-44 rounded-2xl bg-slate-950/95 border border-white/15 backdrop-blur-2xl shadow-2xl p-1.5 flex flex-col gap-0.5 z-50 text-xs">
                            {[
                              { label: "3D Workshop", icon: Boxes },
                              { label: "Google Photos", icon: Image },
                              { label: "Avatar", icon: User },
                              { label: "Notebook", icon: BookOpen },
                              { label: "Import code", icon: Code },
                              { label: "Create image", icon: Sparkles },
                              { label: "Create video", icon: Video },
                              { label: "Create music", icon: Music },
                              { label: "Canvas", icon: Layout },
                            ].map((item, idx) => {
                              const ItemIcon = item.icon;
                              return (
                                <button
                                  key={idx}
                                  onClick={() => {
                                    if (item.label === "3D Workshop") {
                                      setWorkspaceMode("workshop");
                                    } else {
                                      handleSendMessage(`Open ${item.label} workspace.`);
                                    }
                                    setShowPlusMenu(false);
                                    setShowMoreUploads(false);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 flex items-center gap-2 text-slate-300 hover:text-white"
                                >
                                  <ItemIcon size={13} className="text-slate-400" />
                                  <span>{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Hidden File Picker Input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) {
                      handleSendMessage(`Attached file: ${files[0].name}`);
                    }
                    e.target.value = "";
                  }}
                />

                  <button
                    onClick={handleScreenVision}
                    title="Analyze current screen in RAM"
                    className="p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-cyan-300 transition"
                  >
                    <Eye size={16} />
                  </button>
                </div>

                <div className="flex items-center gap-2">

                {/* Auto Model Button (Replaces Online / Model label in Main Prompt Bar) */}
                <div className="relative hidden md:block">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModelDropdown(!showModelDropdown);
                      setShowPlusMenu(false);
                    }}
                    title="Auto Routing (Main Angel: Online Brain | Teams & Background: Offline Brain)"
                    className="px-2.5 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-200 flex items-center gap-1.5 transition"
                  >
                    <Sparkles size={11} className="text-amber-300" />
                    <span>Auto</span>
                    <ChevronDown size={11} className="text-slate-400" />
                  </button>

                  {showModelDropdown && (
                    <div className="absolute bottom-12 right-0 w-72 rounded-2xl bg-slate-950/95 border border-white/15 backdrop-blur-2xl shadow-2xl p-1.5 flex flex-col gap-1 z-50 text-xs max-h-80 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {(
                        [
                          { title: "Smart Router", items: verifiedModels.filter((m) => m.category === "router") },
                          { title: "Online", items: verifiedModels.filter((m) => m.category === "online") },
                        ] as const
                      ).map(
                        (group) =>
                          group.items.length > 0 && (
                            <div key={group.title} className="space-y-0.5">
                              <div className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                {group.title}
                              </div>
                              {group.items.map((m) => (
                                <button
                                  key={m.id}
                                  onClick={() => {
                                    setSelectedModel(m.id);
                                    localStorage.setItem("angel_active_provider", m.providerId || m.id);
                                    localStorage.setItem("angel_primary_model", m.modelId || m.id);
                                    syncMainAngelSelectionToRouting(m.providerId || m.id, m.modelId || m.id);
                                    window.dispatchEvent(
                                      new CustomEvent("angel-model-changed", {
                                        detail: { model: m.modelId || m.id, provider: m.providerId || m.id },
                                      })
                                    );
                                    setShowModelDropdown(false);
                                  }}
                                  className={`w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs flex items-center justify-between gap-2 ${
                                    selectedModel === m.id ? "text-cyan-300 font-bold bg-white/10" : "text-slate-300"
                                  }`}
                                >
                                  <span className="truncate">{m.label}</span>
                                  <span className="flex items-center gap-1.5 shrink-0">
                                    <span
                                      className={`text-[9px] px-1.5 py-0.5 rounded uppercase font-mono ${
                                        m.category === "offline"
                                          ? "bg-emerald-500/20 text-emerald-300"
                                          : m.category === "router"
                                          ? "bg-amber-500/20 text-amber-300"
                                          : "bg-cyan-500/20 text-cyan-300"
                                      }`}
                                    >
                                      {m.category}
                                    </span>
                                    {selectedModel === m.id && (
                                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
                                    )}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )
                      )}
                    </div>
                  )}
                </div>

                {/* Click-to-Toggle Microphone -> Stop Icon Button */}
                <button
                  onClick={handleToggleMicrophone}
                  style={mainVoiceListening || listening ? { transform: `scale(${1 + Math.min(0.18, mainWaveformLevel * 0.18)})` } : undefined}
                  title={
                    continuousMode || mainVoiceListening
                      ? "Stop Continuous Conversation"
                      : "Start Continuous Tamil Voice Conversation"
                  }
                  className={`rounded-full border transition flex items-center justify-center shrink-0 ${
                    isMobileViewport ? "w-11 h-11 p-2.5" : "p-2"
                  } ${
                    continuousMode || mainVoiceListening || listening
                      ? "bg-rose-500/85 border-rose-300 text-white shadow-[0_0_15px_rgba(244,63,94,0.6)]"
                      : "bg-white/10 border-white/10 hover:bg-white/20 text-slate-200"
                  }`}
                >
                  {continuousMode || mainVoiceListening || listening ? (
                    <Square size={isMobileViewport ? 16 : 14} fill="currentColor" />
                  ) : (
                    <Mic size={isMobileViewport ? 19 : 16} />
                  )}
                </button>

                {/* Send Prompt Button */}
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={!input.trim() || isProcessing}
                  title="Send message"
                  className={`rounded-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold transition flex items-center justify-center shrink-0 ${
                    isMobileViewport ? "w-11 h-11 p-2.5" : "p-2"
                  }`}
                >
                  <Send size={isMobileViewport ? 18 : 15} />
                </button>
                </div>
              </div>
              </div>

              {/* CLEAN 2-PILL BOTTOM BAR: CHAT & TASK */}
              <div className="flex items-center justify-center gap-2 pt-0.5">
                <button
                  onClick={() => setWorkspaceMode("chat")}
                  className={`px-4 py-1 rounded-full text-xs font-bold transition flex items-center gap-1.5 ${
                    workspaceMode === "chat"
                      ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 shadow-sm"
                      : "bg-white/[0.04] border border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  <MessageSquare size={13} />
                  <span>Chat</span>
                </button>
                <button
                  onClick={() => setWorkspaceMode("task")}
                  className={`px-4 py-1 rounded-full text-xs font-bold transition flex items-center gap-1.5 ${
                    workspaceMode === "task"
                      ? "bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 shadow-sm"
                      : "bg-white/[0.04] border border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  <Cpu size={13} />
                  <span>Task</span>
                  {workspaceMode === "task" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  )}
                </button>
              </div>

              <div className="text-center text-[10.5px] text-slate-400/80 pt-0.5 select-none">
                {ui.labels.aiDisclaimer}
              </div>
            </div>
        </main>

        {/* MOBILE BOTTOM NAVIGATION BAR */}
        {isMobileViewport && (
          <nav
            aria-label="Mobile Navigation"
            className="shrink-0 bg-slate-950/85 border-t border-white/10 backdrop-blur-2xl px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1 z-30"
          >
            <button
              type="button"
              onClick={() => {
                setMobileNavTab("chat");
                setWorkspaceMode("chat");
              }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition ${
                mobileNavTab === "chat" ? "text-cyan-300 bg-cyan-500/15" : "text-slate-400 hover:text-white"
              }`}
            >
              <MessageSquare size={18} />
              <span className="mt-0.5">Chat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavTab("voice");
                handleToggleMicrophone();
              }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition ${
                mainVoiceListening || listening
                  ? "text-rose-300 bg-rose-500/20 ring-1 ring-rose-500/60"
                  : mobileNavTab === "voice"
                    ? "text-cyan-300 bg-cyan-500/15"
                    : "text-slate-400 hover:text-white"
              }`}
            >
              <Mic size={18} className={mainVoiceListening || listening ? "animate-pulse text-rose-400" : ""} />
              <span className="mt-0.5">{mainVoiceListening || listening ? "Stop" : "Voice"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavTab("tools");
                setShowToolsSuite(true);
              }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition ${
                mobileNavTab === "tools" ? "text-cyan-300 bg-cyan-500/15" : "text-slate-400 hover:text-white"
              }`}
            >
              <Wrench size={18} />
              <span className="mt-0.5">Tools</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavTab("settings");
                setActiveModal({ type: "menu", tab: "general" });
              }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition ${
                mobileNavTab === "settings" ? "text-cyan-300 bg-cyan-500/15" : "text-slate-400 hover:text-white"
              }`}
            >
              <Settings size={18} />
              <span className="mt-0.5">Settings</span>
            </button>
          </nav>
        )}
      </div>

      {/* Focused Satellite Map, Camera & Current Location Weather View (On-Demand) */}
      <Suspense fallback={null}>
        {showAtlasModule && (
          <AngelLiveAtlasModule
            onClose={() => setShowAtlasModule(false)}
            onInspectSnapshot={(b64, loc) => {
              setShowAtlasModule(false);
              handleSendMessage(`இந்த கேமரா புகைப்படத்தை (${loc}) ஆய்வு செய்து தமிழில் விளக்கவும்.`, b64);
            }}
          />
        )}

        {/* Project Manager-led Team Workflow & Morphism UI/UX Design Studio */}
        {showTeamBoard && (
          <AngelTeamWorkspace
            onClose={() => setShowTeamBoard(false)}
            brain={brain}
          />
        )}

        {/* Clean-Room Replica, 42 Tools Catalog, Checker, VAPT & OpenAlternative Suite */}
        {showToolsSuite && (
          <AngelToolsSuite
            onClose={() => setShowToolsSuite(false)}
            brain={brain}
          />
        )}

        {/* Curated Tools & Resources Hub */}
        {showResourcesHub && (
          <AngelToolsHub
            onClose={() => setShowResourcesHub(false)}
            brain={brain}
          />
        )}

        {/* A-to-Z Zero-Python Cybersecurity, Child Safety & Release Suite */}
        {showAtoZSuite.open && (
          <AngelAtoZSuiteModal
            open={showAtoZSuite.open}
            initialTab={showAtoZSuite.tab}
            onClose={() => setShowAtoZSuite((prev) => ({ ...prev, open: false }))}
            brain={brain}
          />
        )}
      </Suspense>

      {/* Master Control Center Glass Modal Overlay */}
      {closeBackupPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 select-none">
          <div className="w-full max-w-md rounded-2xl bg-slate-950/95 border border-cyan-400/50 backdrop-blur-2xl shadow-2xl p-5 space-y-4 text-white">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-white">End-of-Day GitHub Backup</h3>
                <p className="text-xs text-slate-300 mt-1">
                  You have <b className="text-amber-300">{closeBackupPrompt.count}</b> uncommitted change(s) in this workspace. Would you like to back up to GitHub before closing?
                </p>
              </div>
              <button
                onClick={() => setCloseBackupPrompt(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X size={15} />
              </button>
            </div>

            {closeBackupPrompt.error && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-[11px] text-rose-200">
                {closeBackupPrompt.error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                disabled={closeBackupPrompt.busy}
                onClick={async () => {
                  setCloseBackupPrompt((prev) => (prev ? { ...prev, busy: true, error: undefined } : null));
                  try {
                    await invoke<string>("run_github_backup", { commitMessage: null });
                    forceCloseApp();
                  } catch (err: any) {
                    setCloseBackupPrompt((prev) =>
                      prev ? { ...prev, busy: false, error: String(err?.message || err) } : null
                    );
                  }
                }}
                className="flex-1 py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs disabled:opacity-50"
              >
                {closeBackupPrompt.busy ? "Backing up..." : "Backup to GitHub & Close"}
              </button>
              <button
                disabled={closeBackupPrompt.busy}
                onClick={forceCloseApp}
                className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-bold text-xs"
              >
                Close Without Pushing
              </button>
              <button
                disabled={closeBackupPrompt.busy}
                onClick={() => setCloseBackupPrompt(null)}
                className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <ArcadeTab open={showArcadeTab} onClose={() => setShowArcadeTab(false)} />

      <LibraryModal
        open={showLibraryModal}
        onClose={() => setShowLibraryModal(false)}
        onOpenWorkshop={() => setWorkspaceMode("workshop")}
        onOpenMenuTab={(tab) => setActiveModal({ type: "menu", tab })}
      />

      <GlobalSearchModal
        open={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        sessions={sessions}
        onSelectSession={handleSelectSession}
        onOpenLibrary={() => setShowLibraryModal(true)}
        onOpenMenuTab={(tab) => setActiveModal({ type: "menu", tab })}
        onOpenWorkshop={() => setWorkspaceMode("workshop")}
        onRunPrompt={(p) => handleSendMessage(p)}
      />

      {showAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xl p-4 select-none">
          <div className="w-full max-w-sm rounded-2xl bg-slate-950/95 border border-cyan-400/40 backdrop-blur-2xl shadow-2xl p-5 space-y-4 text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-500 to-indigo-500 text-slate-950 font-black text-xs flex items-center justify-center">
                  {workspaceProfile.fullName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-extrabold">{workspaceProfile.fullName}</div>
                  <div className="text-[10px] font-mono text-slate-400">{workspaceProfile.email}</div>
                </div>
              </div>
              <button
                onClick={() => setShowAccountModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X size={15} />
              </button>
            </div>

            <div className="text-[11px] text-slate-300 space-y-1 bg-white/5 border border-white/10 rounded-xl p-3">
              <div>
                Role: <b className="text-cyan-300 uppercase">{workspaceProfile.role}</b>
              </div>
              <div>
                Workspace Context: <b className="text-emerald-300">{workspaceProfile.activeContext}</b>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {!isSignedInSession ? (
                <button
                  onClick={async () => {
                    const res = await signInWithGmail();
                    if (!res.ok && res.error) setMicErrorMessage(res.error);
                    setShowAccountModal(false);
                  }}
                  className="w-full py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs transition"
                >
                  Sign In with Google (Gmail)
                </button>
              ) : (
                <>
                  <button
                    onClick={async () => {
                      await signOutWorkspace();
                      const res = await signInWithGmail();
                      if (!res.ok && res.error) setMicErrorMessage(res.error);
                      setShowAccountModal(false);
                    }}
                    className="w-full py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 font-bold text-xs transition"
                  >
                    Switch Account
                  </button>
                  <button
                    onClick={async () => {
                      await signOutWorkspace();
                      setShowAccountModal(false);
                    }}
                    className="w-full py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 font-bold text-xs transition"
                  >
                    Sign Out
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <DesktopCallBridgePopup />

      <ToolStoreModal open={showToolStore} onClose={() => setShowToolStore(false)} />

      <PermissionGateModal
        request={pendingPermission?.req || null}
        onDecision={(decision) => {
          if (pendingPermission) {
            pendingPermission.resolve(decision);
            setPendingPermission(null);
          }
        }}
      />

      <Suspense fallback={null}>
        {activeModal?.type === "menu" && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xl animate-in fade-in duration-150">
            <div className="w-full h-full max-w-6xl max-h-[92vh] overflow-hidden flex flex-col box-border z-50 shadow-2xl">
              <MenuControlCenterWindow
                initialTab={activeModal.tab}
                onClose={() => setActiveModal(null)}
              />
            </div>
          </div>
        )}
      </Suspense>

      {/* Super Admin KEY_ENFORCED Hardware-Bound 24-Char Activation Gate */}
      {licenseState && !licenseState.allowed && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xl p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-950/95 border border-cyan-400/40 p-6 shadow-2xl text-white space-y-4">
            <div className="text-sm font-extrabold text-cyan-300">
              Project Angel — 24-Character License Activation Required
            </div>
            <p className="text-xs text-slate-300">
              {licenseState.error || "Enter your single-use 24-character hardware-bound key from Super Admin."}
            </p>
            <SupportContactCard
              softwareName="Project Angel"
              version="2.0.0"
              whatsappLabel="Chat on WhatsApp for License Renewal"
              whatsappMessage="Hello, I need to renew my Project Angel license."
            />
            <div className="text-[11px] font-mono text-slate-400">
              Machine ID: {licenseState.machineId}
            </div>
            <input
              value={licenseKeyInput}
              onChange={(e) => setLicenseKeyInput(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/15 font-mono text-xs text-white"
            />
            {licenseMsg && <div className="text-xs text-amber-300">{licenseMsg}</div>}
            <button
              onClick={async () => {
                const res = await activate24CharKeyWithSuperAdmin("ANGEL_OS", licenseKeyInput);
                setLicenseMsg(res.message);
                if (res.activated) {
                  const next = await heartbeatSuperAdminLicense("ANGEL_OS", "3.1.0");
                  setLicenseState(next);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition"
            >
              Activate Hardware-Bound Key
            </button>
          </div>
        </div>
      )}

      {/* Get App Companion Modal */}
      {showGetAppModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900/90 border border-cyan-400/30 p-6 shadow-2xl text-white space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-extrabold text-cyan-300">
                <Smartphone size={20} />
                <span>Angel AI Companion Ecosystem</span>
              </div>
              <button
                onClick={() => setShowGetAppModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                <div className="font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Windows 11 Sovereign Desktop</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Version 2.0.0 Standalone Executable (~4.8 MB) with native Rust backend and System Tray integration.
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                <div className="font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />
                  <span>Android Companion App</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Real-time command relay syncing via Supabase table <code className="text-cyan-300">angel_device_relay</code>. Dispatches voice commands remotely to this desktop.
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowGetAppModal(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs shadow-lg shadow-cyan-500/30 transition"
            >
              Close
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
