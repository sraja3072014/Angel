import { invoke } from "@tauri-apps/api/core";

export interface LocationCoords {
  name: string;
  lat: number;
  lon: number;
}

export interface LiveWeatherTelemetry {
  location: string;
  temperatureC: string;
  feelsLikeC: string;
  condition: string;
  humidity: string;
  windKmph: string;
  rainChance: string;
  localTimeIst: string;
  freshness: "LIVE" | "OFFLINE / CACHED";
  source: string;
}

export interface SystemTelemetrySnapshot {
  cpuPercent: number | null;
  ramUsedMb: number | null;
  ramTotalMb: number | null;
  networkOnline: boolean;
  source: "Tauri Rust" | "Browser Fallback";
  timestamp: string;
}

export const PRESET_LOCATIONS: LocationCoords[] = [
  { name: "Koduvai, Tamil Nadu", lat: 11.1066, lon: 77.4547 },
  { name: "Tiruppur, Tamil Nadu", lat: 11.1085, lon: 77.3411 },
  { name: "Coimbatore, Tamil Nadu", lat: 11.0168, lon: 76.9558 },
  { name: "Chennai, Tamil Nadu", lat: 13.0827, lon: 80.2707 },
];

export function getIndiaLocalTime(): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(new Date());
  } catch {
    return new Date().toLocaleTimeString();
  }
}

export async function fetchLiveLocationWeather(
  locationName = "Koduvai, Tamil Nadu"
): Promise<LiveWeatherTelemetry> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3800);
  const localTimeIst = getIndiaLocalTime();

  try {
    const query = locationName.trim() || "Koduvai,Tamil+Nadu";
    const res = await fetch(`https://wttr.in/${encodeURIComponent(query)}?format=j1`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data?.current_condition?.[0];
    const hourly = data?.weather?.[0]?.hourly?.[0];
    return {
      location: locationName,
      temperatureC: cur?.temp_C ? `${cur.temp_C}°C` : "--",
      feelsLikeC: cur?.FeelsLikeC ? `${cur.FeelsLikeC}°C` : "--",
      condition: cur?.weatherDesc?.[0]?.value || "Clear",
      humidity: cur?.humidity ? `${cur.humidity}%` : "--",
      windKmph: cur?.windspeedKmph ? `${cur.windspeedKmph} km/h` : "--",
      rainChance: hourly?.chanceofrain ? `${hourly.chanceofrain}%` : "--",
      localTimeIst,
      freshness: "LIVE",
      source: "wttr.in",
    };
  } catch {
    return {
      location: locationName,
      temperatureC: "--",
      feelsLikeC: "--",
      condition: "Offline / Weather API Unreachable",
      humidity: "--",
      windKmph: "--",
      rainChance: "--",
      localTimeIst,
      freshness: "OFFLINE / CACHED",
      source: "Local Clock Only",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSystemTelemetry(): Promise<SystemTelemetrySnapshot> {
  const timestamp = getIndiaLocalTime();
  try {
    const raw = await invoke<any>("get_system_telemetry");
    return {
      cpuPercent: typeof raw?.cpu_usage === "number" ? Math.round(raw.cpu_usage) : null,
      ramUsedMb: typeof raw?.used_memory_mb === "number" ? Math.round(raw.used_memory_mb) : null,
      ramTotalMb: typeof raw?.total_memory_mb === "number" ? Math.round(raw.total_memory_mb) : null,
      networkOnline: navigator.onLine,
      source: "Tauri Rust",
      timestamp,
    };
  } catch {
    return {
      cpuPercent: null,
      ramUsedMb: null,
      ramTotalMb: null,
      networkOnline: navigator.onLine,
      source: "Browser Fallback",
      timestamp,
    };
  }
}

export function buildOsmEmbedUrl(lat: number, lon: number, delta = 0.08): string {
  const left = (lon - delta).toFixed(4);
  const bottom = (lat - delta).toFixed(4);
  const right = (lon + delta).toFixed(4);
  const top = (lat + delta).toFixed(4);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${left}%2C${bottom}%2C${right}%2C${top}&layer=mapnik&marker=${lat.toFixed(
    4
  )}%2C${lon.toFixed(4)}`;
}

export function latLonToTile(lat: number, lon: number, zoom = 11): { x: number; y: number; z: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y, z: zoom };
}
