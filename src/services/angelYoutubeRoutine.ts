import { invoke } from "@tauri-apps/api/core";
import { CloudBrainService } from "./cloudBrain";

export interface MorningYoutubeRoutineConfig {
  enabled: boolean;
  triggerTime: string; // "HH:MM" 24-hour
  queryOrUrl: string;
  target: "desktop" | "mobile";
  durationMinutes: number;
  autoStop: boolean;
  lastTriggeredDate?: string;
}

const ROUTINE_STORAGE_KEY = "angel_morning_youtube_routine_v1";
let activeAutoStopTimer: number | undefined;

export function getDefaultMorningYoutubeRoutine(): MorningYoutubeRoutineConfig {
  return {
    enabled: false,
    triggerTime: "06:30",
    queryOrUrl: "Krishnan songs",
    target: "desktop",
    durationMinutes: 20,
    autoStop: true,
    lastTriggeredDate: "",
  };
}

export function loadMorningYoutubeRoutine(): MorningYoutubeRoutineConfig {
  const defaults = getDefaultMorningYoutubeRoutine();
  try {
    const raw = localStorage.getItem(ROUTINE_STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveMorningYoutubeRoutine(cfg: MorningYoutubeRoutineConfig): void {
  localStorage.setItem(ROUTINE_STORAGE_KEY, JSON.stringify(cfg));
}

export function buildYoutubeUrl(queryOrUrl: string): string {
  const trimmed = queryOrUrl.trim() || "Krishnan songs";
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`;
}

export async function triggerMorningYoutubeRoutine(
  cfg: MorningYoutubeRoutineConfig,
  brain?: CloudBrainService
): Promise<{ ok: boolean; message: string }> {
  const url = buildYoutubeUrl(cfg.queryOrUrl);

  if (activeAutoStopTimer !== undefined) {
    window.clearTimeout(activeAutoStopTimer);
    activeAutoStopTimer = undefined;
  }

  if (cfg.target === "mobile" && brain) {
    await brain.sendMobileCommand(`OPEN_URL:${url}`);
  } else {
    await invoke<string>("open_youtube_routine_url", { url });
  }

  if (cfg.autoStop && cfg.durationMinutes > 0) {
    const ms = Math.max(1, cfg.durationMinutes) * 60 * 1000;
    activeAutoStopTimer = window.setTimeout(async () => {
      try {
        await invoke<string>("stop_youtube_routine_audio");
      } catch {
        // Ignore if media stop unavailable
      }
      activeAutoStopTimer = undefined;
    }, ms);
  }

  return {
    ok: true,
    message:
      cfg.autoStop && cfg.durationMinutes > 0
        ? `Morning YouTube Routine started (${cfg.durationMinutes} min auto-stop scheduled).`
        : "Morning YouTube Routine opened.",
  };
}
