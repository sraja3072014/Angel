import { Capacitor } from "@capacitor/core";
import { TextToSpeech } from "@capacitor-community/text-to-speech";

export interface TtsSpeakOptions {
  text: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  onStart?: () => void;
  onEnd?: () => void;
}

export function canUseNativeAndroidTts(): boolean {
  try {
    return Capacitor.isNativePlatform() || !("speechSynthesis" in window);
  } catch {
    return !("speechSynthesis" in window);
  }
}

export async function speakWithCapacitorTts(opts: TtsSpeakOptions): Promise<boolean> {
  const cleanText = opts.text.trim();
  if (!cleanText) return false;
  const isTamil = /[\u0B80-\u0BFF]/.test(cleanText);
  const lang = opts.lang || (isTamil ? "ta-IN" : "en-IN");

  try {
    opts.onStart?.();
    await TextToSpeech.speak({
      text: cleanText,
      lang,
      rate: Math.max(0.5, Math.min(2.0, opts.rate ?? 1.0)),
      pitch: Math.max(0.5, Math.min(2.0, opts.pitch ?? 1.0)),
      volume: Math.max(0.1, Math.min(1.0, opts.volume ?? 1.0)),
      category: "ambient",
    });
    opts.onEnd?.();
    return true;
  } catch (err) {
    opts.onEnd?.();
    console.warn("Capacitor TextToSpeech failed:", err);
    return false;
  }
}

export async function stopCapacitorTts(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop();
    }
  } catch {}
}
