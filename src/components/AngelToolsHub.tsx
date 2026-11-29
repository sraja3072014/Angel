import { useMemo, useState } from "react";
import {
  BookMarked,
  Bot,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import {
  CURATED_CATEGORIES,
  CURATED_RESOURCES,
  CuratedResourceCategory,
  CuratedResourceItem,
} from "../data/angelCuratedResources";
import { angelAgentClient } from "../services/angelAgentClient";
import { askRoutedBrain } from "../services/angelModelRouter";
import { CloudBrainService } from "../services/cloudBrain";

type StackFilter = "all" | "angel_zero_python" | "external_stack";

export function AngelToolsHub({
  onClose,
  brain,
}: {
  onClose: () => void;
  brain: CloudBrainService;
}) {
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | CuratedResourceCategory>("ALL");
  const [stackFilter, setStackFilter] = useState<StackFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingSaveItem, setPendingSaveItem] = useState<CuratedResourceItem | null>(null);
  const [saveNotice, setSaveNotice] = useState("");
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchOutput, setResearchOutput] = useState("");
  const [escalationItem, setEscalationItem] = useState<CuratedResourceItem | null>(null);
  const [escalationMsg, setEscalationMsg] = useState("");

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CURATED_RESOURCES.filter((item) => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) return false;
      if (stackFilter === "angel_zero_python" && !item.zeroPythonCompatible) return false;
      if (stackFilter === "external_stack" && item.zeroPythonCompatible) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.summaryTa.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, stackFilter, searchQuery]);

  const handleApproveSave = async () => {
    if (!pendingSaveItem) return;
    const item = pendingSaveItem;
    setPendingSaveItem(null);
    const fileName = `resource_${item.id}.md`;
    const content = `# ${item.name}\n\n- Category: ${item.category}\n- Stack: ${item.stackNote}\n- Angel Zero-Python Compatible: ${item.zeroPythonCompatible}\n- Reference: ${item.reference}\n- Tags: ${item.tags.join(", ")}\n\n## Summary\n${item.description}\n\n## Tamil Notes\n${item.summaryTa}\n`;
    const idempotencyKey = `curated_res_${item.id}`;
    try {
      const savedPath = await angelAgentClient.writeSecondBrainResearch(
        fileName,
        content,
        true,
        idempotencyKey
      );
      setSaveNotice(`சேமிக்கப்பட்டது (_research/): ${savedPath}`);
    } catch (err: any) {
      setSaveNotice(`பாதுகாப்பு / Idempotency தகவல்: ${err?.message || err}`);
    }
  };

  const handleAskResearchTeam = async (item: CuratedResourceItem, allowOnline = false) => {
    setResearchBusy(true);
    setEscalationMsg("");
    setEscalationItem(null);
    try {
      const res = await askRoutedBrain(
        "research_offline",
        `You are the Research Team (Offline-First). Summarize how "${item.name}" (${item.category}, ${item.stackNote}) can be used safely.
Note: Project Angel itself is STRICT Zero-Python (Rust + Tauri v2 + React 19 + TS), while external/new projects may use Python or any stack.
Reply concisely in natural TAMIL (3 bullets).`,
        brain,
        { allowOnlineEscalation: allowOnline }
      );
      if (!res.ok && res.needsEscalationApproval) {
        setEscalationItem(item);
        setEscalationMsg(res.errorTa || "Offline Research Brain கிடைக்கவில்லை.");
        return;
      }
      setResearchOutput(`**${item.name} — Research Team குறிப்பு (${res.usedBrain}):**\n${res.text}`);
    } finally {
      setResearchBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[88vh] rounded-3xl bg-slate-950/92 backdrop-blur-2xl border border-cyan-400/35 shadow-[0_25px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
              <BookMarked size={17} />
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-wide flex items-center gap-2">
                <span>Curated Tools &amp; Resources Hub</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
                  {CURATED_RESOURCES.length} Resources
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Coding · AI Agents &amp; APIs · Video/Creative · Open-Source Alternatives (Offline Research &amp; _research/ Vault)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-300 hover:text-rose-200 transition"
          >
            <X size={15} />
          </button>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 border-b border-slate-800/60 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  selectedCategory === "ALL"
                    ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                    : "bg-white/5 border-white/10 text-slate-400"
                }`}
              >
                All Categories
              </button>
              {CURATED_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    selectedCategory === cat
                      ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                      : "bg-white/5 border-white/10 text-slate-400"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setStackFilter("all")}
                className={`px-2.5 py-1 rounded-lg border font-bold ${
                  stackFilter === "all"
                    ? "bg-white/15 border-white/30 text-white"
                    : "bg-white/5 border-white/10 text-slate-400"
                }`}
              >
                All Stacks
              </button>
              <button
                type="button"
                onClick={() => setStackFilter("angel_zero_python")}
                className={`px-2.5 py-1 rounded-lg border font-bold ${
                  stackFilter === "angel_zero_python"
                    ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                    : "bg-white/5 border-white/10 text-slate-400"
                }`}
              >
                Zero-Python / Angel-Compatible
              </button>
              <button
                type="button"
                onClick={() => setStackFilter("external_stack")}
                className={`px-2.5 py-1 rounded-lg border font-bold ${
                  stackFilter === "external_stack"
                    ? "bg-purple-500/20 border-purple-400 text-purple-200"
                    : "bg-white/5 border-white/10 text-slate-400"
                }`}
              >
                Other Projects / Python or External
              </button>
            </div>

            <div className="relative w-64">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tools, APIs, tags..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>
        </div>

        {/* Body (Invisible Scrollbars) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {saveNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-400/40 text-emerald-200 font-mono text-[11px]">
              {saveNotice}
            </div>
          )}

          {pendingSaveItem && (
            <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2">
              <div className="text-amber-200 flex items-center gap-1.5">
                <ShieldAlert size={14} />
                <span>
                  Action Approval Gate: Save <b>{pendingSaveItem.name}</b> into{" "}
                  <code>Documents/Project_Angel_Brain/_research/</code>? (_raw stays read-only)
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleApproveSave}
                  className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                >
                  Allow Once
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSaveItem(null)}
                  className="px-3 py-1 rounded-lg bg-white/10 text-slate-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {escalationMsg && escalationItem && (
            <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-200">{escalationMsg}</span>
              <button
                type="button"
                onClick={() => handleAskResearchTeam(escalationItem, true)}
                className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold"
              >
                Approve Online Escalation
              </button>
            </div>
          )}

          {researchOutput && (
            <div className="p-3.5 rounded-2xl bg-cyan-950/30 border border-cyan-400/35 whitespace-pre-wrap text-slate-100">
              {researchOutput}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-extrabold text-white">{item.name}</div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono shrink-0 ${
                        item.zeroPythonCompatible
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-purple-500/20 text-purple-200"
                      }`}
                    >
                      {item.zeroPythonCompatible ? "Zero-Python" : "External Stack"}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-cyan-300">{item.category}</div>
                  <div className="text-[11px] text-slate-300">{item.summaryTa}</div>
                  <div className="text-[10.5px] text-slate-400">{item.description}</div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded bg-white/10 text-[9.5px] text-slate-300"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    disabled={researchBusy}
                    onClick={() => handleAskResearchTeam(item, false)}
                    className="px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-purple-200 text-[10.5px] font-bold flex items-center gap-1"
                  >
                    <Bot size={11} /> Offline Research
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingSaveItem(item)}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[10.5px] font-bold flex items-center gap-1"
                  >
                    <Save size={11} /> Save _research
                  </button>
                </div>
              </div>
            ))}
          </div>

          {filtered.length === 0 && (
            <div className="text-center py-8 text-slate-400 flex items-center justify-center gap-1.5">
              <Sparkles size={14} /> No curated resources matched your filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
