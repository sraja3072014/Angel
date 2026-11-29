export type DevRoleId =
  | "product_owner"
  | "tech_lead"
  | "software_engineer"
  | "ui_ux_designer"
  | "qa_engineer"
  | "scrum_lead"
  | "devops_engineer";

export interface DevTeamRoleSpec {
  id: DevRoleId;
  title: string;
  shortTitle: string;
  core: boolean;
  enabled: boolean;
  responsibilitiesTa: string;
  handoffTarget: string;
}

export interface DevProposedAction {
  kind: "write_workspace" | "write_research" | "run_shell";
  target: string;
  content?: string;
  reasonTa: string;
}

export interface DevTeamStepOutput {
  roleId: DevRoleId;
  roleTitle: string;
  status: "Pending" | "Working" | "Done" | "Needs Approval";
  summaryTa: string;
  proposedAction?: DevProposedAction;
}

export interface DevTeamRunState {
  goal: string;
  phase:
    | "Idle"
    | "PO & Tech Lead Planning"
    | "Design & Engineering"
    | "QA & DevOps Sign-off"
    | "Completed";
  activeRoles: DevTeamRoleSpec[];
  outputs: DevTeamStepOutput[];
  finalSummaryTa: string;
}

export const DEFAULT_DEV_TEAM_ROSTER: DevTeamRoleSpec[] = [
  {
    id: "product_owner",
    title: "Product Owner (PO) / Product Manager",
    shortTitle: "Product Owner",
    core: true,
    enabled: true,
    responsibilitiesTa: "தயாரிப்பு நோக்கம், பயனர் முன்னுரிமைகள், பணிப் பிரிப்பு (Backlog) மற்றும் தமிழில் திட்ட சுருக்கம்.",
    handoffTarget: "Tech Lead / Architect",
  },
  {
    id: "tech_lead",
    title: "Tech Lead / Architect",
    shortTitle: "Tech Lead",
    core: true,
    enabled: true,
    responsibilitiesTa: "Zero-Python (Rust + Tauri v2 + React 19 + TypeScript) கட்டமைப்பு முடிவுகள் மற்றும் குறியீட்டுத் தரம்.",
    handoffTarget: "UI/UX Designer & Software Engineers",
  },
  {
    id: "ui_ux_designer",
    title: "UI/UX Designer",
    shortTitle: "UI/UX Designer",
    core: true,
    enabled: true,
    responsibilitiesTa: "சுத்தமான Glassmorphism dark-theme வடிவமைப்பு, பயனர் ஓட்டம் மற்றும் எளிய கட்டுப்பாடுகள்.",
    handoffTarget: "Software Engineers",
  },
  {
    id: "software_engineer",
    title: "Software Engineers",
    shortTitle: "Software Engineers",
    core: true,
    enabled: true,
    responsibilitiesTa: "React 19 + TypeScript + Tailwind CSS முன்முனை & Rust (src-tauri) பின்முனை உருவாக்கம் (Zero Python).",
    handoffTarget: "QA Engineer",
  },
  {
    id: "qa_engineer",
    title: "QA Engineer",
    shortTitle: "QA Engineer",
    core: true,
    enabled: true,
    responsibilitiesTa: "சோதனை, edge-case பிழை கண்டறிதல், AGENTS.md & _raw read-only பாதுகாப்பு சரிபார்ப்பு.",
    handoffTarget: "Release Sign-off",
  },
  {
    id: "scrum_lead",
    title: "Project Manager / Scrum Lead (As Needed)",
    shortTitle: "Scrum Lead",
    core: false,
    enabled: false,
    responsibilitiesTa: "மைல்கல் ஒருங்கிணைப்பு, பணி வரிசை, தடை நீக்கம் மற்றும் முன்னேற்ற அறிக்கை.",
    handoffTarget: "All Team Roles",
  },
  {
    id: "devops_engineer",
    title: "DevOps Engineer (As Needed)",
    shortTitle: "DevOps Engineer",
    core: false,
    enabled: false,
    responsibilitiesTa: "npm run build, cargo check, வெளியீட்டுப் பொதியாக்கம் மற்றும் பாதுகாப்பான காப்புப்பிரதி.",
    handoffTarget: "Release Pipeline",
  },
];
