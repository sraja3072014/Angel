use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

static AUDIT_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLogEntry {
    pub idempotency_key: String,
    pub action_type: String,
    pub target: String,
    pub status: String,
    pub decision: String,
    pub timestamp: String,
    pub result_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IdempotencyCheckResult {
    pub exists: bool,
    pub status: Option<String>,
    pub entry: Option<AuditLogEntry>,
}

pub fn now_ist_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
        + 19_800; // Asia/Kolkata (+05:30)
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hh = rem / 3600;
    let mm = (rem % 3600) / 60;
    let ss = rem % 60;

    // Civil date from Unix days (Howard Hinnant algorithm)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}+05:30")
}

fn load_audit_log_unlocked(root: &Path) -> Vec<AuditLogEntry> {
    let path = root.join("audit_log.json");
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<AuditLogEntry>>(&raw).ok())
        .unwrap_or_default()
}

fn save_audit_log_unlocked(root: &Path, entries: &[AuditLogEntry]) -> Result<(), String> {
    let path = root.join("audit_log.json");
    let start = entries.len().saturating_sub(300);
    let json = serde_json::to_string_pretty(&entries[start..])
        .map_err(|e| format!("Failed to serialize audit_log.json: {e}"))?;
    fs::write(&path, json.as_bytes())
        .map_err(|e| format!("Failed to write audit_log.json: {e}"))
}

pub fn record_audit_event(
    root: &Path,
    idempotency_key: &str,
    action_type: &str,
    target: &str,
    status: &str,
    decision: &str,
    result_summary: &str,
) -> Result<AuditLogEntry, String> {
    let _guard = AUDIT_LOCK.lock().map_err(|_| "Audit lock poisoned".to_string())?;
    let mut entries = load_audit_log_unlocked(root);
    let entry = AuditLogEntry {
        idempotency_key: idempotency_key.to_string(),
        action_type: action_type.to_string(),
        target: target.to_string(),
        status: status.to_string(),
        decision: decision.to_string(),
        timestamp: now_ist_iso(),
        result_summary: result_summary.chars().take(400).collect(),
    };
    if let Some(existing) = entries.iter_mut().find(|e| e.idempotency_key == idempotency_key) {
        *existing = entry.clone();
    } else {
        entries.push(entry.clone());
    }
    save_audit_log_unlocked(root, &entries)?;
    Ok(entry)
}

pub fn begin_idempotent_action(
    root: &Path,
    idempotency_key: Option<&str>,
    action_type: &str,
    target: &str,
    decision: &str,
) -> Result<Option<String>, String> {
    let Some(raw_key) = idempotency_key.map(str::trim).filter(|k| !k.is_empty()) else {
        return Ok(None);
    };
    let _guard = AUDIT_LOCK.lock().map_err(|_| "Audit lock poisoned".to_string())?;
    let mut entries = load_audit_log_unlocked(root);
    if let Some(existing) = entries.iter().find(|e| e.idempotency_key == raw_key) {
        if existing.status == "completed" || existing.status == "in_flight" {
            return Err(format!(
                "IDEMPOTENT_SKIP: Action '{}' already {} at {}",
                raw_key, existing.status, existing.timestamp
            ));
        }
    }
    let entry = AuditLogEntry {
        idempotency_key: raw_key.to_string(),
        action_type: action_type.to_string(),
        target: target.to_string(),
        status: "in_flight".to_string(),
        decision: decision.to_string(),
        timestamp: now_ist_iso(),
        result_summary: "Action started".to_string(),
    };
    if let Some(existing) = entries.iter_mut().find(|e| e.idempotency_key == raw_key) {
        *existing = entry;
    } else {
        entries.push(entry);
    }
    save_audit_log_unlocked(root, &entries)?;
    Ok(Some(raw_key.to_string()))
}

pub fn finish_idempotent_action(
    root: &Path,
    idempotency_key: Option<&str>,
    action_type: &str,
    target: &str,
    status: &str,
    decision: &str,
    result_summary: &str,
) {
    let key = idempotency_key
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| k.to_string())
        .unwrap_or_else(|| format!("{action_type}_{}", now_ist_iso()));
    let _ = record_audit_event(
        root,
        &key,
        action_type,
        target,
        status,
        decision,
        result_summary,
    );
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SafetyConfig {
    pub raw_read_only: bool,
    pub telemetry: bool,
    pub allow_actions: bool,
    pub skip_allow: bool,
    pub updated_at: String,
}

impl Default for SafetyConfig {
    fn default() -> Self {
        Self {
            raw_read_only: true,
            telemetry: false,
            allow_actions: false,
            skip_allow: false,
            updated_at: "initialized".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrainOverview {
    pub root_path: String,
    pub safety: SafetyConfig,
    pub agents_md: String,
    pub context_index: String,
    pub projects_index: String,
    pub research_files: Vec<String>,
    pub raw_files: Vec<String>,
}

pub fn resolve_brain_root() -> PathBuf {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join("Documents").join("Project_Angel_Brain")
}

pub fn is_raw_path(path: &Path) -> bool {
    path.components().any(|c| {
        c.as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case("_raw")
    })
}

pub fn load_safety_config(root: &Path) -> SafetyConfig {
    let safety_path = root.join("safety.json");
    if let Ok(raw) = fs::read_to_string(&safety_path) {
        if let Ok(mut cfg) = serde_json::from_str::<SafetyConfig>(&raw) {
            // Hard safety invariants
            cfg.raw_read_only = true;
            cfg.telemetry = false;
            return cfg;
        }
    }
    SafetyConfig::default()
}

pub fn ensure_second_brain_layout() -> Result<PathBuf, String> {
    let root = resolve_brain_root();
    let context_dir = root.join("_context");
    let raw_dir = root.join("_raw");
    let research_dir = root.join("_research");
    let projects_dir = root.join("projects");

    for dir in [&root, &context_dir, &raw_dir, &research_dir, &projects_dir] {
        fs::create_dir_all(dir)
            .map_err(|e| format!("Failed to create Second Brain dir '{}': {e}", dir.display()))?;
    }

    let agents_path = root.join("AGENTS.md");
    if !agents_path.exists() {
        let default_agents = "# Project Angel — Second Brain Rules (Zero-Python)\n\n\
- Language: Tamil-first (`ta-IN`) with technical English/Tanglish support.\n\
- `_raw/` is strictly read-only (`raw_read_only: true`). Never modify or delete files inside `_raw/`.\n\
- Write generated research notes, audits, and summaries into `_research/`.\n\
- Telemetry is permanently disabled (`telemetry: false`).\n\
- File writes and shell commands require explicit Action Approval unless `allow_actions` is enabled.\n";
        fs::write(&agents_path, default_agents.as_bytes())
            .map_err(|e| format!("Failed to write AGENTS.md: {e}"))?;
    }

    let context_index_path = context_dir.join("index.md");
    if !context_index_path.exists() {
        let default_context = "# Project Angel Context Index\n\n\
- Workspace: Project_Angel_Tauri (Rust + Tauri v2 + React 19 + TypeScript + Tailwind CSS)\n\
- Voice Pipeline: Tamil (`ta-IN`) SpeechRecognition + Gemini Live API + `/audio/angel_voice.wav`\n\
- Memory Vault: `Documents/Project_Angel_Brain/`\n";
        fs::write(&context_index_path, default_context.as_bytes())
            .map_err(|e| format!("Failed to write _context/index.md: {e}"))?;
    }

    let projects_index_path = projects_dir.join("index.md");
    if !projects_index_path.exists() {
        let default_projects = "# Active Projects Index\n\n\
1. **Project Angel Tauri** — Sovereign Tamil-first Desktop Companion & Rust Coding Agent.\n";
        fs::write(&projects_index_path, default_projects.as_bytes())
            .map_err(|e| format!("Failed to write projects/index.md: {e}"))?;
    }

    let safety_path = root.join("safety.json");
    if !safety_path.exists() {
        let cfg = SafetyConfig::default();
        let json = serde_json::to_string_pretty(&cfg)
            .map_err(|e| format!("Failed to serialize safety.json: {e}"))?;
        fs::write(&safety_path, json.as_bytes())
            .map_err(|e| format!("Failed to write safety.json: {e}"))?;
    }

    Ok(root)
}

fn list_dir_names(dir: &Path) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                out.push(name.to_string());
            }
        }
    }
    out.sort();
    out
}

pub fn build_brain_overview(root: &Path) -> BrainOverview {
    let safety = load_safety_config(root);
    let agents_md = fs::read_to_string(root.join("AGENTS.md")).unwrap_or_default();
    let context_index = fs::read_to_string(root.join("_context").join("index.md")).unwrap_or_default();
    let projects_index = fs::read_to_string(root.join("projects").join("index.md")).unwrap_or_default();
    let research_files = list_dir_names(&root.join("_research"));
    let raw_files = list_dir_names(&root.join("_raw"));

    BrainOverview {
        root_path: root.to_string_lossy().to_string(),
        safety,
        agents_md,
        context_index,
        projects_index,
        research_files,
        raw_files,
    }
}

#[tauri::command]
pub fn init_second_brain() -> Result<BrainOverview, String> {
    let root = ensure_second_brain_layout()?;
    Ok(build_brain_overview(&root))
}

#[tauri::command]
pub fn get_second_brain_overview() -> Result<BrainOverview, String> {
    let root = ensure_second_brain_layout()?;
    Ok(build_brain_overview(&root))
}

#[tauri::command]
pub fn read_second_brain_file(rel_path: String) -> Result<String, String> {
    let root = ensure_second_brain_layout()?;
    let trimmed = rel_path.trim();
    if trimmed.is_empty() || trimmed.contains("..") {
        return Err("Invalid Second Brain relative path".to_string());
    }
    let target = root.join(trimmed);
    fs::read_to_string(&target)
        .map_err(|e| format!("Failed to read Second Brain file '{}': {e}", target.display()))
}

#[tauri::command]
pub fn write_second_brain_research(
    file_name: String,
    content: String,
    allow_once: bool,
    idempotency_key: Option<String>,
) -> Result<String, String> {
    let root = ensure_second_brain_layout()?;
    let safety = load_safety_config(&root);
    let audit_key = idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| k.to_string())
        .unwrap_or_else(|| format!("research_write_{}", file_name.trim()));

    if !safety.allow_actions && !safety.skip_allow && !allow_once {
        let _ = record_audit_event(
            &root,
            &audit_key,
            "research_write",
            &file_name,
            "denied",
            "approval_required",
            "Second Brain _research/ write blocked pending approval",
        );
        return Err("APPROVAL_REQUIRED: Second Brain _research/ write requires approval.".to_string());
    }

    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("Invalid research filename".to_string());
    }
    let clean_name = if trimmed.ends_with(".md") || trimmed.ends_with(".txt") {
        trimmed.to_string()
    } else {
        format!("{trimmed}.md")
    };

    let target = root.join("_research").join(&clean_name);
    if is_raw_path(&target) {
        let _ = record_audit_event(
            &root,
            &audit_key,
            "research_write",
            &clean_name,
            "denied",
            "raw_read_only_violation",
            "Blocked attempt to write into _raw/",
        );
        return Err("SAFETY_BLOCKED: _raw/ is strictly read-only.".to_string());
    }

    let active_key = begin_idempotent_action(
        &root,
        idempotency_key.as_deref(),
        "research_write",
        &clean_name,
        if allow_once { "allow_once" } else { "allow_actions" },
    )?;

    match fs::write(&target, content.as_bytes()) {
        Ok(_) => {
            let out = target.to_string_lossy().to_string();
            finish_idempotent_action(
                &root,
                active_key.as_deref().or(Some(&audit_key)),
                "research_write",
                &clean_name,
                "completed",
                if allow_once { "allow_once" } else { "allow_actions" },
                &format!("Saved {out}"),
            );
            Ok(out)
        }
        Err(e) => {
            let err_msg = format!("Failed to write research note: {e}");
            finish_idempotent_action(
                &root,
                active_key.as_deref().or(Some(&audit_key)),
                "research_write",
                &clean_name,
                "failed",
                if allow_once { "allow_once" } else { "allow_actions" },
                &err_msg,
            );
            Err(err_msg)
        }
    }
}

#[tauri::command]
pub fn get_action_audit_log(limit: Option<usize>) -> Result<Vec<AuditLogEntry>, String> {
    let root = ensure_second_brain_layout()?;
    let _guard = AUDIT_LOCK.lock().map_err(|_| "Audit lock poisoned".to_string())?;
    let mut entries = load_audit_log_unlocked(&root);
    entries.reverse();
    if let Some(max) = limit {
        entries.truncate(max.min(300));
    }
    Ok(entries)
}

#[tauri::command]
pub fn check_action_idempotency(idempotency_key: String) -> Result<IdempotencyCheckResult, String> {
    let root = ensure_second_brain_layout()?;
    let _guard = AUDIT_LOCK.lock().map_err(|_| "Audit lock poisoned".to_string())?;
    let entries = load_audit_log_unlocked(&root);
    let found = entries
        .into_iter()
        .find(|e| e.idempotency_key == idempotency_key.trim());
    Ok(IdempotencyCheckResult {
        exists: found.is_some(),
        status: found.as_ref().map(|e| e.status.clone()),
        entry: found,
    })
}

#[tauri::command]
pub fn record_action_audit(
    idempotency_key: String,
    action_type: String,
    target: String,
    status: String,
    decision: String,
    result_summary: String,
) -> Result<AuditLogEntry, String> {
    let root = ensure_second_brain_layout()?;
    record_audit_event(
        &root,
        idempotency_key.trim(),
        action_type.trim(),
        target.trim(),
        status.trim(),
        decision.trim(),
        result_summary.trim(),
    )
}

#[tauri::command]
pub fn update_second_brain_safety(
    allow_actions: bool,
    skip_allow: bool,
) -> Result<SafetyConfig, String> {
    let root = ensure_second_brain_layout()?;
    let cfg = SafetyConfig {
        raw_read_only: true,
        telemetry: false,
        allow_actions,
        skip_allow,
        updated_at: format!("{:?}", std::time::SystemTime::now()),
    };
    let json = serde_json::to_string_pretty(&cfg)
        .map_err(|e| format!("Failed to serialize safety.json: {e}"))?;
    fs::write(root.join("safety.json"), json.as_bytes())
        .map_err(|e| format!("Failed to update safety.json: {e}"))?;
    Ok(cfg)
}
