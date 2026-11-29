import { useEffect, useState } from "react";
import {
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  MapPin,
  RefreshCw,
  Sun,
} from "lucide-react";
import {
  fetchLiveLocationWeather,
  LiveWeatherTelemetry,
} from "../services/angelLiveTelemetry";

function renderWeatherIcon(condition: string) {
  const c = condition.toLowerCase();
  if (c.includes("thunder") || c.includes("storm")) {
    return <CloudLightning size={16} className="text-amber-300 shrink-0" />;
  }
  if (c.includes("rain") || c.includes("shower") || c.includes("drizzle")) {
    return <CloudRain size={16} className="text-sky-300 shrink-0" />;
  }
  if (c.includes("partly") || c.includes("few clouds") || c.includes("scattered")) {
    return <CloudSun size={16} className="text-amber-300 shrink-0" />;
  }
  if (c.includes("cloud") || c.includes("overcast") || c.includes("mist") || c.includes("fog")) {
    return <Cloud size={16} className="text-slate-300 shrink-0" />;
  }
  return <Sun size={16} className="text-amber-300 shrink-0" />;
}

function formatIstCompact(): { time: string; dayDate: string } {
  const now = new Date();
  try {
    const time = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(now);
    const dayDate = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "short",
      day: "2-digit",
      month: "short",
    }).format(now);
    return { time, dayDate };
  } catch {
    return {
      time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      dayDate: now.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "short" }),
    };
  }
}

export function AngelTopLeftWeatherClock({
  location = "Koduvai, Tamil Nadu",
}: {
  location?: string;
}) {
  const [clock, setClock] = useState(() => formatIstCompact());
  const [weather, setWeather] = useState<LiveWeatherTelemetry | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadWeather = async () => {
    setRefreshing(true);
    try {
      const data = await fetchLiveLocationWeather(location);
      setWeather(data);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const tick = setInterval(() => setClock(formatIstCompact()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    loadWeather();
    const poll = setInterval(loadWeather, 10 * 60 * 1000);
    return () => clearInterval(poll);
  }, [location]);

  const tempLabel = weather?.temperatureC && weather.temperatureC !== "--" ? weather.temperatureC : "--°C";
  const conditionLabel = weather?.condition || "Checking...";
  const isLive = weather?.freshness === "LIVE";

  return (
    <div
      className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-slate-950/35 backdrop-blur-md border border-white/15 shadow-lg text-white select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      title={`Weather: ${conditionLabel} | ${weather?.source || "Local"}`}
    >
      <div className="flex items-center gap-1.5">
        {renderWeatherIcon(conditionLabel)}
        <span className="text-xs font-extrabold tracking-tight text-white">
          {tempLabel}
        </span>
      </div>

      <span className="h-3.5 w-px bg-white/15" />

      <div className="flex items-center gap-1.5 text-[11px] font-mono">
        <span className="font-bold text-cyan-200">{clock.time}</span>
        <span className="text-slate-400 hidden sm:inline">• {clock.dayDate} (IST)</span>
      </div>

      <span className="h-3.5 w-px bg-white/15 hidden md:inline-block" />

      <div className="hidden md:flex items-center gap-1 text-[10.5px] text-slate-300">
        <MapPin size={11} className="text-cyan-400 shrink-0" />
        <span className="truncate max-w-[130px]">{location.split(",")[0]}</span>
        <span
          className={`ml-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono ${
            isLive ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"
          }`}
        >
          {isLive ? "LIVE" : "OFFLINE"}
        </span>
      </div>

      <button
        type="button"
        onClick={loadWeather}
        title="Refresh weather"
        className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-cyan-200 transition"
      >
        <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
      </button>
    </div>
  );
}
