import { useCallback, useEffect, useRef, useState } from "react";
import { angelVoice } from "../services/voiceEngine";
import { AngelTamilLiveClient, GoogleLiveStatus, isGoogleLiveModeEnabled, setGoogleLiveModeEnabled, TamilLiveProposal } from "../services/angelTamilLive";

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
  [key: string]: any;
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
  const finalBufferRef = useRef<string>("");
  const latestTranscriptRef = useRef<string>("");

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

  // Stop Discussion -> Convert to Text directly into Main Prompt Box
  const stopDiscussionAndFinalize = useCallback((): string => {
    setHudState("Converting to Text");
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

    const finalized = (latestTranscriptRef.current || finalBufferRef.current).trim();
    finalBufferRef.current = "";
    latestTranscriptRef.current = "";
    if (finalized) {
      options?.onTranscriptFinalized?.(finalized);
    }
    setTimeout(() => setHudState("Ready"), 350);
    return finalized;
  }, [options, stopWaveformLoop]);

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

  const toggleTamilListening = useCallback(() => {
    if (isListening) {
      return stopDiscussionAndFinalize();
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setAssistantReplyTa("உலாவியில் நேரடி SpeechRecognition ஆதரவு இல்லை; Main Prompt Box-ல் தமிழில் தட்டச்சு செய்யவும்.");
      return "";
    }

    interruptAndBargeIn();
    liveClientRef.current?.connectGeminiLiveWebSocket();
    finalBufferRef.current = "";
    latestTranscriptRef.current = "";
    setLiveTranscript("");

    const rec = new SpeechRec();
    rec.lang = "ta-IN";
    rec.interimResults = true;
    rec.continuous = true;

    rec.onstart = () => {
      setIsListening(true);
      setHudState("Listening (Tamil)");
      startLiveMicWaveform();
    };

    rec.onresult = (event: any) => {
      // Instant barge-in if audio was playing when user speaks
      if (sampleAudioRef.current) {
        interruptAndBargeIn();
      }

      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = String(event.results[i][0]?.transcript || "").trim();
        if (!chunk) continue;
        if (event.results[i].isFinal) {
          const cur = finalBufferRef.current.trim();
          if (!cur) {
            finalBufferRef.current = chunk;
          } else if (!cur.endsWith(chunk)) {
            finalBufferRef.current = `${cur} ${chunk}`.trim();
          }
        } else {
          interim = `${interim} ${chunk}`.trim();
        }
      }

      // Debounce/coalesce rapid interim updates (~45ms) so Tamil Unicode never flickers or drops
      const combined = `${finalBufferRef.current} ${interim}`.trim();
      latestTranscriptRef.current = combined;
      if (interimTimerRef.current) window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = window.setTimeout(() => {
        setLiveTranscript(combined);
      }, 45);
    };

    rec.onerror = () => {
      // Keep session resilient unless fatal
    };

    rec.onend = () => {
      // Keep discussion alive until Stop Discussion unless already stopped
      if (recognitionRef.current === rec) {
        try {
          rec.start();
        } catch {
          setIsListening(false);
          stopWaveformLoop();
          setHudState("Ready");
        }
      }
    };

    recognitionRef.current = rec;
    rec.start();
    return "";
  }, [interruptAndBargeIn, isListening, startLiveMicWaveform, stopDiscussionAndFinalize, stopWaveformLoop]);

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
