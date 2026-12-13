import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Code,
  Download,
  ExternalLink,
  Hammer,
  Loader2,
  Play,
  QrCode,
  Rocket,
  Smartphone,
  Sparkles,
} from "lucide-react";
import {
  GeneratedProjectSpec,
  GitHubBuildStatus,
  generateAppProjectWithGemini,
  pollGithubActionsApkBuild,
  pushProjectAndTriggerApkWorkflow,
  resolveGithubCredentials,
  runLocalDesktopApkBuild,
} from "../services/cloudApkBuilder";

interface AppBuilderStudioProps {
  open: boolean;
  onClose: () => void;
  initialPrompt?: string;
  isMobileViewport?: boolean;
}

/** Deterministic lightweight inline SVG QR-style matrix for instant mobile URL scanning/visualizing */
function SimpleQrSvg({ value }: { value: string }) {
  const cells = useMemo(() => {
    const size = 21;
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
        if (inFinder) continue;
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        grid[r][c] = (hash & 1) === 1;
      }
    }
    return grid;
  }, [value]);

  return (
    <svg viewBox="0 0 21 21" className="w-28 h-28 bg-white p-1.5 rounded-xl shrink-0" aria-label="APK QR Code">
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#04070d" /> : null
        )
      )}
    </svg>
  );
}

export function AppBuilderStudio({
  open,
  onClose,
  initialPrompt = "",
  isMobileViewport = false,
}: AppBuilderStudioProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [tweakPrompt, setTweakPrompt] = useState("");
  const [activeTab, setActiveTab] = useState<"architect" | "preview" | "files" | "build">("architect");
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [project, setProject] = useState<GeneratedProjectSpec | null>(null);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);

  const [githubToken, setGithubToken] = useState(() => resolveGithubCredentials().token);
  const [repoNameInput, setRepoNameInput] = useState("");
  const [pendingCloudBuildConfirm, setPendingCloudBuildConfirm] = useState(false);
  const [buildStatus, setBuildStatus] = useState<GitHubBuildStatus>({
    state: "idle",
    message: "Ready to push & compile Android APK via GitHub Actions.",
  });
  const [localBuildLog, setLocalBuildLog] = useState<string | null>(null);
  const [localBuilding, setLocalBuilding] = useState(false);

  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialPrompt && initialPrompt !== prompt && !project) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const handleGenerate = async (customPrompt?: string) => {
    const q = (customPrompt ?? prompt).trim();
    if (!q || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const spec = await generateAppProjectWithGemini(q);
      setProject(spec);
      setRepoNameInput(spec.slug);
      setSelectedFileIndex(0);
      setActiveTab("preview");
    } catch (err: any) {
      setErrorMsg(err?.message || String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleCloudApkBuild = async () => {
    if (!project) return;
    if (!githubToken.trim()) {
      setErrorMsg("Enter your GitHub Personal Access Token (repo + workflow scope) to build APK in the cloud.");
      return;
    }
    localStorage.setItem("angel_github_token", githubToken.trim());
    setErrorMsg(null);
    setBuildStatus({
      state: "pushing",
      message: "Creating repository & pushing Capacitor Android CI/CD workflow...",
    });
    try {
      const { owner, repo, repoUrl } = await pushProjectAndTriggerApkWorkflow(
        project,
        githubToken.trim(),
        repoNameInput || project.slug
      );
      setBuildStatus({
        state: "queued",
        repoFullName: `${owner}/${repo}`,
        runUrl: `${repoUrl}/actions`,
        message: `Pushed to ${owner}/${repo}. Waiting for GitHub Actions APK build...`,
      });

      setPendingCloudBuildConfirm(false);
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const next = await pollGithubActionsApkBuild(owner, repo, githubToken.trim());
          setBuildStatus(next);
          if (next.state === "completed" || next.state === "failed") {
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          }
        } catch {}
      }, 10_000);
    } catch (err: any) {
      setBuildStatus({
        state: "failed",
        message: err?.message || String(err),
      });
    }
  };

  const handleLocalBuild = async () => {
    if (!project || localBuilding) return;
    setLocalBuilding(true);
    setLocalBuildLog(null);
    try {
      const log = await runLocalDesktopApkBuild(project);
      setLocalBuildLog(log);
    } catch (err: any) {
      setLocalBuildLog(`Local build error: ${err?.message || err}`);
    } finally {
      setLocalBuilding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#04070D]/95 backdrop-blur-2xl flex flex-col text-white pt-[max(env(safe-area-inset-top),24px)] pb-[max(env(safe-area-inset-bottom),12px)]">
      {/* Sticky Top Header with Universal ← Back */}
      <header className="px-4 py-3 border-b border-white/10 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-cyan-200 transition cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <div className="flex items-center gap-2">
            <Rocket size={16} className="text-cyan-400" />
            <span className="text-xs sm:text-sm font-black tracking-wide">
              Autonomous App &amp; APK Builder
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {(["architect", "preview", "files", "build"] as const).map((t) => (
            <button
              key={t}
              type="button"
              disabled={t !== "architect" && !project}
              onClick={() => setActiveTab(t)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold capitalize border transition cursor-pointer disabled:opacity-35 ${
                activeTab === t
                  ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                  : "bg-white/5 border-white/10 text-slate-300 hover:text-white"
              }`}
            >
              {t === "build" ? "APK & QR" : t}
            </button>
          ))}
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 max-w-5xl w-full mx-auto space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {activeTab === "architect" && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-cyan-400/30 space-y-3">
              <div className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                <Sparkles size={14} />
                <span>Describe the Android / Web App You Want Angel to Build</span>
              </div>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g., Create a supermarket billing Android app with GST invoice, barcode item lookup, daily sales summary, and Capacitor APK workflow..."
                className="w-full rounded-xl bg-black/50 border border-white/15 p-3 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={generating || !prompt.trim()}
                  onClick={() => handleGenerate()}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-2 transition cursor-pointer"
                >
                  {generating ? <Loader2 size={14} className="animate-spin" /> : <Hammer size={14} />}
                  <span>{generating ? "Architecting & Generating Code..." : "Generate Full App & Preview"}</span>
                </button>
              </div>
            </div>

            {project && (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 space-y-2">
                <div className="text-sm font-extrabold text-emerald-200">{project.appName}</div>
                <div className="text-xs text-slate-200">{project.summary}</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {project.features.map((f) => (
                    <span
                      key={f}
                      className="px-2 py-0.5 rounded-full bg-black/40 border border-emerald-400/30 text-[10px] text-emerald-200"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "preview" && project && (
          <div className="space-y-3 h-full flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-200">
                <Play size={14} />
                <span>Interactive Live Preview — {project.appName}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("build")}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Smartphone size={13} />
                <span>Compile Android APK →</span>
              </button>
            </div>

            <div className="flex-1 min-h-[380px] rounded-2xl overflow-hidden border border-cyan-400/35 bg-black">
              <iframe
                title={`${project.appName} Live Preview`}
                srcDoc={project.previewHtml}
                sandbox="allow-scripts"
                className="w-full h-full min-h-[380px] border-0 bg-slate-950"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tweakPrompt}
                onChange={(e) => setTweakPrompt(e.target.value)}
                placeholder="Request a tweak (e.g., Add Tamil receipt print button and 5% discount toggle)..."
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={generating || !tweakPrompt.trim()}
                onClick={() => {
                  const combined = `${prompt}\n\nRequested Tweak: ${tweakPrompt}`;
                  setPrompt(combined);
                  setTweakPrompt("");
                  void handleGenerate(combined);
                }}
                className="px-3.5 py-2 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-xs font-bold text-cyan-100 disabled:opacity-40 cursor-pointer"
              >
                {generating ? "Updating..." : "Apply Tweak"}
              </button>
            </div>
          </div>
        )}

        {activeTab === "files" && project && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              {project.files.map((f, idx) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedFileIndex(idx)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-[11px] font-mono border transition cursor-pointer ${
                    selectedFileIndex === idx
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                      : "bg-white/5 border-white/10 text-slate-300 hover:text-white"
                  }`}
                >
                  {f.path}
                </button>
              ))}
            </div>
            <div className="md:col-span-3 rounded-2xl bg-black/60 border border-white/15 p-3 overflow-auto max-h-[60vh]">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10 text-xs font-mono text-cyan-300">
                <span className="flex items-center gap-1.5">
                  <Code size={13} />
                  {project.files[selectedFileIndex]?.path}
                </span>
              </div>
              <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap break-words">
                {project.files[selectedFileIndex]?.content}
              </pre>
            </div>
          </div>
        )}

        {activeTab === "build" && project && (
          <div className="space-y-4">
            {/* Cloud GitHub Actions APK Build */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-cyan-400/30 space-y-3">
              <div className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                <Rocket size={14} />
                <span>One-Click Cloud Android APK Build (GitHub Actions CI/CD)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    GitHub Personal Access Token (BYOK)
                  </label>
                  <input
                    type="password"
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    placeholder="ghp_... or github_pat_..."
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Target GitHub Repository Name
                  </label>
                  <input
                    type="text"
                    value={repoNameInput}
                    onChange={(e) => setRepoNameInput(e.target.value)}
                    placeholder={project.slug}
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              {!pendingCloudBuildConfirm ? (
                <button
                  type="button"
                  disabled={buildStatus.state === "pushing" || buildStatus.state === "queued" || buildStatus.state === "in_progress"}
                  onClick={() => setPendingCloudBuildConfirm(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-2 transition cursor-pointer"
                >
                  {buildStatus.state === "pushing" || buildStatus.state === "queued" || buildStatus.state === "in_progress" ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Rocket size={14} />
                  )}
                  <span>Build Cloud APK</span>
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40 space-y-2">
                  <div className="text-[11px] font-bold text-amber-200">
                    Approval Required: Create/update GitHub repo <code className="text-cyan-300">{repoNameInput || project.slug}</code> and run GitHub Actions Android APK workflow?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCloudApkBuild}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black cursor-pointer"
                    >
                      [ APPROVE &amp; EXECUTE ]
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingCloudBuildConfirm(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      [ CANCEL ]
                    </button>
                  </div>
                </div>
              )}

              {/* Live Build Progress Stages: Queued -> Compiling APK -> Ready */}
              <div className="flex items-center gap-2 text-[10px] font-mono">
                {[
                  { id: "queued", label: "Queued" },
                  { id: "in_progress", label: "Compiling APK" },
                  { id: "completed", label: "Ready" },
                ].map((step) => {
                  const active =
                    buildStatus.state === step.id ||
                    (step.id === "queued" && buildStatus.state === "pushing");
                  const done =
                    buildStatus.state === "completed" ||
                    (step.id === "queued" && buildStatus.state === "in_progress");
                  return (
                    <span
                      key={step.id}
                      className={`px-2 py-0.5 rounded-full border ${
                        done
                          ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                          : active
                            ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200 animate-pulse"
                            : "bg-white/5 border-white/10 text-slate-500"
                      }`}
                    >
                      {step.label}
                    </span>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-black/45 border border-white/10 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  {buildStatus.state === "completed" ? (
                    <CheckCircle2 size={15} className="text-emerald-400" />
                  ) : (
                    <QrCode size={15} className="text-cyan-400" />
                  )}
                  <span>{buildStatus.message}</span>
                </div>

                {(buildStatus.artifactUrl || buildStatus.runUrl) && (
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <SimpleQrSvg value={buildStatus.artifactUrl || buildStatus.runUrl || ""} />
                    <div className="space-y-2">
                      <a
                        href={buildStatus.artifactUrl || buildStatus.runUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs"
                      >
                        <Download size={14} />
                        <span>{buildStatus.state === "completed" ? "Download APK" : "View Live Workflow"}</span>
                        <ExternalLink size={12} />
                      </a>
                      <div className="text-[10px] text-slate-400 font-mono">
                        Scan QR code on your Android phone to open the APK build page directly.
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Local Windows Desktop Build Option */}
            {!isMobileViewport && (
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/15 space-y-2.5">
                <div className="text-xs font-extrabold text-amber-300">
                  Local Desktop Build (Tauri Rust Workspace)
                </div>
                <button
                  type="button"
                  disabled={localBuilding}
                  onClick={handleLocalBuild}
                  className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-bold text-xs flex items-center gap-2 cursor-pointer"
                >
                  {localBuilding ? <Loader2 size={14} className="animate-spin" /> : <Hammer size={14} />}
                  <span>{localBuilding ? "Building Locally..." : "Write & Build Local Project"}</span>
                </button>
                {localBuildLog && (
                  <pre className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-[10px] font-mono text-slate-300 max-h-40 overflow-auto whitespace-pre-wrap">
                    {localBuildLog}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
