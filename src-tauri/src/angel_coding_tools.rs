use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::Instant;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

use crate::angel_brain_guard::{
    begin_idempotent_action, ensure_second_brain_layout, finish_idempotent_action, is_raw_path,
    load_safety_config, record_audit_event,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub path: String,
    pub line: usize,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShellCommandResult {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
    pub duration_ms: u64,
}

fn resolve_workspace_root() -> PathBuf {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.ends_with("src-tauri") {
        cwd.parent().map(|p| p.to_path_buf()).unwrap_or(cwd)
    } else {
        cwd
    }
}

fn resolve_safe_workspace_path(rel_path: &str) -> Result<PathBuf, String> {
    let trimmed = rel_path.trim();
    if trimmed.is_empty() {
        return Err("Path cannot be empty".to_string());
    }
    let rel = Path::new(trimmed);
    if rel.is_absolute() {
        return Err("Absolute paths are blocked; use a workspace-relative path".to_string());
    }
    for comp in rel.components() {
        if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
            return Err("Path traversal ('..') is blocked by workspace guardrail".to_string());
        }
    }
    Ok(resolve_workspace_root().join(rel))
}

fn should_skip_dir(name: &str) -> bool {
    matches!(
        name,
        "node_modules" | "target" | ".git" | "dist" | ".vite" | ".next" | "build"
    )
}

fn collect_files_recursive(
    root: &Path,
    cur: &Path,
    out: &mut Vec<String>,
    limit: usize,
) {
    if out.len() >= limit {
        return;
    }
    let Ok(entries) = fs::read_dir(cur) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= limit {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if !should_skip_dir(&name) {
                collect_files_recursive(root, &path, out, limit);
            }
        } else if let Ok(rel) = path.strip_prefix(root) {
            out.push(rel.to_string_lossy().replace('\\', "/"));
        }
    }
}

#[tauri::command]
pub fn read_workspace_file(rel_path: String) -> Result<String, String> {
    let target = resolve_safe_workspace_path(&rel_path)?;
    fs::read_to_string(&target)
        .map_err(|e| format!("Failed to read '{}': {e}", rel_path))
}

#[tauri::command]
pub fn list_workspace_files(
    rel_dir: Option<String>,
    max_entries: Option<usize>,
) -> Result<Vec<String>, String> {
    let root = resolve_workspace_root();
    let start_dir = match rel_dir {
        Some(ref d) if !d.trim().is_empty() => resolve_safe_workspace_path(d)?,
        _ => root.clone(),
    };
    let limit = max_entries.unwrap_or(200).min(1000);
    let mut out = Vec::new();
    collect_files_recursive(&root, &start_dir, &mut out, limit);
    out.sort();
    Ok(out)
}

#[tauri::command]
pub fn search_workspace_text(
    query: String,
    rel_dir: Option<String>,
    max_hits: Option<usize>,
) -> Result<Vec<SearchHit>, String> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Err("Search query cannot be empty".to_string());
    }
    let root = resolve_workspace_root();
    let start_dir = match rel_dir {
        Some(ref d) if !d.trim().is_empty() => resolve_safe_workspace_path(d)?,
        _ => root.clone(),
    };
    let mut files = Vec::new();
    collect_files_recursive(&root, &start_dir, &mut files, 500);

    let limit = max_hits.unwrap_or(40).min(200);
    let mut hits = Vec::new();

    for rel in files {
        if hits.len() >= limit {
            break;
        }
        let full = root.join(&rel);
        let Ok(content) = fs::read_to_string(&full) else {
            continue;
        };
        for (idx, line) in content.lines().enumerate() {
            if line.to_lowercase().contains(&needle) {
                hits.push(SearchHit {
                    path: rel.clone(),
                    line: idx + 1,
                    snippet: line.trim().chars().take(180).collect(),
                });
                if hits.len() >= limit {
                    break;
                }
            }
        }
    }

    Ok(hits)
}

#[tauri::command]
pub fn write_workspace_file(
    rel_path: String,
    content: String,
    allow_once: bool,
    idempotency_key: Option<String>,
) -> Result<String, String> {
    let brain_root = ensure_second_brain_layout()?;
    let safety = load_safety_config(&brain_root);
    let audit_key = idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| k.to_string())
        .unwrap_or_else(|| format!("file_write_{}", rel_path.trim()));

    if !safety.allow_actions && !safety.skip_allow && !allow_once {
        let _ = record_audit_event(
            &brain_root,
            &audit_key,
            "file_write",
            &rel_path,
            "denied",
            "approval_required",
            "Workspace file write blocked pending approval",
        );
        return Err(format!("APPROVAL_REQUIRED: Write to '{rel_path}' requires approval."));
    }

    let target = resolve_safe_workspace_path(&rel_path)?;
    if is_raw_path(&target) {
        let _ = record_audit_event(
            &brain_root,
            &audit_key,
            "file_write",
            &rel_path,
            "denied",
            "raw_read_only_violation",
            "Blocked attempt to write into _raw/",
        );
        return Err("SAFETY_BLOCKED: _raw/ is strictly read-only.".to_string());
    }

    let active_key = begin_idempotent_action(
        &brain_root,
        idempotency_key.as_deref(),
        "file_write",
        &rel_path,
        if allow_once { "allow_once" } else { "allow_actions" },
    )?;

    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent directories: {e}"))?;
    }
    match fs::write(&target, content.as_bytes()) {
        Ok(_) => {
            finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                "file_write",
                &rel_path,
                "completed",
                if allow_once { "allow_once" } else { "allow_actions" },
                &format!("Wrote {} bytes to {}", content.len(), rel_path),
            );
            Ok(rel_path)
        }
        Err(e) => {
            let err_msg = format!("Failed to write '{}': {e}", rel_path);
            finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                "file_write",
                &rel_path,
                "failed",
                if allow_once { "allow_once" } else { "allow_actions" },
                &err_msg,
            );
            Err(err_msg)
        }
    }
}

#[tauri::command]
pub async fn run_shell_command(
    command: String,
    allow_once: bool,
    idempotency_key: Option<String>,
) -> Result<ShellCommandResult, String> {
    let brain_root = ensure_second_brain_layout()?;
    let safety = load_safety_config(&brain_root);
    let trimmed = command.trim().to_string();
    let audit_key = idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| k.to_string())
        .unwrap_or_else(|| format!("shell_command_{}", trimmed.chars().take(48).collect::<String>()));

    if !safety.allow_actions && !safety.skip_allow && !allow_once {
        let _ = record_audit_event(
            &brain_root,
            &audit_key,
            "shell_command",
            &trimmed,
            "denied",
            "approval_required",
            "Shell command blocked pending approval",
        );
        return Err(format!("APPROVAL_REQUIRED: Shell command '{command}' requires approval."));
    }

    if trimmed.is_empty() {
        return Err("Command cannot be empty".to_string());
    }
    let lower = trimmed.to_lowercase();
    let blocked = [
        "format ",
        "format-volume",
        "clear-disk",
        "rd /s /q c:\\",
        "rmdir /s /q c:\\",
        "del /s /q c:\\windows",
        "remove-item -recurse -force c:\\",
    ];
    if blocked.iter().any(|b| lower.contains(b)) {
        let _ = record_audit_event(
            &brain_root,
            &audit_key,
            "shell_command",
            &trimmed,
            "denied",
            "safety_blocked",
            "Destructive system/disk command rejected",
        );
        return Err("SAFETY_BLOCKED: Destructive system/disk command rejected.".to_string());
    }

    let action_type = if lower.contains("tauri build")
        || lower.contains("pyinstaller")
        || lower.contains("assemblerelease")
    {
        "build_package"
    } else {
        "shell_command"
    };

    let active_key = begin_idempotent_action(
        &brain_root,
        idempotency_key.as_deref(),
        action_type,
        &trimmed,
        if allow_once { "allow_once" } else { "allow_actions" },
    )?;

    let ws = resolve_workspace_root();
    let cmd_for_worker = trimmed.clone();
    let res: Result<ShellCommandResult, String> =
        tauri::async_runtime::spawn_blocking(move || -> Result<ShellCommandResult, String> {
            let start = Instant::now();
            let mut cmd = Command::new("powershell");
            cmd.args(["-NoProfile", "-NonInteractive", "-Command", &cmd_for_worker])
                .current_dir(&ws);
            #[cfg(target_os = "windows")]
            cmd.creation_flags(CREATE_NO_WINDOW);

            let output = cmd
                .output()
                .map_err(|e| format!("Failed to run PowerShell: {e}"))?;
            Ok(ShellCommandResult {
                ok: output.status.success(),
                stdout: String::from_utf8_lossy(&output.stdout).to_string(),
                stderr: String::from_utf8_lossy(&output.stderr).to_string(),
                exit_code: output.status.code().unwrap_or(-1),
                duration_ms: start.elapsed().as_millis() as u64,
            })
        })
        .await
        .map_err(|e| format!("Shell worker error: {e}"))?;

    match &res {
        Ok(out) => {
            finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                action_type,
                &trimmed,
                if out.ok { "completed" } else { "failed" },
                if allow_once { "allow_once" } else { "allow_actions" },
                &format!("exit_code={} ({}ms)", out.exit_code, out.duration_ms),
            );
        }
        Err(e) => {
            finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                action_type,
                &trimmed,
                "failed",
                if allow_once { "allow_once" } else { "allow_actions" },
                e.as_str(),
            );
        }
    }
    res
}
