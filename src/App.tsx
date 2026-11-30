import { memo, useCallback, useEffect, useRef, useState } from "react";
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
import { MenuControlCenterWindow } from "./components/MenuControlCenterWindow";
import { CyberShieldSecuritySuite } from "./components/CyberShieldSecuritySuite";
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
import { AngelLiveAtlasModule } from "./components/AngelLiveAtlasModule";
import { AngelTeamWorkspace } from "./components/AngelTeamWorkspace";
import { AngelToolsSuite } from "./components/AngelToolsSuite";
import { AngelToolsHub } from "./components/AngelToolsHub";
import { AngelAtoZSuiteModal } from "./components/AngelAtoZSuiteModal";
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

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  actionExecuted?: string;
  actionPayload?: ActionPayload;
  agentStep?: string;
  agentLogs?: AgentStepLog[];
}

interface ThreatAlertPayload {
  file_name: string;
  file_path: string;
  sha256: string;
  risk_level: string;
  threat_type: string;
  timestamp: string;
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
  const [activeModal, setActiveModal] = useState<{ type: "menu" | "security"; tab: string } | null>(null);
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
    tab: "cyber" | "safety" | "release";
  }>({ open: false, tab: "cyber" });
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

  // Live Threat Notification
  const [activeThreat, setActiveThreat] = useState<ThreatAlertPayload | null>(null);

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

  // Rust Real-Time Threat Alerts
  useEffect(() => {
    const unlisten = listen<ThreatAlertPayload>("aegis_threat_detected", (event) => {
      if (event.payload) {
        setActiveThreat(event.payload);
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  // Main Prompt Box Live Tamil Voice Discussion ("Stop Discussion" -> Text Flow)
  const {
    hudState: mainVoiceState,
    isListening: mainVoiceListening,
    liveTranscript: mainVoiceTranscript,
    waveformLevel: mainWaveformLevel,
    toggleTamilListening: toggleMainVoiceDiscussion,
    stopDiscussionAndFinalize,
    interruptAndBargeIn,
  } = useAngelVoice({
    onTranscriptFinalized: (finalText) => {
      if (finalText) {
        setInput((prev) => (prev ? `${prev} ${finalText}`.trim() : finalText));
      }
    },
  });

  // Click-to-Toggle Microphone directly inside Main Prompt Box
  const handleToggleMicrophone = async () => {
    setMicErrorMessage(null);
    interruptAndBargeIn();
    if (speaking) {
      voiceRef.current?.stopSpeaking();
      setSpeaking(false);
    }

    if (mainVoiceListening) {
      const finalized = stopDiscussionAndFinalize();
      if (finalized) {
        setInput((prev) => (prev ? `${prev} ${finalized}`.trim() : finalized));
      }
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

    // On-Demand A-to-Z Suite trigger (VPN / Ad-Block / Child Safety / Release Checklist)
    if (/\b(a-?to-?z\s*suite|multi-?country\s*vpn|ad-?block|child\s*safety|release\s*checklist|grace\s*church\s*os\s*checklist)\b/i.test(prompt)) {
      const targetTab =
        /child\s*safety/i.test(prompt)
          ? "safety"
          : /release\s*checklist|grace\s*church/i.test(prompt)
          ? "release"
          : "cyber";
      setShowAtoZSuite({ open: true, tab: targetTab });
    }

    // Phase 3 Conversational Intent Router: spawn dedicated Acrylic Studio sub-window if matched
    const studioIntent = detectStudioIntent(prompt);
    if (studioIntent.matched && studioIntent.studioType) {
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
      const actionResult = await executeActionIntent(prompt);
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
        voiceRef.current?.speak(actionResult.replyText, () => setSpeaking(true), () => setSpeaking(false));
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
              setActiveModal({ type: "security", tab: "cybershield" });
              performed.push("opened cybershield");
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

      let firstSentenceSpoken = false;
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
        onFirstSentence: (firstSentence) => {
          if (!voiceMuted && !firstSentenceSpoken && firstSentence.trim()) {
            firstSentenceSpoken = true;
            voiceRef.current?.speak(
              firstSentence,
              () => setSpeaking(true),
              () => setSpeaking(false),
              { turnId: assistantMsgId, isFirstSentence: true }
            );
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

      // Speak completed reply only if onFirstSentence did not already speak this turn
      if (!voiceMuted && !firstSentenceSpoken) {
        voiceRef.current?.speak(
          fullReply,
          () => setSpeaking(true),
          () => setSpeaking(false),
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

  // Screen Vision AI (Rust capture with browser canvas fallback)
  const handleScreenVision = async () => {
    try {
      let b64 = "";
      try {
        b64 = await invoke<string>("capture_screen_base64");
      } catch {
        // Browser fallback via getDisplayMedia frame capture
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const video = document.createElement("video");
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(1280, video.videoWidth || 1280);
        canvas.height = Math.round(canvas.width * ((video.videoHeight || 720) / (video.videoWidth || 1280)));
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        stream.getTracks().forEach((t) => t.stop());
        b64 = canvas.toDataURL("image/jpeg", 0.85);
      }
      const cleanB64 = b64.replace(/^data:image\/[a-zA-Z+]+;base64,/, "").trim();
      if (!cleanB64) throw new Error("Empty screen capture");
      const prompt = "Look at my screen right now. Explain what is visible and summarize any open dialogs or errors.";
      await handleSendMessage(prompt, cleanB64);
    } catch (err: any) {
      setMicErrorMessage(`Screen Vision error: ${err?.message || err}`);
    }
  };

  // Quarantine threat file
  const handleQuarantineThreat = async (filePath: string) => {
    try {
      await invoke("quarantine_file", { filePath });
      setActiveThreat(null);
      voiceRef.current?.speak(
        "Threat isolated in Quarantine Vault.",
        () => setSpeaking(true),
        () => setSpeaking(false)
      );
    } catch (err: any) {
      console.warn("Quarantine error:", err);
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
      className={`h-screen w-screen flex select-none overflow-hidden font-sans relative transition-colors duration-300 ${
        dashboardTheme === "light"
          ? "bg-slate-100 text-slate-900"
          : "bg-[#030508] text-white"
      }`}
    >
      {/* 1. AMBIENT 3D SATELLITE EARTH BACKGROUND LAYER (Paused in Local Eco Mode) */}
      {!ecoMode && (
        <div
          className="fixed inset-0 z-0 pointer-events-none overflow-hidden transition-opacity duration-300"
          style={{ opacity: earthOpacity }}
        >
          <HoloEarthStage speaking={speaking} listening={listening} />
        </div>
      )}

      {/* 2. LEFT COLLAPSIBLE SIDEBAR */}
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
            {/* Get App Companion Button */}
            <button
              onClick={() => setShowGetAppModal(true)}
              className="px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
            >
              <Smartphone size={14} className="text-cyan-400" />
              <span className="hidden sm:inline">Get app</span>
            </button>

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

            {/* Window controls */}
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
          </div>
        </header>

        {/* Real-time Threat Alert Toast Banner */}
        {activeThreat && (
          <div className="mx-4 my-2 p-3 rounded-2xl bg-rose-950/80 border border-rose-500/80 backdrop-blur-xl shadow-lg flex items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <AlertTriangle size={18} className="text-rose-400 shrink-0 animate-bounce" />
              <div className="overflow-hidden">
                <div className="text-xs font-bold text-white truncate">
                  Threat Blocked: {activeThreat.file_name} ({activeThreat.threat_type})
                </div>
                <div className="text-[10px] text-slate-300 font-mono truncate">{activeThreat.file_path}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => handleQuarantineThreat(activeThreat.file_path)}
                className="px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Quarantine
              </button>
              <button
                onClick={() => setActiveThreat(null)}
                className="p-1 rounded-lg text-slate-300 hover:text-white"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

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
        <main className={`flex-1 overflow-hidden flex flex-col ${workspaceMode === "workshop" ? "p-3 sm:p-5" : "overflow-y-auto px-4 py-6 justify-between"}`}>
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
                <div className="flex-1 flex flex-col items-center justify-end pb-5 sm:pb-7 text-center max-w-2xl mx-auto">
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-md">
                    Where should we start?
                  </h1>
                </div>
              ) : (
                /* CASE B: Conversation Stream */
                <div className="flex-1 max-w-3xl w-full mx-auto space-y-4 pb-6 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
              )}
            </>
          )}

          {/* 4. RAISED TRANSLUCENT ACRYLIC PROMPT COMPOSER */}
          <div className="w-full max-w-3xl mx-auto mt-auto pt-2 mb-10 pb-8 space-y-2.5">
            {/* CLEAN MINIMAL PROMPT BOX */}
            <div className="rounded-3xl bg-white/[0.04] border border-white/15 backdrop-blur-2xl shadow-[0_8px_40px_rgba(0,0,0,0.65)] px-4 py-3 flex flex-col gap-2 relative">
              {/* Top / Main Area: Clean auto-expanding text input (live Tamil voice streams directly here) */}
              <textarea
                rows={1}
                placeholder={
                  mainVoiceListening
                    ? "தமிழில் பேசுங்கள்... (Listening ta-IN)"
                    : mainVoiceState === "Converting to Text"
                    ? "Converting to Text..."
                    : "Ask Angel AI"
                }
                value={mainVoiceListening ? mainVoiceTranscript || input : input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(144, e.target.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                className="w-full resize-none bg-transparent border-0 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none max-h-36 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden leading-relaxed"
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

                      <button
                        onClick={() => {
                          setShowAtoZSuite({ open: true, tab: "cyber" });
                          setShowPlusMenu(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2.5 text-slate-200"
                      >
                        <Wrench size={14} className="text-emerald-400" />
                        <span>A-to-Z Security &amp; Release</span>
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
                          { title: "Offline / Local", items: verifiedModels.filter((m) => m.category === "offline") },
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
                  title={mainVoiceListening ? "Stop Discussion & Convert to Text" : "Start Tamil Voice Discussion"}
                  className={`p-2 rounded-full border transition flex items-center justify-center shrink-0 ${
                    mainVoiceListening || listening
                      ? "bg-rose-500/85 border-rose-300 text-white shadow-[0_0_15px_rgba(244,63,94,0.6)]"
                      : "bg-white/10 border-white/10 hover:bg-white/20 text-slate-200"
                  }`}
                >
                  {mainVoiceListening || listening ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}
                </button>

                {/* Send Prompt Button */}
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={!input.trim() || isProcessing}
                  title="Send message"
                  className="p-2 rounded-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold transition flex items-center justify-center shrink-0"
                >
                  <Send size={15} />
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
      </div>

      {/* Focused Satellite Map, Camera & Current Location Weather View (On-Demand) */}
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
      <AngelAtoZSuiteModal
        open={showAtoZSuite.open}
        initialTab={showAtoZSuite.tab}
        onClose={() => setShowAtoZSuite((prev) => ({ ...prev, open: false }))}
        brain={brain}
      />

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

      {activeModal?.type === "menu" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xl animate-in fade-in duration-150">
          <div className="w-full h-full max-w-6xl max-h-[92vh] overflow-hidden flex flex-col box-border z-50 shadow-2xl">
            <MenuControlCenterWindow
              initialTab={activeModal.tab}
              onClose={() => setActiveModal(null)}
              onOpenSecurity={(tab) => setActiveModal({ type: "security", tab })}
            />
          </div>
        </div>
      )}

      {/* Angel CyberShield Command Center Glass Modal Overlay */}
      {activeModal?.type === "security" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/70 backdrop-blur-xl animate-in fade-in duration-150">
          <div className="w-full h-full max-w-5xl max-h-[92vh] rounded-3xl overflow-hidden shadow-2xl border border-cyan-400/40 relative">
            <CyberShieldSecuritySuite
              initialTab={activeModal.tab}
              onClose={() => setActiveModal(null)}
            />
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
