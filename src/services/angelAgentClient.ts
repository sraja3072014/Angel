import { invoke } from "@tauri-apps/api/core";

export interface SafetyConfig {
  raw_read_only: boolean;
  telemetry: boolean;
  allow_actions: boolean;
  skip_allow: boolean;
  updated_at: string;
}

export interface BrainOverview {
  root_path: string;
  safety: SafetyConfig;
  agents_md: string;
  context_index: string;
  projects_index: string;
  research_files: string[];
  raw_files: string[];
}

export interface SearchHit {
  path: string;
  line: number;
  snippet: string;
}

export interface ShellCommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
}

export interface AuditLogEntry {
  idempotency_key: string;
  action_type: string;
  target: string;
  status: "completed" | "in_flight" | "pending" | "denied" | "failed" | string;
  decision: string;
  timestamp: string;
  result_summary: string;
}

export interface IdempotencyCheckResult {
  exists: boolean;
  status?: string | null;
  entry?: AuditLogEntry | null;
}

export const angelAgentClient = {
  initSecondBrain: () => invoke<BrainOverview>("init_second_brain"),
  getSecondBrainOverview: () => invoke<BrainOverview>("get_second_brain_overview"),
  readSecondBrainFile: (relPath: string) =>
    invoke<string>("read_second_brain_file", { relPath }),
  writeSecondBrainResearch: (
    fileName: string,
    content: string,
    allowOnce = false,
    idempotencyKey?: string
  ) =>
    invoke<string>("write_second_brain_research", {
      fileName,
      content,
      allowOnce,
      idempotencyKey: idempotencyKey ?? null,
    }),
  updateSecondBrainSafety: (allowActions: boolean, skipAllow: boolean) =>
    invoke<SafetyConfig>("update_second_brain_safety", { allowActions, skipAllow }),

  getActionAuditLog: (limit = 50) =>
    invoke<AuditLogEntry[]>("get_action_audit_log", { limit }),
  checkActionIdempotency: (idempotencyKey: string) =>
    invoke<IdempotencyCheckResult>("check_action_idempotency", { idempotencyKey }),
  recordActionAudit: (
    idempotencyKey: string,
    actionType: string,
    target: string,
    status: string,
    decision: string,
    resultSummary: string
  ) =>
    invoke<AuditLogEntry>("record_action_audit", {
      idempotencyKey,
      actionType,
      target,
      status,
      decision,
      resultSummary,
    }),

  readWorkspaceFile: (relPath: string) =>
    invoke<string>("read_workspace_file", { relPath }),
  listWorkspaceFiles: (relDir?: string, maxEntries?: number) =>
    invoke<string[]>("list_workspace_files", { relDir: relDir ?? null, maxEntries: maxEntries ?? null }),
  searchWorkspaceText: (query: string, relDir?: string, maxHits?: number) =>
    invoke<SearchHit[]>("search_workspace_text", {
      query,
      relDir: relDir ?? null,
      maxHits: maxHits ?? null,
    }),
  writeWorkspaceFile: (
    relPath: string,
    content: string,
    allowOnce = false,
    idempotencyKey?: string
  ) =>
    invoke<string>("write_workspace_file", {
      relPath,
      content,
      allowOnce,
      idempotencyKey: idempotencyKey ?? null,
    }),
  runShellCommand: (command: string, allowOnce = false, idempotencyKey?: string) =>
    invoke<ShellCommandResult>("run_shell_command", {
      command,
      allowOnce,
      idempotencyKey: idempotencyKey ?? null,
    }),
};
