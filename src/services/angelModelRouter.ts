import { CloudBrainService, loadAIProviders } from "./cloudBrain";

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

function getDefaultOllamaBaseUrl(): string {
  const providers = loadAIProviders();
  const ollama = providers.find((p) => p.id === "ollama");
  return ollama?.endpoint || "http://127.0.0.1:11434";
}

export function getAvailableModelsForMode(mode: BrainRouteMode): string[] {
  const providers = loadAIProviders();
  const models = new Set<string>(["Auto"]);
  for (const p of providers) {
    const isLocal = p.category === "local";
    if ((mode === "offline" && isLocal) || (mode === "online" && p.category === "cloud")) {
      for (const m of p.availableModels || []) {
        if (m && !m.includes("3.8")) models.add(m);
      }
      if (p.defaultModel && !p.defaultModel.includes("3.8")) {
        models.add(p.defaultModel);
      }
    }
  }
  return Array.from(models);
}

export function getDefaultModelRoutingConfig(): AngelModelRoutingConfig {
  const offlineBase = getDefaultOllamaBaseUrl();
  return {
    main_angel_online: {
      mode: "online",
      providerType: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      modelName: "Auto",
    },
    team_offline: {
      mode: "offline",
      providerType: "ollama",
      baseUrl: offlineBase,
      apiKey: "",
      modelName: "Auto",
    },
    research_offline: {
      mode: "offline",
      providerType: "ollama",
      baseUrl: offlineBase,
      apiKey: "",
      modelName: "Auto",
    },
    checker_security_offline: {
      mode: "offline",
      providerType: "ollama",
      baseUrl: offlineBase,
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
  brain: CloudBrainService
): Promise<string> {
  try {
    return await brain.askGemini(prompt);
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
  cfg: RouteEndpointConfig
): Promise<string> {
  const providers = loadAIProviders();
  const ollama = providers.find((p) => p.id === "ollama");
  const freeLlm = providers.find((p) => p.id === "freellmapi");

  const attempts: Array<() => Promise<string>> = [];
  if (cfg.providerType === "openai_compatible") {
    attempts.push(() => callOpenAICompatible(cfg.baseUrl, cfg.modelName, cfg.apiKey, prompt));
  }
  attempts.push(() =>
    callOllamaGenerate(cfg.baseUrl || ollama?.endpoint || "http://127.0.0.1:11434", cfg.modelName, prompt)
  );
  if (freeLlm?.endpoint) {
    attempts.push(() =>
      callOpenAICompatible(freeLlm.endpoint, cfg.modelName === "Auto" ? freeLlm.defaultModel : cfg.modelName, freeLlm.apiKey, prompt)
    );
  }

  let lastErr: unknown = null;
  for (const fn of attempts) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Offline engines unreachable");
}

export async function askRoutedBrain(
  role: BrainRouteRole,
  prompt: string,
  brain: CloudBrainService,
  options?: { allowOnlineEscalation?: boolean }
): Promise<RoutedBrainResult> {
  const routing = loadModelRoutingConfig();
  const endpointCfg = routing[role];

  // Main Angel AI -> Online Brain Only (with smart Auto failover across configured keys/models)
  if (role === "main_angel_online" || endpointCfg.mode === "online") {
    if (role !== "main_angel_online" && !options?.allowOnlineEscalation) {
      return {
        ok: false,
        text: "",
        usedBrain: "offline",
        needsEscalationApproval: true,
        errorTa:
          "இந்தப் பணிக்கு ஆன்லைன் AI ஒதுக்கீடு (quota) பாதுகாக்கப்படுகிறது. ஆன்லைன் மூளைக்கு மாற்ற உங்கள் அனுமதி தேவை.",
      };
    }
    const text = await runOnlineAutoFailover(prompt, endpointCfg.modelName, brain);
    return {
      ok: true,
      text,
      usedBrain: role === "main_angel_online" ? "online" : "online_escalated",
      needsEscalationApproval: false,
    };
  }

  // Other Teams & Work -> Offline Brain First (Ollama / FreeLLMAPI / Local endpoint)
  try {
    const text = await runOfflineAutoFailover(prompt, endpointCfg);
    return { ok: true, text, usedBrain: "offline", needsEscalationApproval: false };
  } catch (err) {
    if (options?.allowOnlineEscalation) {
      const text = await runOnlineAutoFailover(prompt, "Auto", brain);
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
    const res = await fetch(`${base}/api/tags`);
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
  }
}
