import {
  CloudBrainService,
  isGemini3OrNewerModel,
  isGeminiModelName,
  loadAIProviders,
} from "./cloudBrain";

export type BrainRouteRole =
  | "main_angel_online"
  | "team_offline"
  | "research_offline"
  | "checker_security_offline";

export type BrainRouteMode = "online" | "offline";
export type EndpointProviderType = "gemini" | "ollama" | "openai_compatible";

export interface RouteEndpointConfig {
  mode: BrainRouteMode;
  providerType: EndpointProviderType;
  baseUrl: string;
  apiKey: string;
  modelName: string; // "Auto" or specific live/local model
}

export interface AngelModelRoutingConfig {
  main_angel_online: RouteEndpointConfig;
  team_offline: RouteEndpointConfig;
  research_offline: RouteEndpointConfig;
  checker_security_offline: RouteEndpointConfig;
}

export interface RoutedBrainResult {
  ok: boolean;
  text: string;
  usedBrain: "online" | "offline" | "online_escalated";
  needsEscalationApproval: boolean;
  errorTa?: string;
}

export interface EndpointHealthResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

const MODEL_ROUTING_STORAGE_KEY = "angel_model_routing_v1";
const CUSTOM_PROVIDER_CARDS_KEY = "angel_custom_provider_cards_v1";
const MAX_OFFLINE_COMBO_CYCLES = 3;

export type CustomProviderTier = "Custom" | "Free-Tier" | "Local Gateway";
export type CustomProviderScope =
  | "team_offline"
  | "research_offline"
  | "checker_security_offline"
  | "manual_escalation";

export interface AngelCustomProviderCard {
  id: string;
  name: string;
  tier: CustomProviderTier;
  baseUrl: string;
  modelId: string;
  apiKey: string;
  targetScope: CustomProviderScope;
  active: boolean;
}

export function loadCustomProviderCards(): AngelCustomProviderCard[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PROVIDER_CARDS_KEY);
    if (!raw) {
      return [
        {
          id: "local-gateway-20128",
          name: "Local OpenAI Gateway",
          tier: "Local Gateway",
          baseUrl: "http://localhost:20128/v1",
          modelId: "Auto",
          apiKey: "",
          targetScope: "team_offline",
          active: false,
        },
      ];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomProviderCards(cards: AngelCustomProviderCard[]): void {
  localStorage.setItem(CUSTOM_PROVIDER_CARDS_KEY, JSON.stringify(cards));
  window.dispatchEvent(new CustomEvent("angel-custom-providers-updated", { detail: cards }));
}

export function activateCustomProviderCard(cardId: string): AngelCustomProviderCard[] {
  const cards = loadCustomProviderCards();
  const target = cards.find((c) => c.id === cardId);
  if (!target) return cards;

  const updated = cards.map((c) =>
    c.targetScope === target.targetScope
      ? { ...c, active: c.id === cardId }
      : c
  );
  saveCustomProviderCards(updated);

  if (target.targetScope !== "manual_escalation") {
    const routing = loadModelRoutingConfig();
    routing[target.targetScope] = {
      mode: "offline",
      providerType: "openai_compatible",
      baseUrl: target.baseUrl.trim(),
      apiKey: target.apiKey.trim(),
      modelName: target.modelId.trim() || "Auto",
    };
    saveModelRoutingConfig(routing);
  }
  return updated;
}

export interface RoutingModelOption {
  value: string;
  label: string;
  providerId: string;
  providerName: string;
  providerType: EndpointProviderType;
  baseUrl: string;
}

const PROVIDER_EXTRA_MODELS: Record<string, string[]> = {
  antigravity: ["gemini-3.5-pro", "gemini-3.1-pro-preview", "claude-sonnet-4-6"],
  gemini: ["gemini-3.1-flash-lite", "gemini-3-flash-preview", "gemini-3.5-pro", "gemini-3-pro"],
};

export function getAvailableRoutingModelOptions(): RoutingModelOption[] {
  const providers = loadAIProviders();
  const seen = new Set<string>(["Auto"]);
  const options: RoutingModelOption[] = [
    {
      value: "Auto",
      label: "Auto (Gemini 3.0+ Failover)",
      providerId: "auto",
      providerName: "Auto",
      providerType: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com",
    },
  ];

  for (const p of providers) {
    if (p.category !== "cloud") continue;
    const isGeminiLike = p.id === "gemini" || p.id === "antigravity";
    const providerType: EndpointProviderType = isGeminiLike ? "gemini" : "openai_compatible";
    const baseUrl =
      p.endpoint && p.endpoint.startsWith("http")
        ? p.endpoint
        : "https://generativelanguage.googleapis.com";

    const candidateModels = [
      ...(PROVIDER_EXTRA_MODELS[p.id] || []),
      ...(p.availableModels || []),
      ...(p.defaultModel && p.defaultModel !== "Auto" && p.defaultModel !== "auto-smart" ? [p.defaultModel] : []),
    ];

    for (const m of candidateModels) {
      if (!m || m === "Auto" || m === "auto-smart" || m === "auto-fast") continue;
      if (isGeminiModelName(m) && !isGemini3OrNewerModel(m)) continue;
      if (seen.has(m)) continue;
      seen.add(m);
      options.push({
        value: m,
        label: `${p.name} • ${m}`,
        providerId: p.id,
        providerName: p.name,
        providerType,
        baseUrl,
      });
    }
  }

  try {
    const rawCustom = localStorage.getItem("angel_custom_providers");
    if (rawCustom) {
      const customList = JSON.parse(rawCustom) as Array<{
        id?: string;
        name?: string;
        baseUrl?: string;
        modelName?: string;
      }>;
      if (Array.isArray(customList)) {
        for (const cp of customList) {
          const m = (cp.modelName || "").trim();
          if (!m || seen.has(m)) continue;
          seen.add(m);
          options.push({
            value: m,
            label: `${cp.name || "Custom"} • ${m}`,
            providerId: cp.id || "custom",
            providerName: cp.name || "Custom",
            providerType: "openai_compatible",
            baseUrl: cp.baseUrl || "https://api.openai.com/v1",
          });
        }
      }
    }
  } catch {
    // ignore malformed custom providers
  }

  return options;
}

export function getAvailableModelsForMode(_mode: BrainRouteMode = "online"): string[] {
  return getAvailableRoutingModelOptions().map((o) => o.value);
}

export function getDefaultModelRoutingConfig(): AngelModelRoutingConfig {
  return {
    main_angel_online: {
      mode: "online",
      providerType: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      modelName: "Auto",
    },
    team_offline: {
      mode: "online",
      providerType: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      modelName: "Auto",
    },
    research_offline: {
      mode: "online",
      providerType: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      modelName: "Auto",
    },
    checker_security_offline: {
      mode: "online",
      providerType: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      modelName: "Auto",
    },
  };
}

export function loadModelRoutingConfig(): AngelModelRoutingConfig {
  const defaults = getDefaultModelRoutingConfig();
  try {
    const raw = localStorage.getItem(MODEL_ROUTING_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AngelModelRoutingConfig>;
    return {
      main_angel_online: { ...defaults.main_angel_online, ...parsed.main_angel_online },
      team_offline: { ...defaults.team_offline, ...parsed.team_offline },
      research_offline: { ...defaults.research_offline, ...parsed.research_offline },
      checker_security_offline: {
        ...defaults.checker_security_offline,
        ...parsed.checker_security_offline,
      },
    };
  } catch {
    return defaults;
  }
}

export function saveModelRoutingConfig(cfg: AngelModelRoutingConfig): void {
  localStorage.setItem(MODEL_ROUTING_STORAGE_KEY, JSON.stringify(cfg));
  window.dispatchEvent(new CustomEvent("angel-model-routing-updated", { detail: cfg }));
}

export function syncMainAngelSelectionToRouting(providerId: string, modelId: string): void {
  const cfg = loadModelRoutingConfig();
  const providers = loadAIProviders();
  const prov = providers.find((p) => p.id === providerId);
  const normalizedModel =
    !modelId || modelId === "auto" || modelId === "auto-smart" || modelId === "Auto"
      ? "Auto"
      : modelId;

  cfg.main_angel_online = {
    ...cfg.main_angel_online,
    mode: "online",
    providerType: prov?.id === "gemini" || prov?.id === "antigravity" || providerId === "auto" ? "gemini" : "openai_compatible",
    baseUrl:
      prov?.endpoint && prov.endpoint.startsWith("http")
        ? prov.endpoint
        : "https://generativelanguage.googleapis.com",
    modelName: normalizedModel,
  };
  saveModelRoutingConfig(cfg);
}

async function callOllamaGenerate(baseUrl: string, model: string, prompt: string): Promise<string> {
  const base = baseUrl.replace(/\/+$/, "");
  let chosenModel = model;
  if (!chosenModel || chosenModel === "Auto") {
    const tagsRes = await fetch(`${base}/api/tags`);
    if (!tagsRes.ok) throw new Error(`Ollama HTTP ${tagsRes.status}`);
    const tagsData = (await tagsRes.json()) as { models?: Array<{ name?: string }> };
    chosenModel = tagsData.models?.[0]?.name || "qwen2.5:7b";
  }

  const res = await fetch(`${base}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: chosenModel, prompt, stream: false }),
  });
  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
  const data = (await res.json()) as { response?: string };
  if (!data.response?.trim()) throw new Error("Empty Ollama response");
  return data.response.trim();
}

async function callOpenAICompatible(
  baseUrl: string,
  model: string,
  apiKey: string,
  prompt: string
): Promise<string> {
  const base = baseUrl.replace(/\/+$/, "");
  const url = base.endsWith("/chat/completions")
    ? base
    : base.endsWith("/v1")
    ? `${base}/chat/completions`
    : `${base}/v1/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: !model || model === "Auto" ? "local-model" : model,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
    }),
  });
  if (!res.ok) throw new Error(`Local endpoint HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty local endpoint response");
  return text;
}

async function runOnlineAutoFailover(
  prompt: string,
  preferredModel: string,
  brain: CloudBrainService,
  systemInstructionOverride?: string
): Promise<string> {
  try {
    return await brain.askGemini(prompt, {
      skipCache: Boolean(systemInstructionOverride),
      systemInstructionOverride,
    });
  } catch (primaryErr) {
    // Cycle across any other configured online OpenAI-compatible providers (e.g., Groq, OpenAI, DeepSeek)
    const providers = loadAIProviders().filter(
      (p) => p.category === "cloud" && p.enabled && p.apiKey.trim() && p.id !== "gemini" && p.id !== "antigravity"
    );
    for (const p of providers) {
      try {
        const modelToUse =
          preferredModel && preferredModel !== "Auto"
            ? preferredModel
            : p.defaultModel || p.availableModels?.[0] || "auto";
        if (p.endpoint.includes("/chat/completions") || p.endpoint.includes("/v1")) {
          return await callOpenAICompatible(p.endpoint, modelToUse, p.apiKey.split(/\r?\n/)[0].trim(), prompt);
        }
      } catch {
        continue;
      }
    }
    throw primaryErr;
  }
}

async function runOfflineAutoFailover(
  prompt: string,
  cfg: RouteEndpointConfig,
  role?: BrainRouteRole
): Promise<string> {
  const providers = loadAIProviders();
  const ollama = providers.find((p) => p.id === "ollama");
  const freeLlm = providers.find((p) => p.id === "freellmapi");
  const customCards = loadCustomProviderCards().filter(
    (c) => c.active && c.baseUrl.trim() && (!role || c.targetScope === role)
  );

  const attempts: Array<{ key: string; fn: () => Promise<string> }> = [];
  const pushAttempt = (key: string, fn: () => Promise<string>) => {
    if (!attempts.some((a) => a.key === key)) {
      attempts.push({ key, fn });
    }
  };

  if (cfg.providerType === "openai_compatible" && cfg.baseUrl.trim()) {
    pushAttempt(`oai:${cfg.baseUrl}:${cfg.modelName}`, () =>
      callOpenAICompatible(cfg.baseUrl, cfg.modelName, cfg.apiKey, prompt)
    );
  }

  for (const card of customCards) {
    pushAttempt(`card:${card.baseUrl}:${card.modelId}`, () =>
      callOpenAICompatible(card.baseUrl, card.modelId || "Auto", card.apiKey || "", prompt)
    );
  }

  const ollamaUrl = cfg.providerType === "ollama" && cfg.baseUrl.trim()
    ? cfg.baseUrl
    : ollama?.endpoint || "http://127.0.0.1:11434";
  pushAttempt(`ollama:${ollamaUrl}:${cfg.modelName}`, () =>
    callOllamaGenerate(ollamaUrl, cfg.modelName, prompt)
  );

  if (freeLlm?.endpoint) {
    const freeModel = cfg.modelName === "Auto" ? freeLlm.defaultModel : cfg.modelName;
    pushAttempt(`free:${freeLlm.endpoint}:${freeModel}`, () =>
      callOpenAICompatible(freeLlm.endpoint, freeModel, freeLlm.apiKey, prompt)
    );
  }

  // Bounded Combo / Fallback & Loop Protection (max 3 cycles)
  const bounded = attempts.slice(0, MAX_OFFLINE_COMBO_CYCLES);
  let lastErr: unknown = null;
  for (const item of bounded) {
    try {
      return await item.fn();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("ஆஃப்லைன் மூளை இணைப்புகள் எதுவும் பதிலளிக்கவில்லை (max 3 cycles exhausted)");
}

export async function askRoutedBrain(
  role: BrainRouteRole | "checker_offline",
  prompt: string,
  brain: CloudBrainService,
  options?: { allowOnlineEscalation?: boolean; systemInstructionOverride?: string }
): Promise<RoutedBrainResult> {
  const routing = loadModelRoutingConfig();
  const normalizedRole: BrainRouteRole = role === "checker_offline" ? "checker_security_offline" : role;
  const endpointCfg = routing[normalizedRole];

  // Main Angel AI -> Online Brain Only (with smart Auto failover across configured keys/models)
  if (normalizedRole === "main_angel_online" || endpointCfg.mode === "online") {
    if (normalizedRole !== "main_angel_online" && !options?.allowOnlineEscalation) {
      return {
        ok: false,
        text: "",
        usedBrain: "offline",
        needsEscalationApproval: true,
        errorTa:
          "இந்தப் பணிக்கு ஆன்லைன் AI ஒதுக்கீடு (quota) பாதுகாக்கப்படுகிறது. ஆன்லைன் மூளைக்கு மாற்ற உங்கள் அனுமதி தேவை.",
      };
    }
    const text = await runOnlineAutoFailover(
      prompt,
      endpointCfg.modelName,
      brain,
      options?.systemInstructionOverride
    );
    return {
      ok: true,
      text,
      usedBrain: normalizedRole === "main_angel_online" ? "online" : "online_escalated",
      needsEscalationApproval: false,
    };
  }

  // Other Teams & Work -> Offline Brain First (Ollama / FreeLLMAPI / Local endpoint)
  try {
    const fullOfflinePrompt = options?.systemInstructionOverride
      ? `${options.systemInstructionOverride}\n\n${prompt}`
      : prompt;
    const text = await runOfflineAutoFailover(fullOfflinePrompt, endpointCfg, normalizedRole);
    return { ok: true, text, usedBrain: "offline", needsEscalationApproval: false };
  } catch (err) {
    if (options?.allowOnlineEscalation) {
      const text = await runOnlineAutoFailover(
        prompt,
        "Auto",
        brain,
        options?.systemInstructionOverride
      );
      return { ok: true, text, usedBrain: "online_escalated", needsEscalationApproval: false };
    }
    const reason = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      text: "",
      usedBrain: "offline",
      needsEscalationApproval: true,
      errorTa: `ஆஃப்லைன் மூளை (Ollama / Local Engine) கிடைக்கவில்லை (${reason}). ஆன்லைன் AI-க்கு மாற்ற அனுமதி வழங்கவும்.`,
    };
  }
}

export async function testRoutedEndpointHealth(
  cfg: RouteEndpointConfig
): Promise<EndpointHealthResult> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    if (cfg.mode === "online") {
      const hasKey = loadAIProviders().some(
        (p) => p.category === "cloud" && p.apiKey.trim().length > 0
      );
      const latencyMs = Math.round(performance.now() - start);
      return hasKey
        ? { ok: true, latencyMs, message: "Online AI Brain Key தயார் நிலையில் உள்ளது (Auto Failover)" }
        : { ok: false, latencyMs, message: "AI Brain-ல் Online API Key இல்லை" };
    }

    const base = (cfg.baseUrl || "http://127.0.0.1:11434").replace(/\/+$/, "");
    if (cfg.providerType === "openai_compatible") {
      const modelsUrl = base.endsWith("/models")
        ? base
        : base.endsWith("/v1")
        ? `${base}/models`
        : `${base}/v1/models`;
      const headers: Record<string, string> = {};
      if (cfg.apiKey?.trim()) headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
      const res = await fetch(modelsUrl, { headers, signal: controller.signal });
      const latencyMs = Math.round(performance.now() - start);
      if (!res.ok) {
        return { ok: false, latencyMs, message: `Custom Endpoint HTTP ${res.status}` };
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      return {
        ok: true,
        latencyMs,
        message: `Custom Endpoint தயார் (${data.data?.length ?? 0} models, ${latencyMs}ms)`,
      };
    }

    const res = await fetch(`${base}/api/tags`, { signal: controller.signal });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      return { ok: false, latencyMs, message: `Offline Engine HTTP ${res.status}` };
    }
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    return {
      ok: true,
      latencyMs,
      message: `Offline Engine தயார் (${data.models?.length ?? 0} models, ${latencyMs}ms)`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: false,
      latencyMs,
      message: err instanceof Error ? err.message : "Offline engine unreachable",
    };
  } finally {
    window.clearTimeout(timer);
  }
}
