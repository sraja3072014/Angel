import { useState } from "react";
import { Check, Copy, Eye, X } from "lucide-react";

export interface VisionFixResult {
  prompt: string;
  answer: string;
  timestamp: string;
}

export function VisionFixHUD({
  result,
  onClose,
}: {
  result: VisionFixResult;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyFix = () => {
    navigator.clipboard.writeText(result.answer).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside
      aria-label="Screen Vision Fix HUD"
      className="w-full lg:w-80 xl:w-96 shrink-0 rounded-3xl bg-slate-950/75 border border-cyan-400/30 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.6)] p-4 flex flex-col gap-3 max-h-[70vh]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
          <Eye size={15} className="text-cyan-400" />
          <span>Screen Vision Assistant</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyFix}
            className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold flex items-center gap-1 transition"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? "Copied" : "Copy Fix"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Vision HUD"
            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="text-[11px] text-slate-400 truncate">
        Prompt: <span className="text-slate-200">{result.prompt}</span>
      </div>

      <div className="flex-1 overflow-y-auto text-xs text-slate-100 leading-relaxed whitespace-pre-wrap pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {result.answer}
      </div>

      <div className="text-[10px] text-slate-500 flex justify-between pt-1 border-t border-white/5">
        <span>In-RAM Screen Analysis</span>
        <span>{result.timestamp}</span>
      </div>
    </aside>
  );
}
