import React, { useEffect, useState } from "react";
import { CheckSquare, ExternalLink, GitBranch, Layers, Plus, Sparkles, Trash2, X } from "lucide-react";

export interface MissionTask {
  id: string;
  title: string;
  done: boolean;
}

export interface ConnectedSiteRepo {
  id: string;
  name: string;
  url: string;
  status: string;
}

export interface RecentActivityItem {
  id: string;
  kind: "image" | "code" | "action";
  title: string;
  preview?: string;
  timestamp: string;
}

interface MissionControlDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  recentActivities: RecentActivityItem[];
  onRunTaskPrompt?: (prompt: string) => void;
  onOpenAppBuilder?: () => void;
  onOpenAgencyHub?: () => void;
}

const TASKS_KEY = "angel_mission_tasks";
const SITES_KEY = "angel_mission_sites";

export const MissionControlDrawer: React.FC<MissionControlDrawerProps> = ({
  open,
  onClose,
  title,
  recentActivities,
  onRunTaskPrompt,
  onOpenAppBuilder,
  onOpenAgencyHub,
}) => {
  const [tasks, setTasks] = useState<MissionTask[]>(() => {
    try {
      const raw = localStorage.getItem(TASKS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [newTask, setNewTask] = useState("");

  const [sites, setSites] = useState<ConnectedSiteRepo[]>(() => {
    try {
      const raw = localStorage.getItem(SITES_KEY);
      return raw
        ? JSON.parse(raw)
        : [
            {
              id: "site_default_1",
              name: "Project_Angel_Tauri (Vercel / GitHub)",
              url: "https://github.com",
              status: "Ready",
            },
          ];
    } catch {
      return [];
    }
  });
  const [siteName, setSiteName] = useState("");
  const [siteUrl, setSiteUrl] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    } catch {}
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(SITES_KEY, JSON.stringify(sites));
    } catch {}
  }, [sites]);

  if (!open) return null;

  const handleAddTask = () => {
    const t = newTask.trim();
    if (!t) return;
    setTasks((prev) => [{ id: `task_${Date.now()}`, title: t, done: false }, ...prev]);
    setNewTask("");
  };

  const handleAddSite = () => {
    const n = siteName.trim();
    const u = siteUrl.trim();
    if (!n || !u) return;
    setSites((prev) => [{ id: `site_${Date.now()}`, name: n, url: u, status: "Connected" }, ...prev]);
    setSiteName("");
    setSiteUrl("");
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-md h-full bg-slate-950/95 border-l border-cyan-400/25 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-cyan-400" />
            <span className="text-sm font-extrabold text-white tracking-wide">{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex flex-wrap gap-2">
              {onOpenAppBuilder && (
                <button
                  type="button"
                  onClick={onOpenAppBuilder}
                  className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <ExternalLink size={14} />
                  <span>App &amp; APK Builder</span>
                </button>
              )}
              {onOpenAgencyHub && (
                <button
                  type="button"
                  onClick={onOpenAgencyHub}
                  className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <ExternalLink size={14} />
                  <span>Agency Specialists</span>
                </button>
              )}
            </div>
          {/* Card 1: Quick Tasks & Reminders */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-cyan-300 uppercase tracking-wider">
              <CheckSquare size={14} />
              <span>Quick Tasks &amp; Reminders</span>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddTask()}
                placeholder="Add daily task or reminder..."
                className="flex-1 px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/50"
              />
              <button
                type="button"
                onClick={handleAddTask}
                className="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 text-xs font-bold"
              >
                <Plus size={14} />
              </button>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {tasks.length === 0 ? (
                <div className="text-[11px] text-slate-500">No tasks yet. Add one above or ask Angel!</div>
              ) : (
                tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/30 border border-white/5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setTasks((prev) =>
                          prev.map((item) => (item.id === t.id ? { ...item, done: !item.done } : item))
                        )
                      }
                      className={`text-left flex-1 truncate ${
                        t.done ? "line-through text-slate-500" : "text-slate-200"
                      }`}
                    >
                      {t.done ? "✓ " : "○ "}
                      {t.title}
                    </button>
                    {onRunTaskPrompt && !t.done && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRunTaskPrompt(t.title);
                        }}
                        className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25"
                      >
                        Run
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTasks((prev) => prev.filter((item) => item.id !== t.id))}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Card 2: Connected Sites & Repos */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
              <GitBranch size={14} />
              <span>Connected Sites &amp; Repos</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <input
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="Project name (e.g. Vercel App)"
                className="px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddSite}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 text-xs font-bold"
                >
                  Add
                </button>
              </div>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {sites.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/30 border border-white/5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-200 truncate">{s.name}</div>
                    <div className="text-[10px] text-emerald-300 truncate">{s.status}</div>
                  </div>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1 rounded hover:bg-white/10 text-cyan-300"
                    title="Open URL"
                  >
                    <ExternalLink size={13} />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSites((prev) => prev.filter((item) => item.id !== s.id))}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Card 3: Recent Studio & Agent Activity */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-purple-300 uppercase tracking-wider">
              <Sparkles size={14} />
              <span>Recent Studio &amp; Agent Activity</span>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {recentActivities.length === 0 ? (
                <div className="text-[11px] text-slate-500">
                  Generated AnyCraft images and code snippets will appear here.
                </div>
              ) : (
                recentActivities.map((act) => (
                  <div
                    key={act.id}
                    className="p-2 rounded-xl bg-black/35 border border-white/10 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-cyan-200 truncate">{act.title}</span>
                      <span className="text-[10px] text-slate-500 font-mono">{act.timestamp}</span>
                    </div>
                    {act.kind === "image" && act.preview && (
                      <img
                        src={act.preview}
                        alt={act.title}
                        className="w-full max-h-28 object-contain rounded-lg border border-white/10 bg-black/40"
                      />
                    )}
                    {act.kind === "code" && act.preview && (
                      <pre className="text-[10px] font-mono text-slate-300 bg-black/50 p-2 rounded-lg overflow-x-auto max-h-24">
                        {act.preview}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
