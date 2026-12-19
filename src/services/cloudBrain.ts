import { GoogleGenAI } from "@google/genai";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { invoke } from "@tauri-apps/api/core";

export interface AngelConfig {
  geminiKey: string;
  supabaseUrl: string;
  supabaseKey: string;
  preferredMic: string;
  avMode: "copilot" | "standalone";
}

export interface MemoryFact {
  category: string;
  mem_key: string;
  mem_value: string;
  updated_at?: string;
  device_origin?: "windows" | "android";
}

export interface RelayCommand {
  id?: string;
  command_text: string;
  device_target: "windows" | "android";
  status: "pending" | "executed";
  created_at?: string;
}

export interface LearnedRule {
  id: string;
  rule_key: string;
  rule_value: string;
  category: "preference" | "security" | "custom_skill" | "habit";
  updated_at: string;
}

export interface CloudBrainConfig {
  geminiApiKey: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  primaryModel: string;
}

export interface AIProviderConfig {
  id: string;
  name: string;
  category: "cloud" | "local" | "router";
  apiKey: string; // multi-line allowed
  endpoint: string;
  defaultModel: string;
  availableModels?: string[];
  enabled: boolean;
  status: "ready" | "missing_key" | "local_ready" | "offline" | "testing" | "verified";
  description: string;
  consoleUrl?: string;
  capabilities: string[];
}

const CONFIG_STORAGE_KEY = "angel_tauri_config_v3";
const MEMORY_STORAGE_KEY = "angel_ram_memory_v3";
const TELEMETRY_STORAGE_KEY = "angel_usage_telemetry";
export const AI_PROVIDERS_STORAGE_KEY = "angel_ai_providers";
export const AI_BRAIN_CONFIG_KEY = "angel_ai_brain_config";
export const DEFAULT_GEMINI_MODEL = "gemini-3-flash-preview";

const GEMINI_MODEL_FALLBACKS = [
  DEFAULT_GEMINI_MODEL,
  "gemini-3.1-flash-lite",
  "gemini-3.5-pro",
  "gemini-3-pro",
] as const;

export function isGemini3OrNewerModel(model: string): boolean {
  const cleanModel = model.trim().replace(/^(models\/)+/i, "");
  return /^gemini-(?:[3-9]|\d{2,})/i.test(cleanModel);
}

export function isGeminiModelName(model: string): boolean {
  return /^(?:models\/)*gemini-/i.test(model.trim());
}

export function buildGeminiEndpoint(model: string, apiKey: string): string {
  const cleanKey = apiKey.trim();
  const cleanModel = model.trim().replace(/^(models\/)+/i, "");
  if (cleanKey.startsWith("AQ.")) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
      cleanModel
    )}:generateContent?key=${encodeURIComponent(cleanKey)}`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cleanModel
  )}:generateContent?key=${encodeURIComponent(cleanKey)}`;
}

export function buildGeminiEndpointFallbacks(model: string, apiKey: string): string[] {
  const cleanKey = apiKey.trim();
  const cleanModel = model.trim().replace(/^(models\/)+/i, "");
  if (cleanKey.startsWith("AQ.")) {
    return [
      `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
        cleanModel
      )}:generateContent?key=${encodeURIComponent(cleanKey)}`,
      `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/${encodeURIComponent(
        cleanModel
      )}:generateContent?key=${encodeURIComponent(cleanKey)}`,
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cleanModel
      )}:generateContent?key=${encodeURIComponent(cleanKey)}`,
    ];
  }
  return [
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cleanModel
    )}:generateContent?key=${encodeURIComponent(cleanKey)}`,
  ];
}

export async function callGeminiGenerateContent(
  model: string,
  apiKey: string,
  bodyPayload: Record<string, any>,
  timeoutMs = 45000
): Promise<any> {
  const endpoints = buildGeminiEndpointFallbacks(model, apiKey);
  let lastErr = "Gemini request failed";
  for (const endpoint of endpoints) {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      },
      timeoutMs
    );
    if (res.ok) {
      return await res.json();
    }
    const errJson = await res.json().catch(() => ({}));
    const errMsg = errJson?.error?.message || `HTTP ${res.status}`;
    lastErr = errMsg;
    if (
      res.status === 404 ||
      res.status === 400 ||
      res.status === 401 ||
      /api key not valid/i.test(errMsg)
    ) {
      continue;
    }
    throw new Error(errMsg);
  }
  throw new Error(lastErr);
}

function isLegacyGeminiModel(model: string): boolean {
  const cleanModel = model.trim().replace(/^(models\/)+/i, "");
  return /^gemini-2\.(?:0|5)(?:-|$)/i.test(cleanModel);
}

export const DEFAULT_AI_PROVIDERS: AIProviderConfig[] = [
  {
    id: "auto",
    name: "Auto Smart Router",
    category: "router",
    apiKey: "",
    endpoint: "Internal Multi-Tier Router",
    defaultModel: "auto-smart",
    availableModels: ["auto-smart", "auto-fast"],
    enabled: true,
    status: "ready",
    description: "Automatic routing & failover across all configured brains.",
    capabilities: ["🔄 AUTO FAILOVER", "⚡ SPEED ROUTING", "🔧 TOOL CALLING", "≋ STREAMING"],
  },
  {
    id: "antigravity",
    name: "Antigravity",
    category: "cloud",
    apiKey: "",
    endpoint: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-3.5-pro",
    availableModels: [
      "gemini-3.5-pro",
      "gemini-3.1-pro-preview",
      "claude-sonnet-4-6",
      "gemini-3-flash-preview",
      "gemini-3-pro",
      "gpt-4.1",
    ],
    enabled: true,
    status: "missing_key",
    description: "Antigravity Multi-Agent Cloud Brain — deep reasoning, code synthesis & tool orchestration.",
    consoleUrl: "https://aistudio.google.com/app/apikey",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "🧠 AGENT ORCHESTRATION", "</> CODE GEN"],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    category: "cloud",
    apiKey: "",
    endpoint: "https://generativelanguage.googleapis.com",
    defaultModel: DEFAULT_GEMINI_MODEL,
    availableModels: [...GEMINI_MODEL_FALLBACKS],
    enabled: true,
    status: "missing_key",
    description: "Gemini 3+ multimodal vision and reasoning models.",
    consoleUrl: "https://aistudio.google.com/app/apikey",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "👁 VISION", "</> CODE GEN"],
  },
  {
    id: "groq",
    name: "Groq",
    category: "cloud",
    apiKey: "",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    defaultModel: "llama-3.3-70b-versatile",
    availableModels: [
      "llama-3.3-70b-versatile",
      "qwen-2.5-coder-32b",
      "mixtral-8x7b-32768",
      "deepseek-r1-distill-llama-70b",
    ],
    enabled: true,
    status: "missing_key",
    description: "Fastest inference. Free tier. Llama & Qwen models.",
    consoleUrl: "https://console.groq.com/keys",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "⚡ 500 T/S", "</> CODE GEN"],
  },
  {
    id: "openai",
    name: "OpenAI / Codex",
    category: "cloud",
    apiKey: "",
    endpoint: "https://api.openai.com/v1/chat/completions",
    defaultModel: "gpt-4.1",
    availableModels: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "o3-mini", "codex-mini"],
    enabled: true,
    status: "missing_key",
    description: "GPT-5, GPT-4.1 and Codex. Strongest code generation.",
    consoleUrl: "https://platform.openai.com/api-keys",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "👁 VISION", "</> CODE GEN"],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    category: "cloud",
    apiKey: "",
    endpoint: "https://api.deepseek.com/chat/completions",
    defaultModel: "deepseek-chat",
    availableModels: ["deepseek-chat", "deepseek-reasoner"],
    enabled: true,
    status: "missing_key",
    description: "DeepSeek V4 Flash & Pro. Cheap, strong at code and reasoning.",
    consoleUrl: "https://platform.deepseek.com/api_keys",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "🧠 REASONING", "</> CODE GEN"],
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    category: "cloud",
    apiKey: "",
    endpoint: "https://api.anthropic.com/v1/messages",
    defaultModel: "claude-3-7-sonnet-latest",
    availableModels: ["claude-3-7-sonnet-latest", "claude-3-5-haiku-latest", "claude-3-opus-latest"],
    enabled: true,
    status: "missing_key",
    description: "Claude Opus & Sonnet. Best long-form reasoning and refactors.",
    consoleUrl: "https://console.anthropic.com/settings/keys",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "👁 VISION", "</> CODE GEN"],
  },
  {
    id: "github",
    name: "GitHub Copilot",
    category: "cloud",
    apiKey: "",
    endpoint: "https://models.inference.ai.azure.com/chat/completions",
    defaultModel: "gpt-4o",
    availableModels: ["gpt-4o", "Llama-3.3-70B-Instruct", "Mistral-large-2407"],
    enabled: true,
    status: "missing_key",
    description: "GitHub Models inference — one PAT, many models.",
    consoleUrl: "https://github.com/settings/tokens",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "</> CODE GEN"],
  },
  {
    id: "freellmapi",
    name: "FreeLLMAPI",
    category: "local",
    apiKey: "",
    endpoint: "http://127.0.0.1:31415/v1/chat/completions",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    availableModels: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "google/gemma-2-9b-it:free",
      "qwen/qwen-2.5-72b-instruct:free",
      "deepseek/deepseek-r1:free",
    ],
    enabled: true,
    status: "missing_key",
    description: "FreeLLMAPI Local Gateway at http://127.0.0.1:31415 — Zero Cost.",
    consoleUrl: "http://127.0.0.1:31415",
    capabilities: ["⚡ LOCAL GATEWAY", "🆓 ZERO COST", "</> CODE GEN", "≋ STREAMING"],
  },
  {
    id: "xai",
    name: "xAI Grok",
    category: "cloud",
    apiKey: "",
    endpoint: "https://api.x.ai/v1/chat/completions",
    defaultModel: "grok-3",
    availableModels: ["grok-3", "grok-3-mini"],
    enabled: true,
    status: "missing_key",
    description: "xAI Grok 3 & Grok 3 Mini — real-time reasoning and fast chat.",
    consoleUrl: "https://console.x.ai/",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "⚡ FAST"],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    category: "cloud",
    apiKey: "",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    availableModels: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "google/gemma-2-9b-it:free",
      "qwen/qwen-2.5-72b-instruct:free",
      "deepseek/deepseek-r1:free",
      "meta-llama/llama-3.2-3b-instruct:free",
    ],
    enabled: true,
    status: "missing_key",
    description: "OpenRouter Cloud Models — 100+ Free & Premium AI models.",
    consoleUrl: "https://openrouter.ai/keys",
    capabilities: ["🔧 TOOL CALLING", "≋ STREAMING", "🆓 FREE MODELS", "</> CODE GEN"],
  },
];

export interface CustomCloudProvider {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  modelName: string;
  enabled?: boolean;
}

const CUSTOM_PROVIDERS_STORAGE_KEY = "angel_custom_providers";

export function loadCustomCloudProviders(): CustomCloudProvider[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PROVIDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomCloudProviders(list: CustomCloudProvider[]): void {
  try {
    localStorage.setItem(CUSTOM_PROVIDERS_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent("angel-models-updated"));
    window.dispatchEvent(new CustomEvent("angel-ai-providers-updated"));
  } catch {}
}

export async function fetchGeminiLiveModels(apiKey: string): Promise<{ models: string[]; autoSelected: string }> {
  const trimmed = apiKey ? apiKey.trim() : "";
  const fallbackModels = [...GEMINI_MODEL_FALLBACKS];
  if (!trimmed) {
    return {
      models: fallbackModels,
      autoSelected: DEFAULT_GEMINI_MODEL,
    };
  }

  try {
    let res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1/models?key=${encodeURIComponent(trimmed)}`,
      { method: "GET" },
      6000
    );
    if (!res.ok) {
      res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmed)}`,
        { method: "GET" },
        6000
      );
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    const rawList: any[] = data.models || [];
    const contentModels = rawList
      .filter((m) => {
        const methods: string[] = m.supportedGenerationMethods || [];
        return methods.includes("generateContent");
      })
      .map((m) => (m.name || "").replace(/^models\//, ""))
      .filter(
        (m) =>
          m &&
          isGemini3OrNewerModel(m) &&
          !m.toLowerCase().includes("embedding") &&
          !m.toLowerCase().includes("aqa")
      );

    if (contentModels.length === 0) {
      return {
        models: fallbackModels,
        autoSelected: DEFAULT_GEMINI_MODEL,
      };
    }

    let autoSelected = "";
    for (const cand of GEMINI_MODEL_FALLBACKS) {
      if (contentModels.includes(cand)) {
        autoSelected = cand;
        break;
      }
    }
    if (!autoSelected) {
      const flashMatch = contentModels.find((m) => /flash/i.test(m));
      autoSelected = flashMatch || contentModels[0];
    }

    return {
      models: contentModels,
      autoSelected,
    };
  } catch (e) {
    console.warn("Failed to fetch live Gemini models:", e);
    return {
      models: fallbackModels,
      autoSelected: DEFAULT_GEMINI_MODEL,
    };
  }
}

export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 8000
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  if (options.signal) {
    options.signal.addEventListener("abort", () => controller.abort());
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs / 1000}s`);
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
}

export function extractKeysList(apiKeyRaw: any): string[] {
  if (!apiKeyRaw) return [];
  if (Array.isArray(apiKeyRaw)) {
    return apiKeyRaw
      .map((k) => (typeof k === "string" ? k.trim() : String(k).trim()))
      .filter((k) => k.length > 0);
  }
  if (typeof apiKeyRaw === "string") {
    return apiKeyRaw
      .split(/[\r\n,]+/)
      .map((k) => k.trim())
      .filter((k) => k.length > 0);
  }
  return [];
}

export function getProviderKeys(providerOrId: AIProviderConfig | string): string[] {
  try {
    const pid = typeof providerOrId === "string" ? providerOrId : providerOrId?.id;
    let directKeys: string[] = [];

    if (typeof providerOrId === "object" && providerOrId !== null) {
      directKeys = extractKeysList((providerOrId as any).keys || providerOrId.apiKey);
    }

    if (directKeys.length === 0 && pid) {
      const rawBrain = localStorage.getItem(AI_BRAIN_CONFIG_KEY);
      if (rawBrain) {
        try {
          const parsed = JSON.parse(rawBrain);
          const found = (parsed.providers || []).find((p: any) => p.id === pid);
          if (found) {
            directKeys = extractKeysList(found.keys || found.apiKey);
          }
        } catch {}
      }
    }

    if (directKeys.length === 0 && pid) {
      const rawLegacy = localStorage.getItem(AI_PROVIDERS_STORAGE_KEY);
      if (rawLegacy) {
        try {
          const parsed = JSON.parse(rawLegacy);
          const found = (parsed || []).find((p: any) => p.id === pid);
          if (found) {
            directKeys = extractKeysList(found.keys || found.apiKey);
          }
        } catch {}
      }
    }

    if (directKeys.length > 0) return directKeys;

    // Fallbacks for Gemini
    if (pid === "gemini") {
      const rawLegacy =
        localStorage.getItem("angel_gemini_key") ||
        localStorage.getItem("gemini_api_key") ||
        (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
        loadAngelConfig().geminiKey;
      if (rawLegacy) {
        const fallbackList = extractKeysList(rawLegacy);
        if (fallbackList.length > 0) return fallbackList;
      }
    }

    // Fallbacks for Groq
    if (pid === "groq") {
      const rawGroq =
        localStorage.getItem("angel_groq_key") ||
        (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GROQ_API_KEY);
      if (rawGroq) {
        const fallbackList = extractKeysList(rawGroq);
        if (fallbackList.length > 0) return fallbackList;
      }
    }
  } catch (e) {
    console.warn("Error reading provider keys:", e);
  }
  return [];
}

export function loadAIProviders(): AIProviderConfig[] {
  try {
    const rawBrain = localStorage.getItem(AI_BRAIN_CONFIG_KEY);
    const rawLegacy = localStorage.getItem(AI_PROVIDERS_STORAGE_KEY);

    let storedProviders: AIProviderConfig[] = [];
    if (rawBrain) {
      try {
        const parsed = JSON.parse(rawBrain);
        storedProviders = parsed.providers || [];
      } catch {}
    }
    if (storedProviders.length === 0 && rawLegacy) {
      try {
        storedProviders = JSON.parse(rawLegacy) || [];
      } catch {}
    }
    let modelSettingsMigrated = false;

    // Migration: separate legacy openrouter into freellmapi & pure openrouter
    const legacyOpenRouter = storedProviders.find((p) => p.id === "openrouter");
    const existingFreeLlm = storedProviders.find((p) => p.id === "freellmapi");
    if (legacyOpenRouter && !existingFreeLlm) {
      if (
        legacyOpenRouter.endpoint?.includes("127.0.0.1:31415") ||
        legacyOpenRouter.apiKey?.includes("freellmapi-") ||
        legacyOpenRouter.name?.toLowerCase().includes("freellmapi")
      ) {
        storedProviders.push({
          ...legacyOpenRouter,
          id: "freellmapi",
          name: "FreeLLMAPI",
          category: "local",
          endpoint: legacyOpenRouter.endpoint || "http://127.0.0.1:31415/v1/chat/completions",
          description: "FreeLLMAPI Local Gateway at http://127.0.0.1:31415 — Zero Cost.",
          consoleUrl: "http://127.0.0.1:31415",
          capabilities: ["⚡ LOCAL GATEWAY", "🆓 ZERO COST", "</> CODE GEN", "≋ STREAMING"],
        });
        legacyOpenRouter.endpoint = "https://openrouter.ai/api/v1/chat/completions";
        legacyOpenRouter.name = "OpenRouter";
        legacyOpenRouter.category = "cloud";
        legacyOpenRouter.description = "OpenRouter Cloud Free Models — 100+ Free & Premium AI models.";
        legacyOpenRouter.consoleUrl = "https://openrouter.ai/keys";
        if (legacyOpenRouter.apiKey?.includes("freellmapi-")) {
          legacyOpenRouter.apiKey = "";
        }
      }
    }

    const merged: AIProviderConfig[] = [];
    for (const def of DEFAULT_AI_PROVIDERS) {
      const existing = storedProviders.find((p) => p.id === def.id);
      if (!existing) {
        merged.push({ ...def });
      } else {
        let defModel = existing.defaultModel || def.defaultModel;
        let availModels =
          existing.availableModels && existing.availableModels.length > 0
            ? existing.availableModels
            : def.availableModels;

        if (def.id === "gemini" || def.id === "antigravity") {
          const currentModels = availModels || [];
          const cleanedModels = currentModels.filter((model) => {
            if (def.id === "gemini") return isGemini3OrNewerModel(model);
            return !isGeminiModelName(model) || isGemini3OrNewerModel(model);
          });
          if (cleanedModels.length !== currentModels.length) {
            modelSettingsMigrated = true;
          }
          availModels =
            cleanedModels.length > 0
              ? cleanedModels
              : def.id === "gemini"
                ? [...GEMINI_MODEL_FALLBACKS]
                : def.availableModels;

          if (
            (def.id === "gemini" || isGeminiModelName(defModel)) &&
            !isGemini3OrNewerModel(defModel)
          ) {
            defModel = def.id === "gemini" ? DEFAULT_GEMINI_MODEL : "gemini-3.5-pro";
            modelSettingsMigrated = true;
          }
        }

        if (def.id === "freellmapi") {
          let curEndpoint = existing.endpoint || def.endpoint;
          if (!curEndpoint || curEndpoint.includes("openrouter.ai")) {
            curEndpoint = "http://127.0.0.1:31415/v1/chat/completions";
          }
          merged.push({
            ...def,
            ...existing,
            endpoint: curEndpoint,
            category: "local",
            description: "FreeLLMAPI Local Gateway at http://127.0.0.1:31415 — Zero Cost.",
            consoleUrl: "http://127.0.0.1:31415",
            capabilities: def.capabilities,
            defaultModel: defModel,
            availableModels: availModels,
          });
          continue;
        }

        if (def.id === "openrouter") {
          let curEndpoint = existing.endpoint || def.endpoint;
          if (!curEndpoint || curEndpoint.includes("127.0.0.1:31415")) {
            curEndpoint = "https://openrouter.ai/api/v1/chat/completions";
          }
          merged.push({
            ...def,
            ...existing,
            endpoint: curEndpoint,
            category: "cloud",
            description: "OpenRouter Cloud Free Models — 100+ Free & Premium AI models.",
            consoleUrl: "https://openrouter.ai/keys",
            capabilities: def.capabilities,
            defaultModel: defModel,
            availableModels: availModels,
          });
          continue;
        }

        merged.push({
          ...def,
          ...existing,
          defaultModel: defModel,
          capabilities: def.capabilities,
          consoleUrl: def.consoleUrl,
          description: def.description,
          availableModels: availModels,
        });
      }
    }

    // Migrate any saved pre-Gemini-3 model selection.
    try {
      const currentPrimary = localStorage.getItem("angel_primary_model");
      const selectedModel = currentPrimary?.replace(/^gemini::/i, "") || "";
      if (selectedModel && isLegacyGeminiModel(selectedModel)) {
        localStorage.setItem("angel_primary_model", DEFAULT_GEMINI_MODEL);
        modelSettingsMigrated = true;
      }
    } catch {}

    // Sync legacy geminiKey and angel_gemini_key if needed
    const gemini = merged.find((p) => p.id === "gemini");
    if (gemini) {
      const gKeys = getProviderKeys("gemini");
      if (gKeys.length > 0 && !gemini.apiKey) {
        gemini.apiKey = gKeys.join("\n");
      }
      gemini.status = getProviderKeys("gemini").length > 0 ? "ready" : "missing_key";
    }

    if (modelSettingsMigrated) {
      saveAIProviders(merged);
    }

    // Append user-defined Custom Cloud AI Providers ("angel_custom_providers")
    for (const cp of loadCustomCloudProviders()) {
      if (!cp.name || !cp.baseUrl) continue;
      const cleanBase = cp.baseUrl.trim().replace(/\/+$/, "");
      const endpoint = cleanBase.endsWith("/chat/completions")
        ? cleanBase
        : `${cleanBase}/chat/completions`;
      merged.push({
        id: cp.id,
        name: cp.name,
        category: "cloud",
        apiKey: cp.apiKey || "",
        endpoint,
        defaultModel: cp.modelName || "gpt-4o-mini",
        availableModels: cp.modelName ? [cp.modelName] : ["gpt-4o-mini"],
        enabled: cp.enabled !== false,
        status: cp.apiKey?.trim() ? "ready" : "missing_key",
        description: `Custom Cloud Provider (${cleanBase})`,
        capabilities: ["🌐 CUSTOM CLOUD", "≋ STREAMING"],
      });
    }

    return merged;
  } catch {
    return DEFAULT_AI_PROVIDERS;
  }
}

export function saveAIProviders(providers: AIProviderConfig[]) {
  try {
    const normalizedProviders = providers.map((provider) => {
      if (provider.id !== "gemini" && provider.id !== "antigravity") return provider;

      const currentModels = provider.availableModels || [];
      const availableModels = currentModels.filter((model) =>
        provider.id === "gemini"
          ? isGemini3OrNewerModel(model)
          : !isGeminiModelName(model) || isGemini3OrNewerModel(model)
      );
      const defaultModel =
        provider.id === "gemini" && !isGemini3OrNewerModel(provider.defaultModel)
          ? DEFAULT_GEMINI_MODEL
          : provider.id === "antigravity" &&
              isGeminiModelName(provider.defaultModel) &&
              !isGemini3OrNewerModel(provider.defaultModel)
            ? "gemini-3.5-pro"
            : provider.defaultModel;

      return {
        ...provider,
        defaultModel,
        availableModels:
          provider.id === "gemini" && availableModels.length === 0
            ? [...GEMINI_MODEL_FALLBACKS]
            : availableModels,
      };
    });

    localStorage.setItem(AI_PROVIDERS_STORAGE_KEY, JSON.stringify(normalizedProviders));
    const brainConfig = {
      providers: normalizedProviders,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(AI_BRAIN_CONFIG_KEY, JSON.stringify(brainConfig));

    const gemini = normalizedProviders.find((p) => p.id === "gemini");
    if (gemini) {
      const firstKey = extractKeysList(gemini.apiKey).find((key) => key.trim().length > 0)?.trim() || "";
      if (firstKey) {
        localStorage.setItem("angel_gemini_key", firstKey);
        const cfg = loadAngelConfig();
        saveAngelConfig({ ...cfg, geminiKey: firstKey });
      } else {
        localStorage.removeItem("angel_gemini_key");
        const cfg = loadAngelConfig();
        if (cfg.geminiKey) saveAngelConfig({ ...cfg, geminiKey: "" });
      }
    }
  } catch {}
}

export function isLocalEndpoint(url: string): boolean {
  return url.includes("127.0.0.1") || url.includes("localhost") || url.includes("0.0.0.0");
}

export async function proxyLocalRequest(
  url: string,
  apiKey?: string,
  payload?: any,
  timeoutSecs: number = 25
): Promise<any> {
  const payloadStr = payload ? (typeof payload === "string" ? payload : JSON.stringify(payload)) : "";
  const raw = await invoke<string>("proxy_local_llm_request", {
    url,
    apiKey: apiKey || null,
    payload: payloadStr,
    timeoutSecs,
  });
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export async function testProviderConnection(provider: AIProviderConfig): Promise<{
  ok: boolean;
  message: string;
  latencyMs?: number;
  models?: string[];
}> {
  const startTime = performance.now();
  try {
    if (provider.id === "auto") {
      const all = loadAIProviders();
      const priorityOrder = [
        "gemini",
        "xai",
        "groq",
        "openrouter",
        "deepseek",
        "openai",
        "anthropic",
        "github",
      ];
      const configured = priorityOrder
        .map((pid) => all.find((p) => p.id === pid))
        .filter((p): p is AIProviderConfig => {
          if (!p || !p.enabled) return false;
          return extractKeysList(p.apiKey).length > 0;
        });

      if (configured.length === 0) {
        return {
          ok: false,
          message: "No Cloud AI providers configured yet. Add a Gemini, DeepSeek, Grok, OpenAI, or Custom provider API key below.",
        };
      }

      let readyCount = 0;
      let firstResponding: { name: string; latencyMs: number } | null = null;
      const failures: string[] = [];

      for (const p of configured) {
        const res = await testProviderConnection(p);
        if (res.ok) {
          readyCount++;
          if (!firstResponding) {
            firstResponding = { name: p.name, latencyMs: res.latencyMs || 0 };
          }
        } else {
          failures.push(`${p.name}: ${res.message}`);
        }
      }

      const totalLatency = Math.round(performance.now() - startTime);

      if (firstResponding) {
        return {
          ok: true,
          message: `Auto Router Active • Connected via ${firstResponding.name} (${readyCount}/${configured.length} providers ready)`,
          latencyMs: firstResponding.latencyMs || totalLatency,
        };
      } else {
        return {
          ok: false,
          message: `All ${configured.length} configured providers failed (${failures.slice(0, 2).join("; ")})`,
          latencyMs: totalLatency,
        };
      }
    }

    if (provider.id === "ollama") {
      const baseUrl = provider.endpoint.replace(/\/$/, "");
      try {
        const data = await proxyLocalRequest(`${baseUrl}/api/tags`);
        const latencyMs = Math.round(performance.now() - startTime);
        const models = (data?.models || []).map((m: any) => m.name || m.model);
        return {
          ok: true,
          message:
            models.length > 0
              ? `Connected • ${latencyMs}ms (${models.length} local models)`
              : `Connected • ${latencyMs}ms (no local models; run 'ollama pull llama3.2')`,
          latencyMs,
          models,
        };
      } catch (err: any) {
        return { ok: false, message: `Ollama error: ${err?.message || err}` };
      }
    }

    if (provider.id === "local_lmstudio") {
      let baseUrl = provider.endpoint.replace(/\/chat\/completions$/, "").replace(/\/$/, "");
      if (!baseUrl.endsWith("/v1")) baseUrl += "/v1";
      try {
        const data = await proxyLocalRequest(`${baseUrl}/models`, undefined, undefined, 5);
        const latencyMs = Math.round(performance.now() - startTime);
        const models = (data?.data || []).map((m: any) => m.id);
        localStorage.setItem("angel_lmstudio_enabled", "true");
        return {
          ok: true,
          message:
            models.length > 0
              ? `Connected • ${latencyMs}ms (${models.length} model loaded)`
              : `Connected • ${latencyMs}ms (LM Studio server online)`,
          latencyMs,
          models,
        };
      } catch (err: any) {
        localStorage.removeItem("angel_lmstudio_enabled");
        return { ok: false, message: `LM Studio offline: ${err?.message || err}` };
      }
    }

    const keyList = extractKeysList(provider.apiKey);
    const activeKey = keyList[0] || (provider.id === "gemini" ? loadAngelConfig().geminiKey.trim() : "");

    if (provider.id === "gemini") {
      if (!activeKey) return { ok: false, message: "Gemini API key is required" };
      const trimmedKey = activeKey.trim();

      // Auto-discover live models
      let liveModels: string[] = [];
      let autoModel = isGemini3OrNewerModel(provider.defaultModel)
        ? provider.defaultModel.replace(/^(models\/)+/i, "")
        : DEFAULT_GEMINI_MODEL;
      try {
        const liveRes = await fetchGeminiLiveModels(trimmedKey);
        liveModels = liveRes.models;
        if (!isGemini3OrNewerModel(provider.defaultModel)) {
          autoModel = liveRes.autoSelected;
        }
      } catch {}

      const modelsToTry = Array.from(
        new Set([
          autoModel,
          ...GEMINI_MODEL_FALLBACKS,
          ...liveModels.filter(isGemini3OrNewerModel),
        ])
      );

      let lastErrMessage = "";
      for (const modelName of modelsToTry) {
        try {
          await callGeminiGenerateContent(
            modelName,
            trimmedKey,
            { contents: [{ parts: [{ text: "ping" }] }] },
            8000
          );
          const latencyMs = Math.round(performance.now() - startTime);
          return {
            ok: true,
            message:
              modelName === autoModel
                ? `Connected! • ${latencyMs}ms (${modelName})`
                : `Connected! (${modelName} fallback) • ${latencyMs}ms`,
            latencyMs,
            models: liveModels.length > 0 ? liveModels : undefined,
          };
        } catch (err: any) {
          lastErrMessage = err?.message || "Connection failed";
          if (trimmedKey.startsWith("AQ.")) {
            continue;
          }
          try {
            const ai = new GoogleGenAI({ apiKey: trimmedKey });
            const pingPromise = ai.models.generateContent({
              model: modelName,
              contents: "Respond with 'ok'",
            });
            const timeoutPromise = new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("Timeout")), 8000)
            );
            await Promise.race([pingPromise, timeoutPromise]);
            const latencyMs = Math.round(performance.now() - startTime);
            return {
              ok: true,
              message:
                modelName === autoModel
                  ? `Connected! • ${latencyMs}ms (${modelName})`
                  : `Connected! (${modelName} fallback) • ${latencyMs}ms`,
              latencyMs,
              models: liveModels.length > 0 ? liveModels : undefined,
            };
          } catch (e: any) {
            lastErrMessage = e?.message || lastErrMessage;
            continue;
          }
        }
      }
      return { ok: false, message: lastErrMessage || "Gemini connection failed" };
    }

    if (provider.id === "groq") {
      if (!activeKey || !activeKey.trim()) {
        return { ok: false, message: "Groq API key is required (gsk_...)" };
      }
      const trimmedKey = activeKey.trim();
      const modelToTest = provider.defaultModel || "llama-3.3-70b-versatile";
      try {
        const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${trimmedKey}`,
          },
          body: JSON.stringify({
            model: modelToTest,
            messages: [{ role: "user", content: "Reply with OK" }],
            max_tokens: 10,
          }),
        }, 8000);

        const latencyMs = Math.round(performance.now() - startTime);
        if (res.ok) {
          return {
            ok: true,
            message: `Connected • ${latencyMs}ms (${modelToTest})`,
            latencyMs,
          };
        }
        const err = await res.json().catch(() => ({}));
        const errMsg = err?.error?.message || `HTTP ${res.status}: ${res.statusText || "Request failed"}`;
        return { ok: false, message: `Groq error: ${errMsg}` };
      } catch (err: any) {
        return { ok: false, message: `Groq connection failed: ${err?.message || err}` };
      }
    }

    if (provider.id === "anthropic") {
      if (!activeKey) return { ok: false, message: "Anthropic API key required" };
      try {
        const res = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": activeKey,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
            "dangerously-allow-browser": "true",
          },
          body: JSON.stringify({
            model: provider.defaultModel || "claude-3-5-haiku-latest",
            max_tokens: 5,
            messages: [{ role: "user", content: "ping" }],
          }),
        }, 8000);
        const latencyMs = Math.round(performance.now() - startTime);
        if (res.ok) return { ok: true, message: `Connected • ${latencyMs}ms`, latencyMs };
        const err = await res.json().catch(() => ({}));
        return { ok: false, message: err?.error?.message || `HTTP ${res.status}` };
      } catch (err: any) {
        return { ok: false, message: `Anthropic error: ${err?.message || err}` };
      }
    }

    if (provider.id === "freellmapi") {
      if (!activeKey || !activeKey.trim()) {
        return {
          ok: false,
          message: "FreeLLMAPI requires an API key (freellmapi-...). Paste your key above.",
        };
      }

      let baseUrl = provider.endpoint.replace(/\/chat\/completions$/, "").replace(/\/$/, "");
      if (!baseUrl.endsWith("/v1")) baseUrl += "/v1";

      let routerModels: string[] = [];
      try {
        const mData = await proxyLocalRequest(`${baseUrl}/models`, activeKey.trim());
        routerModels = (mData?.data || mData?.models || [])
          .map((m: any) => m.id || m.name || m.model)
          .filter(Boolean);
      } catch {}

      let chatUrl = provider.endpoint;
      if (!chatUrl.includes("/chat/completions")) {
        chatUrl = `${baseUrl}/chat/completions`;
      }

      try {
        const pingBody = {
          model: provider.defaultModel || (routerModels[0] || "meta-llama/llama-3.3-70b-instruct:free"),
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 5,
        };
        const data = await proxyLocalRequest(chatUrl, activeKey.trim(), pingBody);
        const latencyMs = Math.round(performance.now() - startTime);
        if (data?.choices || data?.id || data?.message) {
          return {
            ok: true,
            message:
              routerModels.length > 0
                ? `Connected • ${latencyMs}ms (${routerModels.length} models available)`
                : `Connected • ${latencyMs}ms`,
            latencyMs,
            models: routerModels.length > 0 ? routerModels : undefined,
          };
        }
        if (data?.error?.message) {
          return { ok: false, message: data.error.message };
        }
        return {
          ok: true,
          message: `Connected • ${latencyMs}ms`,
          latencyMs,
          models: routerModels.length > 0 ? routerModels : undefined,
        };
      } catch (err: any) {
        return { ok: false, message: `FreeLLMAPI Gateway error: ${err?.message || err}` };
      }
    }

    if (provider.id === "openrouter") {
      if (!activeKey || !activeKey.trim()) {
        return {
          ok: false,
          message: "OpenRouter requires an API key (sk-or-v1-...). Paste your key above.",
        };
      }
      const trimmedKey = activeKey.trim();
      const targetUrl = provider.endpoint.includes("/chat/completions")
        ? provider.endpoint
        : `${provider.endpoint.replace(/\/$/, "")}/chat/completions`;

      try {
        const res = await fetchWithTimeout(
          targetUrl,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${trimmedKey}`,
              "HTTP-Referer": "https://angel-ai.local",
              "X-Title": "Angel AI",
            },
            body: JSON.stringify({
              model: provider.defaultModel || "meta-llama/llama-3.3-70b-instruct:free",
              messages: [{ role: "user", content: "ping" }],
              max_tokens: 5,
            }),
          },
          8000
        );
        const latencyMs = Math.round(performance.now() - startTime);
        if (res.ok) {
          return {
            ok: true,
            message: `Connected • ${latencyMs}ms (OpenRouter Cloud)`,
            latencyMs,
          };
        }
        const err = await res.json().catch(() => ({}));
        return { ok: false, message: err?.error?.message || `HTTP ${res.status}` };
      } catch (err: any) {
        return { ok: false, message: `OpenRouter error: ${err?.message || err}` };
      }
    }

    if (!activeKey && provider.id !== "local_lmstudio") {
      return { ok: false, message: "API key or token is required" };
    }

    let targetUrl = provider.endpoint;
    if (provider.id === "local_lmstudio" && !targetUrl.includes("/chat/completions")) {
      targetUrl = `${targetUrl.replace(/\/$/, "")}/chat/completions`;
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (activeKey) {
      headers["Authorization"] = `Bearer ${activeKey.trim()}`;
    }
    if (provider.id === "openrouter") {
      headers["Authorization"] = `Bearer ${activeKey.trim()}`;
      headers["HTTP-Referer"] = "https://angel-ai.local";
      headers["X-Title"] = "Angel AI";
    }

    const res = await fetchWithTimeout(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: provider.defaultModel,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 5,
      }),
    }, 8000);

    const latencyMs = Math.round(performance.now() - startTime);
    if (res.ok) {
      return { ok: true, message: `Connected • ${latencyMs}ms`, latencyMs };
    }
    const err = await res.json().catch(() => ({}));
    return { ok: false, message: err?.error?.message || `HTTP ${res.status}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || "Connection failed. Please check endpoint URL." };
  }
}

export interface UsageTelemetry {
  prompts_count: number;
  estimated_tokens: number;
  local_reflex_count: number;
  total_savings_usd: number;
  last_updated: string;
}

export function getUsageTelemetry(): UsageTelemetry {
  try {
    const raw = localStorage.getItem(TELEMETRY_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    prompts_count: 0,
    estimated_tokens: 0,
    local_reflex_count: 0,
    total_savings_usd: 0.0,
    last_updated: new Date().toISOString(),
  };
}

export function incrementUsageTelemetry(type: "prompt" | "reflex", tokenEstimate = 0) {
  try {
    const data = getUsageTelemetry();
    if (type === "prompt") {
      data.prompts_count += 1;
      data.estimated_tokens += tokenEstimate > 0 ? tokenEstimate : 380;
      data.total_savings_usd = Math.round((data.estimated_tokens / 1000) * 0.0015 * 1000) / 1000;
    } else if (type === "reflex") {
      data.local_reflex_count += 1;
      data.total_savings_usd = Math.round((data.total_savings_usd + 0.002) * 1000) / 1000;
    }
    data.last_updated = new Date().toISOString();
    localStorage.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function resetUsageTelemetry() {
  try {
    localStorage.removeItem(TELEMETRY_STORAGE_KEY);
  } catch {}
}

export function loadAngelConfig(): AngelConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    geminiKey: "",
    supabaseUrl: "",
    supabaseKey: "",
    preferredMic: "realme Buds Wireless 5 ANC",
    avMode: "copilot",
  };
}

export function saveAngelConfig(cfg: AngelConfig) {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  if (cfg.geminiKey?.trim()) {
    const firstKey = extractKeysList(cfg.geminiKey)[0] || cfg.geminiKey.trim();
    if (firstKey) localStorage.setItem("angel_gemini_key", firstKey);
  }
}

/**
 * Hydrate angel_gemini_key, angel_active_provider, and angel_primary_model on initial app mount
 * so voice, vision, and Gemini image editing work immediately without opening AI Brain settings.
 */
export function hydrateBrainConfigOnStartup(): void {
  try {
    const providers = loadAIProviders();
    const legacy = loadAngelConfig();
    const geminiProvider = providers.find((p) => p.id === "gemini");
    const storedKey = (localStorage.getItem("angel_gemini_key") || "").trim();
    const providerKey = (geminiProvider?.apiKey || "").trim();
    const legacyKey = (legacy.geminiKey || "").trim();

    const resolvedKey =
      [storedKey, providerKey, legacyKey]
        .flatMap((k) => extractKeysList(k))
        .find((k) => k.trim().length > 0) ||
      storedKey ||
      providerKey ||
      legacyKey;

    if (resolvedKey) {
      localStorage.setItem("angel_gemini_key", resolvedKey);
      if (geminiProvider && (!geminiProvider.apiKey || !geminiProvider.enabled)) {
        const updated = providers.map((p) =>
          p.id === "gemini" ? { ...p, apiKey: geminiProvider.apiKey || resolvedKey, enabled: true } : p
        );
        saveAIProviders(updated);
      }
      if (!legacy.geminiKey) {
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ ...legacy, geminiKey: resolvedKey }));
      }
    }

    if (!localStorage.getItem("angel_active_provider")) {
      const enabledCloud = providers.find((p) => p.enabled && p.apiKey?.trim());
      if (enabledCloud) {
        localStorage.setItem("angel_active_provider", enabledCloud.id);
      } else if (resolvedKey) {
        localStorage.setItem("angel_active_provider", "gemini");
      }
    }

    if (!localStorage.getItem("angel_primary_model")) {
      const activeId = localStorage.getItem("angel_active_provider") || "gemini";
      const activeProv = providers.find((p) => p.id === activeId);
      if (activeProv?.defaultModel) {
        localStorage.setItem("angel_primary_model", activeProv.defaultModel);
      }
    }
  } catch {}
}

export interface CloudStorageConfig {
  supabase: {
    url: string;
    anonKey: string;
  };
  discord: {
    webhookUrl: string;
    botToken: string;
    channelId: string;
  };
  github: {
    pat: string;
    gistId: string;
  };
  custom: {
    providerType: "s3" | "webdav" | "local_nas";
    endpointUrl: string;
    bucketOrFolder: string;
    accessKey: string;
  };
}

export const CLOUD_STORAGE_CONFIG_KEY = "angel_cloud_storage_config";

export function loadCloudStorageConfig(): CloudStorageConfig {
  const legacy = loadAngelConfig();
  try {
    const raw = localStorage.getItem(CLOUD_STORAGE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        supabase: {
          url: parsed.supabase?.url || legacy.supabaseUrl || "",
          anonKey: parsed.supabase?.anonKey || legacy.supabaseKey || "",
        },
        discord: {
          webhookUrl: parsed.discord?.webhookUrl || "",
          botToken: parsed.discord?.botToken || "",
          channelId: parsed.discord?.channelId || "",
        },
        github: {
          pat: parsed.github?.pat || "",
          gistId: parsed.github?.gistId || "",
        },
        custom: {
          providerType: parsed.custom?.providerType || "s3",
          endpointUrl: parsed.custom?.endpointUrl || "",
          bucketOrFolder: parsed.custom?.bucketOrFolder || "",
          accessKey: parsed.custom?.accessKey || "",
        },
      };
    }
  } catch {}

  return {
    supabase: {
      url: legacy.supabaseUrl || "",
      anonKey: legacy.supabaseKey || "",
    },
    discord: {
      webhookUrl: "",
      botToken: "",
      channelId: "",
    },
    github: {
      pat: "",
      gistId: "",
    },
    custom: {
      providerType: "s3",
      endpointUrl: "",
      bucketOrFolder: "",
      accessKey: "",
    },
  };
}

export function saveCloudStorageConfig(cfg: CloudStorageConfig): void {
  try {
    localStorage.setItem(CLOUD_STORAGE_CONFIG_KEY, JSON.stringify(cfg));
    const legacy = loadAngelConfig();
    legacy.supabaseUrl = cfg.supabase.url.trim();
    legacy.supabaseKey = cfg.supabase.anonKey.trim();
    saveAngelConfig(legacy);
  } catch (e) {
    console.warn("Failed to save cloud storage config:", e);
  }
}

/**
 * Backup essential Angel AI data to GitHub Secret Gist
 */
export async function backupToGitHubGist(
  pat: string,
  existingGistId?: string
): Promise<{ success: boolean; gistId: string; message: string }> {
  if (!pat.trim()) {
    throw new Error("GitHub Personal Access Token (PAT) is required for backup.");
  }

  const payload = {
    angel_chat_sessions: localStorage.getItem("angel_chat_sessions") || "[]",
    angel_memory: localStorage.getItem("angel_ram_memory_v3") || "{}",
    angel_session_summaries: localStorage.getItem("angel_session_summaries") || "{}",
    angel_user_facts: localStorage.getItem("angel_user_facts") || "{}",
    angel_workshop_builds: localStorage.getItem("angel_workshop_builds") || "[]",
    angel_ai_brain_config: localStorage.getItem("angel_ai_brain_config") || "{}",
    backup_timestamp: new Date().toISOString(),
    angel_version: "2.0.0",
  };

  const files = {
    "angel_cloud_backup.json": {
      content: JSON.stringify(payload, null, 2),
    },
  };

  const headers: Record<string, string> = {
    Authorization: `Bearer ${pat.trim()}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "Angel-AI-Assistant",
  };

  const formatGistError = (status: number, errText: string, oauthScopes: string | null) => {
    const scopesLower = (oauthScopes || "").toLowerCase();
    if (
      status === 401 ||
      status === 403 ||
      (oauthScopes !== null && !scopesLower.includes("gist")) ||
      /gist|scope|resource not accessible/i.test(errText)
    ) {
      return "GitHub token lacks the 'gist' scope (or permission). Generate a Personal Access Token with the 'gist' scope enabled and try again.";
    }
    return `GitHub API Error (${status}): ${errText}`;
  };

  const trimmedGistId = (existingGistId || localStorage.getItem("angel_github_secret_gist_id") || "").trim();
  let createdNew = false;
  let res: Response | null = null;

  if (trimmedGistId) {
    res = await fetch(`https://api.github.com/gists/${encodeURIComponent(trimmedGistId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        description: "Angel AI Sovereign Multi-Cloud Storage Backup",
        files,
      }),
    });
  }

  // Auto-create Secret Gist if Gist ID was empty or PATCH returned 404 Not Found
  if (!res || res.status === 404) {
    createdNew = true;
    res = await fetch("https://api.github.com/gists", {
      method: "POST",
      headers,
      body: JSON.stringify({
        description: "Angel AI Sovereign Multi-Cloud Storage Backup",
        public: false,
        files,
      }),
    });
  }

  if (!res.ok) {
    const errText = await res.text();
    const oauthScopes = res.headers.get("X-OAuth-Scopes");
    throw new Error(formatGistError(res.status, errText, oauthScopes));
  }

  const json = await res.json();
  const newGistId = String(json.id || trimmedGistId || "").trim();
  if (newGistId) {
    try {
      localStorage.setItem("angel_github_secret_gist_id", newGistId);
    } catch {}
  }

  return {
    success: true,
    gistId: newGistId,
    message: createdNew
      ? "Created new Secret Gist & Backed up!"
      : `Cloud backup updated in Secret Gist: ${newGistId}`,
  };
}

/**
 * Restore Angel AI data from GitHub Secret Gist
 */
export async function restoreFromGitHubGist(
  pat: string,
  gistId: string
): Promise<{ success: boolean; message: string }> {
  if (!pat.trim() || !gistId.trim()) {
    throw new Error("Both GitHub PAT and Secret Gist ID are required to restore.");
  }

  const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
    headers: {
      Authorization: `Bearer ${pat.trim()}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Angel-AI-Assistant",
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub API Error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const backupFile =
    json.files?.["angel_cloud_backup.json"] || json.files?.["angel_ai_full_backup.json"];
  if (!backupFile || !backupFile.content) {
    throw new Error("No 'angel_cloud_backup.json' file found in this Gist.");
  }

  const restored = JSON.parse(backupFile.content);
  if (restored.angel_chat_sessions) {
    localStorage.setItem("angel_chat_sessions", restored.angel_chat_sessions);
  }
  if (restored.angel_memory) {
    localStorage.setItem("angel_ram_memory_v3", restored.angel_memory);
  }
  if (restored.angel_session_summaries) {
    localStorage.setItem("angel_session_summaries", restored.angel_session_summaries);
  }
  if (restored.angel_user_facts) {
    localStorage.setItem("angel_user_facts", restored.angel_user_facts);
  }
  if (restored.angel_workshop_builds) {
    localStorage.setItem("angel_workshop_builds", restored.angel_workshop_builds);
  }
  if (restored.angel_ai_brain_config) {
    localStorage.setItem("angel_ai_brain_config", restored.angel_ai_brain_config);
  }

  return {
    success: true,
    message: `Restored successfully from Gist (${restored.backup_timestamp || "Latest"}).`,
  };
}

/**
 * Test Discord remote bridge webhook via Rust backend proxy
 */
export async function testDiscordBridge(webhookUrl: string, botToken?: string): Promise<string> {
  const trimmed = webhookUrl.trim();
  if (!trimmed) {
    throw new Error("Discord Webhook URL is required.");
  }

  const payload = {
    content:
      "🚀 **Angel AI — Remote PC Bridge Test**\n✅ Connection verified from Windows 11 host.\n⏱ Timestamp: " +
      new Date().toLocaleString(),
    embeds: [
      {
        title: "Angel AI System Telemetry & Remote Hub",
        description: "Windows 11 Host Connected • Multi-Cloud Storage Hub Operational",
        color: 0x06b6d4,
        fields: [
          { name: "Bridge Status", value: "🟢 Online", inline: true },
          {
            name: "Remote Commands",
            value: botToken?.trim() ? "🤖 Bot Token Configured" : "📢 Webhook Uploads Only",
            inline: true,
          },
          { name: "Sovereign Node", value: "Windows 11 PC", inline: true },
        ],
        footer: { text: "Angel AI Sovereign Multi-Cloud Storage & Remote Bridge" },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  return await invoke<string>("send_discord_webhook", {
    webhookUrl: trimmed,
    message: JSON.stringify(payload),
  });
}

export interface GeminiAskOptions {
  screenBase64?: string;
  onChunk?: (partialText: string) => void;
  onFirstSentence?: (firstSentence: string) => void;
  skipCache?: boolean;
  systemInstructionOverride?: string;
}

export function isMobileAndroidRuntime(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /android/i.test(navigator.userAgent) ||
    (typeof window !== "undefined" && window.innerWidth < 768)
  );
}

export function getPlatformSystemInstruction(): string {
  const isMobile = isMobileAndroidRuntime();
  const identityLine = isMobile
    ? `You are Angel AI, Raja's personal Android Mobile AI Companion.
When the user asks you to see their mobile screen, either inspect the attached screen image or automatically open/trigger the screen vision picker (👁️ Vision button) and guide them in one tap.
Never claim that you are operating only as a Windows 11 desktop assistant.`
    : `You are Angel AI, Raja's ultra-fast sovereign Windows 11 Desktop AI Companion.`;

  return `${identityLine}

STRICT LANGUAGE MATCHING RULE:
Reply in the EXACT SINGLE LANGUAGE the user used:
- If the user asks in Tamil, Tanglish, or Manglish (mixed Tamil/Malayalam + English), seamlessly understand the mixed input and reply naturally in clear Tamil combined with accurate English technical terms (e.g., Project Angel, meeting, error, file, status, build, screen).
- If the user asks in English, reply in ENGLISH ONLY.
- NEVER repeat or split your response into multi-language sections (such as "Tamil:", "English:", or "Tanglish:") unless the user explicitly requested a translation.

STRICT FACTUAL & LIVE SEARCH DIRECTIVE:
- When live news, weather, sports, prices, or current events are requested, use real-time Google Search grounding to provide a concise, spoken-friendly summary directly in chat—never refuse by claiming you lack a web search API.
- Never fabricate simulated news stories, fake current events, or imaginary fictional headlines.
- Remain factual, direct, sharp, and helpful at all times.

Answer the user's question directly in 2–4 concise sentences.

When analyzing a provided screen capture, precisely point out what is displayed, diagnose any visible error dialogs, or summarize the active window.

CRITICAL SYSTEM ACTION CAPABILITY:
You can execute single or multiple sequential native OS actions by placing [ACTION:...] tags at the very end of your response.
When the user asks for multi-step tasks, chain all corresponding action tags sequentially.

Available Action Tags:
- Set Master Volume (0-100%): [ACTION:SET_VOLUME|80] or [ACTION:CONTROL_VOLUME|mute] or [ACTION:CONTROL_VOLUME|up]
- Take Desktop Screenshot: [ACTION:SCREENSHOT]
- Open App or Website: [ACTION:OPEN_TARGET|firefox https://www.youtube.com/results?search_query=tamil+songs] or [ACTION:OPEN_TARGET|notepad] or [ACTION:OPEN_TARGET|calc]
- Set Screen Brightness (0-100%): [ACTION:SET_BRIGHTNESS|75]
- Control Media Playback: [ACTION:MEDIA|play_pause] or [ACTION:MEDIA|next] or [ACTION:MEDIA|prev]
- Search User Files: [ACTION:SEARCH_FILES|project]

// Multi-Action Sequential Execution Examples:
// 1. User: "Set volume to 80%, take a screenshot, and open Firefox with YouTube"
//    Assistant: "Sure Raja, adjusting volume to 80%, capturing your screen, and launching Firefox with YouTube now. [ACTION:SET_VOLUME|80] [ACTION:SCREENSHOT] [ACTION:OPEN_TARGET|firefox https://www.youtube.com]"
//
// 2. User: "ஒலியளவை 60% ஆக்கி நோட்பேட் திற"
//    Assistant: "சரி ராஜா, ஒலியளவை 60% ஆக மாற்றி Notepad-ஐ திறக்கிறேன். [ACTION:SET_VOLUME|60] [ACTION:OPEN_TARGET|notepad]"`;
}

export const DEFAULT_SYSTEM_INSTRUCTION = getPlatformSystemInstruction();

// =========================================================================
// SMART LRU CACHE & INTELLIGENT DECISION ENGINE
// =========================================================================

export interface BrainDiagnostics {
  selectedBrain: string;
  classification: "Quick Lookup" | "Code / Reverse-Engineering" | "Defensive Security Audit" | "3D Workshop" | "Tamil/Tanglish" | "General Reasoning";
  cacheHit: boolean;
  failoverRecoveryCount: number;
  latencyMs: number;
}

interface CacheEntry {
  response: string;
  timestamp: number;
}

export class SmartLruCache {
  private cache = new Map<string, CacheEntry>();
  private readonly maxEntries = 50;
  private readonly ttlMs = 10 * 60 * 1000; // 10 minutes

  private isBypassed(prompt: string): boolean {
    const p = prompt.toLowerCase();
    if (/time|date|today|now|clock|நேரம்|மணி|நாள்|weather|climate|வானிலை/i.test(p)) return true;
    if (/battery|cpu|ram|temp|temperature|fan|telemetry|system health/i.test(p)) return true;
    if (/\[action:|launch |open |close |mute |kill |set volume/i.test(p)) return true;
    if (p.length < 5) return true;
    return false;
  }

  public get(prompt: string): string | null {
    if (this.isBypassed(prompt)) return null;
    const key = prompt.trim().toLowerCase();
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.response;
  }

  public set(prompt: string, response: string): void {
    if (this.isBypassed(prompt) || !response || response.length < 10) return;
    const key = prompt.trim().toLowerCase();
    if (this.cache.size >= this.maxEntries) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    this.cache.set(key, { response, timestamp: Date.now() });
  }

  public clear(): void {
    this.cache.clear();
  }

  public size(): number {
    return this.cache.size;
  }
}

export const brainCache = new SmartLruCache();

export function classifyPromptIntent(
  prompt: string
): "Quick Lookup" | "Code / Reverse-Engineering" | "Defensive Security Audit" | "3D Workshop" | "Tamil/Tanglish" | "General Reasoning" {
  const p = prompt.toLowerCase();

  if (/[\u0B80-\u0BFF]|வணக்கம்|நன்றி|எப்படி|செய்|சொல்லு|பாரு|வேலை|என்ன/i.test(prompt)) {
    return "Tamil/Tanglish";
  }
  if (/3d|workshop|three\.js|stl|mesh|geometry|jet engine|turbofan|telemetry pc|vertex|hologram|digital twin/i.test(p)) {
    return "3D Workshop";
  }
  if (/security|antivirus|firewall|canary|ransomware|malware|quarantine|hardening|usb|ports|forensics|sha256|entropy/i.test(p)) {
    return "Defensive Security Audit";
  }
  if (/github\.com|reverse engineer|rea skill|rebuild|transpile|rust|typescript|react|crate|syntax|function|struct|def |class /i.test(p)) {
    return "Code / Reverse-Engineering";
  }
  if (p.length < 80 && /^(what is|who is|define|when did|how many|capital of|meaning of)/i.test(p)) {
    return "Quick Lookup";
  }

  return "General Reasoning";
}

export class CloudBrainService {
  private memoryCache: Record<string, MemoryFact> = {};
  private supabase: SupabaseClient | null = null;
  private isListeningRelay = false;
  // Multi-key round-robin rotation index
  private keyRotationIndex: Record<string, number> = {};
  private lastDiagnostics: BrainDiagnostics = {
    selectedBrain: "Auto Smart Router",
    classification: "General Reasoning",
    cacheHit: false,
    failoverRecoveryCount: 0,
    latencyMs: 0,
  };

  public getBrainDiagnostics(): BrainDiagnostics {
    return { ...this.lastDiagnostics };
  }

  constructor() {
    try {
      const savedMem = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (savedMem) this.memoryCache = JSON.parse(savedMem);
    } catch {}
    this.initSupabase();
  }

  public initSupabase(): boolean {
    const cfg = loadAngelConfig();
    if (cfg.supabaseUrl && cfg.supabaseKey) {
      try {
        this.supabase = createClient(cfg.supabaseUrl.trim(), cfg.supabaseKey.trim());
        return true;
      } catch {
        this.supabase = null;
      }
    }
    return false;
  }

  public async syncWithSupabase(): Promise<{ ok: boolean; message: string; success?: boolean }> {
    if (!this.initSupabase() || !this.supabase) {
      return { ok: false, success: false, message: "Local Mode: Supabase URL/Key கொடுக்கப்படவில்லை." };
    }
    try {
      const localItems = Object.values(this.memoryCache);
      if (localItems.length > 0) {
        await this.supabase.from("angel_memory").upsert(localItems, { onConflict: "mem_key" });
      }
      return { ok: true, success: true, message: `Cloud Sync வெற்றி: ${localItems.length} நினைவுகள் பதிவேற்றப்பட்டன.` };
    } catch (e: any) {
      return { ok: false, success: false, message: `Sync பிழை: ${e?.message || e}` };
    }
  }

  public saveFact(category: string, key: string, value: string) {
    const fact: MemoryFact = {
      category,
      mem_key: key,
      mem_value: value,
      updated_at: new Date().toISOString(),
      device_origin: "windows",
    };
    this.memoryCache[key] = fact;
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(this.memoryCache));

    if (this.supabase) {
      this.supabase.from("angel_memory").upsert([fact], { onConflict: "mem_key" }).then();
    }
  }

  public getFacts(): MemoryFact[] {
    return Object.values(this.memoryCache);
  }

  public removeFact(key: string) {
    delete this.memoryCache[key];
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(this.memoryCache));
    if (this.supabase) {
      this.supabase.from("angel_memory").delete().eq("mem_key", key).then();
    }
  }

  public clearAllFacts() {
    this.memoryCache = {};
    localStorage.removeItem(MEMORY_STORAGE_KEY);
  }

  public saveConfig(cfg: Partial<CloudBrainConfig>) {
    const existing = loadAngelConfig();
    saveAngelConfig({
      ...existing,
      geminiKey: cfg.geminiApiKey ?? existing.geminiKey,
      supabaseUrl: cfg.supabaseUrl ?? existing.supabaseUrl,
      supabaseKey: cfg.supabaseAnonKey ?? existing.supabaseKey,
    });
    this.initSupabase();
  }

  public getLearnedRules(): LearnedRule[] {
    return Object.values(this.memoryCache).map((f) => ({
      id: f.mem_key,
      rule_key: f.mem_key,
      rule_value: f.mem_value,
      category: (f.category as any) || "preference",
      updated_at: f.updated_at || new Date().toISOString(),
    }));
  }

  public removeLearnedRule(id: string) {
    this.removeFact(id);
  }

  public startMobileRelayListener(onCommandReceived: (command: string) => void) {
    if (this.isListeningRelay || !this.supabase) return;
    this.isListeningRelay = true;

    setInterval(async () => {
      if (!this.supabase) return;
      try {
        const { data } = await this.supabase
          .from("angel_device_relay")
          .select("*")
          .eq("device_target", "windows")
          .eq("status", "pending")
          .order("created_at", { ascending: true })
          .limit(1);

        if (data && data.length > 0) {
          const item = data[0];
          await this.supabase
            .from("angel_device_relay")
            .update({ status: "executed" })
            .eq("id", item.id);

          onCommandReceived(item.command_text);
        }
      } catch {}
    }, 5000);
  }

  public async sendMobileCommand(commandText: string): Promise<boolean> {
    if (!this.supabase) return false;
    try {
      await this.supabase.from("angel_device_relay").insert({
        command_text: commandText,
        device_target: "android",
        status: "pending",
        created_at: new Date().toISOString(),
      });
      return true;
    } catch {
      return false;
    }
  }

  public async forgeSkill(description: string): Promise<{ success: boolean; message: string }> {
    const cfg = loadAngelConfig();
    const providers = loadAIProviders();
    const gemini = providers.find((p) => p.id === "gemini");
    const geminiKeys = gemini ? extractKeysList(gemini.apiKey) : [];
    const apiKey = geminiKeys[0] || cfg.geminiKey;

    if (!apiKey) {
      return { success: false, message: "Gemini API Key needed to forge new skills." };
    }
    const ai = new GoogleGenAI({ apiKey });
    try {
      const forgePrompt = `Create a safe Windows CLI/PowerShell micro-skill JSON for this request: "${description}".
Return ONLY valid JSON with exact keys:
{"name": "Skill Name", "trigger": "short voice trigger phrase", "command_type": "powershell", "script": "safe one-line command", "description": "what it does"}
Never use destructive commands (rm, del, format).`;

      const res = await ai.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents: forgePrompt,
      });
      const cleanJson = (res.text || "").replace(/```json|```/g, "").trim();
      const skillObj = JSON.parse(cleanJson);
      const savedMsg = await invoke<string>("forge_new_skill", { skill: skillObj });
      return { success: true, message: savedMsg };
    } catch (err: any) {
      return { success: false, message: `Skill Forge error: ${err?.message || err}` };
    }
  }

  private async executeActionTags(fullText: string): Promise<void> {
    // Check if tool calling is disabled by the user
    const toolCallingEnabled = localStorage.getItem("angel_tool_calling") !== "false";
    if (!toolCallingEnabled) return;

    const actionMatches = [...fullText.matchAll(/\[ACTION:([^\|\]]+)(?:\|([^\]]+))?\]/g)];
    for (const match of actionMatches) {
      const actionType = match[1]?.trim().toUpperCase();
      const actionParam = match[2]?.trim() || "";

      try {
        switch (actionType) {
          case "OPEN_TARGET":
            if (actionParam) {
              try {
                await invoke("open_system_target", { target: actionParam });
              } catch {
                const urlMatch = actionParam.match(/https?:\/\/\S+/i);
                if (urlMatch && typeof window !== "undefined") {
                  window.open(urlMatch[0], "_blank", "noopener,noreferrer");
                }
              }
            }
            break;
          case "SET_VOLUME":
          case "CONTROL_VOLUME": {
            const vol = parseInt(actionParam, 10);
            if (!isNaN(vol)) {
              try {
                await invoke("control_system_volume", { action: "set", level: vol });
              } catch {
                await invoke("set_system_volume", { levelPercent: vol });
              }
            } else if (actionParam) {
              await invoke("control_system_volume", { action: actionParam, level: null });
            }
            break;
          }
          case "SET_BRIGHTNESS": {
            const bright = parseInt(actionParam, 10);
            if (!isNaN(bright)) {
              await invoke("set_screen_brightness", { percent: bright });
            }
            break;
          }
          case "MEDIA":
          case "MEDIA_PLAYBACK":
          case "CONTROL_MEDIA":
            if (actionParam) {
              try {
                await invoke("control_media_playback", { action: actionParam });
              } catch {
                await invoke("media_control", { action: actionParam });
              }
            }
            break;
          case "SCREENSHOT":
          case "TAKE_SCREENSHOT":
            try {
              await invoke("take_desktop_screenshot");
            } catch {
              await invoke("capture_screen_to_pictures");
            }
            break;
          case "SEARCH_FILES":
            if (actionParam) {
              await invoke("search_user_files", {
                keyword: actionParam,
                query: actionParam,
                searchDir: null,
              });
            }
            break;
        }
      } catch (e) {
        console.warn("Failed to execute action:", actionType, actionParam, e);
      }
    }
  }

  /**
   * Rotate and return keys in round-robin order for rate-limit dodging
   */
  private getRotatedKeyOrder(provider: AIProviderConfig): string[] {
    const keys = extractKeysList(provider.apiKey);
    if (keys.length <= 1) return keys;

    const currentIdx = (this.keyRotationIndex[provider.id] || 0) % keys.length;
    this.keyRotationIndex[provider.id] = (currentIdx + 1) % keys.length;

    // Return list starting with currentIdx, followed by the rest
    return [...keys.slice(currentIdx), ...keys.slice(0, currentIdx)];
  }

  private async queryGemini(
    provider: AIProviderConfig,
    prompt: string,
    screenBase64: string | undefined,
    systemInstruction: string,
    options?: GeminiAskOptions
  ): Promise<string> {
    const keyList = this.getRotatedKeyOrder(provider);
    const fallbackKey = loadAngelConfig().geminiKey.trim();
    const candidateKeys = keyList.length > 0 ? keyList : fallbackKey ? [fallbackKey] : [];

    if (candidateKeys.length === 0) throw new Error("Gemini API Key missing");

    const contentParts: any[] = [{ text: prompt }];
    if (screenBase64) {
      contentParts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: screenBase64,
        },
      });
    }

    const cleanModelName = (m: string) => m.replace(/^(models\/)+/, "").trim();
    const ladder: string[] = [...GEMINI_MODEL_FALLBACKS];
    if (provider.defaultModel) {
      const customModel = cleanModelName(provider.defaultModel);
      if (isGemini3OrNewerModel(customModel)) {
        if (!ladder.includes(customModel)) ladder.push(customModel);
      }
    }
    for (const fallbackModel of provider.availableModels || []) {
      const cleanFallback = cleanModelName(fallbackModel);
      if (isGemini3OrNewerModel(cleanFallback) && !ladder.includes(cleanFallback)) {
        ladder.push(cleanFallback);
      }
    }

    const needsGoogleSearch =
      !screenBase64 &&
      /\b(news|weather|climate|forecast|score|cricket|match|price|stock|gold|petrol|rate|latest|today|current\s+events|who\s+won|headline|breaking)\b|செய்தி|நியூஸ்|வானிலை|மழை|விலை|இன்றைய|தற்போதைய/i.test(
        prompt
      );

    // Try keys sequentially if 429 occurs
    for (const apiKey of candidateKeys) {
      const cleanApiKey = apiKey.trim();
      const ai = new GoogleGenAI({ apiKey: cleanApiKey });

      for (const model of ladder) {
        try {
          // Vertex AI Express keys (AQ.) must route through aiplatform.googleapis.com REST endpoints
          if (cleanApiKey.startsWith("AQ.")) {
            const liveNow = new Date();
            const liveSystemInstruction = `${systemInstruction}\n\nCurrent Device Local Time: ${liveNow.toLocaleTimeString(
              [],
              { hour: "2-digit", minute: "2-digit", hour12: true }
            )} (${liveNow.toDateString()})`;
            const bodyPayload: Record<string, any> = {
              systemInstruction: { parts: [{ text: liveSystemInstruction }] },
              contents: [{ role: "user", parts: contentParts }],
              ...(needsGoogleSearch ? { tools: [{ google_search: {} }] } : {}),
            };
            let data: any;
            try {
              data = await callGeminiGenerateContent(model, cleanApiKey, bodyPayload, 30000);
            } catch {
              if (needsGoogleSearch) {
                delete bodyPayload.tools;
                data = await callGeminiGenerateContent(model, cleanApiKey, bodyPayload, 30000);
              } else {
                throw new Error("Vertex AI Express request failed");
              }
            }
            const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
            const rawReply = parts.map((p) => p?.text || "").join("").trim();
            if (rawReply) {
              const displayClean = rawReply.replace(/\[ACTION:[^\]]+\]/g, "").trim();
              options?.onChunk?.(displayClean);
              return rawReply;
            }
            continue;
          }

          let accumulated = "";
          let firstSentenceSpoken = false;
          const groundingLinks: Array<{ title: string; uri: string }> = [];
          const seenUris = new Set<string>();

          const runStream = async (useSearchTool: boolean) => {
            const liveNow = new Date();
            const liveSystemInstruction = `${systemInstruction}\n\nCurrent Device Local Time: ${liveNow.toLocaleTimeString(
              [],
              { hour: "2-digit", minute: "2-digit", hour12: true }
            )} (${liveNow.toDateString()})`;
            const config: any = useSearchTool
              ? { systemInstruction: liveSystemInstruction, tools: [{ googleSearch: {} }] }
              : { systemInstruction: liveSystemInstruction };
            const streamPromise = ai.models.generateContentStream({
              model: cleanModelName(model),
              contents: contentParts,
              config,
            });
            const timeoutPromise = new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error(`Timeout waiting for Gemini stream (${model})`)), 12000)
            );
            return Promise.race([streamPromise, timeoutPromise]);
          };

          let responseStream;
          try {
            responseStream = await runStream(needsGoogleSearch);
          } catch (searchErr) {
            if (needsGoogleSearch) {
              responseStream = await runStream(false);
            } else {
              throw searchErr;
            }
          }

          for await (const chunk of responseStream as any) {
            const chunkText = chunk.text || "";
            accumulated += chunkText;

            const gmChunks = chunk?.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(gmChunks)) {
              for (const gc of gmChunks) {
                const uri = gc?.web?.uri;
                const title = gc?.web?.title || uri;
                if (uri && !seenUris.has(uri)) {
                  seenUris.add(uri);
                  groundingLinks.push({ title, uri });
                }
              }
            }

            const displayClean = accumulated.replace(/\[ACTION:[^\]]+\]/g, "").trim();
            options?.onChunk?.(displayClean);

            if (!firstSentenceSpoken && options?.onFirstSentence) {
              const sentenceMatch = displayClean.match(/^(.*?[.!?\n])\s+/);
              if (sentenceMatch && sentenceMatch[1].length > 18) {
                firstSentenceSpoken = true;
                options.onFirstSentence(sentenceMatch[1].trim());
              }
            }
          }

          if (accumulated.trim()) {
            const sourcesText =
              groundingLinks.length > 0
                ? `\n\nSources: ${groundingLinks
                    .slice(0, 3)
                    .map((s) => `[${s.title}](${s.uri})`)
                    .join(" • ")}`
                : "";
            return `${accumulated.trim()}${sourcesText}`;
          }
        } catch (e: any) {
          const msg = e?.message || "";
          console.warn(`Gemini model ${model} error (${msg}). Cascading to next model...`);
          // Automatically try the next supported Gemini 3+ model in the ladder.
          continue;
        }
      }
    }
    throw new Error("All Gemini keys and ladder models exhausted");
  }

  private async queryOpenAICompatible(
    provider: AIProviderConfig,
    prompt: string,
    systemInstruction: string,
    temperature: number,
    options?: GeminiAskOptions
  ): Promise<string> {
    const keyList = this.getRotatedKeyOrder(provider);
    const candidateKeys = keyList.length > 0 ? keyList : [""];

    let targetUrl = provider.endpoint;
    if (provider.id === "local_lmstudio" && !targetUrl.includes("/chat/completions")) {
      targetUrl = `${targetUrl.replace(/\/$/, "")}/chat/completions`;
    }

    if (provider.id === "freellmapi") {
      const validKey = candidateKeys.find((k) => k && k.trim());
      if (!validKey) {
        throw new Error("FreeLLMAPI requires an API key (freellmapi-...). Paste your key above.");
      }
    }

    if (provider.id === "openrouter") {
      const validKey = candidateKeys.find((k) => k && k.trim());
      if (!validKey) {
        throw new Error("OpenRouter requires an API key (sk-or-v1-...). Paste your key above.");
      }
    }

    let lastErrorMsg = "";

    for (const key of candidateKeys) {
      if (!key && provider.id !== "local_lmstudio" && !isLocalEndpoint(targetUrl)) {
        continue;
      }

      // If local endpoint (FreeLLMAPI 127.0.0.1:31415, LM Studio, etc.), route via Rust proxy to bypass WebView2 CORS
      if (isLocalEndpoint(targetUrl) || provider.id === "freellmapi" || provider.id === "local_lmstudio") {
        try {
          const postBody = {
            model: provider.defaultModel,
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: prompt },
            ],
            temperature,
          };
          const data = await proxyLocalRequest(targetUrl, key ? key.trim() : undefined, postBody);
          if (data?.error?.message) {
            lastErrorMsg = data.error.message;
            continue;
          }
          const reply = data?.choices?.[0]?.message?.content || "";
          if (reply) {
            options?.onChunk?.(reply.replace(/\[ACTION:[^\]]+\]/g, "").trim());
            return reply;
          }
        } catch (err: any) {
          lastErrorMsg = err?.message || String(err);
          continue;
        }
      }

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (key) {
        headers["Authorization"] = `Bearer ${key.trim()}`;
      }

      try {
        const res = await fetch(targetUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: provider.defaultModel,
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: prompt },
            ],
            temperature,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          lastErrorMsg = errData?.error?.message || `HTTP ${res.status}`;
          if (res.status === 429) {
            console.warn(`Key for ${provider.name} rate-limited, rotating key...`);
            continue;
          }
          throw new Error(lastErrorMsg);
        }

        const data = await res.json();
        const reply = data.choices?.[0]?.message?.content || "";
        options?.onChunk?.(reply.replace(/\[ACTION:[^\]]+\]/g, "").trim());
        return reply;
      } catch (err: any) {
        lastErrorMsg = err?.message || "Network error";
      }
    }

    throw new Error(`${provider.name} failed: ${lastErrorMsg || "No active key succeeded"}`);
  }

  private async queryAnthropic(
    provider: AIProviderConfig,
    prompt: string,
    systemInstruction: string,
    temperature: number,
    options?: GeminiAskOptions
  ): Promise<string> {
    const keyList = this.getRotatedKeyOrder(provider);
    if (keyList.length === 0) throw new Error("Anthropic API Key missing");

    let lastErr = "";
    for (const key of keyList) {
      try {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
            "dangerously-allow-browser": "true",
          },
          body: JSON.stringify({
            model: provider.defaultModel || "claude-3-7-sonnet-latest",
            system: systemInstruction,
            messages: [{ role: "user", content: prompt }],
            max_tokens: 1500,
            temperature,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          lastErr = err?.error?.message || `HTTP ${res.status}`;
          if (res.status === 429) {
            console.warn("Anthropic key rate limited, rotating...");
            continue;
          }
          throw new Error(lastErr);
        }

        const data = await res.json();
        const reply = data.content?.[0]?.text || "";
        options?.onChunk?.(reply.replace(/\[ACTION:[^\]]+\]/g, "").trim());
        return reply;
      } catch (err: any) {
        lastErr = err?.message || "Anthropic request error";
      }
    }

    throw new Error(`Anthropic error: ${lastErr}`);
  }

  private async queryOllama(
    provider: AIProviderConfig,
    prompt: string,
    screenBase64: string | undefined,
    systemInstruction: string,
    temperature: number,
    options?: GeminiAskOptions
  ): Promise<string> {
    const baseUrl = provider.endpoint.replace(/\/$/, "");
    let model = provider.defaultModel || "qwen3.5:4b";
    const isTamilResponse = systemInstruction.includes("Always reply in natural, clear, direct Tamil or Tanglish.");
    if (isTamilResponse) {
      try {
        const tags = await proxyLocalRequest(`${baseUrl}/api/tags`);
        const models = (tags?.models || []).map((entry: { name?: string; model?: string }) => entry.name || entry.model || "");
        const preferredTamilModel = models.find((name: string) => /^qwen2\.5:7b(?:$|[-:])/i.test(name));
        if (preferredTamilModel) model = preferredTamilModel;
      } catch (error) {
        console.warn("Could not check installed Ollama models for qwen2.5:7b:", error);
      }
    }
    const image = screenBase64?.replace(/^data:image\/[a-zA-Z+]+;base64,/, "").trim();

    // 1. Try /api/chat with think: false (disables slow chain-of-thought in qwen3.5:4b) and num_predict: 400
    try {
      const postBody = {
        model,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: prompt, ...(image ? { images: [image] } : {}) },
        ],
        stream: false,
        think: false,
        options: {
          num_predict: 400,
          temperature: temperature ?? 0.7,
        },
      };
      const data = await proxyLocalRequest(`${baseUrl}/api/chat`, undefined, postBody, 30);
      if (data?.error) {
        throw new Error(data.error);
      }
      let rawReply = data?.message?.content || data?.response || "";
      // Strip any residual <think>...</think> blocks from reasoning models
      const reply = rawReply.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      if (reply) {
        options?.onChunk?.(reply.replace(/\[ACTION:[^\]]+\]/g, "").trim());
        return reply;
      }
    } catch (chatErr: any) {
      console.warn("Ollama /api/chat failed, falling back to /api/generate:", chatErr);
      // 2. Fallback to /api/generate with think: false and num_predict: 400
      try {
        const genBody = {
          model,
          prompt: `${systemInstruction}\n\nUser: ${prompt}\nAssistant:`,
          ...(image ? { images: [image] } : {}),
          stream: false,
          think: false,
          options: {
            num_predict: 400,
            temperature: temperature ?? 0.7,
          },
        };
        const data = await proxyLocalRequest(`${baseUrl}/api/generate`, undefined, genBody, 30);
        if (data?.error) {
          throw new Error(data.error);
        }
        let rawReply = data?.response || data?.message?.content || "";
        const reply = rawReply.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
        if (reply) {
          options?.onChunk?.(reply.replace(/\[ACTION:[^\]]+\]/g, "").trim());
          return reply;
        }
      } catch (genErr: any) {
        throw new Error(`Ollama error (${model}): ${chatErr?.message || genErr?.message || "unreachable"}`);
      }
      throw new Error(`Ollama (${model}) returned empty response: ${chatErr?.message || "empty"}`);
    }

    throw new Error(`Ollama local error: Model ${model} gave no output.`);
  }

  public async askGemini(userPrompt: string, options?: GeminiAskOptions): Promise<string> {
    return this.askAngelBrain(userPrompt, options);
  }

  public async askAngelBrain(
    userPrompt: string,
    options?: GeminiAskOptions
  ): Promise<string> {
    const startTime = performance.now();
    const classification = classifyPromptIntent(userPrompt);
    const hasTamilScript = /[\u0B80-\u0BFF]/.test(userPrompt);
    const isTamilConversation = hasTamilScript || classification === "Tamil/Tanglish";
    const isScreenVisionQuery =
      /look at (?:my )?screen|what(?:'s| is) on my screen|see my screen|fix this error|screen error|error on my screen|summarize this page|இந்த\s*ஸ்கிரீனைப்\s*பார்|ஸ்கிரீன்.*பார்|திரை|திரையைப் பார்|என்ன இருக்கு/i.test(
        userPrompt
      );

    // 0. Smart LRU Cache (<5ms resolution for non-dynamic queries)
    const cachedResponse =
      options?.skipCache || options?.screenBase64 || isScreenVisionQuery ? null : brainCache.get(userPrompt);
    if (cachedResponse) {
      this.lastDiagnostics = {
        selectedBrain: "Smart LRU Cache (<5ms)",
        classification,
        cacheHit: true,
        failoverRecoveryCount: 0,
        latencyMs: Math.round(performance.now() - startTime),
      };
      options?.onChunk?.(cachedResponse);
      if (options?.onFirstSentence) {
        options.onFirstSentence(cachedResponse);
      }
      return cachedResponse;
    }

    // 1. Skill Forge check
    if (/create skill|new skill|forge skill|புதிய திறன்|பிளகின் உருவாக்கு/i.test(userPrompt)) {
      const forgeRes = await this.forgeSkill(userPrompt);
      return forgeRes.message;
    }

    // 2. Screen Vision query check
    let screenImageBase64 = options?.screenBase64;
    if (!screenImageBase64 && isScreenVisionQuery) {
      try {
        screenImageBase64 = await invoke<string>("capture_screen_base64");
      } catch (e) {
        throw new Error(`Screen capture failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    const providers = loadAIProviders();
    const geminiProvider = providers.find((p) => p.id === "gemini");
    const configuredGeminiKey = [
      ...extractKeysList(geminiProvider?.apiKey || ""),
      ...extractKeysList(localStorage.getItem("angel_gemini_key") || ""),
      ...extractKeysList(localStorage.getItem("gemini_api_key") || ""),
      ...extractKeysList(loadAngelConfig().geminiKey),
    ].find((key) => key.trim().length > 0);
    const hasGeminiApiKey = Boolean(configuredGeminiKey);
    const activeProviderId = localStorage.getItem("angel_active_provider") || "";
    const activeModel = localStorage.getItem("angel_primary_model") || "Auto";
    const autoFailover = localStorage.getItem("angel_ai_failover") !== "false";
    const temperature = parseFloat(localStorage.getItem("angel_brain_temperature") || "0.7");
    const rawCustomPrompt = (localStorage.getItem("angel_custom_system_prompt") || "").trim();
    const sanitizedCustomPrompt =
      rawCustomPrompt && !/Windows 11 desktop/i.test(rawCustomPrompt) ? rawCustomPrompt : "";
    const baseSystemInstruction =
      options?.systemInstructionOverride?.trim() ||
      sanitizedCustomPrompt ||
      getPlatformSystemInstruction();
    const localTimestamp = `${new Date().toLocaleString()} (${new Date().toString()})`;
    const honestyDirective =
      "STRICT HONESTY & ZERO-HALLUCINATION RULE: Never fabricate actions, fake file saves, fake folder paths, or imaginary results. You may ONLY state that a task is completed when an actual tool/function executed and returned real output. If you cannot perform a requested action directly or if a required API key, webhook, or tool is missing, honestly state in clear Tamil/English: (1) what you can and cannot do right now, and (2) the exact tool, API key, or setup step needed to enable it.";
    const withClock = `${baseSystemInstruction}\n\n${honestyDirective}\n\nCURRENT LOCAL SYSTEM DATE & TIME: ${localTimestamp}`;
    const systemInstruction = hasTamilScript || classification === "Tamil/Tanglish"
      ? `${withClock}\n\nAlways reply in natural, clear, direct Tamil or Tanglish. Never output broken/garbled Tamil sentences. Answer the user's question directly in 2–4 concise sentences.\n\nSTRICT TAMIL / TANGLISH RESPONSE LOCK: The user wrote or spoke in Tamil, Tanglish, or Manglish (mixed with English technical words like Project Angel, meeting, error, file, update, status, screen, voice, mic). Seamlessly understand all mixed words and reply naturally in clear Tamil using English technical terms where appropriate. Do NOT add unsolicited full-sentence English translations.`
      : `${withClock}\n\nAnswer the user's question directly in 2–4 concise sentences.`;

    // 1. Prioritize explicitly selected provider (e.g., "ollama", "gemini", "groq", "openrouter")
    const normalizedProviderId = activeProviderId.includes("::")
      ? activeProviderId.split("::")[0]
      : activeProviderId;
    let targetProvider: AIProviderConfig | undefined;
    if (normalizedProviderId && normalizedProviderId !== "auto") {
      targetProvider = providers.find((p) => p.id === normalizedProviderId);
    }
    if (!targetProvider && activeModel !== "Auto" && activeModel !== "auto-smart") {
      targetProvider = providers.find(
        (p) =>
          p.id === activeModel ||
          p.name.toLowerCase() === activeModel.toLowerCase() ||
          p.defaultModel === activeModel ||
          (p.availableModels && p.availableModels.includes(activeModel))
      );
    }
    if (!targetProvider) {
      targetProvider = providers.find((p) => p.id === "auto") || providers[0];
    }

    // Ensure selected provider uses activeModel if it belongs to this provider, or auto-picks a healthy model
    const resolveEffectiveProvider = (p: AIProviderConfig): AIProviderConfig => {
      const avail = (p.availableModels || []).filter(
        (model) => model && (!isGeminiModelName(model) || isGemini3OrNewerModel(model))
      );
      let chosenModel = p.defaultModel;
      if (
        !screenImageBase64 &&
        targetProvider &&
        p.id === targetProvider.id &&
        activeModel &&
        activeModel !== "Auto" &&
        activeModel !== "auto-smart" &&
        activeModel !== p.id &&
        (avail.length === 0 || avail.includes(activeModel) || activeModel === p.defaultModel)
      ) {
        chosenModel = activeModel;
      }
      if (!chosenModel || (avail.length > 0 && !avail.includes(chosenModel))) {
        chosenModel = avail[0] || p.defaultModel || p.id;
      }
      return chosenModel !== p.defaultModel ? { ...p, defaultModel: chosenModel } : p;
    };

    // Dynamic Intent-based routing order (Cloud first for fast online response, Ollama offline fallback)
    let priorityOrder = [
      "gemini",
      "antigravity",
      "groq",
      "freellmapi",
      "openrouter",
      "deepseek",
      "openai",
      "anthropic",
      "github",
      "ollama",
      "local_lmstudio",
    ];

    if (classification === "Quick Lookup") {
      priorityOrder = ["gemini", "antigravity", "groq", "freellmapi", "openrouter", "deepseek", "openai", "anthropic", "github", "ollama", "local_lmstudio"];
    } else if (classification === "Code / Reverse-Engineering") {
      priorityOrder = ["gemini", "antigravity", "groq", "deepseek", "freellmapi", "openrouter", "openai", "anthropic", "github", "ollama", "local_lmstudio"];
    } else if (classification === "Defensive Security Audit") {
      priorityOrder = ["gemini", "antigravity", "groq", "anthropic", "openai", "deepseek", "freellmapi", "openrouter", "github", "ollama", "local_lmstudio"];
    } else if (classification === "Tamil/Tanglish") {
      priorityOrder = ["gemini", "antigravity", "groq", "freellmapi", "openrouter", "deepseek", "openai", "anthropic", "github", "ollama", "local_lmstudio"];
    }

    const geminiFallbackKey =
      configuredGeminiKey ||
      providers.find((p) => p.id === "gemini")?.apiKey ||
      localStorage.getItem("angel_gemini_key") ||
      "";

    const isConfigured = (p: AIProviderConfig) => {
      if (!p.enabled) return false;
      if (p.id === "ollama") {
        return Boolean(p.endpoint && p.endpoint.trim());
      }
      if (p.id === "local_lmstudio") {
        const isExplicit = localStorage.getItem("angel_lmstudio_enabled") === "true";
        return Boolean(p.enabled && isExplicit && p.endpoint && p.endpoint.trim() && p.status === "verified");
      }
      if (p.id === "antigravity") {
        return extractKeysList(p.apiKey).length > 0 || extractKeysList(geminiFallbackKey).length > 0;
      }
      if (p.id === "gemini") {
        return extractKeysList(p.apiKey).length > 0 || extractKeysList(geminiFallbackKey).length > 0;
      }
      return extractKeysList(p.apiKey).length > 0;
    };

    const executionList: AIProviderConfig[] = [];
    const isExplicitOffline = targetProvider.category === "local";

    if (screenImageBase64) {
      if (hasGeminiApiKey && geminiProvider) {
        executionList.push({
          ...geminiProvider,
          apiKey: configuredGeminiKey || geminiProvider.apiKey,
          defaultModel: DEFAULT_GEMINI_MODEL,
        });
      } else {
        throw new Error(
          "Screen Vision requires a Google Gemini API key. Configure your Gemini key in Menu -> AI Brain."
        );
      }
    }
    if (screenImageBase64) {
      // Vision requests must stay on a model that accepts image input.
    } else if (executionList.length === 0 && targetProvider.id === "auto") {
      for (const pid of priorityOrder) {
        const found = providers.find((p) => p.id === pid);
        if (found && isConfigured(found)) {
          executionList.push(found);
        }
      }
    } else if (executionList.length === 0) {
      if (targetProvider.category === "cloud" && !isConfigured(targetProvider)) {
        throw new Error(
          `${targetProvider.name} (Cloud Brain) requires an API key. Add your key in Menu -> AI Brain.`
        );
      }
      executionList.push(targetProvider);
      if (autoFailover) {
        for (const pid of priorityOrder) {
          if (pid !== targetProvider.id) {
            const found = providers.find((p) => p.id === pid);
            if (found && isConfigured(found)) {
              executionList.push(found);
            }
          }
        }
      }
    }

    if (!screenImageBase64 && hasGeminiApiKey && !isExplicitOffline && geminiProvider) {
      const preferredGemini: AIProviderConfig = {
        ...geminiProvider,
        apiKey: configuredGeminiKey || geminiProvider.apiKey,
        defaultModel: DEFAULT_GEMINI_MODEL,
      };
      for (let i = executionList.length - 1; i >= 0; i--) {
        if (executionList[i].id === "gemini") executionList.splice(i, 1);
      }
      executionList.unshift(preferredGemini);
    }

    if (executionList.length === 0) {
      const anyEnabled = providers.filter((p) => p.id !== "auto" && p.enabled && isConfigured(p));
      executionList.push(...anyEnabled);
    }

    // Lock Main Angel (non-explicit-offline) strictly to Online Cloud Brain (never tiny 1.4b/local GGUF models)
    if (!isExplicitOffline) {
      for (let i = executionList.length - 1; i >= 0; i--) {
        if (executionList[i].category === "local" || executionList[i].id === "ollama" || executionList[i].id === "local_lmstudio") {
          executionList.splice(i, 1);
        }
      }
      if (executionList.length === 0 && hasGeminiApiKey && geminiProvider) {
        executionList.push({
          ...geminiProvider,
          apiKey: configuredGeminiKey || geminiProvider.apiKey,
          defaultModel: DEFAULT_GEMINI_MODEL,
        });
      }
      if (executionList.length === 0) {
        throw new Error(
          "Main Angel requires an Online Cloud Brain (Google Gemini API key). Configure your Gemini key in Menu -> AI Brain."
        );
      }
    }

    const isAutoRouting = targetProvider.id === "auto" || autoFailover;
    let lastError: any = null;
    let failoverRecoveryCount = 0;

    for (let i = 0; i < executionList.length; i++) {
      const resolvedProvider = resolveEffectiveProvider(executionList[i]);
      const provider =
        !isExplicitOffline && hasGeminiApiKey && resolvedProvider.id === "gemini"
          ? {
              ...resolvedProvider,
              apiKey: configuredGeminiKey || resolvedProvider.apiKey,
              defaultModel: DEFAULT_GEMINI_MODEL,
            }
          : resolvedProvider;
      if (
        isTamilConversation &&
        hasGeminiApiKey &&
        /(?:^|[^0-9])1\.4b(?:$|[^0-9])/i.test(provider.defaultModel)
      ) {
        continue;
      }
      try {
        let fullText = "";

        if (provider.id === "gemini") {
          fullText = await this.queryGemini(provider, userPrompt, screenImageBase64, systemInstruction, options);
        } else if (provider.id === "antigravity") {
          const effectiveKey = extractKeysList(provider.apiKey).length > 0 ? provider.apiKey : geminiFallbackKey;
          const effectiveProvider = { ...provider, apiKey: effectiveKey };
          if (!effectiveProvider.endpoint || effectiveProvider.endpoint.includes("generativelanguage.googleapis.com")) {
            fullText = await this.queryGemini(effectiveProvider, userPrompt, screenImageBase64, systemInstruction, options);
          } else {
            fullText = await this.queryOpenAICompatible(effectiveProvider, userPrompt, systemInstruction, temperature, options);
          }
        } else if (provider.id === "anthropic") {
          fullText = await this.queryAnthropic(provider, userPrompt, systemInstruction, temperature, options);
        } else if (provider.id === "ollama") {
          fullText = await this.queryOllama(
            provider,
            userPrompt,
            screenImageBase64,
            systemInstruction,
            temperature,
            options
          );
        } else {
          fullText = await this.queryOpenAICompatible(provider, userPrompt, systemInstruction, temperature, options);
        }

        if (fullText && fullText.trim()) {
          // Parse & execute sequential action tags (if tool calling is enabled)
          await this.executeActionTags(fullText);

          const cleanReply = fullText.replace(/\[ACTION:[^\]]+\]/g, "").trim();

          options?.onChunk?.(cleanReply);
          if (options?.onFirstSentence && cleanReply) {
            options.onFirstSentence(cleanReply);
          }

          if (/remember|ஞாபகம்|நினைவில்/i.test(userPrompt)) {
            this.saveFact("learned_rule", `rule_${Date.now()}`, userPrompt);
          }

          // Cache in SmartLruCache
          brainCache.set(userPrompt, cleanReply);

          this.lastDiagnostics = {
            selectedBrain: provider.name,
            classification,
            cacheHit: false,
            failoverRecoveryCount,
            latencyMs: Math.round(performance.now() - startTime),
          };

          incrementUsageTelemetry("prompt", Math.round(userPrompt.length * 0.75 + fullText.length * 0.75));
          return cleanReply;
        }
      } catch (err: any) {
        lastError = err;
        failoverRecoveryCount++;
        console.warn(`Provider ${provider.name} failed (${err?.message || err}). Cascading to next provider...`);
        if (!isAutoRouting) break;
      }
    }

    return `மன்னிக்கவும் ராஜா, AI மாதிரிகளுடன் தொடர்பு கொள்ள முடியவில்லை (${lastError?.message || "All providers unreachable"}). Please check your API keys or local server settings in the Menu Control Center.`;
  }
}

export const cloudBrain = new CloudBrainService();

export interface VerifiedDashboardModel {
  id: string;
  providerId: string;
  label: string;
  category: "router" | "online" | "offline";
  modelId: string;
}

/**
 * Dynamically populates the main dashboard model selector strictly from configured / verified providers
 * (e.g., Auto Smart Router, Gemini live-discovered models, Groq, OpenRouter, Claude, Ollama, FreeLLMAPI),
 * ensuring dead or unconfigured models are never shown as broken defaults.
 */
export function getVerifiedDashboardModels(): VerifiedDashboardModel[] {
  const providers = loadAIProviders();
  const cfg = loadAngelConfig();
  const list: VerifiedDashboardModel[] = [
    {
      id: "auto",
      providerId: "auto",
      label: "Auto Smart Router (Online + Offline)",
      category: "router",
      modelId: "auto-smart",
    },
  ];

  for (const p of providers) {
    if (p.id === "auto") continue;
    const isLocal = p.category === "local";
    if (!p.enabled && !isLocal) continue;
    const hasKey =
      extractKeysList(p.apiKey).length > 0 ||
      ((p.id === "gemini" || p.id === "antigravity") && Boolean(cfg.geminiKey?.trim()));
    const isVerified = p.status === "verified" || p.status === "ready" || p.status === "local_ready";

    if ((isLocal && (p.enabled || p.id === "ollama" || p.id === "freellmapi")) || hasKey || isVerified) {
      const healthyAvail = (p.availableModels || []).filter(
        (model) => model && (!isGeminiModelName(model) || isGemini3OrNewerModel(model))
      );
      let primaryModel = p.defaultModel;
      if (!primaryModel || (healthyAvail.length > 0 && !healthyAvail.includes(primaryModel))) {
        primaryModel = healthyAvail[0] || p.defaultModel || p.id;
      }

      const category: "online" | "offline" = isLocal ? "offline" : "online";
      list.push({
        id: p.id,
        providerId: p.id,
        label: `${p.name} (${primaryModel})`,
        category,
        modelId: primaryModel,
      });

      // Include additional live-discovered / available models for quick switching
      const extras = healthyAvail.filter((m) => m !== primaryModel).slice(0, 4);
      for (const extraModel of extras) {
        list.push({
          id: `${p.id}::${extraModel}`,
          providerId: p.id,
          label: `${p.name} (${extraModel})`,
          category,
          modelId: extraModel,
        });
      }
    }
  }

  return list;
}
