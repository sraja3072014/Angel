import { useEffect, useState } from "react";
import {
  Brain,
  Check,
  Cloud,
  Cpu,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  AIProviderConfig,
  extractKeysList,
  loadAIProviders,
  loadAngelConfig,
  saveAIProviders,
  testProviderConnection,
} from "../services/cloudBrain";
import {
  AngelCustomProviderCard,
  CustomProviderScope,
  CustomProviderTier,
  activateCustomProviderCard,
  loadCustomProviderCards,
  loadModelRoutingConfig,
  saveCustomProviderCards,
  saveModelRoutingConfig,
  syncMainAngelSelectionToRouting,
  testRoutedEndpointHealth,
} from "../services/angelModelRouter";

type ProviderSectionTab = "online" | "local" | "custom";

function maskApiKey(raw: string): string {
  const keys = extractKeysList(raw);
  if (keys.length === 0) return "Not Configured";
  const first = keys[0];
  if (first.length <= 8) return "••••••••";
  return `${first.slice(0, 4)}••••${first.slice(-4)}${keys.length > 1 ? ` (+${keys.length - 1})` : ""}`;
}

export function AngelProviderCardsPanel() {
  const [section, setSection] = useState<ProviderSectionTab>("online");
  const [providers, setProviders] = useState<AIProviderConfig[]>(() => loadAIProviders());
  const [customCards, setCustomCards] = useState<AngelCustomProviderCard[]>(() =>
    loadCustomProviderCards()
  );
  const [activeProviderId, setActiveProviderId] = useState<string>(
    () => localStorage.getItem("angel_active_provider") || "auto"
  );
  const [healthMap, setHealthMap] = useState<
    Record<string, { ok: boolean; latencyMs?: number; message: string; testing?: boolean }>
  >({});

  // + Add Custom Provider Drawer state
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTier, setNewTier] = useState<CustomProviderTier>("Local Gateway");
  const [newBaseUrl, setNewBaseUrl] = useState("http://localhost:20128/v1");
  const [newModelId, setNewModelId] = useState("Auto");
  const [newApiKey, setNewApiKey] = useState("");
  const [newScope, setNewScope] = useState<CustomProviderScope>("team_offline");

  useEffect(() => {
    const sync = () => {
      setProviders(loadAIProviders());
      setCustomCards(loadCustomProviderCards());
      setActiveProviderId(localStorage.getItem("angel_active_provider") || "auto");
    };
    window.addEventListener("angel-models-updated", sync);
    window.addEventListener("angel-model-changed", sync);
    window.addEventListener("angel-custom-providers-updated", sync);
    return () => {
      window.removeEventListener("angel-models-updated", sync);
      window.removeEventListener("angel-model-changed", sync);
      window.removeEventListener("angel-custom-providers-updated", sync);
    };
  }, []);

  const cfg = loadAngelConfig();
  const onlineProviders = providers.filter((p) => p.category === "cloud");
  const localProviders = providers.filter((p) => p.category === "local");

  const getOnlineHealthPill = (p: AIProviderConfig) => {
    const hasKey =
      extractKeysList(p.apiKey).length > 0 ||
      ((p.id === "gemini" || p.id === "antigravity") && Boolean(cfg.geminiKey?.trim()));
    if (!hasKey) {
      return { label: "Not Configured", cls: "bg-slate-800/80 text-slate-400 border-white/10", dot: "bg-slate-500" };
    }
    if (healthMap[p.id]?.ok) {
      return { label: "Connected", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40", dot: "bg-emerald-400" };
    }
    if (activeProviderId === p.id || activeProviderId === "auto") {
      return { label: "Connected", cls: "bg-cyan-500/20 text-cyan-200 border-cyan-400/40", dot: "bg-cyan-400" };
    }
    return { label: "Standby", cls: "bg-amber-500/15 text-amber-200 border-amber-400/30", dot: "bg-amber-400" };
  };

  const handleTestBuiltIn = async (p: AIProviderConfig) => {
    setHealthMap((prev) => ({
      ...prev,
      [p.id]: { ok: false, message: "Testing...", testing: true },
    }));
    const start = performance.now();
    try {
      if (p.category === "local") {
        const res = await testRoutedEndpointHealth({
          mode: "offline",
          providerType: p.id === "ollama" ? "ollama" : "openai_compatible",
          baseUrl: p.endpoint,
          apiKey: p.apiKey,
          modelName: p.defaultModel || "Auto",
        });
        setHealthMap((prev) => ({
          ...prev,
          [p.id]: { ok: res.ok, latencyMs: res.latencyMs, message: res.message, testing: false },
        }));
      } else {
        const res = await testProviderConnection(p);
        const latencyMs = Math.round(performance.now() - start);
        setHealthMap((prev) => ({
          ...prev,
          [p.id]: { ok: res.ok, latencyMs, message: res.message, testing: false },
        }));
      }
    } catch (err: any) {
      setHealthMap((prev) => ({
        ...prev,
        [p.id]: { ok: false, message: err?.message || "Connection failed", testing: false },
      }));
    }
  };

  const handleSetActiveProvider = (p: AIProviderConfig) => {
    if (p.category === "local") {
      const routing = loadModelRoutingConfig();
      routing.team_offline = {
        mode: "offline",
        providerType: p.id === "ollama" ? "ollama" : "openai_compatible",
        baseUrl: p.endpoint,
        apiKey: p.apiKey || "",
        modelName: p.defaultModel || "Auto",
      };
      saveModelRoutingConfig(routing);
    } else {
      localStorage.setItem("angel_active_provider", p.id);
      localStorage.setItem("angel_primary_model", p.defaultModel || "Auto");
      syncMainAngelSelectionToRouting(p.id, p.defaultModel || "Auto");
      setActiveProviderId(p.id);
    }

    const updated = providers.map((item) =>
      item.id === p.id ? { ...item, enabled: true } : item
    );
    saveAIProviders(updated);
    setProviders(updated);
    window.dispatchEvent(
      new CustomEvent("angel-model-changed", {
        detail: { provider: p.id, model: p.defaultModel || "Auto" },
      })
    );
  };

  const handleTestCustomCard = async (card: AngelCustomProviderCard) => {
    setHealthMap((prev) => ({
      ...prev,
      [card.id]: { ok: false, message: "Testing...", testing: true },
    }));
    const res = await testRoutedEndpointHealth({
      mode: "offline",
      providerType: "openai_compatible",
      baseUrl: card.baseUrl,
      apiKey: card.apiKey,
      modelName: card.modelId || "Auto",
    });
    setHealthMap((prev) => ({
      ...prev,
      [card.id]: { ok: res.ok, latencyMs: res.latencyMs, message: res.message, testing: false },
    }));
  };

  const handleAddCustomCard = () => {
    if (!newName.trim() || !newBaseUrl.trim()) return;
    const card: AngelCustomProviderCard = {
      id: `custom_${Date.now()}`,
      name: newName.trim(),
      tier: newTier,
      baseUrl: newBaseUrl.trim(),
      modelId: newModelId.trim() || "Auto",
      apiKey: newApiKey.trim(),
      targetScope: newScope,
      active: false,
    };
    const next = [card, ...customCards];
    saveCustomProviderCards(next);
    setCustomCards(next);
    setNewName("");
    setNewApiKey("");
    setShowAddDrawer(false);
  };

  const handleDeleteCustomCard = (id: string) => {
    const next = customCards.filter((c) => c.id !== id);
    saveCustomProviderCards(next);
    setCustomCards(next);
  };

  const renderProviderIcon = (id: string) => {
    if (id === "gemini" || id === "antigravity") return <Brain size={15} className="text-cyan-300" />;
    if (id === "groq") return <Zap size={15} className="text-orange-300" />;
    if (id === "openai" || id === "anthropic") return <Sparkles size={15} className="text-indigo-300" />;
    if (id === "ollama") return <HardDrive size={15} className="text-emerald-300" />;
    if (id === "freellmapi") return <Server size={15} className="text-teal-300" />;
    return <Globe size={15} className="text-sky-300" />;
  };

  const scopeLabel = (s: CustomProviderScope) => {
    if (s === "team_offline") return "Team Offline";
    if (s === "research_offline") return "Research";
    if (s === "checker_security_offline") return "Checker / Security";
    return "Manual Escalation";
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 backdrop-blur-2xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <h4 className="text-xs font-extrabold text-white flex items-center gap-2">
            <Cloud size={15} className="text-cyan-400" />
            <span>AI Providers &amp; Model Routing Cards</span>
          </h4>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Main Angel AI = Online Brain • Teams / Research / Checker = Offline Brain First (max 3 bounded combo cycles)
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: "online", label: "Online Brain" },
              { id: "local", label: "Local / Offline" },
              { id: "custom", label: "Custom & Free-Tier" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                section === t.id
                  ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                  : "bg-black/30 border-white/10 text-slate-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: ONLINE BRAIN PROVIDERS */}
      {section === "online" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {onlineProviders.map((p) => {
            const pill = getOnlineHealthPill(p);
            const health = healthMap[p.id];
            const isActive = activeProviderId === p.id;
            return (
              <div
                key={p.id}
                className={`p-3.5 rounded-2xl border transition space-y-2.5 ${
                  isActive
                    ? "bg-cyan-950/30 border-cyan-400/60"
                    : "bg-black/30 border-white/10 hover:border-white/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                      {renderProviderIcon(p.id)}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                        <span>{p.name}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                          Online Brain
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        Model: {p.defaultModel || "Auto"} • Main Angel AI Only
                      </div>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border flex items-center gap-1 ${pill.cls}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
                    {pill.label}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 bg-black/40 rounded-lg px-2.5 py-1.5 border border-white/5">
                  <span>API Key: {maskApiKey(p.apiKey || ((p.id === "gemini" || p.id === "antigravity") ? cfg.geminiKey : ""))}</span>
                  {health && <span className={health.ok ? "text-emerald-300" : "text-rose-300"}>{health.message}</span>}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleTestBuiltIn(p)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 flex items-center gap-1"
                  >
                    <RefreshCw size={11} className={health?.testing ? "animate-spin" : ""} />
                    <span>Test</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetActiveProvider(p)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                      isActive
                        ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                        : "bg-white/5 hover:bg-cyan-500/15 border-white/10 text-slate-300"
                    }`}
                  >
                    {isActive && <Check size={11} />}
                    <span>{isActive ? "Active" : "Set Active"}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SECTION 2: LOCAL / OFFLINE BRAIN PROVIDERS */}
      {section === "local" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {localProviders.map((p) => {
            const health = healthMap[p.id];
            return (
              <div
                key={p.id}
                className="p-3.5 rounded-2xl bg-black/30 border border-emerald-400/25 hover:border-emerald-400/45 transition space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-400/20 flex items-center justify-center shrink-0">
                      {renderProviderIcon(p.id)}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                        <span>{p.name}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                          Offline Brain
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/5 text-slate-300 border border-white/10">
                          Local
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {p.endpoint} • {p.defaultModel || "Auto"}
                      </div>
                    </div>
                  </div>
                  <span className={`w-2 h-2 rounded-full mt-1.5 ${health?.ok ? "bg-emerald-400" : "bg-amber-400"}`} />
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 bg-black/40 rounded-lg px-2.5 py-1.5 border border-white/5">
                  <span>Scope: Teams / Research / Checker • ~2-4GB RAM</span>
                  {health && (
                    <span className={health.ok ? "text-emerald-300" : "text-rose-300"}>
                      {health.latencyMs !== undefined ? `${health.latencyMs}ms • ` : ""}
                      {health.message}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleTestBuiltIn(p)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/30 text-[11px] text-emerald-200 flex items-center gap-1"
                  >
                    <RefreshCw size={11} className={health?.testing ? "animate-spin" : ""} />
                    <span>Test Connection</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetActiveProvider(p)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200"
                  >
                    Set Active (Team)
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SECTION 3: CUSTOM & FREE-TIER ENDPOINTS */}
      {section === "custom" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              Connect OpenAI-compatible gateways (e.g. <code className="text-cyan-300">http://localhost:20128/v1</code>) or free-tier endpoints.
            </span>
            <button
              type="button"
              onClick={() => setShowAddDrawer(!showAddDrawer)}
              className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>Add Custom Provider</span>
            </button>
          </div>

          {showAddDrawer && (
            <div className="p-3.5 rounded-2xl bg-black/50 border border-cyan-400/30 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <input
                type="text"
                placeholder="Provider Name (e.g. Local Proxy)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
              />
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as CustomProviderTier)}
                className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="Local Gateway">Local Gateway</option>
                <option value="Free-Tier">Free-Tier</option>
                <option value="Custom">Custom</option>
              </select>
              <input
                type="text"
                placeholder="Base URL (e.g. http://localhost:20128/v1)"
                value={newBaseUrl}
                onChange={(e) => setNewBaseUrl(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
              />
              <input
                type="text"
                placeholder="Model ID (e.g. Auto or qwen2.5:7b)"
                value={newModelId}
                onChange={(e) => setNewModelId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
              />
              <input
                type="password"
                placeholder="Optional API Key (masked)"
                value={newApiKey}
                onChange={(e) => setNewApiKey(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
              />
              <select
                value={newScope}
                onChange={(e) => setNewScope(e.target.value as CustomProviderScope)}
                className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="team_offline">Target: Team Offline</option>
                <option value="research_offline">Target: Research</option>
                <option value="checker_security_offline">Target: Checker / Security</option>
                <option value="manual_escalation">Target: Manual Escalation</option>
              </select>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddDrawer(false)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 text-slate-300 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddCustomCard}
                  className="px-4 py-1.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                >
                  Save Provider Card
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {customCards.map((card) => {
              const health = healthMap[card.id];
              return (
                <div
                  key={card.id}
                  className={`p-3.5 rounded-2xl border transition space-y-2 ${
                    card.active
                      ? "bg-emerald-950/25 border-emerald-400/50"
                      : "bg-black/30 border-white/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu size={15} className="text-sky-300 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                          <span>{card.name}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/30">
                            {card.tier}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/5 text-slate-300">
                            {scopeLabel(card.targetScope)}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate max-w-[230px]">
                          {card.baseUrl} • {card.modelId}
                        </div>
                      </div>
                    </div>
                    <span className={`w-2 h-2 rounded-full mt-1 ${health?.ok ? "bg-emerald-400" : "bg-slate-500"}`} />
                  </div>

                  {health && (
                    <div className={`text-[10px] font-mono ${health.ok ? "text-emerald-300" : "text-rose-300"}`}>
                      {health.message}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleTestCustomCard(card)}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <RefreshCw size={11} className={health?.testing ? "animate-spin" : ""} />
                      <span>Test</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomCards(activateCustomProviderCard(card.id))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                        card.active
                          ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                          : "bg-white/5 hover:bg-emerald-500/15 border-white/10 text-slate-300"
                      }`}
                    >
                      {card.active && <Check size={11} />}
                      <span>{card.active ? "Active" : "Set Active"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomCard(card.id)}
                      title="Remove provider card"
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/20 text-rose-300"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 text-[10px] text-slate-400 pt-1 border-t border-white/5">
        <ShieldCheck size={12} className="text-emerald-400 shrink-0" />
        <span>
          Guardrails active: <code>raw_read_only: true</code> • <code>telemetry: false</code> •{" "}
          <code>allow_actions: false</code> (Approval Gate + Idempotency Audit Log)
        </span>
      </div>
    </div>
  );
}
