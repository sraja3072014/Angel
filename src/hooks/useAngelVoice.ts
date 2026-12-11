import { useCallback, useEffect, useRef, useState } from "react";
import { angelVoice, loadAngelVoiceConfig } from "../services/voiceEngine";
import { AngelTamilLiveClient, GoogleLiveStatus, isGoogleLiveModeEnabled, setGoogleLiveModeEnabled, TamilLiveProposal } from "../services/angelTamilLive";

const TANGLISH_TECH_MAP: Array<[RegExp, string]> = [
  [/ப்ராஜெக்ட்\s*ஏஞ்சல்|பிராஜெக்ட்\s*ஏஞ்சல்/g, "Project Angel"],
  [/மார்னிங்/g, "morning"],
  [/மீட்டிங்(-ல|-ல்)?/g, "meeting$1"],
  [/எரர்/g, "error"],
  [/ஃபைல்/g, "file"],
  [/அப்டேட்/g, "update"],
  [/ஓபன்/g, "open"],
  [/க்ளோஸ்|குளோஸ்/g, "close"],
  [/ஸ்டேட்டஸ்/g, "status"],
  [/ஸ்கிரீன்|ஸ்க்ரீன்/g, "screen"],
  [/செக்/g, "check"],
  [/பர்ஃபெக்ட்|பெர்ஃபெக்ட்/g, "perfect"],
  [/வாய்ஸ்/g, "voice"],
  [/மைக்/g, "mic"],
];

function normalizeTanglishTranscript(raw: string): string {
  let out = raw.trim().replace(/\s+/g, " ");
  if (!out) return "";
  for (const [pattern, replacement] of TANGLISH_TECH_MAP) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function dedupeRepeatedTranscript(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  // Collapse exact duplicated halves if speech engine emitted the whole buffer twice
  const words = clean.split(" ");
  if (words.length >= 4 && words.length % 2 === 0) {
    const half = words.length / 2;
    const firstHalf = words.slice(0, half).join(" ");
    const secondHalf = words.slice(half).join(" ");
    if (firstHalf === secondHalf) return firstHalf;
  }
  return clean;
}

export type AngelHudState =
  | "Ready"
  | "Listening (Tamil)"
  | "Converting to Text"
  | "Thinking"
  | "Speaking"
  | "Awaiting Approval";

export interface UseAngelVoiceOptions {
  onProposal?: (proposal: TamilLiveProposal) => void;
  onTranscriptFinalized?: (finalText: string) => void;
  onAutoSend?: (finalText: string) => void;
  onVoiceDirectResponse?: (transcript: string, reply: string) => void;
  onListeningStart?: () => void;
  onVoiceError?: (errorMessage: string) => void;
  [key: string]: any;
}

function resolveGeminiAudioApiKey(): string {
  try {
    const direct = (localStorage.getItem("angel_gemini_key") || "").trim();
    if (direct) return direct;
    const rawProvs = localStorage.getItem("angel_ai_providers");
    if (rawProvs) {
      const provs = JSON.parse(rawProvs) as Array<{ id?: string; apiKey?: string }>;
      const gem = provs.find((p) => p.id === "gemini")?.apiKey || "";
      const key = gem
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .find((k) => k.length > 0);
      if (key) return key;
    }
    const rawCfg = localStorage.getItem("angel_config");
    if (rawCfg) {
      const cfg = JSON.parse(rawCfg);
      const k = String(cfg?.geminiKey || "").trim();
      if (k) return k;
    }
    const envKey =
      typeof import.meta !== "undefined"
        ? String((import.meta as any).env?.VITE_GEMINI_API_KEY || "").trim()
        : "";
    if (envKey) return envKey;
  } catch {}
  return "";
}

function downsampleFloat32(
  buffer: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number
): Float32Array {
  if (inputSampleRate <= outputSampleRate) return buffer;
  const ratio = inputSampleRate / outputSampleRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(buffer.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : buffer[offsetBuffer] || 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWavFromPcmChunks(
  chunks: Float32Array[],
  inputSampleRate: number,
  targetSampleRate = 16000
): Blob {
  let totalLength = 0;
  for (const chunk of chunks) totalLength += chunk.length;
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  const samples = downsampleFloat32(merged, inputSampleRate || 48000, targetSampleRate);
  const effectiveRate = inputSampleRate > targetSampleRate ? targetSampleRate : (inputSampleRate || targetSampleRate);
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, effectiveRate, true);
  view.setUint32(28, effectiveRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let byteOffset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(byteOffset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    byteOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

async function blobToBase64Data(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = res.indexOf(",");
      if (commaIdx >= 0) resolve(res.slice(commaIdx + 1));
      else reject(new Error("Failed to encode recorded audio."));
    };
    reader.onerror = () => reject(new Error("Audio encoding error."));
    reader.readAsDataURL(blob);
  });
}

async function processAudioBlobWithGemini(
  blob: Blob
): Promise<{ transcript: string; reply: string }> {
  const apiKey = resolveGeminiAudioApiKey();
  if (!apiKey) {
    throw new Error("Voice capture needs a Google Gemini API key in Menu -> AI Brain.");
  }
  const base64Audio = await blobToBase64Data(blob);
  const rawMime = (blob.type || "audio/wav").split(";")[0].trim() || "audio/wav";
  const configuredModel = (localStorage.getItem("angel_primary_model") || "")
    .replace(/^models\//i, "")
    .trim();
  const candidates = [
    ...(configuredModel && /gemini/i.test(configuredModel) ? [configuredModel] : []),
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-2.5-flash",
  ];
  const models = Array.from(new Set(candidates));

  let lastErr = "Audio processing failed";
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text:
                      "You are Angel AI, Raja's personal Android mobile & cross-platform AI assistant (never claim you only operate on Windows 11 desktop). " +
                      `CURRENT DEVICE DATE & TIME: ${new Date().toLocaleString()} (24h hour=${new Date().getHours()}). ` +
                      "If asked for time, use ONLY the exact current device time above (04:00-11:59=kaalai/காலை, 12:00-15:59=madhiyam/மதியம், 16:00-18:59=maalai/மாலை, 19:00-03:59=iravu/இரவு). " +
                      "Context: The assistant's name is Angel (ஏஞ்சல்). When the user says Angel or ஏஞ்சல் in Tamil, Tanglish, or English (for example 'Angel ippo time ennachu'), always transcribe it accurately as 'Angel' or 'ஏஞ்சல்' — never as 'Jerry'. " +
                      "Listen to the user's Tamil/English/Tanglish speech, write what they asked, and answer naturally in the same language. " +
                      'Reply STRICTLY as JSON with two keys: {"transcript":"<exact user speech>","reply":"<your helpful 1-4 sentence answer in the same language>"}. ' +
                      'If only silence/noise with no speech, return {"transcript":"","reply":""}.',
                  },
                  { inlineData: { mimeType: rawMime, data: base64Audio } },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(30_000),
        }
      );
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          msg = j?.error?.message || msg;
        } catch {}
        lastErr = `${model}: ${msg}`;
        continue;
      }
      const json = await res.json();
      const rawText = String(json?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
      if (!rawText) return { transcript: "", reply: "" };

      const fencedMatch = rawText.match(/\{[\s\S]*\}/);
      if (fencedMatch) {
        try {
          const parsed = JSON.parse(fencedMatch[0]);
          const transcript = String(parsed?.transcript || "").trim();
          const reply = String(parsed?.reply || "").trim();
          return { transcript, reply };
        } catch {}
      }
      if (/^empty$/i.test(rawText)) return { transcript: "", reply: "" };
      return { transcript: rawText, reply: "" };
    } catch (e: any) {
      lastErr = `${model}: ${e?.message || e}`;
    }
  }
  throw new Error(`Gemini Audio error: ${lastErr}`);
}

export function broadcastAngelVoiceEvent(detail: {
  hudState?: AngelHudState;
  waveformLevel?: number;
  liveTranscript?: string;
  assistantReplyTa?: string;
  samplePlaying?: boolean;
  proposal?: TamilLiveProposal | null;
}) {
  window.dispatchEvent(new CustomEvent("angel-voice-hud-sync", { detail }));
}

export function useAngelVoice(options?: UseAngelVoiceOptions) {
  const [hudState, setHudState] = useState<AngelHudState>("Ready");
  const [isListening, setIsListening] = useState(false);
  const [isMuted, setIsMuted] = useState(() => localStorage.getItem("angel_voice_muted") === "true");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [assistantReplyTa, setAssistantReplyTa] = useState("");
  const [waveformLevel, setWaveformLevel] = useState(0);
  const [samplePlaying, setSamplePlaying] = useState(false);
  const [liveStatus, setLiveStatus] = useState<GoogleLiveStatus>("Fallback / Ready");
  const [googleLiveEnabled, setGoogleLiveEnabledState] = useState<boolean>(() => isGoogleLiveModeEnabled());
  const [continuousMode, setContinuousMode] = useState<boolean>(false);
  const continuousModeRef = useRef<boolean>(false);
  continuousModeRef.current = continuousMode;

  useEffect(() => {
    const onLiveStatus = (e: any) => {
      if (e?.detail?.status) setLiveStatus(e.detail.status);
      if (typeof e?.detail?.enabled === "boolean") setGoogleLiveEnabledState(e.detail.enabled);
    };
    window.addEventListener("angel-google-live-status", onLiveStatus);
    return () => window.removeEventListener("angel-google-live-status", onLiveStatus);
  }, []);

  const liveClientRef = useRef<AngelTamilLiveClient | null>(null);
  const recognitionRef = useRef<any>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const interimTimerRef = useRef<number | null>(null);
  const vadSilenceTimerRef = useRef<number | null>(null);
  const stopFlushTimerRef = useRef<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const rearmTimerRef = useRef<number | null>(null);
  const manualStopRef = useRef<boolean>(false);
  const finalBufferRef = useRef<string>("");
  const latestTranscriptRef = useRef<string>("");
  const finalizedIndexSetRef = useRef<Set<number>>(new Set());
  const lastFinalIndexRef = useRef<number>(-1);
  const micReadyFiredRef = useRef<boolean>(false);
  const pcmRecordingActiveRef = useRef<boolean>(false);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const pcmSampleRateRef = useRef<number>(48000);
  const pcmProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const pcmSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const pcmMicGainRef = useRef<GainNode | null>(null);
  const pcmSilentGainRef = useRef<GainNode | null>(null);
  const pcmAudioCtxRef = useRef<AudioContext | null>(null);
  const pcmStreamRef = useRef<MediaStream | null>(null);
  const pcmAutoSendRef = useRef<boolean>(true);
  const pcmStopInFlightRef = useRef<boolean>(false);

  if (!liveClientRef.current) {
    liveClientRef.current = new AngelTamilLiveClient();
  }

  useEffect(() => {
    broadcastAngelVoiceEvent({
      hudState,
      waveformLevel,
      liveTranscript,
      assistantReplyTa,
      samplePlaying,
    });
  }, [hudState, waveformLevel, liveTranscript, assistantReplyTa, samplePlaying]);

  const stopWaveformLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setWaveformLevel(0);
  }, []);

  const interruptAndBargeIn = useCallback(() => {
    angelVoice.stopSpeaking();
    liveClientRef.current?.sendBargeInInterrupt();
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current.currentTime = 0;
      sampleAudioRef.current = null;
    }
    setSamplePlaying(false);
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (!isListening) setWaveformLevel(0);
    setHudState(isListening ? "Listening (Tamil)" : "Ready");
  }, [isListening]);

  const speakTamil = useCallback(
    async (textTa: string) => {
      if (isMuted || !textTa.trim()) return;
      setHudState("Speaking");
      let pulseT = 0;
      const pulse = () => {
        pulseT += 0.18;
        setWaveformLevel(0.28 + 0.55 * Math.abs(Math.sin(pulseT) * Math.cos(pulseT * 0.45)));
        rafRef.current = requestAnimationFrame(pulse);
      };
      rafRef.current = requestAnimationFrame(pulse);

      try {
        await angelVoice.speak(
          textTa,
          () => setHudState("Speaking"),
          () => {
            if (rafRef.current) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = 0;
            }
            setWaveformLevel(0);
            setHudState((cur) => (cur === "Awaiting Approval" ? cur : isListening ? "Listening (Tamil)" : "Ready"));
          }
        );
      } catch {
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = 0;
        }
        setWaveformLevel(0);
        setHudState("Ready");
      }
    },
    [isListening, isMuted]
  );

  const playVoiceSample = useCallback(() => {
    interruptAndBargeIn();
    const audio = new Audio("/audio/angel_voice.wav");
    sampleAudioRef.current = audio;
    setSamplePlaying(true);
    setHudState("Speaking");

    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = audioCtxRef.current || new Ctx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!sampleAudioRef.current) return;
        analyser.getByteFrequencyData(bins);
        const avg = bins.reduce((a, b) => a + b, 0) / Math.max(1, bins.length);
        setWaveformLevel(Math.min(1, avg / 140));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {}

    audio.onended = () => {
      sampleAudioRef.current = null;
      setSamplePlaying(false);
      stopWaveformLoop();
      setHudState(isListening ? "Listening (Tamil)" : "Ready");
    };
    audio.onerror = () => {
      sampleAudioRef.current = null;
      setSamplePlaying(false);
      stopWaveformLoop();
      setHudState("Ready");
    };
    audio.play().catch(() => {
      setSamplePlaying(false);
      setHudState("Ready");
    });
  }, [interruptAndBargeIn, isListening, stopWaveformLoop]);

  const submitTamilQuery = useCallback(
    async (promptTa: string) => {
      const clean = promptTa.trim();
      if (!clean) return;
      setHudState("Thinking");
      setAssistantReplyTa("");
      try {
        const res = await liveClientRef.current!.processTamilInstruction(clean, (partial) => {
          setAssistantReplyTa(partial);
        });
        setAssistantReplyTa(res.replyTa);
        if (res.proposal) {
          setHudState("Awaiting Approval");
          options?.onProposal?.(res.proposal);
          broadcastAngelVoiceEvent({ proposal: res.proposal, hudState: "Awaiting Approval" });
        }
        await speakTamil(res.replyTa);
      } catch (err: any) {
        setAssistantReplyTa(`பிழை: ${err?.message || err}`);
        setHudState("Ready");
      }
    },
    [options, speakTamil]
  );

  // Stop Discussion -> Flush trailing interim words (250ms on manual Stop) & Convert to Text
  const stopDiscussionAndFinalize = useCallback(
    (immediate = false, autoSendIfContinuous = false): string => {
      setHudState("Converting to Text");
      if (stopFlushTimerRef.current) {
        window.clearTimeout(stopFlushTimerRef.current);
        stopFlushTimerRef.current = null;
      }
      if (vadSilenceTimerRef.current) {
        window.clearTimeout(vadSilenceTimerRef.current);
        vadSilenceTimerRef.current = null;
      }
      if (watchdogTimerRef.current) {
        window.clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      if (rearmTimerRef.current) {
        window.clearTimeout(rearmTimerRef.current);
        rearmTimerRef.current = null;
      }
      if (!autoSendIfContinuous) {
        manualStopRef.current = true;
        setContinuousMode(false);
      }

      const commitFinalized = (): string => {
        if (pcmRecordingActiveRef.current) {
          void stopWebAudioWavCapture(autoSendIfContinuous || true);
          return "";
        }
        try {
          recognitionRef.current?.stop();
        } catch {}
        recognitionRef.current = null;
        if (interimTimerRef.current) {
          window.clearTimeout(interimTimerRef.current);
          interimTimerRef.current = null;
        }
        setIsListening(false);
        stopWaveformLoop();

        const finalized = dedupeRepeatedTranscript(
          normalizeTanglishTranscript(latestTranscriptRef.current || finalBufferRef.current)
        );
        finalBufferRef.current = "";
        latestTranscriptRef.current = "";
        finalizedIndexSetRef.current.clear();
        lastFinalIndexRef.current = -1;
        if (finalized) {
          if (autoSendIfContinuous && continuousModeRef.current && options?.onAutoSend && finalized.length >= 2) {
            options.onAutoSend(finalized);
          } else {
            options?.onTranscriptFinalized?.(finalized);
          }
        }
        setTimeout(() => setHudState("Ready"), 350);
        return finalized;
      };

      if (!immediate && recognitionRef.current) {
        stopFlushTimerRef.current = window.setTimeout(() => {
          stopFlushTimerRef.current = null;
          commitFinalized();
        }, 250);
        return "";
      }

      return commitFinalized();
    },
    [options, stopWaveformLoop]
  );

  const startLiveMicWaveform = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = audioCtxRef.current || new Ctx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);

      let smoothLevel = 0.08;
      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(bins);
        const avg = bins.reduce((a, b) => a + b, 0) / Math.max(1, bins.length);
        const rawLevel = Math.min(1, avg / 75);
        // Smoothly idle when silent (~0.08), dynamically animate when speaking
        const target = rawLevel > 0.08 ? rawLevel : 0.08;
        smoothLevel += (target - smoothLevel) * 0.28;
        setWaveformLevel(smoothLevel);
        micRafRef.current = requestAnimationFrame(tick);
      };
      micRafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fall back to gentle idle level if analyser unavailable
      setWaveformLevel(0.12);
    }
  }, []);

  const cleanupPcmNodes = useCallback(() => {
    pcmRecordingActiveRef.current = false;
    try {
      pcmProcessorRef.current?.disconnect();
    } catch {}
    if (pcmProcessorRef.current) {
      pcmProcessorRef.current.onaudioprocess = null;
      pcmProcessorRef.current = null;
    }
    try {
      pcmSourceRef.current?.disconnect();
    } catch {}
    pcmSourceRef.current = null;
    try {
      pcmMicGainRef.current?.disconnect();
    } catch {}
    pcmMicGainRef.current = null;
    try {
      pcmSilentGainRef.current?.disconnect();
    } catch {}
    pcmSilentGainRef.current = null;
    if (pcmStreamRef.current) {
      try {
        pcmStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch {}
      pcmStreamRef.current = null;
    }
    if (pcmAudioCtxRef.current) {
      try {
        void pcmAudioCtxRef.current.close().catch(() => {});
      } catch {}
      pcmAudioCtxRef.current = null;
    }
  }, []);

  const stopWebAudioWavCapture = useCallback(
    async (autoSend = true) => {
      if (pcmStopInFlightRef.current) return;
      pcmStopInFlightRef.current = true;
      pcmAutoSendRef.current = autoSend;

      const capturedChunks = pcmChunksRef.current.slice();
      const sampleRate = pcmSampleRateRef.current || 48000;
      pcmChunksRef.current = [];

      cleanupPcmNodes();
      setIsListening(false);
      stopWaveformLoop();

      try {
        const wavBlob = encodeWavFromPcmChunks(capturedChunks, sampleRate, 16000);
        if (wavBlob.size <= 2048) {
          options?.onVoiceError?.(
            `Audio clip too short (${wavBlob.size} B). Tap Mic, speak clearly, then tap Stop.`
          );
          return;
        }

        setHudState("Converting to Text");
        const { transcript, reply } = await processAudioBlobWithGemini(wavBlob);
        const finalized = dedupeRepeatedTranscript(normalizeTanglishTranscript(transcript));
        if (!finalized) {
          options?.onVoiceError?.(
            "Could not recognize speech in the recording. Please try speaking again."
          );
          return;
        }
        setLiveTranscript(finalized);
        if (pcmAutoSendRef.current && reply && options?.onVoiceDirectResponse) {
          options.onVoiceDirectResponse(finalized, reply);
        } else if (pcmAutoSendRef.current && options?.onAutoSend) {
          options.onAutoSend(finalized);
        } else {
          options?.onTranscriptFinalized?.(finalized);
        }
      } catch (err: any) {
        options?.onVoiceError?.(err?.message || "Voice transcription failed.");
      } finally {
        pcmStopInFlightRef.current = false;
        setIsListening(false);
        stopWaveformLoop();
        setHudState("Ready");
      }
    },
    [cleanupPcmNodes, options, stopWaveformLoop]
  );

  const startWebAudioWavCapture = useCallback(async () => {
    try {
      cleanupPcmNodes();
      pcmStopInFlightRef.current = false;
      pcmChunksRef.current = [];
      pcmAutoSendRef.current = true;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      pcmStreamRef.current = stream;

      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new Ctx();
      pcmAudioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      pcmSampleRateRef.current = ctx.sampleRate || 48000;

      const source = ctx.createMediaStreamSource(stream);
      const micGainNode = ctx.createGain();
      const storedMicGainPct = Number(localStorage.getItem("angel_mic_input_gain"));
      const micGainPct =
        Number.isFinite(storedMicGainPct) && storedMicGainPct >= 50
          ? Math.min(200, storedMicGainPct)
          : Math.max(50, Math.min(200, loadAngelVoiceConfig().micInputGain ?? 130));
      micGainNode.gain.value = micGainPct / 100;
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      pcmSourceRef.current = source;
      pcmMicGainRef.current = micGainNode;
      pcmProcessorRef.current = processor;
      pcmSilentGainRef.current = silentGain;
      pcmRecordingActiveRef.current = true;

      const startedAt = Date.now();
      let speechFrames = 0;
      let lastSpeechAt = startedAt;
      let smoothLevel = 0.08;

      processor.onaudioprocess = (event: AudioProcessingEvent) => {
        if (!pcmRecordingActiveRef.current) return;
        const input = event.inputBuffer.getChannelData(0);
        if (!input || input.length === 0) return;

        // Copy PCM samples for WAV encoding
        pcmChunksRef.current.push(new Float32Array(input));

        // Compute RMS for live waveform + post-speech silence detection
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          const s = input[i];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / input.length);
        const rawLevel = Math.min(1, rms * 7.5);
        smoothLevel += ((rawLevel > 0.08 ? rawLevel : 0.08) - smoothLevel) * 0.3;
        setWaveformLevel(smoothLevel);

        const now = Date.now();
        if (rms > 0.015) {
          speechFrames += 1;
          lastSpeechAt = now;
        }
        // Only auto-stop after 3.0s of continuous silence AFTER speech has been detected (or 60s max cap)
        if ((speechFrames >= 4 && now - lastSpeechAt >= 3000) || now - startedAt >= 60_000) {
          void stopWebAudioWavCapture(true);
        }
      };

      source.connect(micGainNode);
      micGainNode.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      setIsListening(true);
      setHudState("Listening (Tamil)");
    } catch (err: any) {
      cleanupPcmNodes();
      pcmStopInFlightRef.current = false;
      setIsListening(false);
      setContinuousMode(false);
      stopWaveformLoop();
      setHudState("Ready");
      options?.onVoiceError?.(`Microphone access failed: ${err?.message || err}`);
    }
  }, [cleanupPcmNodes, options, stopWaveformLoop, stopWebAudioWavCapture]);

  const toggleTamilListening = useCallback(() => {
    if (isListening || pcmRecordingActiveRef.current) {
      return stopDiscussionAndFinalize();
    }

    const isMobileOrAndroid =
      typeof navigator !== "undefined" &&
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
        ("ontouchstart" in window && window.innerWidth < 1024));
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    interruptAndBargeIn();
    if (watchdogTimerRef.current) {
      window.clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    manualStopRef.current = false;
    setContinuousMode(true);
    finalBufferRef.current = "";
    latestTranscriptRef.current = "";
    finalizedIndexSetRef.current.clear();
    lastFinalIndexRef.current = -1;
    micReadyFiredRef.current = false;
    setLiveTranscript("");
    options?.onListeningStart?.();

    // Bypass Web SpeechRecognition completely on Android / Mobile WebView: use WebAudio PCM-to-WAV + Gemini Audio directly
    if (isMobileOrAndroid || !SpeechRec) {
      void startWebAudioWavCapture();
      return "";
    }

    liveClientRef.current?.connectGeminiLiveWebSocket();

    const playMicReadyChime = () => {
      try {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        if (!Ctx) return;
        const ctx = audioCtxRef.current || new Ctx();
        audioCtxRef.current = ctx;
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.065);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.07);
      } catch {}
    };

    const rec = new SpeechRec();
    const sttMode = localStorage.getItem("angel_voice_stt_mode") || "tanglish";
    rec.lang = sttMode === "en-IN" ? "en-IN" : "ta-IN";
    rec.interimResults = true;
    rec.continuous = true;

    const markMicStreamReady = () => {
      if (micReadyFiredRef.current) return;
      micReadyFiredRef.current = true;
      setIsListening(true);
      setHudState("Listening (Tamil)");
      startLiveMicWaveform();
      playMicReadyChime();
    };

    rec.onaudiostart = markMicStreamReady;
    rec.onstart = markMicStreamReady;

    rec.onresult = (event: any) => {
      // Instant barge-in if audio was playing when user speaks
      if (sampleAudioRef.current) {
        interruptAndBargeIn();
      }

      let interimTranscript = "";
      for (let i = Math.max(0, event.resultIndex || 0); i < event.results.length; i++) {
        const chunk = normalizeTanglishTranscript(String(event.results[i][0]?.transcript || ""));
        if (!chunk) continue;
        if (event.results[i].isFinal) {
          // Track finalized segments strictly by resultIndex so each segment is appended only once
          if (i <= lastFinalIndexRef.current || finalizedIndexSetRef.current.has(i)) {
            continue;
          }
          finalizedIndexSetRef.current.add(i);
          lastFinalIndexRef.current = i;
          const cur = finalBufferRef.current.trim();
          if (!cur) {
            finalBufferRef.current = chunk;
          } else if (!cur.endsWith(chunk)) {
            finalBufferRef.current = `${cur} ${chunk}`.trim();
          }
        } else {
          interimTranscript = `${interimTranscript} ${chunk}`.trim();
        }
      }

      const finalTranscript = dedupeRepeatedTranscript(finalBufferRef.current);
      finalBufferRef.current = finalTranscript;
      const combined = dedupeRepeatedTranscript(
        `${finalTranscript} ${interimTranscript}`.trim()
      );
      latestTranscriptRef.current = combined;
      if (
        /\b(hey\s*angel,?\s*keep\s*talking|angel\s*keep\s*talking|keep\s*talking|continue\s*listening)\b|என்னோட\s*தொடர்ந்து\s*பேசிட்டு\s*இரு|தொடர்ந்து\s*பேசிட்டு\s*இரு|தொடர்ந்து\s*பேசு|தொடர்ந்து\s*கேளு|நான்\s*பேசுறத\s*கேளு|ஏஞ்சல்\s*தொடர்ந்து\s*பேசு/i.test(
          combined
        )
      ) {
        setContinuousMode(true);
      } else if (/\b(stop\s*talking|angel\s*stop)\b|போதும்\s*ஏஞ்சல்|போதும்|நிறுத்து/i.test(combined)) {
        setContinuousMode(false);
        stopDiscussionAndFinalize(true, false);
        return;
      }

      if (interimTimerRef.current) window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = window.setTimeout(() => {
        setLiveTranscript(combined);
      }, 45);

      // Finalize a spoken turn after 2.2 seconds of silence.
      if (vadSilenceTimerRef.current) window.clearTimeout(vadSilenceTimerRef.current);
      if (combined.length >= 2) {
        vadSilenceTimerRef.current = window.setTimeout(() => {
          if (recognitionRef.current === rec) {
            stopDiscussionAndFinalize(true, true);
          }
        }, 2200);
      }
    };

    rec.onerror = (event: any) => {
      // If ta-IN isn't supported on a given system, fall back cleanly to en-IN without dropping session
      if (event?.error === "language-not-supported" && rec.lang === "ta-IN") {
        rec.lang = "en-IN";
        return;
      }
      // If SpeechRecognition fails without any recognized speech, automatically switch to WebAudio PCM-to-WAV + Gemini STT
      if (!latestTranscriptRef.current && !finalBufferRef.current) {
        try {
          recognitionRef.current = null;
          rec.stop();
        } catch {}
        void startWebAudioWavCapture();
      } else {
        options?.onVoiceError?.(`Mic error: ${event?.error || "Speech recognition error"}`);
      }
    };

    rec.onend = () => {
      if (watchdogTimerRef.current) {
        window.clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      // Hands-free Continuous Watchdog: auto-restart after 250ms on no-speech/silence/network hiccup
      if (
        recognitionRef.current === rec &&
        continuousModeRef.current &&
        !manualStopRef.current &&
        !angelVoice.isCurrentlySpeaking()
      ) {
        watchdogTimerRef.current = window.setTimeout(() => {
          watchdogTimerRef.current = null;
          if (
            recognitionRef.current === rec &&
            continuousModeRef.current &&
            !manualStopRef.current &&
            !angelVoice.isCurrentlySpeaking()
          ) {
            try {
              rec.start();
            } catch {
              setIsListening(false);
              stopWaveformLoop();
              setHudState("Ready");
            }
          }
        }, 250);
      } else if (recognitionRef.current === rec) {
        setIsListening(false);
        stopWaveformLoop();
        setHudState("Ready");
      }
    };

    recognitionRef.current = rec;
    rec.start();
    return "";
  }, [
    interruptAndBargeIn,
    isListening,
    options,
    startLiveMicWaveform,
    startWebAudioWavCapture,
    stopDiscussionAndFinalize,
    stopWaveformLoop,
  ]);

  useEffect(() => {
    const onGlobalControl = (e: any) => {
      const action = e?.detail?.action;
      if (action === "toggle_mute") {
        setIsMuted((prev) => {
          const next = !prev;
          localStorage.setItem("angel_voice_muted", next.toString());
          angelVoice.setMuted(next);
          return next;
        });
      } else if (action === "barge_in") {
        interruptAndBargeIn();
      } else if (action === "play_sample") {
        playVoiceSample();
      }
    };
    window.addEventListener("angel-voice-control", onGlobalControl);
    return () => {
      window.removeEventListener("angel-voice-control", onGlobalControl);
      try {
        recognitionRef.current?.stop();
      } catch {}
      liveClientRef.current?.disconnectLiveSocket();
      stopWaveformLoop();
    };
  }, [interruptAndBargeIn, playVoiceSample, stopWaveformLoop]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      localStorage.setItem("angel_voice_muted", next.toString());
      angelVoice.setMuted(next);
      return next;
    });
  }, []);

  return {
    hudState,
    setHudState,
    isListening,
    isMuted,
    liveTranscript,
    setLiveTranscript,
    assistantReplyTa,
    waveformLevel,
    samplePlaying,
    liveStatus,
    googleLiveEnabled,
    continuousMode,
    setContinuousMode,
    rearmAfterTts: () => {
      if (
        !continuousModeRef.current ||
        manualStopRef.current ||
        recognitionRef.current ||
        pcmRecordingActiveRef.current
      ) {
        return;
      }
      if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);

      const waitForSpeechEnd = () => {
        if (
          !continuousModeRef.current ||
          manualStopRef.current ||
          recognitionRef.current ||
          pcmRecordingActiveRef.current
        ) {
          return;
        }
        if (angelVoice.isCurrentlySpeaking()) {
          rearmTimerRef.current = window.setTimeout(waitForSpeechEnd, 100);
          return;
        }
        rearmTimerRef.current = window.setTimeout(() => {
          rearmTimerRef.current = null;
          if (
            !continuousModeRef.current ||
            manualStopRef.current ||
            recognitionRef.current ||
            pcmRecordingActiveRef.current
          ) {
            return;
          }
          toggleTamilListening();
        }, 350);
      };

      waitForSpeechEnd();
    },
    setGoogleLiveEnabled: (enabled: boolean) => {
      setGoogleLiveEnabledState(enabled);
      setGoogleLiveModeEnabled(enabled);
      if (!enabled) liveClientRef.current?.disconnectLiveSocket();
    },
    hasLiveApiKey: liveClientRef.current.hasLiveApiKey(),
    toggleTamilListening,
    stopDiscussionAndFinalize,
    toggleMute,
    interruptAndBargeIn,
    playVoiceSample,
    submitTamilQuery,
    // Backwards-compatible aliases for ArcadeTab & PetAvatarWindow
    speakReply: speakTamil,
    lastReply: assistantReplyTa,
    startContinuousMode: (_onResult?: any) => {
      if (!isListening) toggleTamilListening();
    },
    stopContinuousMode: () => {
      if (isListening) stopDiscussionAndFinalize();
    },
    processUserUtterance: submitTamilQuery,
    toggleVoice: toggleTamilListening,
    isSpeaking: hudState === "Speaking",
    listening: isListening,
    isProcessing: hudState === "Thinking",
    continuousLoop: isListening,
    mode:
      hudState === "Speaking"
        ? "speaking"
        : hudState === "Listening (Tamil)"
        ? "listening"
        : hudState === "Thinking"
        ? "thinking"
        : "idle",
  };
}
