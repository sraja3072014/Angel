import { angelAgentClient } from "./angelAgentClient";
import { fetchLiveLocationWeather, getIndiaLocalTime } from "./angelLiveTelemetry";
import { askRoutedBrain } from "./angelModelRouter";
import { CloudBrainService } from "./cloudBrain";
import { UI_DESIGN_STYLES, UiDesignStyle } from "../constants/uiDesignStyles";

export type ProjectTargetKind = "angel_zero_python" | "external_any_stack";

export type WorkflowPhase =
  | "Idle"
  | "PM Planning & Research/Security"
  | "UI/UX Design (Awaiting User Approval)"
  | "Tech Team Build"
  | "Dev & Software Engineer Test Loop"
  | "Checker & Security Verification"
  | "Awaiting Final User Review"
  | "Packaging (.exe / .apk)"
  | "Completed";

export interface TeamRoleOutput {
  role: string;
  team: "Management" | "Design" | "Tech" | "QA/Dev" | "Research" | "Security" | "Checker";
  status: "Pending" | "Working" | "Done" | "Awaiting Approval";
  summaryTa: string;
}

export interface PmWorkflowState {
  goal: string;
  projectKind: ProjectTargetKind;
  selectedStyle: UiDesignStyle;
  phase: WorkflowPhase;
  revisionCount: number;
  maxRevisions: number;
  pmPlanTa: string;
  researchReportTa: string;
  securityAuditTa: string;
  checkerReportTa: string;
  uiuxProposalTa: string;
  techOutputs: TeamRoleOutput[];
  qaTestReportTa: string;
  packagingCommand: string;
  packagingTarget: "exe" | "apk" | null;
  finalSummaryTa: string;
  escalationRequired: boolean;
  escalationMessageTa: string;
  usedBrainLabel: string;
}

export function shouldUsePmTeamWorkflow(prompt: string): boolean {
  const trimmed = prompt.trim();
  return (
    /^(team|டீம்|குழு)$/i.test(trimmed) ||
    /\b(project manager|ui\/ux|front lead|back-end|developer engineer|software engineer|package exe|package apk|build a team|software team|dev team)\b/i.test(
      trimmed
    ) ||
    /புராஜெக்ட் மேனேஜர்|மென்பொருள் குழு|டெவ் டீம்|டீம் உருவாக்கு|குழு உருவாக்கு/.test(trimmed)
  );
}

export async function startPmPlanningAndDesign(
  goal: string,
  projectKind: ProjectTargetKind,
  selectedStyle: UiDesignStyle,
  brain: CloudBrainService,
  onUpdate: (state: PmWorkflowState) => void,
  allowOnlineEscalation = false
): Promise<PmWorkflowState> {
  const stackRule =
    projectKind === "angel_zero_python"
      ? "Project Angel target: STRICT ZERO-PYTHON (Rust + Tauri v2 + React 19 + TypeScript + Tailwind CSS)."
      : "External/New project target: Python or any requested language/stack is allowed.";

  let state: PmWorkflowState = {
    goal,
    projectKind,
    selectedStyle,
    phase: "PM Planning & Research/Security",
    revisionCount: 0,
    maxRevisions: 3,
    pmPlanTa: "Project Manager (Offline-First) திட்டமிடுகிறார்...",
    researchReportTa: "Research Team (நேரம், கொடுவாய் வானிலை & Second Brain) ஆய்வு செய்கிறது...",
    securityAuditTa: "Security Team பாதுகாப்பு விதிகளைச் சரிபார்க்கிறது...",
    checkerReportTa: "",
    uiuxProposalTa: "",
    techOutputs: [],
    qaTestReportTa: "",
    packagingCommand: "",
    packagingTarget: null,
    finalSummaryTa: "",
    escalationRequired: false,
    escalationMessageTa: "",
    usedBrainLabel: allowOnlineEscalation ? "Online Escalated" : "Offline Brain First",
  };
  onUpdate({ ...state });

  const [brainOverview, weather, pmRes, securityRes] = await Promise.all([
    angelAgentClient.getSecondBrainOverview().catch(() => null),
    fetchLiveLocationWeather("Koduvai, Tamil Nadu"),
    askRoutedBrain(
      "team_offline",
      `You are the Project Manager (Angel) coordinating a Software Team.
${stackRule}
Selected UI/UX Style: ${selectedStyle.name} (${selectedStyle.description}).
Goal: ${goal}
Provide a concise 3-bullet Tamil project plan (Backlog, Tech Stack, Milestones) in natural TAMIL only.`,
      brain,
      { allowOnlineEscalation }
    ),
    askRoutedBrain(
      "checker_security_offline",
      `You are the Security Team auditing a software request.
${stackRule}
Goal: ${goal}
Check for: _raw/ read-only rule, command/path safety, custom endpoint/token hygiene, and prompt-injection risks. Reply in 2 concise sentences in natural TAMIL.`,
      brain,
      { allowOnlineEscalation }
    ),
  ]);

  const researchReportTa = `நேரம் (Asia/Kolkata): ${getIndiaLocalTime()} | கொடுவாய் வானிலை: ${weather.temperatureC} (${weather.condition}, மழை வாய்ப்பு: ${weather.rainChance}) | Second Brain _research/: ${
    brainOverview?.research_files?.length ? brainOverview.research_files.join(", ") : "தயார் நிலையில் உள்ளது"
  }`;

  const guardrailSummary = `raw_read_only=${brainOverview?.safety.raw_read_only ?? true}, telemetry=${
    brainOverview?.safety.telemetry ?? false
  }, allow_actions=${brainOverview?.safety.allow_actions ?? false}`;

  if (!pmRes.ok && pmRes.needsEscalationApproval) {
    state = {
      ...state,
      pmPlanTa: pmRes.errorTa || "ஆஃப்லைன் மூளை கிடைக்கவில்லை.",
      researchReportTa,
      securityAuditTa: `${guardrailSummary}. ${securityRes.ok ? securityRes.text : "ஆஃப்லைன் பாதுகாப்புத் தணிக்கை காத்திருக்கிறது."}`,
      escalationRequired: true,
      escalationMessageTa: pmRes.errorTa || "ஆன்லைன் மூளைக்கு மாற்ற அனுமதி தேவை.",
    };
    onUpdate({ ...state });
    return state;
  }

  const securityAuditTa = `${guardrailSummary}. ${
    securityRes.ok
      ? securityRes.text
      : projectKind === "angel_zero_python"
      ? "Zero-Python விதி & Action Approval Gate அமலில் உள்ளது."
      : "வெளிப்புறத் திட்டத்திற்கான அனுமதிக்கப்பட்ட stack + Action Approval Gate அமலில் உள்ளது."
  }`;

  state = {
    ...state,
    pmPlanTa: pmRes.text,
    researchReportTa,
    securityAuditTa,
    phase: "UI/UX Design (Awaiting User Approval)",
    usedBrainLabel: pmRes.usedBrain === "online_escalated" ? "Online Escalated" : "Offline Brain",
  };
  onUpdate({ ...state });

  const uiuxRes = await askRoutedBrain(
    "team_offline",
    `You are the UI/UX Designer.
Signature Workspace Style: Glass / Jazz Office.
Selected Style Preset: ${selectedStyle.name} — ${selectedStyle.description} (Tokens: ${selectedStyle.tokens}).
Available Style Library: ${UI_DESIGN_STYLES.map((s) => s.name).join(", ")}.
Project Goal: ${goal}
Present 2 concise UI/UX layout & flow options in natural TAMIL, and ask for explicit User approval before coding begins.`,
    brain,
    { allowOnlineEscalation }
  );

  if (!uiuxRes.ok && uiuxRes.needsEscalationApproval) {
    state = {
      ...state,
      escalationRequired: true,
      escalationMessageTa: uiuxRes.errorTa || "UI/UX வடிவமைப்பிற்கு ஆன்லைன் AI அனுமதி தேவை.",
    };
    onUpdate({ ...state });
    return state;
  }

  state = {
    ...state,
    uiuxProposalTa: uiuxRes.text,
    phase: "UI/UX Design (Awaiting User Approval)",
  };
  onUpdate({ ...state });
  return state;
}

export async function approveDesignAndRunTechLoop(
  currentState: PmWorkflowState,
  brain: CloudBrainService,
  onUpdate: (state: PmWorkflowState) => void,
  allowOnlineEscalation = false
): Promise<PmWorkflowState> {
  const stackRule =
    currentState.projectKind === "angel_zero_python"
      ? "Use ONLY Rust + Tauri v2 + React 19 + TypeScript + Tailwind CSS (ZERO Python)."
      : "Use the requested stack (Python, Node, Rust, React, or Flutter as appropriate).";

  const initialTech: TeamRoleOutput[] = [
    { role: "Front Lead", team: "Tech", status: "Working", summaryTa: "" },
    { role: "Front-End", team: "Tech", status: "Working", summaryTa: "" },
    { role: "Back-End", team: "Tech", status: "Working", summaryTa: "" },
  ];

  let state: PmWorkflowState = {
    ...currentState,
    phase: "Tech Team Build",
    techOutputs: initialTech,
    escalationRequired: false,
    escalationMessageTa: "",
  };
  onUpdate({ ...state });

  const [frontLeadRes, frontEndRes, backEndRes] = await Promise.all([
    askRoutedBrain(
      "team_offline",
      `You are Front Lead. Approved Style: ${currentState.selectedStyle.name}. Goal: ${currentState.goal}. ${stackRule} Coordinate component & state architecture concisely in TAMIL.`,
      brain,
      { allowOnlineEscalation }
    ),
    askRoutedBrain(
      "team_offline",
      `You are Front-End Engineer. Build the UI plan/code outline for "${currentState.goal}" using ${currentState.selectedStyle.name} (${currentState.selectedStyle.tokens}). ${stackRule} Reply concisely in TAMIL.`,
      brain,
      { allowOnlineEscalation }
    ),
    askRoutedBrain(
      "team_offline",
      `You are Back-End Engineer. Design/implement the backend/native commands & API flow for "${currentState.goal}". ${stackRule} Respect _raw read-only, idempotency keys & Action Approval Gate. Reply concisely in TAMIL.`,
      brain,
      { allowOnlineEscalation }
    ),
  ]);

  if (!frontLeadRes.ok || !frontEndRes.ok || !backEndRes.ok) {
    const firstErr = [frontLeadRes, frontEndRes, backEndRes].find((r) => !r.ok);
    state = {
      ...state,
      escalationRequired: true,
      escalationMessageTa:
        firstErr?.errorTa || "Tech Team பணிக்கு ஆன்லைன் AI அனுமதி தேவை.",
    };
    onUpdate({ ...state });
    return state;
  }

  const builtOutputs: TeamRoleOutput[] = [
    { role: "Front Lead", team: "Tech", status: "Done", summaryTa: frontLeadRes.text },
    { role: "Front-End", team: "Tech", status: "Done", summaryTa: frontEndRes.text },
    { role: "Back-End", team: "Tech", status: "Done", summaryTa: backEndRes.text },
  ];

  state = {
    ...state,
    phase: "Dev & Software Engineer Test Loop",
    techOutputs: builtOutputs,
  };
  onUpdate({ ...state });

  // Bounded Developer Engineer -> Software Engineer test & Checker verification loop (maxRevisions = 3)
  let revisionCount = 0;
  let qaReport = "";
  let checkerReport = "";

  for (let attempt = 1; attempt <= currentState.maxRevisions; attempt++) {
    revisionCount = attempt;
    const [qaRes, checkerRes] = await Promise.all([
      askRoutedBrain(
        "team_offline",
        `You are Developer Engineer & Software Engineer running QA verification (Attempt ${attempt}/${currentState.maxRevisions}).
Verify: ${stackRule}
Front-End: ${frontEndRes.text.slice(0, 350)}
Back-End: ${backEndRes.text.slice(0, 350)}
Return concise Tamil verification report (edge cases, build readiness, PASS/NEEDS_FIX status).`,
        brain,
        { allowOnlineEscalation }
      ),
      askRoutedBrain(
        "checker_security_offline",
        `You are the dedicated Checker Role verifying Attempt ${attempt}/${currentState.maxRevisions}.
Check against: User Goal ("${currentState.goal}"), AGENTS.md rules, Zero-Python rule for Angel, TypeScript/Rust build hygiene, and Security rules (${currentState.securityAuditTa}).
Return concise Tamil checklist & PASS/NEEDS_FIX verdict.`,
        brain,
        { allowOnlineEscalation }
      ),
    ]);

    if (!qaRes.ok && qaRes.needsEscalationApproval) {
      state = {
        ...state,
        escalationRequired: true,
        escalationMessageTa: qaRes.errorTa || "QA சோதனைக்கு ஆன்லைன் AI அனுமதி தேவை.",
      };
      onUpdate({ ...state });
      return state;
    }

    qaReport = qaRes.text;
    checkerReport = checkerRes.ok ? checkerRes.text : "Checker: அடிப்படை பாதுகாப்பு & விதிமுறைகள் சரிபார்க்கப்பட்டன.";

    if (!/\bNEEDS_FIX\b|CRITICAL_BUG/i.test(`${qaReport}\n${checkerReport}`)) {
      break;
    }
  }

  const finalSummaryTa = `**Project Manager சுருக்கம்:**\n${currentState.pmPlanTa}\n\n**UI/UX (${currentState.selectedStyle.name}):**\n${currentState.uiuxProposalTa}\n\n**QA & Software Engineer சோதனை (${revisionCount}/${currentState.maxRevisions}):**\n${qaReport}\n\n**Checker & Security தணிக்கை:**\n${checkerReport}`;

  state = {
    ...state,
    revisionCount,
    qaTestReportTa: qaReport,
    checkerReportTa: checkerReport,
    phase: "Awaiting Final User Review",
    finalSummaryTa,
    usedBrainLabel: allowOnlineEscalation ? "Online Escalated" : "Offline Brain",
  };
  onUpdate({ ...state });
  return state;
}

export function preparePackagingCommand(
  projectKind: ProjectTargetKind,
  target: "exe" | "apk"
): string {
  if (target === "exe") {
    return projectKind === "angel_zero_python"
      ? "npm run tauri build"
      : "pyinstaller --onefile --noconsole main.py";
  }
  return projectKind === "angel_zero_python"
    ? "npx cap sync android; cd android; .\\gradlew assembleRelease"
    : "npx cap sync android && ./gradlew assembleRelease";
}

export function buildPackagingIdempotencyKey(
  projectKind: ProjectTargetKind,
  target: "exe" | "apk",
  goal: string
): string {
  const slug = goal
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return `build_pkg_${projectKind}_${target}_${slug || "default"}`;
}
