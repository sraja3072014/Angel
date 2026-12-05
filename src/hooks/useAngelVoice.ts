import { useCallback, useEffect, useRef, useState } from "react";
import { angelVoice } from "../services/voiceEngine";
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
  onListeningStart?: () => void;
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
    continuousMode,
    setContinuousMode,
    rearmAfterTts: () => {
      if (!continuousModeRef.current || manualStopRef.current || recognitionRef.current) return;
      if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);

      const waitForSpeechEnd = () => {
        if (!continuousModeRef.current || manualStopRef.current || recognitionRef.current) return;
        if (angelVoice.isCurrentlySpeaking()) {
          rearmTimerRef.current = window.setTimeout(waitForSpeechEnd, 100);
          return;
        }
        rearmTimerRef.current = window.setTimeout(() => {
          rearmTimerRef.current = null;
          if (!continuousModeRef.current || manualStopRef.current || recognitionRef.current) return;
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
