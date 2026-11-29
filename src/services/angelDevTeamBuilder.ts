import { angelAgentClient } from "./angelAgentClient";
import { CloudBrainService } from "./cloudBrain";
import {
  DevProposedAction,
  DevTeamRoleSpec,
  DevTeamRunState,
  DevTeamStepOutput,
} from "../types/angelDevTeam";

function broadcastDevTeam(state: DevTeamRunState) {
  window.dispatchEvent(new CustomEvent("angel-dev-team-sync", { detail: state }));
}

function extractProposedAction(raw: string): { cleanTa: string; proposedAction?: DevProposedAction } {
  const match = raw.match(/\{[\s\S]*"action"\s*:\s*"(write_research|write_workspace|run_shell)"[\s\S]*\}/);
  if (!match) return { cleanTa: raw.trim() };
  try {
    const parsed = JSON.parse(match[0]);
    const cleanTa = raw.replace(match[0], "").trim();
    return {
      cleanTa: cleanTa || String(parsed.reason_ta || "அனுமதி தேவைப்படும் செயல்"),
      proposedAction: {
        kind: parsed.action,
        target: String(parsed.target || ""),
        content: typeof parsed.content === "string" ? parsed.content : undefined,
        reasonTa: String(parsed.reason_ta || "செயல் அனுமதி கோரிக்கை"),
      },
    };
  } catch {
    return { cleanTa: raw.trim() };
  }
}

export function shouldUseSoftwareDevTeam(prompt: string): boolean {
  const trimmed = prompt.trim();
  return (
    /\b(software team|dev team|product owner|tech lead|scrum lead|devops|qa engineer|feature team)\b/i.test(
      trimmed
    ) || /மென்பொருள் குழு|டெவ் டீம்|புராடக்ட் ஓனர்|டெக் லீட்/.test(trimmed)
  );
}

export async function runSoftwareDevTeam(
  goal: string,
  roster: DevTeamRoleSpec[],
  brain: CloudBrainService,
  onUpdate?: (state: DevTeamRunState) => void
): Promise<DevTeamRunState> {
  const activeRoles = roster.filter((r) => r.core || r.enabled);
  const emitState = (s: DevTeamRunState) => {
    onUpdate?.(s);
    broadcastDevTeam(s);
  };

  const outputs: DevTeamStepOutput[] = activeRoles.map((r) => ({
    roleId: r.id,
    roleTitle: r.title,
    status: "Pending",
    summaryTa: "",
  }));

  let state: DevTeamRunState = {
    goal,
    phase: "PO & Tech Lead Planning",
    activeRoles,
    outputs,
    finalSummaryTa: "",
  };
  emitState(state);

  const overview = await angelAgentClient.getSecondBrainOverview().catch(() => null);
  const secondBrainCtx = [
    overview?.agents_md ? `[AGENTS.md]\n${overview.agents_md.slice(0, 500)}` : "",
    overview?.context_index ? `[_context/index.md]\n${overview.context_index.slice(0, 450)}` : "",
    overview?.research_files?.length ? `[_research/]: ${overview.research_files.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const runRole = async (
    role: DevTeamRoleSpec,
    priorContext: string,
    allowProposedAction = false
  ): Promise<DevTeamStepOutput> => {
    const idx = outputs.findIndex((o) => o.roleId === role.id);
    if (idx >= 0) {
      outputs[idx] = { ...outputs[idx], status: "Working" };
      emitState({ ...state, outputs: [...outputs] });
    }

    const actionHint = allowProposedAction
      ? `If a workspace file write, _research/ note, or build/shell command is needed, append ONE JSON object at the very end:\n{"action":"write_workspace"|"write_research"|"run_shell","target":"<path or cmd>","content":"<optional>","reason_ta":"<தமிழ் காரணம்>"}`
      : `Do NOT emit JSON action tags.`;

    const prompt = `You are "${role.title}" in Project Angel's Zero-Python Software Development Team (Rust + Tauri v2 + React 19 + TypeScript + Tailwind CSS).
Responsibilities: ${role.responsibilitiesTa}
Handoff Target: ${role.handoffTarget}
Safety Rules: Zero Python, _raw/ is strictly read-only (raw_read_only: true), telemetry: false, and any file edit or shell command is gated by Action Approval (allow_actions: false).
${actionHint}

Goal: ${goal}

[Second Brain Context]
${secondBrainCtx}

${priorContext ? `[Prior Team Handoffs]\n${priorContext}` : ""}

Respond concisely and clearly in natural TAMIL (keeping standard technical terms like Product Owner, Tech Lead, Software Engineer, UI/UX, QA, Scrum, DevOps, Rust, Tauri clear).`;

    try {
      const raw = await brain.askGemini(prompt);
      const parsed = allowProposedAction ? extractProposedAction(raw) : { cleanTa: raw.trim() };
      const res: DevTeamStepOutput = {
        roleId: role.id,
        roleTitle: role.title,
        status: parsed.proposedAction ? "Needs Approval" : "Done",
        summaryTa: parsed.cleanTa,
        proposedAction: parsed.proposedAction,
      };
      if (idx >= 0) {
        outputs[idx] = res;
        emitState({ ...state, outputs: [...outputs] });
      }
      return res;
    } catch (err: any) {
      const res: DevTeamStepOutput = {
        roleId: role.id,
        roleTitle: role.title,
        status: "Done",
        summaryTa: `பணி குறிப்பு: ${err?.message || err}`,
      };
      if (idx >= 0) {
        outputs[idx] = res;
        emitState({ ...state, outputs: [...outputs] });
      }
      return res;
    }
  };

  // Stage 1: Product Owner + Tech Lead + optional Scrum Lead
  const stage1Roles = activeRoles.filter((r) =>
    ["product_owner", "tech_lead", "scrum_lead"].includes(r.id)
  );
  const stage1Results = await Promise.all(stage1Roles.map((r) => runRole(r, "", false)));
  const stage1Text = stage1Results.map((r) => `[${r.roleTitle}]\n${r.summaryTa}`).join("\n\n");

  // Stage 2: UI/UX Designer + Software Engineers
  state = { ...state, phase: "Design & Engineering" };
  emitState(state);
  const stage2Roles = activeRoles.filter((r) =>
    ["ui_ux_designer", "software_engineer"].includes(r.id)
  );
  const stage2Results = await Promise.all(
    stage2Roles.map((r) => runRole(r, stage1Text, r.id === "software_engineer"))
  );
  const stage2Text = stage2Results.map((r) => `[${r.roleTitle}]\n${r.summaryTa}`).join("\n\n");

  // Stage 3: QA Engineer + optional DevOps Engineer
  state = { ...state, phase: "QA & DevOps Sign-off" };
  emitState(state);
  const stage3Roles = activeRoles.filter((r) =>
    ["qa_engineer", "devops_engineer"].includes(r.id)
  );
  const stage3Results = await Promise.all(
    stage3Roles.map((r) => runRole(r, `${stage1Text}\n\n${stage2Text}`, r.id === "devops_engineer"))
  );

  const allDone = [...stage1Results, ...stage2Results, ...stage3Results];
  const finalSummaryTa = allDone
    .map((o) => `• **${o.roleTitle}:** ${o.summaryTa.slice(0, 280)}${o.summaryTa.length > 280 ? "..." : ""}`)
    .join("\n\n");

  state = {
    ...state,
    phase: "Completed",
    outputs: [...outputs],
    finalSummaryTa,
  };
  emitState(state);
  return state;
}
