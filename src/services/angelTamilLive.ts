import { BrainOverview, angelAgentClient } from "./angelAgentClient";
import {
  CloudBrainService,
  DEFAULT_GEMINI_MODEL,
  extractKeysList,
  isGemini3OrNewerModel,
  loadAIProviders,
  loadAngelConfig,
} from "./cloudBrain";

export type GoogleLiveStatus = "Live Connected" | "Connecting" | "Fallback / Ready";

export const GEMINI_LIVE_MODELS = [
  { id: "gemini-3.8-live", label: "Gemini 3.8 Live (Real-Time Voice)" },
  { id: DEFAULT_GEMINI_MODEL, label: "Gemini 3 Flash (Preview)" },
  { id: "gemini-3.5-pro", label: "Gemini 3.5 Pro" },
  { id: "gemini-3-pro", label: "Gemini 3 Pro" },
] as const;

const GEMINI_LIVE_MODEL_KEY = "angel_gemini_live_model";
const DEFAULT_GEMINI_LIVE_MODEL = GEMINI_LIVE_MODELS[0].id;

export function getGeminiLiveModel(): string {
  const saved = localStorage.getItem(GEMINI_LIVE_MODEL_KEY) || "";
  if (isGemini3OrNewerModel(saved)) return saved;
  localStorage.setItem(GEMINI_LIVE_MODEL_KEY, DEFAULT_GEMINI_LIVE_MODEL);
  return DEFAULT_GEMINI_LIVE_MODEL;
}

export function setGeminiLiveModel(model: string): void {
  const clean = isGemini3OrNewerModel(model) ? model.trim() : DEFAULT_GEMINI_LIVE_MODEL;
  localStorage.setItem(GEMINI_LIVE_MODEL_KEY, clean);
  window.dispatchEvent(new CustomEvent("angel-google-live-status", { detail: { model: clean } }));
}

export function isGoogleLiveModeEnabled(): boolean {
  return localStorage.getItem("angel_google_live_enabled") !== "false";
}

export function setGoogleLiveModeEnabled(enabled: boolean) {
  localStorage.setItem("angel_google_live_enabled", enabled.toString());
  window.dispatchEvent(
    new CustomEvent("angel-google-live-status", {
      detail: { enabled, hasKey: Boolean(resolveExistingGeminiApiKey()) },
    })
  );
}

export interface TamilLiveProposal {
  kind: "write_workspace" | "write_research" | "run_shell";
  target: string;
  content?: string;
  reasonTa: string;
}

export interface TamilLiveTurnResult {
  replyTa: string;
  proposal?: TamilLiveProposal;
  usedLiveWs: boolean;
}

export function resolveExistingGeminiApiKey(): string {
  try {
    const providers = loadAIProviders();
    const geminiProv = providers.find((p) => p.id === "gemini");
    const gemKeys = geminiProv ? extractKeysList(geminiProv.apiKey) : [];
    if (gemKeys.length > 0) return gemKeys[0];

    const antiProv = providers.find((p) => p.id === "antigravity");
    const antiKeys = antiProv ? extractKeysList(antiProv.apiKey) : [];
    if (antiKeys.length > 0) return antiKeys[0];
  } catch {}

  const cfgKey = loadAngelConfig().geminiKey?.trim();
  if (cfgKey) return cfgKey;

  return localStorage.getItem("angel_gemini_key")?.trim() || "";
}

export function getTamilNaduDateTimeString(): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(new Date());
  } catch {
    return new Date().toLocaleString();
  }
}

async function fetchKoduvaiWeatherContext(): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch("https://wttr.in/Koduvai,Tamil+Nadu?format=j1", {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data?.current_condition?.[0];
    const hourly = data?.weather?.[0]?.hourly?.[0];
    const temp = cur?.temp_C ?? "--";
    const feels = cur?.FeelsLikeC ?? temp;
    const desc = cur?.weatherDesc?.[0]?.value ?? "Clear";
    const humidity = cur?.humidity ?? "--";
    const wind = cur?.windspeedKmph ?? "--";
    const rainChance = hourly?.chanceofrain ?? "--";
    return `Koduvai, Tamil Nadu Live Weather: ${temp}°C (Feels like ${feels}°C), ${desc}, Humidity ${humidity}%, Wind ${wind} km/h, Rain Chance ${rainChance}%.`;
  } catch {
    return "Koduvai, Tamil Nadu Live Weather: Offline or unreachable right now (advise checking internet connection).";
  } finally {
    clearTimeout(timer);
  }
}

export function buildTamilSystemPrompt(brain?: BrainOverview | null, extraContext?: string): string {
  const agents = brain?.agents_md ? brain.agents_md.slice(0, 650) : "";
  const ctx = brain?.context_index ? brain.context_index.slice(0, 650) : "";
  const researchList = brain?.research_files?.length ? brain.research_files.join(", ") : "none";
  const nowIst = getTamilNaduDateTimeString();

  return `நீங்கள் ஏஞ்சல் AI (Project Angel) — தமிழில் பேசும் மற்றும் உதவும் புத்திசாலி டெஸ்க்டாப் துணை.
கட்டாய விதிகள்:
1. பயனர் தமிழ் அல்லது தங்கிலீஷ் (file, folder, build, weather, time, API, voice போன்ற தொழில்நுட்பச் சொற்களுடன்) பேசுவார்.
2. எப்போதும் 100% தெளிவான, இயல்பான தமிழ் மொழியில் (Tamil Unicode) மட்டுமே பதில் அளிக்கவும். பயனர் ஆங்கிலத்தில் கேட்டால் தவிர ஆங்கிலத்தில் பதில் அளிக்கவோ ஆங்கில மொழிபெயர்ப்பு சேர்க்கவோ கூடாது.
3. தற்போதைய உண்மையான நேரம் (Asia/Kolkata, தமிழ்நாடு): ${nowIst}
4. _raw/ கோப்புறை படிக்க மட்டுமே (read-only). எந்தக் கோப்பு மாற்றமும் _research/ அல்லது workspace கோப்புகளில் அனுமதி (Approval) பெற்ற பிறகே செய்யப்படும்.
5. கோப்பு எழுத, _research/ குறிப்பு சேமிக்க, அல்லது shell command இயக்க வேண்டுமானால், பதிலின் இறுதியில் JSON மட்டும் சேர்க்கவும்:
   {"action":"write_research"|"write_workspace"|"run_shell","target":"<path or command>","content":"<optional content>","reason_ta":"<தமிழ் விளக்கம்>"}

SECOND BRAIN CONTEXT:
- Research Files: ${researchList}
${agents ? `\n[AGENTS.md]\n${agents}` : ""}
${ctx ? `\n[_context/index.md]\n${ctx}` : ""}
${extraContext ? `\n[LIVE SYSTEM & LOCAL CONTEXT]\n${extraContext}` : ""}`;
}

function parseActionProposal(rawText: string): { cleanTa: string; proposal?: TamilLiveProposal } {
  const match = rawText.match(/\{[\s\S]*"action"\s*:\s*"(write_research|write_workspace|run_shell)"[\s\S]*\}/);
  if (!match) {
    return { cleanTa: rawText.trim() };
  }
  try {
    const parsed = JSON.parse(match[0]);
    const cleanTa = rawText.replace(match[0], "").trim();
    return {
      cleanTa:
        cleanTa ||
        parsed.reason_ta ||
        "இந்த செயலை இயக்க உங்கள் அனுமதி தேவை.",
      proposal: {
        kind: parsed.action,
        target: String(parsed.target || ""),
        content: typeof parsed.content === "string" ? parsed.content : undefined,
        reasonTa: String(parsed.reason_ta || "செயல் அனுமதி கோரிக்கை"),
      },
    };
  } catch {
    return { cleanTa: rawText.trim() };
  }
}

export class AngelTamilLiveClient {
  private ws: WebSocket | null = null;
  private brainService = new CloudBrainService();
  private status: GoogleLiveStatus = "Fallback / Ready";

  public hasLiveApiKey(): boolean {
    return Boolean(resolveExistingGeminiApiKey());
  }

  public getStatus(): GoogleLiveStatus {
    return this.status;
  }

  private setStatus(next: GoogleLiveStatus) {
    this.status = next;
    window.dispatchEvent(
      new CustomEvent("angel-google-live-status", {
        detail: {
          status: next,
          enabled: isGoogleLiveModeEnabled(),
          hasKey: this.hasLiveApiKey(),
        },
      })
    );
  }

  public disconnectLiveSocket() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.setStatus("Fallback / Ready");
  }

  public sendBargeInInterrupt() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ clientContent: { turnComplete: true } }));
      } catch {}
    }
  }

  public connectGeminiLiveWebSocket(
    onPcm24kAudio?: (base64Pcm: string) => void,
    onTextChunk?: (text: string) => void
  ): boolean {
    if (!isGoogleLiveModeEnabled()) {
      this.setStatus("Fallback / Ready");
      return false;
    }
    const apiKey = resolveExistingGeminiApiKey();
    if (!apiKey) {
      this.setStatus("Fallback / Ready");
      return false;
    }

    this.disconnectLiveSocket();
    this.setStatus("Connecting");
    try {
      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
        apiKey
      )}`;
      const ws = new WebSocket(wsUrl);
      ws.onopen = async () => {
        this.setStatus("Live Connected");
        const brain = await angelAgentClient.getSecondBrainOverview().catch(() => null);
        ws.send(
          JSON.stringify({
            setup: {
              model: `models/${getGeminiLiveModel()}`,
              generationConfig: { responseModalities: ["AUDIO", "TEXT"] },
              systemInstruction: { parts: [{ text: buildTamilSystemPrompt(brain) }] },
            },
          })
        );
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || "{}"));
          const parts = msg?.serverContent?.modelTurn?.parts || [];
          for (const p of parts) {
            if (p.text && onTextChunk) onTextChunk(p.text);
            if (p.inlineData?.data && onPcm24kAudio) onPcm24kAudio(p.inlineData.data);
          }
        } catch {}
      };
      ws.onerror = () => this.disconnectLiveSocket();
      ws.onclose = () => {
        this.ws = null;
        this.setStatus("Fallback / Ready");
      };
      this.ws = ws;
      return true;
    } catch {
      this.setStatus("Fallback / Ready");
      return false;
    }
  }

  public sendPcm16kChunk(base64Pcm16k: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: base64Pcm16k }],
            },
          })
        );
      } catch {}
    }
  }

  public async processTamilInstruction(
    tamilPrompt: string,
    onStream?: (partialTa: string) => void
  ): Promise<TamilLiveTurnResult> {
    const needsWeather =
      /கிளைமேட்|வானிலை|மழை|வெயில்|weather|climate|rain|temperature|forecast|koduvai|கொடுவாய்/i.test(
        tamilPrompt
      );
    const [brain, weatherCtx] = await Promise.all([
      angelAgentClient.getSecondBrainOverview().catch(() => null),
      needsWeather ? fetchKoduvaiWeatherContext() : Promise.resolve(""),
    ]);

    const sysPrompt = buildTamilSystemPrompt(brain, weatherCtx);
    const fullPrompt = `${sysPrompt}\n\nபயனர் கட்டளை (Tamil / Tanglish):\n${tamilPrompt}`;

    const raw = await this.brainService.askGemini(fullPrompt, {
      onChunk: (chunk) => {
        const cleaned = chunk.replace(/\{[\s\S]*"action"[\s\S]*$/m, "").trim();
        if (cleaned) onStream?.(cleaned);
      },
    });

    const parsed = parseActionProposal(raw);
    return {
      replyTa: parsed.cleanTa,
      proposal: parsed.proposal,
      usedLiveWs: Boolean(this.ws && this.ws.readyState === WebSocket.OPEN),
    };
  }
}
