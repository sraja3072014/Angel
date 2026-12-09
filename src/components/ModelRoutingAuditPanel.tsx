import { useEffect, useState } from "react";
import { Activity, RefreshCw, Route, Save, ShieldCheck } from "lucide-react";
import { angelAgentClient, AuditLogEntry } from "../services/angelAgentClient";
import {
  AngelModelRoutingConfig,
  BrainRouteRole,
  EndpointHealthResult,
  getAvailableRoutingModelOptions,
  loadModelRoutingConfig,
  RoutingModelOption,
  saveModelRoutingConfig,
  testRoutedEndpointHealth,
} from "../services/angelModelRouter";
import { CloudBrainService } from "../services/cloudBrain";

const ROLE_LABELS: Array<{ key: BrainRouteRole; title: string }> = [
  { key: "main_angel_online", title: "Main Angel (Chat / Voice / Vision)" },
  { key: "team_offline", title: "Coding Agent" },
  { key: "research_offline", title: "Research Agent" },
  { key: "checker_security_offline", title: "Creative Studio Agent" },
];

export function ModelRoutingAuditPanel({
  showAuditLog = true,
  showRouting = true,
}: {
  brain?: CloudBrainService;
  showAuditLog?: boolean;
  showRouting?: boolean;
}) {
  const [routing, setRouting] = useState<AngelModelRoutingConfig>(() => loadModelRoutingConfig());
  const [modelOptions, setModelOptions] = useState<RoutingModelOption[]>(() =>
    getAvailableRoutingModelOptions()
  );
  const [healthMap, setHealthMap] = useState<Record<string, EndpointHealthResult>>({});
  const [testingRole, setTestingRole] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const refreshAuditLog = async () => {
    setLoadingAudit(true);
    try {
      const logs = await angelAgentClient.getActionAuditLog(20);
      setAuditLogs(logs);
    } catch {
      setAuditLogs([]);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (showAuditLog) {
      refreshAuditLog();
    }
  }, [showAuditLog]);

  useEffect(() => {
    const refreshModels = () => {
      setModelOptions(getAvailableRoutingModelOptions());
    };
    const syncSavedRouting = () => {
      setRouting((prev) => {
        saveModelRoutingConfig(prev);
        return prev;
      });
    };
    window.addEventListener("angel-models-updated", refreshModels);
    window.addEventListener("angel-brain-saved", syncSavedRouting);
    return () => {
      window.removeEventListener("angel-models-updated", refreshModels);
      window.removeEventListener("angel-brain-saved", syncSavedRouting);
    };
  }, []);

  const updateRouteModel = (role: BrainRouteRole, modelName: string) => {
    const matched = modelOptions.find((opt) => opt.value === modelName);
    setRouting((prev) => {
      const next: AngelModelRoutingConfig = {
        ...prev,
        [role]: {
          ...prev[role],
          mode: "online",
          modelName,
          ...(matched
            ? {
                providerType: matched.providerType,
                baseUrl: matched.baseUrl,
              }
            : {}),
        },
      };
      saveModelRoutingConfig(next);
      return next;
    });
  };

  const handleSaveRouting = () => {
    saveModelRoutingConfig(routing);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleTestHealth = async (role: BrainRouteRole) => {
    setTestingRole(role);
    try {
      const res = await testRoutedEndpointHealth(routing[role]);
      setHealthMap((prev) => ({ ...prev, [role]: res }));
    } finally {
      setTestingRole(null);
    }
  };

  return (
    <div className="space-y-4">
      {showRouting && (
        <div className="rounded-2xl bg-slate-900/75 border border-cyan-400/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold text-cyan-300">
                <Route size={15} />
                <span>Team &amp; Brain Auto-Routing (Uses Existing AI Brain Keys)</span>
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                Choose Mode (Online vs Offline) and Model (Auto failover or specific model) — no duplicate API key needed.
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveRouting}
              className="px-3 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold flex items-center gap-1"
            >
              <Save size={12} />
              <span>{savedNotice ? "Saved!" : "Save Routing"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
            {ROLE_LABELS.map((item) => {
              const cfg = routing[item.key];
              const health = healthMap[item.key];
              const currentVal = cfg.modelName || "Auto";
              const hasCurrentInOptions = modelOptions.some((o) => o.value === currentVal);
              return (
                <div
                  key={item.key}
                  className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{item.title}</span>
                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono bg-cyan-500/20 text-cyan-200">
                      Cloud BYOK
                    </span>
                  </div>

                  <div>
                    <select
                      value={currentVal}
                      onChange={(e) => updateRouteModel(item.key, e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-slate-200 text-[11px]"
                    >
                      {!hasCurrentInOptions && currentVal !== "Auto" && (
                        <option value={currentVal}>{currentVal}</option>
                      )}
                      {modelOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400">
                      100% Cloud BYOK with automatic Gemini 3.0+ failover
                    </span>
                    <button
                      type="button"
                      onClick={() => handleTestHealth(item.key)}
                      disabled={testingRole === item.key}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold flex items-center gap-1 shrink-0"
                    >
                      <Activity size={11} />
                      <span>{testingRole === item.key ? "..." : "Test"}</span>
                    </button>
                  </div>

                  {health && (
                    <div
                      className={`text-[10.5px] font-mono ${
                        health.ok ? "text-emerald-300" : "text-amber-300"
                      }`}
                    >
                      {health.message}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showAuditLog && (
        <div className="rounded-2xl bg-slate-900/75 border border-emerald-400/25 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-300">
              <ShieldCheck size={15} />
              <span>Persistent Action Idempotency &amp; Audit Log (Documents/Project_Angel_Brain)</span>
            </div>
            <button
              type="button"
              onClick={refreshAuditLog}
              disabled={loadingAudit}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-[11px] font-bold flex items-center gap-1"
            >
              <RefreshCw size={11} className={loadingAudit ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
          </div>

          {auditLogs.length === 0 ? (
            <div className="text-[11px] text-slate-400">
              No recorded actions yet. Every file write, shell command, research write, and package build is logged with an idempotency key.
            </div>
          ) : (
            <div className="max-h-44 overflow-y-auto space-y-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {auditLogs.map((entry) => (
                <div
                  key={entry.idempotency_key}
                  className="p-2 rounded-xl bg-black/45 border border-white/10 text-[10.5px] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="font-mono text-cyan-200">
                      [{entry.action_type}] {entry.target}
                    </div>
                    <div className="text-slate-400">
                      Key: <span className="font-mono">{entry.idempotency_key}</span> · {entry.decision} · {entry.result_summary}
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-[9.5px] ${
                        entry.status === "completed"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : entry.status === "denied" || entry.status === "failed"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {entry.status}
                    </span>
                    <div className="text-[9.5px] text-slate-500 mt-0.5">{entry.timestamp}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
