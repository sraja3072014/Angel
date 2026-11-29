import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  CloudRain,
  Compass,
  Cpu,
  Globe,
  MapPin,
  Radio,
  RefreshCw,
  Satellite,
  Thermometer,
  Wind,
  X,
} from "lucide-react";
import {
  buildOsmEmbedUrl,
  fetchLiveLocationWeather,
  fetchSystemTelemetry,
  latLonToTile,
  LiveWeatherTelemetry,
  LocationCoords,
  PRESET_LOCATIONS,
  SystemTelemetrySnapshot,
} from "../services/angelLiveTelemetry";

interface AngelLiveAtlasModuleProps {
  onClose: () => void;
  onInspectSnapshot?: (snapshotBase64: string, locationLabel: string) => void;
}

type AtlasLayer = "map" | "satellite" | "telemetry";

export function AngelLiveAtlasModule({ onClose, onInspectSnapshot }: AngelLiveAtlasModuleProps) {
  const [layer, setLayer] = useState<AtlasLayer>("satellite");
  const [selectedLoc, setSelectedLoc] = useState<LocationCoords>(PRESET_LOCATIONS[0]);
  const [weather, setWeather] = useState<LiveWeatherTelemetry | null>(null);
  const [sysTel, setSysTel] = useState<SystemTelemetrySnapshot | null>(null);
  const [loading, setLoading] = useState(false);

  // Camera Feed State
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<"Standby (Privacy Off)" | "LIVE LOCAL CAMERA" | "Permission Denied / Unavailable">("Standby (Privacy Off)");
  const [lastSnapshot, setLastSnapshot] = useState<string | null>(null);

  const refreshAll = async (loc = selectedLoc) => {
    setLoading(true);
    const [w, s] = await Promise.all([
      fetchLiveLocationWeather(loc.name),
      fetchSystemTelemetry(),
    ]);
    setWeather(w);
    setSysTel(s);
    setLoading(false);
  };

  useEffect(() => {
    refreshAll(selectedLoc);
    const id = window.setInterval(() => refreshAll(selectedLoc), 60000);
    return () => clearInterval(id);
  }, [selectedLoc]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const toggleCamera = async () => {
    if (cameraActive) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraActive(false);
      setCameraStatus("Standby (Privacy Off)");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      setCameraActive(true);
      setCameraStatus("LIVE LOCAL CAMERA");
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setCameraActive(false);
      setCameraStatus("Permission Denied / Unavailable");
    }
  };

  const captureSnapshot = () => {
    if (!videoRef.current || !cameraActive) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 360;
    const ctx = canvas.getContext("2d");
    ctx?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setLastSnapshot(dataUrl);
    if (onInspectSnapshot) {
      const rawB64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
      onInspectSnapshot(rawB64, selectedLoc.name);
    }
  };

  const satTile = latLonToTile(selectedLoc.lat, selectedLoc.lon, 11);
  const satTileUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${satTile.z}/${satTile.y}/${satTile.x}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[84vh] rounded-3xl bg-slate-950/90 backdrop-blur-2xl border border-cyan-400/35 shadow-[0_25px_80px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden text-white">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
            <Satellite size={18} />
          </div>
          <div>
            <div className="text-sm font-extrabold tracking-wide flex items-center gap-2">
              <span>Live Atlas, Satellite, Camera &amp; Weather</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border ${
                  weather?.freshness === "LIVE"
                    ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
                    : "bg-amber-500/20 border-amber-400/40 text-amber-300"
                }`}
              >
                {weather?.freshness || "LOADING"}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              {selectedLoc.name} ({selectedLoc.lat.toFixed(4)}° N, {selectedLoc.lon.toFixed(4)}° E) • {weather?.localTimeIst || "--"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedLoc.name}
            onChange={(e) => {
              const found = PRESET_LOCATIONS.find((l) => l.name === e.target.value);
              if (found) setSelectedLoc(found);
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            {PRESET_LOCATIONS.map((loc) => (
              <option key={loc.name} value={loc.name}>
                {loc.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => refreshAll(selectedLoc)}
            disabled={loading}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition"
            title="Refresh Live Telemetry"
          >
            <RefreshCw size={14} className={loading ? "animate-spin text-cyan-300" : ""} />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-300 hover:text-rose-200 transition"
            title="Close Live Atlas"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-3 gap-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* Left 2 Columns: Map / Satellite / Telemetry Layer */}
        <div className="lg:col-span-2 flex flex-col gap-3 min-h-[340px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "map", label: "Map", icon: MapPin },
                  { id: "satellite", label: "Live Satellite", icon: Satellite },
                  { id: "telemetry", label: "Telemetry / Radar", icon: Radio },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLayer(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
                      layer === tab.id
                        ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                        : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Icon size={13} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
            <span className="text-[10.5px] font-mono text-slate-400">
              Source: {layer === "map" ? "OpenStreetMap" : layer === "satellite" ? "Esri World Imagery" : sysTel?.source || "System"}
            </span>
          </div>

          <div className="flex-1 rounded-2xl bg-slate-900/70 border border-white/10 overflow-hidden relative min-h-[300px]">
            {layer === "map" && (
              navigator.onLine ? (
                <iframe
                  title="Live Regional Map"
                  src={buildOsmEmbedUrl(selectedLoc.lat, selectedLoc.lon)}
                  className="w-full h-full min-h-[300px] border-0 opacity-90"
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400 space-y-2">
                  <Globe size={28} className="text-slate-500" />
                  <div>Offline Mode — Live OpenStreetMap tiles require internet connectivity.</div>
                </div>
              )
            )}

            {layer === "satellite" && (
              <div className="h-full w-full flex flex-col items-center justify-center relative bg-slate-950">
                {navigator.onLine ? (
                  <>
                    <img
                      src={satTileUrl}
                      alt={`Satellite view of ${selectedLoc.name}`}
                      className="w-full h-full object-cover max-h-[400px]"
                    />
                    <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-xl bg-slate-950/85 border border-cyan-400/40 text-[11px] font-mono text-cyan-200">
                      SAT TILE z{satTile.z}/{satTile.x}/{satTile.y} • {selectedLoc.name}
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Offline Mode — Live Satellite Imagery unavailable without network.
                  </div>
                )}
              </div>
            )}

            {layer === "telemetry" && (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Cpu size={13} className="text-cyan-400" />
                    <span>CPU Utilization</span>
                  </div>
                  <div className="text-xl font-black font-mono text-cyan-200">
                    {sysTel?.cpuPercent !== null && sysTel?.cpuPercent !== undefined ? `${sysTel.cpuPercent}%` : "N/A (Browser)"}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Compass size={13} className="text-emerald-400" />
                    <span>RAM Usage</span>
                  </div>
                  <div className="text-xl font-black font-mono text-emerald-200">
                    {sysTel?.ramUsedMb ? `${sysTel.ramUsedMb} / ${sysTel.ramTotalMb} MB` : "N/A (Browser)"}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1">
                  <div className="text-[11px] text-slate-400">Network Link</div>
                  <div className={`text-sm font-bold ${sysTel?.networkOnline ? "text-emerald-300" : "text-rose-300"}`}>
                    {sysTel?.networkOnline ? "ONLINE (Active)" : "OFFLINE"}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1">
                  <div className="text-[11px] text-slate-400">Telemetry Source</div>
                  <div className="text-sm font-mono text-slate-200">{sysTel?.source || "System"}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Current Weather + Camera Feed */}
        <div className="flex flex-col gap-4">
          {/* Weather Card */}
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                Current Weather
              </span>
              <span className="text-[10px] font-mono text-slate-400">{weather?.source || "wttr.in"}</span>
            </div>
            <div className="flex items-baseline justify-between">
              <div className="text-3xl font-black text-white flex items-center gap-1.5">
                <Thermometer size={20} className="text-amber-300" />
                <span>{weather?.temperatureC || "--"}</span>
              </div>
              <div className="text-xs text-cyan-200 font-semibold">{weather?.condition || "Loading..."}</div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px] pt-1">
              <div className="p-2 rounded-xl bg-black/40 border border-white/5">
                <div className="text-slate-400 flex items-center gap-1"><CloudRain size={11} /> Rain</div>
                <div className="font-bold text-white mt-0.5">{weather?.rainChance || "--"}</div>
              </div>
              <div className="p-2 rounded-xl bg-black/40 border border-white/5">
                <div className="text-slate-400">Humidity</div>
                <div className="font-bold text-white mt-0.5">{weather?.humidity || "--"}</div>
              </div>
              <div className="p-2 rounded-xl bg-black/40 border border-white/5">
                <div className="text-slate-400 flex items-center gap-1"><Wind size={11} /> Wind</div>
                <div className="font-bold text-white mt-0.5">{weather?.windKmph || "--"}</div>
              </div>
            </div>
          </div>

          {/* Camera Feed Panel */}
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Camera size={13} />
                <span>Camera Feed</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border ${
                  cameraActive
                    ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
                    : "bg-slate-800 border-white/10 text-slate-400"
                }`}
              >
                {cameraStatus}
              </span>
            </div>

            <div className="flex-1 min-h-[150px] rounded-xl bg-black/60 border border-white/10 overflow-hidden flex items-center justify-center relative">
              {cameraActive ? (
                <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
              ) : lastSnapshot ? (
                <img src={lastSnapshot} alt="Captured snapshot" className="w-full h-full object-cover" />
              ) : (
                <div className="text-center text-[11px] text-slate-400 p-4 space-y-1">
                  <CameraOff size={22} className="mx-auto text-slate-500" />
                  <div>Camera is off (Privacy Guard). Click Start Camera to inspect feed.</div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={toggleCamera}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                  cameraActive
                    ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                    : "bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30"
                }`}
              >
                {cameraActive ? "Stop Camera" : "Start Camera"}
              </button>
              {cameraActive && (
                <button
                  type="button"
                  onClick={captureSnapshot}
                  className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-bold"
                >
                  Inspect Frame
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
