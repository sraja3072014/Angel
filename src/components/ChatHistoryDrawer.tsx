import { useState } from "react";
import { ArrowLeft, FolderOpen, MessageSquare, Pencil, Plus, Search, Trash2, Check, X } from "lucide-react";
import type { ChatSession } from "./GeminiSidebar";

interface ChatHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  currentChatId: string | null;
  onNewChat: () => void;
  onSelectSession: (id: string) => void;
  onRenameSession: (id: string, newTitle: string) => void;
  onDeleteSession: (id: string) => void;
  onOpenLibrary: () => void;
}

export function ChatHistoryDrawer({
  open,
  onClose,
  sessions,
  currentChatId,
  onNewChat,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onOpenLibrary,
}: ChatHistoryDrawerProps) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? sessions.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.messages.some((m) => m.text.toLowerCase().includes(q))
      )
    : sessions;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
      <aside className="relative z-10 w-[84vw] max-w-xs h-full bg-[#060b14]/95 border-r border-white/15 backdrop-blur-2xl flex flex-col shadow-2xl pt-[max(env(safe-area-inset-top),20px)] pb-[max(env(safe-area-inset-bottom),16px)]">
        <div className="px-3.5 pb-3 border-b border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-cyan-200 transition cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <span className="text-xs font-extrabold tracking-wider text-white uppercase">
            Chat History
          </span>
        </div>

        <div className="p-3 space-y-2.5 border-b border-white/10">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="w-full py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Plus size={15} />
            <span>+ New Chat</span>
          </button>

          <div className="relative flex items-center">
            <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Chats..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-black/45 border border-white/10 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
          {filtered.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">
              {q ? "No matching chats found." : "No saved chats yet. Start talking with Angel!"}
            </div>
          ) : (
            filtered.map((s) => {
              const isActive = s.id === currentChatId;
              const isEditing = editingId === s.id;
              return (
                <div
                  key={s.id}
                  className={`group rounded-xl border p-2.5 transition ${
                    isActive
                      ? "bg-cyan-500/15 border-cyan-400/40"
                      : "bg-white/[0.03] border-white/10 hover:bg-white/[0.07]"
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="flex-1 px-2 py-1 rounded-lg bg-black/60 border border-cyan-400/50 text-xs text-white focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (draftTitle.trim()) onRenameSession(s.id, draftTitle.trim());
                          setEditingId(null);
                        }}
                        className="p-1 rounded-lg bg-emerald-500/20 text-emerald-300"
                        title="Save title"
                      >
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1 rounded-lg bg-white/10 text-slate-300"
                        title="Cancel"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(s.id);
                          onClose();
                        }}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <MessageSquare size={12} className="text-cyan-400 shrink-0" />
                          <span className="text-xs font-semibold text-white truncate">
                            {s.title}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                          {s.timestamp} • {s.messages.length} msgs
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(s.id);
                            setDraftTitle(s.title);
                          }}
                          className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-cyan-300"
                          title="Rename chat"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(s.id)}
                          className="p-1 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                          title="Delete chat"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLibrary();
            }}
            className="w-full py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <FolderOpen size={14} className="text-cyan-400" />
            <span>Library (Studio Images &amp; Assets)</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
