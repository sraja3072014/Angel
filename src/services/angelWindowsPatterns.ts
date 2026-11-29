import { angelAgentClient, ShellCommandResult } from "./angelAgentClient";

export interface WindowsQuickShortcut {
  id: string;
  label: string;
  shortcut: string;
  actionId: "search" | "team" | "satellite" | "workshop" | "tools";
  descriptionTa: string;
}

export interface WindowsModPattern {
  id: string;
  title: string;
  category: "Windhawk Mod" | "Taskbar & Widget" | "PowerShell / Rust Helper";
  summaryTa: string;
  command: string;
  idempotencyKey: string;
  requiresApproval: true;
}

export const WINDOWS_QUICK_SHORTCUTS: WindowsQuickShortcut[] = [
  {
    id: "win_sc_search",
    label: "Quick Command & Search",
    shortcut: "Ctrl + K",
    actionId: "search",
    descriptionTa: "உடனடி தேடல் மற்றும் Second Brain கோப்புகளைத் திறக்க.",
  },
  {
    id: "win_sc_workshop",
    label: "3D Workshop Unified View",
    shortcut: "Alt + W",
    actionId: "workshop",
    descriptionTa: "3D Viewport, Tools, Satellite Map, மற்றும் Team பணியிடத்திற்குச் செல்ல.",
  },
  {
    id: "win_sc_team",
    label: "Project Manager Team",
    shortcut: "Alt + T",
    actionId: "team",
    descriptionTa: "Offline-First PM டீம் பணியிடத்தைத் திறக்க.",
  },
  {
    id: "win_sc_atlas",
    label: "Koduvai Satellite & Weather",
    shortcut: "Alt + M",
    actionId: "satellite",
    descriptionTa: "நேரலை வரைபடம் மற்றும் கொடுவாய் வானிலையைப் பார்க்க.",
  },
];

export const WINDOWS_MOD_PATTERNS: WindowsModPattern[] = [
  {
    id: "mod_windhawk_notes",
    title: "Windhawk Taskbar & Tray Hygiene",
    category: "Windhawk Mod",
    summaryTa: "Windows Taskbar clock & tray styling-க்கான பாதுகாப்பான குறிப்பு (OS-ஐத் தானாக மாற்றாது).",
    command: "Get-Process -Name windhawk -ErrorAction SilentlyContinue | Select-Object Name, Id",
    idempotencyKey: "win_pattern_windhawk_check",
    requiresApproval: true,
  },
  {
    id: "mod_taskbar_widget",
    title: "Windows Top-Left Widget & Acrylic Pattern",
    category: "Taskbar & Widget",
    summaryTa: "Project Angel-ன் மேல்-இடது transparent clock/weather widget-ஐ Windows-ல் சுத்தமாக வைத்திருக்கும் விதி.",
    command: "Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber",
    idempotencyKey: "win_pattern_os_build_info",
    requiresApproval: true,
  },
  {
    id: "mod_rust_process_helper",
    title: "Rust CREATE_NO_WINDOW Process Check",
    category: "PowerShell / Rust Helper",
    summaryTa: "பின்னணி சாளரம் (console popup) இல்லாமல் PowerShell / Rust பணிகளைச் சரிபார்க்கும் கட்டளை.",
    command: "Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz'",
    idempotencyKey: "win_pattern_ist_clock_check",
    requiresApproval: true,
  },
];

export async function executeGatedWindowsHelper(
  pattern: WindowsModPattern,
  allowOnce: boolean
): Promise<ShellCommandResult> {
  // Strictly gated by Action Approval Gate (allow_actions: false default) + Idempotency Key
  return angelAgentClient.runShellCommand(
    pattern.command,
    allowOnce,
    pattern.idempotencyKey
  );
}
