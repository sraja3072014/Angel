import { invoke } from "@tauri-apps/api/core";
import { CloudBrainService } from "./cloudBrain";

export interface UiActionArgs {
  set_theme?: "light" | "dark";
  open_section?: "library" | "3d_workshop" | "settings" | "cybershield";
  speak?: string;
}

export interface AgentStepLog {
  step: number;
  tool: string;
  status: "running" | "done" | "error";
  summary: string;
  output?: string;
  path?: string;
}

export interface AgentStepUpdate {
  step: number;
  status: "thinking" | "running" | "done" | "error";
  tool?: string;
  detail: string;
  logs: AgentStepLog[];
}

export interface AgentContext {
  brain: CloudBrainService;
  workspaceMode: string;
  screenBase64?: string;
  onUiAction: (args: UiActionArgs) => string;
  onStepUpdate?: (update: AgentStepUpdate) => void;
  requestApproval?: (req: {
    tool: string;
    target: string;
    preview: string;
  }) => Promise<"allow_once" | "allow_session" | "deny">;
}

interface ParsedToolCall {
  tool: "exec_shell" | "read_file" | "write_file" | "ui_action";
  args: Record<string, any>;
}

const AGENT_SYSTEM_PROMPT = `You are Angel AI's Universal Autonomous Agent on Windows 11.
You have 4 general-purpose tools to accomplish ANY user request (launching apps like Notepad, creating/reading/editing files or folders on Desktop or in the workspace, running PowerShell/cargo/npm/git commands, or changing Angel AI's UI theme/sections):

1. exec_shell: {"tool": "exec_shell", "args": {"command": "<PowerShell command>"}}
   - Example (write text & open Notepad): {"tool": "exec_shell", "args": {"command": "$p = \\"$env:USERPROFILE\\\\Desktop\\\\hello.txt\\"; Set-Content -Path $p -Value 'Hello world'; Start-Process notepad.exe $p"}}
   - Example (create Desktop folder): {"tool": "exec_shell", "args": {"command": "New-Item -ItemType Directory -Force -Path \\"$env:USERPROFILE\\\\Desktop\\\\NewFolder\\""}}
2. read_file: {"tool": "read_file", "args": {"path": "<absolute or workspace-relative file path>"}}
3. write_file: {"tool": "write_file", "args": {"path": "<absolute or workspace-relative file path>", "content": "<full UTF-8 content>"}}
4. ui_action: {"tool": "ui_action", "args": {"set_theme": "light"|"dark", "open_section": "library"|"3d_workshop"|"settings"|"cybershield", "speak": "<optional text>"}}

RULES:
- If the user asks you to perform an action, output ONLY a single valid JSON object matching one of the 4 tools above (no extra prose around the JSON).
- After receiving a tool Observation, decide whether another tool step is needed or if the task is complete.
- Once complete (or if no tool is needed), reply clearly and concisely in the user's language (Tamil, Tanglish, or English) WITHOUT any JSON tool call.`;

function extractJsonObjects(text: string): string[] {
  const results: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        results.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return results;
}

function extractToolCall(raw: string): ParsedToolCall | null {
  if (!raw) return null;
  const stripped = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = stripped.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : stripped).trim();

  const objects = extractJsonObjects(candidate);
  for (const objStr of objects) {
    if (!objStr.includes('"tool"')) continue;
    try {
      const parsed = JSON.parse(objStr);
      if (
        parsed &&
        typeof parsed.tool === "string" &&
        ["exec_shell", "read_file", "write_file", "ui_action"].includes(parsed.tool)
      ) {
        const args =
          parsed.args && typeof parsed.args === "object"
            ? parsed.args
            : Object.fromEntries(Object.entries(parsed).filter(([k]) => k !== "tool"));
        return {
          tool: parsed.tool as ParsedToolCall["tool"],
          args,
        };
      }
    } catch {
      // Try next balanced JSON object
    }
  }
  return null;
}

export function shouldUseAutonomousAgent(prompt: string, workspaceMode: string): boolean {
  if (workspaceMode === "task") return true;
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  // Action/file/app/theme/coding/shell intent signals in English or Tamil
  const enAction =
    /\b(open|launch|start|create|make|write|edit|modify|update|append|save|delete|remove|run|execute|read|check|list|switch|change|set|fix|debug|refactor|implement|inspect|build|compile)\b.*\b(notepad|folder|directory|file|desktop|documents|downloads|theme|light|dark|mode|library|settings|cybershield|cyber\s*shield|workshop|app|code|coding|script|process|disk|cpu|ram|terminal|powershell|cmd|git|npm|cargo|command|src)\b/i.test(
      lower
    );
  const fileOrPathIntent =
    /\b(create|make|write|edit|modify|update|read|open|save|fix|inspect|delete)\b.*(\.[a-z0-9]{1,5}\b|[a-z]:\\|\/src\/|~\/|%userprofile%)/i.test(
      lower
    );
  const directUiAction =
    /\b(switch|change|set|turn)\b.*\b(light|dark)\b|\bopen\s+(library|settings|cybershield|cyber\s*shield|3d\s*workshop|workshop)\b/i.test(
      lower
    );
  const taAction =
    /நோட்பேட்|ஃபோல்டர்|கோப்பு|டெஸ்க்டாப்|தீம்|லைட்|டார்க்|உருவாக்கு|எழுது|திற|மாற்று|கோடு/.test(trimmed);

  return enAction || fileOrPathIntent || directUiAction || taAction;
}

async function invokeWithApproval<T>(
  tool: string,
  target: string,
  preview: string,
  sessionApprovedRef: { current: boolean },
  context: AgentContext,
  runner: (allowOnce: boolean) => Promise<T>
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const value = await runner(sessionApprovedRef.current);
    return { ok: true, value };
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (!msg.includes("APPROVAL_REQUIRED:") || !context.requestApproval) {
      return { ok: false, error: msg };
    }
    const decision = await context.requestApproval({ tool, target, preview });
    if (decision === "deny") {
      return { ok: false, error: `Action denied by user (${tool}: ${target}).` };
    }
    if (decision === "allow_session") {
      sessionApprovedRef.current = true;
    }
    try {
      const retryVal = await runner(true);
      return { ok: true, value: retryVal };
    } catch (retryErr: any) {
      return { ok: false, error: retryErr?.message || String(retryErr) };
    }
  }
}

async function executeTool(
  call: ParsedToolCall,
  context: AgentContext,
  idempotencyKey: string,
  sessionApprovedRef: { current: boolean }
): Promise<{ raw: string; summary: string; ok: boolean; output?: string; path?: string }> {
  try {
    if (call.tool === "exec_shell") {
      const command = String(call.args.command || "").trim();
      if (!command) return { raw: "Error: exec_shell requires a non-empty command.", summary: "Missing command", ok: false };
      const attempt = await invokeWithApproval(
        "exec_shell",
        command.slice(0, 80),
        command,
        sessionApprovedRef,
        context,
        (allowOnce) =>
          invoke<{ ok: boolean; stdout: string; stderr: string }>("agent_exec_shell", {
            command,
            allowOnce,
            idempotencyKey,
          })
      );
      if (!attempt.ok) {
        return { raw: attempt.error, summary: attempt.error, ok: false, output: attempt.error };
      }
      const res = attempt.value;
      const out = (res.stdout || res.stderr || (res.ok ? "Executed cleanly." : "Failed")).trim();
      return {
        raw: JSON.stringify(res),
        summary: `Command output: ${out.slice(0, 140)}${out.length > 140 ? "..." : ""}`,
        ok: Boolean(res.ok),
        output: out,
      };
    }

    if (call.tool === "read_file") {
      const path = String(call.args.path || "").trim();
      if (!path) return { raw: "Error: read_file requires a path.", summary: "Missing path", ok: false };
      const content = await invoke<string>("agent_read_file", { path });
      return {
        raw: content.length > 4000 ? `${content.slice(0, 4000)}\n...[truncated]` : content,
        summary: `File read: ${path} (${content.length} chars)`,
        ok: true,
        path,
        output: `${content.length} chars read`,
      };
    }

    if (call.tool === "write_file") {
      const path = String(call.args.path || "").trim();
      const content = String(call.args.content ?? "");
      if (!path) return { raw: "Error: write_file requires a path.", summary: "Missing path", ok: false };
      const attempt = await invokeWithApproval(
        "write_file",
        path,
        `Path: ${path}\nBytes: ${content.length}`,
        sessionApprovedRef,
        context,
        (allowOnce) =>
          invoke<string>("agent_write_file", {
            path,
            content,
            allowOnce,
            idempotencyKey,
          })
      );
      if (!attempt.ok) {
        return { raw: attempt.error, summary: attempt.error, ok: false, path, output: attempt.error };
      }
      const writtenPath = attempt.value;
      return {
        raw: `Successfully wrote ${content.length} chars to ${writtenPath}`,
        summary: `File written: ${writtenPath} (${content.length} chars)`,
        ok: true,
        path: writtenPath,
        output: `${content.length} chars written`,
      };
    }

    if (call.tool === "ui_action") {
      const msg = context.onUiAction(call.args as UiActionArgs);
      return { raw: msg, summary: msg, ok: true, output: msg };
    }

    return { raw: "Unknown tool.", summary: "Unknown tool", ok: false };
  } catch (err: any) {
    const msg = `Tool error: ${err?.message || String(err)}`;
    return { raw: msg, summary: msg, ok: false, output: msg };
  }
}

export async function runAutonomousAgent(
  userPrompt: string,
  context: AgentContext
): Promise<{ replyText: string; stepsUsed: string[]; logs: AgentStepLog[] }> {
  const MAX_STEPS = 6;
  const runId = `run_${Date.now()}`;
  const sessionApprovedRef = { current: false };
  const stepsUsed: string[] = [];
  const scratchpad: string[] = [];
  const logs: AgentStepLog[] = [];

  try {
    for (let step = 1; step <= MAX_STEPS; step++) {
      context.onStepUpdate?.({
        step,
        status: "thinking",
        detail: step === 1 ? "Thinking..." : `Thinking (Step ${step}/${MAX_STEPS})...`,
        logs: [...logs],
      });

      const turnPrompt =
        scratchpad.length === 0
          ? `USER REQUEST:\n${userPrompt}`
          : `USER REQUEST:\n${userPrompt}\n\nEXECUTION HISTORY:\n${scratchpad.join(
              "\n"
            )}\n\nContinue: either emit the next JSON tool call or provide the final response to the user.`;

      const llmReply = await Promise.race([
        context.brain.askGemini(turnPrompt, {
          screenBase64: step === 1 ? context.screenBase64 : undefined,
          skipCache: true,
          systemInstructionOverride: AGENT_SYSTEM_PROMPT,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Agent step timed out after 45s.")), 45000)
        ),
      ]);

      const toolCall = extractToolCall(llmReply);
      if (!toolCall) {
        const cleanFinal = llmReply.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
        context.onStepUpdate?.({
          step,
          status: "done",
          detail: stepsUsed.length > 0 ? `Done (${stepsUsed.join(" -> ")})` : "Done",
          logs: [...logs],
        });
        return {
          replyText: cleanFinal || logs.map((l) => l.summary).join("\n") || "Task completed.",
          stepsUsed,
          logs,
        };
      }

      stepsUsed.push(toolCall.tool);
      const runningLog: AgentStepLog = {
        step,
        tool: toolCall.tool,
        status: "running",
        summary: `Running ${toolCall.tool}...`,
      };
      context.onStepUpdate?.({
        step,
        status: "running",
        tool: toolCall.tool,
        detail: `Running: ${toolCall.tool}`,
        logs: [...logs, runningLog],
      });

      const idempotencyKey = `${runId}_s${step}_${toolCall.tool}`;
      const obs = await executeTool(toolCall, context, idempotencyKey, sessionApprovedRef);
      logs.push({
        step,
        tool: toolCall.tool,
        status: obs.ok ? "done" : "error",
        summary: obs.summary,
        output: obs.output,
        path: obs.path,
      });
      context.onStepUpdate?.({
        step,
        status: obs.ok ? "running" : "error",
        tool: toolCall.tool,
        detail: obs.summary,
        logs: [...logs],
      });
      scratchpad.push(
        `Step ${step} Action: ${JSON.stringify(toolCall)}\nStep ${step} Observation: ${obs.raw}`
      );
    }

    context.onStepUpdate?.({
      step: MAX_STEPS,
      status: "done",
      detail: `Done (${stepsUsed.join(" -> ")})`,
      logs: [...logs],
    });

    const summaryReply = await Promise.race([
      context.brain.askGemini(
        `Summarize the completed actions concisely for the user in their language (Tamil/English):\nUser request: ${userPrompt}\nActions:\n${scratchpad.join(
          "\n"
        )}`,
        { skipCache: true }
      ),
      new Promise<string>((resolve) =>
        setTimeout(() => resolve(logs.map((l) => l.summary).join("\n")), 20000)
      ),
    ]).catch(() => logs.map((l) => l.summary).join("\n"));

    return {
      replyText: summaryReply.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() || logs.map((l) => l.summary).join("\n"),
      stepsUsed,
      logs,
    };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    context.onStepUpdate?.({
      step: Math.max(1, logs.length),
      status: "error",
      detail: `Error: ${errMsg}`,
      logs: [...logs],
    });
    if (logs.length > 0) {
      return {
        replyText: `${logs.map((l) => `• ${l.summary}`).join("\n")}\n\n⚠️ ${errMsg}`,
        stepsUsed,
        logs,
      };
    }
    throw err;
  }
}
