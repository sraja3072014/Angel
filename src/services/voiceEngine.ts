import { GoogleGenAI } from "@google/genai";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { DEFAULT_GEMINI_MODEL, loadAngelConfig } from "./cloudBrain";
import { canUseNativeAndroidTts, speakWithCapacitorTts, stopCapacitorTts } from "./ttsService";

export interface AngelVoiceConfig {
  preferredMic: string;
  vadTimeout: number; // 800 - 2500ms, default 1400
  languageMode: "auto" | "ta-IN" | "en-IN"; // default "auto"
  ttsEngine: "edge" | "multimodal" | "webspeech" | "piper_sapi"; // default "edge"
  voicePersona:
    | "Aoede"
    | "ta-IN-PallaviNeural"
    | "Kore"
    | "en-IN-NeerjaNeural"
    | "ta-IN-ValluvarNeural"
    | "Fenrir"
    | "Puck"
    | "en-IN-PrabhatNeural"
    | "en-GB-SoniaNeural"; // default "Aoede"
  voiceGender: "female" | "male"; // default "female"
  volume: number; // 0 - 100, default 85
  voiceOutputBoost?: number; // 50 - 200%, default 160
  micInputGain?: number; // 50 - 200%, default 130
  speed: number; // 0.5 - 2.0, default 1.0
  pitch: number; // -20 - +20, default 0
  voiceCloneProvider?: "none" | "elevenlabs" | "fish_audio" | "cartesia" | "sarvam";
  voiceCloneId?: string;
  voiceCloneApiKey?: string;
  voiceCloneEndpoint?: string;
  voiceRefName?: string;
}

export const VOICE_PERSONAS = {
  Aoede: {
    voiceId: "Aoede",
    gender: "female",
    language: "en-IN",
    preferredVoiceName: "Aoede",
    pitch: 1.05,
    rate: 1.0,
  },
  "ta-IN-PallaviNeural": {
    voiceId: "ta-IN-PallaviNeural",
    gender: "female",
    language: "ta-IN",
    preferredVoiceName: "Pallavi",
    pitch: 1.2,
    rate: 0.93,
  },
  Kore: {
    voiceId: "Kore",
    gender: "female",
    language: "en-IN",
    preferredVoiceName: "Kore",
    pitch: 1.28,
    rate: 1.12,
  },
  "en-IN-NeerjaNeural": {
    voiceId: "en-IN-NeerjaNeural",
    gender: "female",
    language: "en-IN",
    preferredVoiceName: "Neerja",
    pitch: 0.88,
    rate: 0.95,
  },
  "ta-IN-ValluvarNeural": {
    voiceId: "ta-IN-ValluvarNeural",
    gender: "male",
    language: "ta-IN",
    preferredVoiceName: "Valluvar",
    pitch: 0.85,
    rate: 0.95,
  },
  Fenrir: {
    voiceId: "Fenrir",
    gender: "male",
    language: "en-IN",
    preferredVoiceName: "Fenrir",
    pitch: 0.7,
    rate: 0.9,
  },
  Puck: {
    voiceId: "Puck",
    gender: "male",
    language: "en-IN",
    preferredVoiceName: "Puck",
    pitch: 1.14,
    rate: 1.1,
  },
  "en-IN-PrabhatNeural": {
    voiceId: "en-IN-PrabhatNeural",
    gender: "male",
    language: "en-IN",
    preferredVoiceName: "Prabhat",
    pitch: 0.96,
    rate: 1.0,
  },
} as const;

export type VoicePersonaId = keyof typeof VOICE_PERSONAS;

export const DEFAULT_VOICE_REF_PATH = "/assets/Voice/angel_voice_ref.wav";

export const DEFAULT_VOICE_CONFIG: AngelVoiceConfig = {
  preferredMic: "default",
  vadTimeout: 1400,
  languageMode: "auto",
  ttsEngine: "edge",
  voicePersona: "Aoede",
  voiceGender: "female",
  volume: 85,
  voiceOutputBoost: 160,
  micInputGain: 130,
  speed: 1.0,
  pitch: 0,
  voiceCloneProvider: "none",
  voiceCloneId: "",
  voiceCloneApiKey: "",
  voiceCloneEndpoint: "",
  voiceRefName: "angel_voice_ref.wav",
};

export function loadAngelVoiceConfig(): AngelVoiceConfig {
  try {
    const raw = localStorage.getItem("angel_voice_config");
    const parsed = raw ? JSON.parse(raw) : {};
    const boostRaw = Number(localStorage.getItem("angel_voice_output_boost"));
    const micGainRaw = Number(localStorage.getItem("angel_mic_input_gain"));
    return {
      ...DEFAULT_VOICE_CONFIG,
      ...parsed,
      ...(Number.isFinite(boostRaw) && boostRaw >= 50 ? { voiceOutputBoost: boostRaw } : {}),
      ...(Number.isFinite(micGainRaw) && micGainRaw >= 50 ? { micInputGain: micGainRaw } : {}),
    };
  } catch {}
  return DEFAULT_VOICE_CONFIG;
}

export function saveAngelVoiceConfig(cfg: AngelVoiceConfig) {
  try {
    localStorage.setItem("angel_voice_config", JSON.stringify(cfg));
    localStorage.setItem("angel_vad_silence_ms", cfg.vadTimeout.toString());
    localStorage.setItem("angel_voice_engine", cfg.ttsEngine);
    if (typeof cfg.voiceOutputBoost === "number") {
      localStorage.setItem("angel_voice_output_boost", String(cfg.voiceOutputBoost));
    }
    if (typeof cfg.micInputGain === "number") {
      localStorage.setItem("angel_mic_input_gain", String(cfg.micInputGain));
    }
  } catch (e) {
    console.warn("Failed to save voice config:", e);
  }
}

export class AngelVoiceEngine {
  private isConversationActive = false;
  private isSpeaking = false;
  private isMuted = false;
  private isWakeWordEnabled = false;

  public isCurrentlySpeaking(): boolean {
    return this.isSpeaking;
  }

  private currentAudio: HTMLAudioElement | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private vadAnimationId: number | null = null;

  private speechRecognition: any = null;
  private currentSpeechSessionId = 0;
  private lastSpokenHash = "";
  private lastSpokenAt = 0;
  private completedTurnIds = new Set<string>();

  private onWakeDetected?: () => void;
  private onCommandRecognized: (text: string) => void;
  private onStatusChange: (status: string, listening: boolean) => void;
  private onAudioLevelChange?: (level: number) => void;

  constructor(
    first?: (() => void) | ((text: string) => void),
    second?: ((text: string) => void) | ((status: string, listening: boolean) => void),
    third?: ((status: string, listening: boolean) => void) | ((level: number) => void),
    fourth?: (level: number) => void
  ) {
    if (typeof fourth === "function") {
      this.onWakeDetected = first as () => void;
      this.onCommandRecognized = second as (text: string) => void;
      this.onStatusChange = third as (status: string, listening: boolean) => void;
      this.onAudioLevelChange = fourth;
    } else if (typeof third === "function") {
      this.onWakeDetected = first as () => void;
      this.onCommandRecognized = second as (text: string) => void;
      this.onStatusChange = third as (status: string, listening: boolean) => void;
    } else if (typeof second === "function") {
      this.onCommandRecognized = (first || (() => {})) as (text: string) => void;
      this.onStatusChange = second as (status: string, listening: boolean) => void;
    } else {
      this.onCommandRecognized = () => {};
      this.onStatusChange = () => {};
    }

    this.isMuted = localStorage.getItem("angel_voice_muted") === "true";
    this.initSpeechRecognition();
  }

  public setAudioLevelCallback(cb: (level: number) => void) {
    this.onAudioLevelChange = cb;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      this.stopSpeaking();
    }
  }

  public stopSpeaking() {
    this.currentSpeechSessionId++;
    this.isSpeaking = false;
    try {
      invoke("stop_native_tts").catch(() => {});
    } catch {}
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {}
      this.currentAudio = null;
    }
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    void stopCapacitorTts();
  }

  private initSpeechRecognition() {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      this.speechRecognition = new SpeechRec();
      this.speechRecognition.continuous = true;
      this.speechRecognition.interimResults = true;

      const voiceCfg = loadAngelVoiceConfig();
      this.speechRecognition.lang = voiceCfg.languageMode === "en-IN" ? "en-IN" : "ta-IN";

      this.speechRecognition.onresult = (event: any) => {
        const lastIndex = event.results.length - 1;
        const heard = event.results[lastIndex][0].transcript.toLowerCase().trim();

        // Fast Interrupt detection
        if (/^(stop|wait|நிறுத்து|போதும்|அமைதி|quiet|pause)$/i.test(heard)) {
          this.stopSpeaking();
          this.stopRecording();
          return;
        }

        if (!this.isWakeWordEnabled || this.isSpeaking) return;

        if (heard.includes("hey angel") || heard.includes("angel") || heard.includes("ஏஞ்சல்")) {
          const cleaned = heard.replace(/hey angel|angel|ஏஞ்சல்/gi, "").trim();
          this.onWakeDetected?.();

          if (cleaned.length > 2) {
            this.onCommandRecognized(cleaned);
          } else {
            this.speak("Yes Raja, I am listening.", () => {}, () => {
              this.listenWithVAD(true);
            });
          }
        }
      };

      this.speechRecognition.onend = () => {
        if (this.isWakeWordEnabled && !this.isSpeaking) {
          try {
            this.speechRecognition.start();
          } catch {}
        }
      };
    }
  }

  public toggleWakeWord(): boolean {
    this.isWakeWordEnabled = !this.isWakeWordEnabled;
    if (this.isWakeWordEnabled) {
      try {
        this.speechRecognition?.start();
      } catch {}
      this.onStatusChange("Wake Word Active: Say 'Hey Angel'...", false);
    } else {
      try {
        this.speechRecognition?.stop();
      } catch {}
      this.stopAll();
      this.onStatusChange("Hands-Free Wake OFF", false);
    }
    return this.isWakeWordEnabled;
  }

  public stopAll() {
    this.isConversationActive = false;
    this.stopSpeaking();
    this.stopVAD();

    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      try {
        this.mediaRecorder.stop();
      } catch {}
    }
    this.onAudioLevelChange?.(0);
    this.onStatusChange("Standby.", false);
  }

  /**
   * Smart Real-Time Silence Detection (VAD) with phrase buffering
   */
  public async listenOnce(keepConversationLoop = true) {
    return this.listenWithVAD(keepConversationLoop);
  }

  public async listenWithVAD(keepConversationLoop = true) {
    if (this.isSpeaking) return;
    this.isConversationActive = keepConversationLoop;
    this.onWakeDetected?.();

    const voiceCfg = loadAngelVoiceConfig();
    const isTa = voiceCfg.languageMode !== "en-IN";
    this.onStatusChange(
      isTa
        ? "Listening... (பேசுங்கள்: தமிழ் அல்லது English)"
        : "Listening... (Speak your command)",
      true
    );

    try {
      const constraints: MediaStreamConstraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(voiceCfg.preferredMic && voiceCfg.preferredMic !== "default"
            ? { deviceId: { ideal: voiceCfg.preferredMic } }
            : {}),
        },
      };

      this.audioStream = await navigator.mediaDevices.getUserMedia(constraints);

      // Setup Web Audio API Analyser for VAD
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.audioContext = new AudioCtx();
      const source = this.audioContext.createMediaStreamSource(this.audioStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      source.connect(this.analyser);

      const chunks: BlobPart[] = [];
      this.mediaRecorder = new MediaRecorder(this.audioStream);

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      this.mediaRecorder.onstop = async () => {
        this.stopVAD();
        this.onAudioLevelChange?.(0);
        this.onStatusChange("Processing voice command...", false);

        const audioBlob = new Blob(chunks, { type: "audio/webm" });
        await this.transcribeBlob(audioBlob, "audio/webm");
      };

      this.mediaRecorder.start();

      // Real-time VAD Monitoring with Phrase Buffering
      const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      let userHasSpoken = false;
      let lastSpeechTime = Date.now();
      const SILENCE_TIMEOUT_MS = voiceCfg.vadTimeout || 1400; // default 1400ms
      const MAX_RECORD_LIMIT_MS = 16000; // 16s safety ceiling
      const startTime = Date.now();

      const checkSilence = () => {
        if (!this.analyser || !this.mediaRecorder || this.mediaRecorder.state !== "recording") return;

        this.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        const normalizedLevel = Math.min(1, avg / 128);
        const volumeLevel100 = Math.min(100, Math.round(normalizedLevel * 100));
        this.onAudioLevelChange?.(volumeLevel100);

        const now = Date.now();

        // Energy threshold check (speech detected)
        if (normalizedLevel > 0.07) {
          userHasSpoken = true;
          lastSpeechTime = now;
        }

        // Phrase buffer: finish when user paused longer than SILENCE_TIMEOUT_MS
        if (userHasSpoken && now - lastSpeechTime > SILENCE_TIMEOUT_MS) {
          if (this.mediaRecorder.state === "recording") {
            this.mediaRecorder.stop();
          }
          return;
        }

        // Safety limit reached
        if (now - startTime > MAX_RECORD_LIMIT_MS) {
          if (this.mediaRecorder.state === "recording") {
            this.mediaRecorder.stop();
          }
          return;
        }

        this.vadAnimationId = requestAnimationFrame(checkSilence);
      };

      this.vadAnimationId = requestAnimationFrame(checkSilence);
    } catch (err: any) {
      console.warn("Microphone access error:", err);
      this.onStatusChange("Unable to access the microphone. Please check settings.", false);
      try {
        await this.runRustOfflineMic();
      } catch {
        throw err;
      }
    }
  }

  public isRecording(): boolean {
    return this.mediaRecorder !== null && this.mediaRecorder.state === "recording";
  }

  public stopRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      try {
        this.mediaRecorder.stop();
      } catch {}
    }
    this.stopVAD();
    this.onAudioLevelChange?.(0);
  }

  private stopVAD() {
    if (this.vadAnimationId) {
      cancelAnimationFrame(this.vadAnimationId);
      this.vadAnimationId = null;
    }
    if (this.audioStream) {
      this.audioStream.getTracks().forEach((t) => t.stop());
      this.audioStream = null;
    }
    if (this.audioContext && this.audioContext.state !== "closed") {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    this.analyser = null;
  }

  /**
   * Neural Speech Synthesis (Tamil & English Dual-Route)
   */
  public async speakText(
    text: string,
    onStart?: () => void,
    onEnd?: () => void,
    options?: { turnId?: string; isFirstSentence?: boolean; force?: boolean }
  ): Promise<void> {
    return this.speak(text, onStart, onEnd, options);
  }

  public async speak(
    text: string,
    onStart?: () => void,
    onEnd?: () => void,
    options?: { turnId?: string; isFirstSentence?: boolean; force?: boolean }
  ) {
    if (this.isMuted || localStorage.getItem("angel_voice_muted") === "true") {
      this.stopSpeaking();
      onEnd?.();
      this.resumeListeningIfActive();
      return;
    }

    let cleanText = text
      .replace(/\[ACTION:[^\]]+\]/g, "")
      .replace(/[*#_`]/g, "")
      .replace(/(இரவு|மாலை|மதியம்|காலை)\s+(காலை|மதியம்|மாலை|இரவு|நள்ளிரவு|அதிகாலை|பிற்பகல்)/g, "$1")
      .replace(/பிற்பகல்/g, "மதியம்")
      .replace(/நள்ளிரவு/g, "இரவு")
      .replace(/(இரவு|மாலை|மதியம்|காலை)\s+(காலை|மதியம்|மாலை|இரவு|நள்ளிரவு|அதிகாலை|பிற்பகல்)/g, "$1")
      .trim();

    // If a Tamil time-of-day period is already present, skip any AM/PM or bare-hour period insertions
    const hasTamilPeriod = /(காலை|மதியம்|மாலை|இரவு)/.test(cleanText);
    if (!hasTamilPeriod) {
      cleanText = cleanText
        .replace(/\b(\d{1,2}:\d{2})\s*AM\b/gi, "காலை $1")
        .replace(/\b(\d{1,2}:\d{2})\s*PM\b/gi, "மாலை $1");
    } else {
      cleanText = cleanText.replace(/\b(\d{1,2}(?::\d{2})?)\s*(?:AM|PM)\b/gi, "$1");
    }

    if (!cleanText) {
      onEnd?.();
      this.resumeListeningIfActive();
      return;
    }

    if (!options?.force) {
      if (options?.turnId) {
        if (this.completedTurnIds.has(options.turnId)) {
          onEnd?.();
          return;
        }
        if (!options.isFirstSentence) {
          this.completedTurnIds.add(options.turnId);
          if (this.completedTurnIds.size > 40) {
            const firstKey = this.completedTurnIds.values().next().value;
            if (firstKey) this.completedTurnIds.delete(firstKey);
          }
        }
      }
      const normHash = cleanText.toLowerCase().replace(/\s+/g, " ").slice(0, 180);
      const now = Date.now();
      if (normHash === this.lastSpokenHash && now - this.lastSpokenAt < 5000) {
        onEnd?.();
        return;
      }
      this.lastSpokenHash = normHash;
      this.lastSpokenAt = now;
    }

    this.currentSpeechSessionId++;
    const sessionId = this.currentSpeechSessionId;

    this.isSpeaking = true;
    emit("angel-speech-start", { text: cleanText }).catch(() => {});
    window.dispatchEvent(new CustomEvent("angel-speech-start", { detail: { text: cleanText } }));
    onStart?.();

    try {
      const lower = cleanText.toLowerCase();
      if (lower.includes("welcome raja") && (await this.tryPlayCustomAudio("/voices/welcome.mp3"))) {
        return;
      }

      const voiceCfg = loadAngelVoiceConfig();
      const vol = Math.max(0, Math.min(1, (voiceCfg.volume ?? 85) / 100));
      const rawRate = Math.max(0.7, Math.min(1.5, voiceCfg.speed ?? 0.98));

      // Natural clause-aware segmentation: split on sentence boundaries first,
      // then gently break long clauses (> 95 chars) at commas/semicolons/dashes for natural breathing.
      const rawSentences = cleanText.match(/[^.!?।\n]+[.!?।\n]*/g);
      const baseSentences = rawSentences && rawSentences.length > 0
        ? rawSentences.map((s) => s.trim()).filter((s) => s.length > 0)
        : [cleanText];

      const sentences: string[] = [];
      for (const s of baseSentences) {
        if (s.length <= 95) {
          sentences.push(s);
        } else {
          const clauses = s.match(/[^,;:\u2014\u2013]+[,;:\u2014\u2013]*/g);
          if (clauses && clauses.length > 1) {
            let buf = "";
            for (const c of clauses) {
              if ((buf + " " + c).trim().length > 95 && buf.trim().length > 0) {
                sentences.push(buf.trim());
                buf = c;
              } else {
                buf = (buf + " " + c).trim();
              }
            }
            if (buf.trim()) sentences.push(buf.trim());
          } else {
            sentences.push(s);
          }
        }
      }

      const gender = voiceCfg.voiceGender || (voiceCfg.voicePersona?.includes("Valluvar") || voiceCfg.voicePersona?.includes("Prabhat") ? "male" : "female");

      for (let i = 0; i < sentences.length; i++) {
        if (this.currentSpeechSessionId !== sessionId || this.isMuted) break;
        const sentence = sentences[i];
        const hasTamil = /[\u0B80-\u0BFF]/.test(sentence);
        const targetLang = hasTamil || voiceCfg.languageMode === "ta-IN" ? "ta" : "en-IN";
        // Slightly gentler rate for Tamil scripts to preserve natural syllable cadence
        const persona = VOICE_PERSONAS[voiceCfg.voicePersona as VoicePersonaId];
        const personaRate = persona?.rate ?? rawRate;
        const rate = hasTamil ? Math.max(0.75, personaRate * 0.94) : personaRate;

        // Prewarm / prefetch subsequent sentence in parallel into disk cache
        if (i + 1 < sentences.length) {
          const nextSentence = sentences[i + 1];
          const nextHasTamil = /[\u0B80-\u0BFF]/.test(nextSentence);
          const nextLang = nextHasTamil || voiceCfg.languageMode === "ta-IN" ? "ta" : "en-IN";
          invoke("synthesize_neural_tts", {
            text: nextSentence,
            lang: nextLang,
            voice: VOICE_PERSONAS[voiceCfg.voicePersona as VoicePersonaId]?.voiceId ??
              (gender === "male" ? "en-IN-PrabhatNeural" : "en-IN-NeerjaNeural"),
          }).catch(() => {});
        }

        // 0. Optional Cloud Voice Clone (ElevenLabs / Fish Audio / Cartesia / Sarvam) with automatic offline fallback
        let spokeViaClone = false;
        if (
          voiceCfg.voiceCloneProvider &&
          voiceCfg.voiceCloneProvider !== "none" &&
          voiceCfg.voiceCloneId?.trim() &&
          voiceCfg.voiceCloneApiKey?.trim()
        ) {
          try {
            spokeViaClone = await this.trySpeakClonedVoice(sentence, voiceCfg, vol, rate);
          } catch {
            spokeViaClone = false;
          }
        }

        // 1. Native Android / Mobile TTS via @capacitor-community/text-to-speech when WebView lacks desktop SAPI/speechSynthesis
        if (!spokeViaClone && canUseNativeAndroidTts()) {
          const nativeMobileSpoke = await speakWithCapacitorTts({
            text: sentence,
            lang: hasTamil ? "ta-IN" : "en-IN",
            rate,
            pitch: persona?.pitch ?? voiceCfg.pitch ?? 1.0,
            volume: vol / 100,
          });
          if (nativeMobileSpoke) {
            spokeViaClone = true;
          }
        }

        // 2. Guaranteed Audible Speech via Native Windows Media Player (<15ms from disk cache)
        if (!spokeViaClone) {
          try {
            await invoke<string>("speak_tamil_native", {
              text: sentence,
              lang: targetLang,
              gender,
              volume: vol,
              rate,
            });
          } catch (nativeErr) {
            console.warn("speak_tamil_native fallback to synthesize_neural_tts:", nativeErr);
            // Fallback: Web Audio / SAPI
            try {
              const chosenVoice = VOICE_PERSONAS[voiceCfg.voicePersona as VoicePersonaId]?.voiceId ??
                (hasTamil
                  ? gender === "male" ? "ta-IN-ValluvarNeural" : "ta-IN-PallaviNeural"
                  : gender === "male" ? "en-IN-PrabhatNeural" : "en-IN-NeerjaNeural");
              const ratePercent = Math.round((rate - 1.0) * 100);
              const pitchHz = Math.round(((persona?.pitch ?? voiceCfg.pitch ?? 1) - 1) * 100);
              const base64Audio = await invoke<string>("synthesize_neural_tts", {
                text: sentence,
                lang: targetLang,
                voice: chosenVoice,
                ratePercent,
                pitchHz,
              });

              await this.playAudioBase64(base64Audio, voiceCfg);
            } catch {
              await this.speakWebSpeech(sentence, hasTamil);
            }
          }
        }

        // Natural breathing pause between clauses/sentences so output doesn't sound clipped
        if (i + 1 < sentences.length && this.currentSpeechSessionId === sessionId && !this.isMuted) {
          const pauseMs = /[.!?।]$/.test(sentence) ? 140 : 75;
          await new Promise((r) => setTimeout(r, pauseMs));
        }
      }
    } catch (outerErr) {
      console.warn("Voice speak error:", outerErr);
    } finally {
      if (this.currentSpeechSessionId === sessionId) {
        this.isSpeaking = false;
        emit("angel-speech-end", {}).catch(() => {});
        window.dispatchEvent(new CustomEvent("angel-speech-end"));
        onEnd?.();
        this.resumeListeningIfActive();
      }
    }
  }

  public async speakSecurityAlert(tamilAlertText: string, playChime = true): Promise<void> {
    if (playChime && typeof window !== "undefined") {
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          const audioCtx = new AudioContextClass();
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(880, audioCtx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(440, audioCtx.currentTime + 0.25);
          gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.3);
        }
      } catch {}
    }
    await this.speak(tamilAlertText);
  }

  private async playAudioBase64(dataUrl: string, cfg: AngelVoiceConfig): Promise<void> {
    try {
      let rawB64 = dataUrl;
      if (rawB64.startsWith("data:")) {
        const parts = rawB64.split(",");
        rawB64 = parts[1] || "";
      }
      const binaryStr = atob(rawB64);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "audio/mp3" });
      const blobUrl = URL.createObjectURL(blob);
      const audio = new Audio(blobUrl);

      const boostPct = Math.max(50, Math.min(200, cfg.voiceOutputBoost ?? 160));
      audio.volume = Math.max(0.1, Math.min(1, boostPct / 100));
      audio.playbackRate = Math.max(0.5, Math.min(2.0, cfg.speed ?? 1.0));
      this.currentAudio = audio;

      // Amplify playback up to 2.0x via Web Audio GainNode + limiter without clipping
      let gainCtx: AudioContext | null = null;
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx && boostPct > 100) {
          gainCtx = new AudioCtx();
          if (gainCtx.state === "suspended") void gainCtx.resume().catch(() => {});
          const src = gainCtx.createMediaElementSource(audio);
          const gainNode = gainCtx.createGain();
          gainNode.gain.value = boostPct / 100;
          const limiter = gainCtx.createDynamicsCompressor();
          limiter.threshold.value = -3;
          limiter.knee.value = 6;
          limiter.ratio.value = 12;
          src.connect(gainNode);
          gainNode.connect(limiter);
          limiter.connect(gainCtx.destination);
          audio.volume = 1.0;
        }
      } catch {}

      await new Promise<void>((resolve) => {
        const cleanup = () => {
          this.currentAudio = null;
          URL.revokeObjectURL(blobUrl);
          if (gainCtx && gainCtx.state !== "closed") {
            void gainCtx.close().catch(() => {});
          }
          resolve();
        };
        audio.onended = cleanup;
        audio.onerror = cleanup;
        audio.play().catch(cleanup);
      });
    } catch (e) {
      console.warn("playAudioBase64 decoding error:", e);
    }
  }

  private async speakWebSpeech(text: string, isTamil: boolean): Promise<void> {
    if (!("speechSynthesis" in window)) {
      const voiceCfg = loadAngelVoiceConfig();
      const persona = VOICE_PERSONAS[voiceCfg.voicePersona as VoicePersonaId];
      await speakWithCapacitorTts({
        text,
        lang: isTamil ? "ta-IN" : persona?.language ?? "en-IN",
        rate: persona?.rate ?? voiceCfg.speed ?? 1.0,
        pitch: persona?.pitch ?? voiceCfg.pitch ?? 1.0,
        volume: Math.max(0.1, Math.min(1, (voiceCfg.voiceOutputBoost ?? 160) / 100)),
      });
      return;
    }
    window.speechSynthesis.cancel();

    const voiceCfg = loadAngelVoiceConfig();
    const persona = VOICE_PERSONAS[voiceCfg.voicePersona as VoicePersonaId];
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = isTamil ? "ta-IN" : persona?.language ?? "en-IN";
    const baseRate = persona?.rate ?? Math.max(0.75, Math.min(1.4, voiceCfg.speed ?? 0.98));
    utter.rate = isTamil ? Math.max(0.78, baseRate * 0.94) : baseRate;
    utter.pitch = persona?.pitch ?? Math.max(0.7, Math.min(1.28, voiceCfg.pitch ?? 1));

    const voices = window.speechSynthesis.getVoices();
    const preferredName = persona?.preferredVoiceName.toLowerCase();
    const preferredVoice = voices.find((voice) =>
      preferredName && voice.name.toLowerCase().includes(preferredName)
    );
    const languageVoice = voices.find((voice) =>
      voice.lang.toLowerCase() === utter.lang.toLowerCase()
    ) ?? voices.find((voice) =>
      voice.lang.toLowerCase().startsWith(utter.lang.slice(0, 2).toLowerCase())
    );
    const selectedVoice = preferredVoice ?? languageVoice;
    if (selectedVoice) utter.voice = selectedVoice;

    await new Promise<void>((resolve) => {
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    });
  }

  private async trySpeakClonedVoice(
    text: string,
    cfg: AngelVoiceConfig,
    vol: number,
    rate: number
  ): Promise<boolean> {
    const provider = cfg.voiceCloneProvider || "none";
    const voiceId = (cfg.voiceCloneId || "").trim();
    const apiKey = (cfg.voiceCloneApiKey || "").trim();
    if (provider === "none" || !voiceId || !apiKey) return false;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      let url = (cfg.voiceCloneEndpoint || "").trim();
      let headers: Record<string, string> = { "Content-Type": "application/json" };
      let body: any = { text };

      if (provider === "elevenlabs") {
        url = url || `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
        headers["xi-api-key"] = apiKey;
        body = { text, model_id: "eleven_multilingual_v2" };
      } else if (provider === "fish_audio") {
        url = url || "https://api.fish.audio/v1/tts";
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = { text, reference_id: voiceId, format: "mp3" };
      } else if (provider === "cartesia") {
        url = url || "https://api.cartesia.ai/tts/bytes";
        headers["X-API-Key"] = apiKey;
        headers["Cartesia-Version"] = "2024-06-10";
        body = {
          model_id: "sonic-multilingual",
          transcript: text,
          voice: { mode: "id", id: voiceId },
          output_format: { container: "mp3", encoding: "mp3", sample_rate: 44100 },
        };
      } else if (provider === "sarvam") {
        url = url || "https://api.sarvam.ai/text-to-speech";
        headers["api-subscription-key"] = apiKey;
        body = { inputs: [text], target_language_code: "ta-IN", speaker: voiceId || "meera" };
      }

      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) return false;

      const contentType = res.headers.get("content-type") || "";
      let audioUrl: string;
      let revokeAfter = false;
      if (contentType.includes("application/json")) {
        const json = await res.json();
        const b64 = json?.audios?.[0] || json?.audio || "";
        if (!b64) return false;
        audioUrl = b64.startsWith("data:") ? b64 : `data:audio/wav;base64,${b64}`;
      } else {
        const blob = await res.blob();
        audioUrl = URL.createObjectURL(blob);
        revokeAfter = true;
      }

      const audio = new Audio(audioUrl);
      audio.volume = vol;
      audio.playbackRate = Math.max(0.75, Math.min(1.4, rate));
      this.currentAudio = audio;
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
      if (revokeAfter) URL.revokeObjectURL(audioUrl);
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private async tryPlayCustomAudio(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (!res.ok) return false;
      const audio = new Audio(url);
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
      return true;
    } catch {
      return false;
    }
  }

  private resumeListeningIfActive() {
    if (this.isConversationActive && !this.isSpeaking) {
      setTimeout(() => {
        if (this.isConversationActive && !this.isSpeaking) {
          this.listenWithVAD(true);
        }
      }, 500);
    }
  }

  /**
   * Audio File & STT Processing with Gemini Multimodal / Offline fallback
   */
  public async processAudioFile(file: File) {
    this.onStatusChange(`Reading audio: ${file.name}...`, true);
    const mimeType = file.name.toLowerCase().endsWith(".mp3") ? "audio/mp3" : "audio/wav";
    await this.transcribeBlob(file, mimeType);
  }

  private async transcribeBlob(blob: Blob, mimeType: string) {
    const cfg = loadAngelConfig();

    // 1. Google Gemini 3+ Multimodal Audio
    if (navigator.onLine && cfg.geminiKey) {
      try {
        const base64Audio = await this.blobToBase64(blob);
        const ai = new GoogleGenAI({ apiKey: cfg.geminiKey });
        const cleanModelName = (m: string) => m.replace(/^(models\/)+/, "").trim();
        const ladder = [DEFAULT_GEMINI_MODEL, "gemini-3.5-pro", "gemini-3-pro"];

        for (const model of ladder) {
          try {
            const resp = await ai.models.generateContent({
              model: cleanModelName(model),
              contents: [
                { inlineData: { mimeType, data: base64Audio } },
                "Transcribe this user's voice accurately. The user may speak Tamil, Tanglish (Tamil mixed with English), or English. Output the exact spoken words naturally.",
              ],
            });
            const text = (resp.text || "").trim();
            if (text) {
              this.onStatusChange(`Command: "${text}"`, false);
              this.onCommandRecognized(text);
              return;
            }
          } catch {
            continue;
          }
        }
      } catch {}
    }

    // 2. Groq Whisper Large V3 Turbo Multimodal Audio
    if (navigator.onLine && (cfg as any).groqKey) {
      try {
        const formData = new FormData();
        formData.append("file", blob, "voice.webm");
        formData.append("model", "whisper-large-v3-turbo");
        formData.append("prompt", "Tamil, Tanglish, and English conversational audio transcription.");

        const resp = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${(cfg as any).groqKey}`,
          },
          body: formData,
        });

        if (resp.ok) {
          const data = await resp.json();
          const text = (data.text || "").trim();
          if (text) {
            this.onStatusChange(`Command: "${text}"`, false);
            this.onCommandRecognized(text);
            return;
          }
        }
      } catch {}
    }

    // 3. Fallback to Windows SAPI Offline Mic
    await this.runRustOfflineMic();
  }

  private async runRustOfflineMic() {
    try {
      this.onStatusChange("Offline Voice Mode listening...", true);
      const offlineText = await invoke<string>("offline_speech_to_text", { wavPath: null });
      if (offlineText) {
        this.onStatusChange(`Offline: "${offlineText}"`, false);
        this.onCommandRecognized(offlineText);
      } else {
        this.onStatusChange("No voice detected.", false);
        this.resumeListeningIfActive();
      }
    } catch {
      this.onStatusChange("Microphone unavailable. Check settings.", false);
      this.isConversationActive = false;
    }
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        resolve(res.split(",")[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
}

export const angelVoice = new AngelVoiceEngine();

export async function previewVoicePersona(
  personaId: string,
  onStart?: () => void,
  onEnd?: () => void
): Promise<void> {
  const selectedPersonaId = personaId in VOICE_PERSONAS ? personaId as VoicePersonaId : "Aoede";
  const persona = VOICE_PERSONAS[selectedPersonaId];
  const current = loadAngelVoiceConfig();
  saveAngelVoiceConfig({
    ...current,
    voicePersona: selectedPersonaId,
    voiceGender: persona.gender,
    pitch: persona.pitch,
    speed: persona.rate,
  });

  const text = persona.language === "ta-IN"
    ? "வணக்கம் ராஜா, நான் ஏஞ்சல் ஏஐ. இப்போது என் குரல் தெளிவாகக் கேட்கிறதா?"
    : "Hello Raja, this is your Angel AI voice preview.";

  if (canUseNativeAndroidTts()) {
    angelVoice.stopSpeaking();
    const ok = await speakWithCapacitorTts({
      text,
      lang: persona.language,
      rate: persona.rate,
      pitch: persona.pitch,
      volume: Math.max(0.1, Math.min(1, (current.volume ?? 85) / 100)),
      onStart,
      onEnd,
    });
    if (ok) return;
    if (!("speechSynthesis" in window)) {
      throw new Error("Native Android TextToSpeech is unavailable on this device.");
    }
  }

  if (!("speechSynthesis" in window)) {
    throw new Error("Speech synthesis is not available in this WebView.");
  }
  angelVoice.stopSpeaking();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = persona.language;
  utterance.rate = persona.rate;
  utterance.pitch = persona.pitch;
  utterance.volume = Math.max(0, Math.min(1, (current.volume ?? 85) / 100));

  const voices = window.speechSynthesis.getVoices();
  const preferredName = persona.preferredVoiceName.toLowerCase();
  const preferredVoice = voices.find((voice) =>
    voice.name.toLowerCase().includes(preferredName)
  );
  const languageVoice = voices.find((voice) =>
    voice.lang.toLowerCase() === persona.language.toLowerCase()
  ) ?? voices.find((voice) =>
    voice.lang.toLowerCase().startsWith(persona.language.slice(0, 2).toLowerCase())
  );
  const selectedVoice = preferredVoice ?? languageVoice;
  if (selectedVoice) utterance.voice = selectedVoice;

  await new Promise<void>((resolve, reject) => {
    utterance.onstart = () => onStart?.();
    utterance.onend = () => {
      onEnd?.();
      resolve();
    };
    utterance.onerror = (event) => {
      onEnd?.();
      reject(new Error(`Speech preview failed: ${event.error}`));
    };
    window.speechSynthesis.speak(utterance);
  });
}

export async function previewVoiceGender(
  gender: "female" | "male",
  onStart?: () => void,
  onEnd?: () => void
): Promise<void> {
  const current = loadAngelVoiceConfig();
  const nextPersona = gender === "male" ? "ta-IN-ValluvarNeural" : "ta-IN-PallaviNeural";
  const updated: AngelVoiceConfig = {
    ...current,
    voiceGender: gender,
    voicePersona: nextPersona,
  };
  saveAngelVoiceConfig(updated);
  const sample =
    gender === "male"
      ? "வணக்கம் ராஜா, இது ஏஞ்சல் AI ஆண் குரல் மாதிரி."
      : "வணக்கம் ராஜா, இது ஏஞ்சல் AI பெண் குரல் மாதிரி.";
  await angelVoice.speak(sample, onStart, onEnd, { force: true });
}

export async function speakText(text: string, onStart?: () => void, onEnd?: () => void): Promise<void> {
  emit("angel-speech-start", { text }).catch(() => {});
  try {
    await angelVoice.speak(
      text,
      () => {
        onStart?.();
      },
      () => {
        emit("angel-speech-end", {}).catch(() => {});
        onEnd?.();
      }
    );
  } finally {
    emit("angel-speech-end", {}).catch(() => {});
  }
}

export async function speakSecurityAlert(tamilText: string, playChime = true): Promise<void> {
  await angelVoice.speakSecurityAlert(tamilText, playChime);
}

export const voiceEngine = {
  getAvailableMicrophones: async (): Promise<MediaDeviceInfo[]> => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === "audioinput");
    } catch {
      return [];
    }
  },
  setMicrophone: (_deviceId: string) => {},
};
