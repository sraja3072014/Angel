pub mod aegis_av;
pub mod angel_brain_guard;
pub mod angel_coding_tools;
#[cfg(not(target_os = "android"))]
pub mod companion_avatar;
pub mod os_automation;
pub mod os_control;
pub mod os_doctor;
pub mod phase1_companion;
pub mod plugin_forge;
pub mod scheduler;
pub mod smart_firewall;
pub mod voice_bridge;
pub mod window_manager;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use sysinfo::{Pid, System};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[cfg(target_os = "windows")]
#[repr(C)]
struct MSG {
    hwnd: *mut std::ffi::c_void,
    message: u32,
    w_param: usize,
    l_param: isize,
    time: u32,
    pt_x: i32,
    pt_y: i32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct POINT {
    x: i32,
    y: i32,
}

#[cfg(target_os = "windows")]
#[link(name = "user32")]
unsafe extern "system" {
    fn RegisterHotKey(hWnd: *mut std::ffi::c_void, id: i32, fsModifiers: u32, vk: u32) -> i32;
    fn GetMessageW(lpMsg: *mut MSG, hWnd: *mut std::ffi::c_void, wMsgFilterMin: u32, wMsgFilterMax: u32) -> i32;
    fn GetCursorPos(lpPoint: *mut POINT) -> i32;
    fn GetForegroundWindow() -> *mut std::ffi::c_void;
    fn SetForegroundWindow(hWnd: *mut std::ffi::c_void) -> i32;
}

#[cfg(target_os = "windows")]
static LAST_EXTERNAL_HWND: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

#[cfg(target_os = "windows")]
#[link(name = "winmm")]
unsafe extern "system" {
    fn mciSendStringW(
        lpstrCommand: *const u16,
        lpstrReturnString: *mut u16,
        uReturnLength: u32,
        hwndCallback: *mut std::ffi::c_void,
    ) -> u32;
}

#[cfg(target_os = "windows")]
fn send_mci_command(cmd: &str) -> u32 {
    use std::os::windows::ffi::OsStrExt;
    let wide: Vec<u16> = std::ffi::OsStr::new(cmd)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe { mciSendStringW(wide.as_ptr(), std::ptr::null_mut(), 0, std::ptr::null_mut()) }
}

#[cfg(target_os = "windows")]
fn send_mci_command_with_return(cmd: &str) -> (u32, String) {
    use std::os::windows::ffi::OsStrExt;
    let wide: Vec<u16> = std::ffi::OsStr::new(cmd)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut return_buffer = vec![0u16; 256];
    let code = unsafe {
        mciSendStringW(
            wide.as_ptr(),
            return_buffer.as_mut_ptr(),
            return_buffer.len() as u32,
            std::ptr::null_mut(),
        )
    };
    let null_idx = return_buffer.iter().position(|&c| c == 0).unwrap_or(return_buffer.len());
    let ret_str = String::from_utf16_lossy(&return_buffer[..null_idx]);
    (code, ret_str)
}

#[cfg(target_os = "windows")]
const MOD_ALT: u32 = 0x0001;
#[cfg(target_os = "windows")]
const VK_SPACE: u32 = 0x20;
#[cfg(target_os = "windows")]
const WM_HOTKEY: u32 = 0x0312;

#[cfg(target_os = "windows")]
fn start_global_hotkey_listener(app_handle: tauri::AppHandle) {
    std::thread::spawn(move || unsafe {
        // Register Alt + Space (ID: 9999)
        if RegisterHotKey(std::ptr::null_mut(), 9999, MOD_ALT, VK_SPACE) != 0 {
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                if msg.message == WM_HOTKEY && msg.w_param == 9999 {
                    use tauri::Emitter;

                    // Capture external foreground window HWND before showing popup
                    let fg_hwnd = GetForegroundWindow() as usize;
                    if fg_hwnd != 0 {
                        LAST_EXTERNAL_HWND.store(fg_hwnd, std::sync::atomic::Ordering::SeqCst);
                    }

                    let _ = app_handle.emit("angel-summon-copilot", ());

                    // If copilot_popup window exists, position near cursor (clamped), show, and focus
                    if let Some(popup) = app_handle.get_webview_window("copilot_popup") {
                        if popup.is_visible().unwrap_or(false) {
                            let _ = popup.hide();
                        } else {
                            let mut pt = POINT { x: 0, y: 0 };
                            let (mut target_x, mut target_y) = (100, 100);
                            if GetCursorPos(&mut pt) != 0 {
                                target_x = (pt.x + 16).max(20);
                                target_y = (pt.y + 16).max(20);
                            }
                            let _ = popup.set_size(tauri::LogicalSize::new(450.0, 330.0));
                            let _ = popup.set_position(tauri::PhysicalPosition::new(target_x, target_y));
                            let _ = popup.set_ignore_cursor_events(false);
                            let _ = popup.show();
                            let _ = popup.unminimize();
                            let _ = popup.set_focus();
                        }
                    } else if let Some(window) = app_handle.get_webview_window("main") {
                        if window.is_visible().unwrap_or(false) {
                            let _ = window.hide();
                        } else {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                }
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn start_global_hotkey_listener(_app_handle: tauri::AppHandle) {}

#[cfg(target_os = "windows")]
#[link(name = "shell32")]
unsafe extern "system" {
    #[link_name = "ShellExecuteW"]
    fn shell_execute_w(
        window: *mut std::ffi::c_void,
        operation: *const u16,
        file: *const u16,
        parameters: *const u16,
        directory: *const u16,
        show_command: i32,
    ) -> isize;
}

#[cfg(target_os = "windows")]
fn shell_execute(file: &str, parameters: Option<&str>) -> Result<(), String> {
    let operation = "open".encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>();
    let file = file.encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>();
    let parameters = parameters.map(|value| {
        value.encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>()
    });

    let result = unsafe {
        shell_execute_w(
            std::ptr::null_mut(),
            operation.as_ptr(),
            file.as_ptr(),
            parameters
                .as_ref()
                .map_or(std::ptr::null(), |value| value.as_ptr()),
            std::ptr::null(),
            1,
        )
    };
    if result <= 32 {
        return Err(format!("Windows could not open the target (error {result})."));
    }

    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn shell_execute(_file: &str, _parameters: Option<&str>) -> Result<(), String> {
    Ok(())
}

// 1. Live RAM Usage (< 35 MB) Monitor
#[tauri::command]
fn get_angel_ram_mb() -> f64 {
    let mut sys = System::new_all();
    sys.refresh_all();
    let pid = Pid::from_u32(std::process::id());
    if let Some(process) = sys.process(pid) {
        return (process.memory() as f64) / (1024.0 * 1024.0);
    }
    0.0
}

// Minimize to System Tray command (keeps background watcher and global Alt+Space hotkey alive)
#[tauri::command]
fn minimize_to_tray(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

// 2. Sub-1ms Tier-1 Reflex & Instant System Commands (Zero Terminal Flash)
#[tauri::command]
fn execute_os_reflex(command: String) -> String {
    let cmd_lower = command.to_lowercase();

    #[cfg(target_os = "windows")]
    {
        // Reflex: WhatsApp
        if cmd_lower.contains("open whatsapp") || cmd_lower.contains("வாட்ஸ்அப்") {
            let _ = Command::new("cmd")
                .args(["/c", "start", "", "whatsapp:"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            return "WhatsApp திறக்கப்படுகிறது.".to_string();
        }
        // Reflex: Notepad
        if cmd_lower.contains("open notepad") || cmd_lower.contains("நோட்பேட்") {
            let _ = Command::new("cmd")
                .args(["/c", "start", "", "notepad.exe"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            return "Notepad திறக்கப்படுகிறது.".to_string();
        }
        if cmd_lower.contains("firefox") {
            let _ = Command::new("cmd")
                .args(["/c", "start", "", "firefox"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            if !cmd_lower.contains("youtube") && !cmd_lower.contains("song") {
                return "Firefox opened, Raja.".to_string();
            }
        }
        // Reflex: Calculator
        if cmd_lower.contains("open calculator") || cmd_lower.contains("கணக்கீட்டு கருவி") {
            let _ = Command::new("cmd")
                .args(["/c", "start", "", "calc.exe"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            return "Calculator திறக்கப்படுகிறது.".to_string();
        }

        // Reflex: Chrome / Browser
        if cmd_lower.contains("open browser") || cmd_lower.contains("open chrome") || cmd_lower.contains("வலை உலாவி") {
            let _ = Command::new("cmd")
                .args(["/c", "start", "https://google.com"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            return "வலை உலாவி திறக்கப்படுகிறது.".to_string();
        }
    }

    // Reflex: Firewall Lockdown
    if cmd_lower.contains("lockdown mode") || cmd_lower.contains("block internet") || cmd_lower.contains("இணையத்தை நிறுத்து") {
        let _ = smart_firewall::firewall_toggle_lockdown(true);
        return "🛡️ எச்சரிக்கை! Firewall Lockdown Mode இயக்கப்பட்டது. அணைத்து வெளிச்செல்லும் தொடர்புகளும் துண்டிக்கப்பட்டன.".to_string();
    }

    if cmd_lower.contains("unlock internet") || cmd_lower.contains("இணையத்தை அனுமதி") {
        let _ = smart_firewall::firewall_toggle_lockdown(false);
        return "✅ இணையத் தொடர்பு மீண்டும் அனுமதிக்கப்பட்டது.".to_string();
    }

    // Reflex: OS Doctor Quick Heal
    if cmd_lower.contains("heal audio") || cmd_lower.contains("ஆடியோ சரிசெய்") {
        let _ = os_doctor::os_doctor_heal_audio();
        return "🔊 ஆடியோ சர்வீஸ் புதுப்பிக்கப்பட்டது.".to_string();
    }

    if cmd_lower.contains("clean temp") || cmd_lower.contains("கேச் அழி") {
        let _ = os_doctor::os_doctor_clean_temp();
        return "🧹 தற்காலிக கோப்புகள் அழிக்கப்பட்டன.".to_string();
    }

    // Reflex: 3D Workshop Triggers
    if cmd_lower.contains("open 3d workshop") || cmd_lower.contains("open workshop") || cmd_lower.contains("3d பட்டறை") {
        return "3D_WORKSHOP_TRIGGER".to_string();
    }

    // Check dynamic hot-loaded skills in Plugin Forge
    if let Some(plugin_res) = plugin_forge::plugin_forge_match_and_run(command) {
        return plugin_res;
    }

    "CLOUD_BRAIN".to_string()
}

#[tauri::command]
fn open_system_target(target: String) -> Result<String, String> {
    let clean = target.trim();
    if clean.is_empty() || clean.len() > 2048 || clean.chars().any(char::is_control) {
        return Err("Target is empty or invalid.".to_string());
    }

    if is_http_url(clean) {
        shell_execute(clean, None)?;
        return Ok(format!("Opened: {clean}"));
    }

    let mut parts = clean.splitn(2, char::is_whitespace);
    let app = parts.next().unwrap_or_default().to_ascii_lowercase();
    let argument = parts.next().map(str::trim).unwrap_or_default();
    let executable = match app.as_str() {
        "firefox" => "firefox.exe",
        "chrome" => "chrome.exe",
        "notepad" => "notepad.exe",
        "calculator" | "calc" => "calc.exe",
        _ => {
            return Err("Only Firefox, Chrome, Notepad, and Calculator can be opened.".to_string())
        }
    };

    if !argument.is_empty()
        && (!matches!(app.as_str(), "firefox" | "chrome") || !is_http_url(argument))
    {
        return Err("Only HTTP(S) URLs can be passed to a browser.".to_string());
    }

    shell_execute(executable, (!argument.is_empty()).then_some(argument))?;

    Ok(format!("Opened: {clean}"))
}

fn is_http_url(value: &str) -> bool {
    if value
        .chars()
        .any(|character| {
            character.is_whitespace() || character.is_control() || matches!(character, '"' | '\\')
        })
    {
        return false;
    }

    let Some((scheme, remainder)) = value.split_once("://") else {
        return false;
    };
    if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
        return false;
    }

    let host = remainder
        .split(|character| matches!(character, '/' | '?' | '#'))
        .next()
        .unwrap_or_default();
    !host.is_empty()
        && !host.contains('@')
        && host.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | ':' | '[' | ']')
        })
}

#[tauri::command]
fn set_auto_start(enable: bool) -> String {
    #[cfg(target_os = "windows")]
    {
        let exe_path = match std::env::current_exe() {
            Ok(path) => path.to_string_lossy().to_string(),
            Err(error) => return format!("⚠️ Auto-Start அமைப்பதில் பிழை: {error}"),
        };

        let res = if enable {
            Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "ProjectAngel",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &format!("\"{}\"", exe_path),
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
        } else {
            Command::new("reg")
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "ProjectAngel",
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
        };

        match res {
            Ok(output) if output.status.success() => {
                if enable {
                    "✅ Windows Auto-Start இயக்கப்பட்டது!".into()
                } else {
                    "🔇 Windows Auto-Start நிறுத்தப்பட்டது.".into()
                }
            }
            Ok(output) => {
                let error = String::from_utf8_lossy(&output.stderr).trim().to_string();
                format!("⚠️ Auto-Start அமைப்பதில் பிழை: {error}")
            }
            Err(error) => format!("⚠️ Auto-Start அமைப்பதில் பிழை: {error}"),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enable;
        "Auto-start is managed by mobile system.".into()
    }
}

#[tauri::command]
fn open_menu_window(app: tauri::AppHandle, initial_tab: Option<String>) -> Result<(), String> {
    let tab = initial_tab.unwrap_or_else(|| "general".to_string());
    if let Some(window) = app.get_webview_window("menu-center") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("menu-center-switch-tab", &tab);
        return Ok(());
    }

    let route = format!("/?window=menu&tab={}", tab);
    let builder = WebviewWindowBuilder::new(
        &app,
        "menu-center",
        WebviewUrl::App(route.into()),
    )
    .title("Angel AI — Control Center")
    .inner_size(1060.0, 700.0)
    .min_inner_size(900.0, 600.0)
    .transparent(true)
    .decorations(false)
    .resizable(true)
    .center();

    let window = builder.build().map_err(|e| format!("Failed to create menu window: {}", e))?;
    let _ = window.show();
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
fn launch_cybershield_suite() -> Result<String, String> {
    let mut candidates: Vec<std::path::PathBuf> = vec![
        std::path::PathBuf::from(r"C:\Users\Public\Documents\Python Project\Angel_CyberShield_Suite\src-tauri\target\release\angel_cybershield_suite.exe"),
        std::path::PathBuf::from(r"C:\Users\Public\Documents\Python Project\Angel_CyberShield_Suite\src-tauri\target\debug\angel_cybershield_suite.exe"),
    ];

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("angel_cybershield_suite.exe"));
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidates.push(
            std::path::PathBuf::from(local)
                .join("Angel CyberShield Suite")
                .join("angel_cybershield_suite.exe"),
        );
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(
            std::path::PathBuf::from(pf)
                .join("Angel CyberShield Suite")
                .join("angel_cybershield_suite.exe"),
        );
    }

    for path in candidates {
        if path.exists() {
            let mut cmd = Command::new(&path);
            #[cfg(target_os = "windows")]
            cmd.creation_flags(CREATE_NO_WINDOW);
            cmd.spawn()
                .map_err(|e| format!("Failed to launch CyberShield Suite: {}", e))?;
            return Ok(format!("LAUNCHED:{}", path.display()));
        }
    }

    Ok("NOT_BUILT".to_string())
}

#[tauri::command]
fn get_machine_id() -> String {
    let mut raw = String::new();
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("reg");
        cmd.args([
            "query",
            r"HKLM\SOFTWARE\Microsoft\Cryptography",
            "/v",
            "MachineGuid",
        ]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = cmd.output() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                if line.contains("MachineGuid") {
                    if let Some(val) = line.split_whitespace().last() {
                        raw.push_str(val);
                    }
                }
            }
        }
    }
    if raw.is_empty() {
        let host = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "ANGEL-PC".into());
        let user = std::env::var("USERNAME").unwrap_or_else(|_| "USER".into());
        raw = format!("{}::{}", host, user);
    }

    // Deterministic 128-bit FNV-1a hex fingerprint
    let mut h1: u64 = 0xcbf29ce484222325;
    let mut h2: u64 = 0x84222325cbf29ce4;
    for (idx, b) in raw.as_bytes().iter().enumerate() {
        h1 ^= *b as u64;
        h1 = h1.wrapping_mul(0x100000001b3);
        h2 ^= (*b as u64).wrapping_add(idx as u64);
        h2 = h2.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}{:016x}", h1, h2)
}

#[tauri::command]
async fn proxy_local_llm_request(
    url: String,
    api_key: Option<String>,
    payload: String,
    timeout_secs: Option<u64>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let is_post = !payload.trim().is_empty();
        let mut cmd = Command::new("curl.exe");

        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let timeout = timeout_secs.unwrap_or(25);
        cmd.arg("-s").arg("-S");
        cmd.arg("-m").arg(timeout.to_string());
        cmd.arg("--connect-timeout").arg("5");
        cmd.arg("-X").arg(if is_post { "POST" } else { "GET" });
        cmd.arg(&url);

        if is_post {
            cmd.arg("-H").arg("Content-Type: application/json");
        }

        if let Some(ref key) = api_key {
            let trimmed = key.trim();
            if !trimmed.is_empty() {
                cmd.arg("-H").arg(format!("Authorization: Bearer {}", trimmed));
            }
        }

        if is_post {
            cmd.arg("--data-binary").arg("@-");
            cmd.stdin(std::process::Stdio::piped());
        }

        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());

        let mut child = cmd.spawn().map_err(|e| format!("Failed to spawn curl: {e}"))?;

        if is_post {
            use std::io::Write;
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(payload.as_bytes());
            }
        }

        let output = child.wait_with_output().map_err(|e| format!("Request failed: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        if !output.status.success() && stdout.trim().is_empty() {
            return Err(if !stderr.trim().is_empty() {
                stderr
            } else {
                format!("Curl exited with status: {}", output.status)
            });
        }

        Ok(stdout)
    })
    .await
    .map_err(|e| format!("Task execution error: {e}"))?
}

#[tauri::command]
async fn send_n8n_whatsapp_webhook(
    webhook_url: String,
    recipient: String,
    message: String,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "source": "ProjectAngel",
        "action": "send_whatsapp",
        "recipient": recipient.trim(),
        "message": message.trim(),
    });
    post_n8n_webhook(&webhook_url, payload).await?;
    Ok(format!(
        "WhatsApp message queued via n8n for {}",
        recipient.trim()
    ))
}

#[tauri::command]
async fn test_n8n_webhook(webhook_url: String) -> Result<String, String> {
    let payload = serde_json::json!({
        "source": "ProjectAngel",
        "action": "test_webhook",
    });
    post_n8n_webhook(&webhook_url, payload).await?;
    Ok("n8n Webhook connected successfully.".to_string())
}

async fn post_n8n_webhook(webhook_url: &str, payload: serde_json::Value) -> Result<(), String> {
    let trimmed_url = webhook_url.trim();
    if !trimmed_url.starts_with("http://") && !trimmed_url.starts_with("https://") {
        return Err("Invalid n8n Webhook URL. Please configure a valid http:// or https:// URL in Settings.".to_string());
    }

    let response = reqwest::Client::new()
        .post(trimmed_url)
        .json(&payload)
        .send()
        .await
        .map_err(|error| format!("n8n request failed: {error}"))?;

    if response.status().is_success() {
        Ok(())
    } else {
        Err(format!("n8n webhook returned HTTP {}", response.status()))
    }
}

#[tauri::command]
async fn send_discord_webhook(
    webhook_url: String,
    message: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed_url = webhook_url.trim();
        if !trimmed_url.starts_with("https://discord.com/api/webhooks/")
            && !trimmed_url.starts_with("https://discordapp.com/api/webhooks/")
        {
            return Err("Invalid Discord Webhook URL. It must begin with https://discord.com/api/webhooks/".to_string());
        }

        let mut cmd = Command::new("curl.exe");

        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        cmd.arg("-s").arg("-S");
        cmd.arg("-X").arg("POST");
        cmd.arg(trimmed_url);
        cmd.arg("-H").arg("Content-Type: application/json");
        cmd.arg("--data-binary").arg("@-");
        cmd.stdin(std::process::Stdio::piped());
        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());

        let mut child = cmd.spawn().map_err(|e| format!("Failed to spawn curl: {e}"))?;

        {
            use std::io::Write;
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(message.as_bytes());
            }
        }

        let output = child.wait_with_output().map_err(|e| format!("Request failed: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        if !output.status.success() && stdout.trim().is_empty() {
            return Err(if !stderr.trim().is_empty() {
                stderr
            } else {
                format!("Curl exited with status: {}", output.status)
            });
        }

        Ok(if stdout.trim().is_empty() {
            "Message delivered successfully to Discord.".to_string()
        } else {
            stdout
        })
    })
    .await
    .map_err(|e| format!("Task execution error: {e}"))?
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct StlFilePayload {
    pub filename: String,
    pub content: String,
}

#[tauri::command]
fn export_workshop_stl_files(
    project_name: String,
    files: Vec<StlFilePayload>,
) -> Result<String, String> {
    let clean_name = project_name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect::<String>();

    let user_profile = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\Users\\Public".to_string());
    let export_dir = std::path::PathBuf::from(user_profile)
        .join("Downloads")
        .join("Angel_3D_Builds")
        .join(&clean_name);

    std::fs::create_dir_all(&export_dir)
        .map_err(|e| format!("Failed to create export directory: {}", e))?;

    for file in files {
        let clean_filename = file
            .filename
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '.' || c == '_' || c == '-' { c } else { '_' })
            .collect::<String>();
        let target_path = export_dir.join(&clean_filename);
        std::fs::write(&target_path, file.content.as_bytes())
            .map_err(|e| format!("Failed to write STL file {}: {}", clean_filename, e))?;
    }

    Ok(export_dir.to_string_lossy().to_string())
}

fn to_base64_string(bytes: &[u8]) -> String {
    const CHARSET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        result.push(CHARSET[((triple >> 18) & 0x3F) as usize] as char);
        result.push(CHARSET[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            result.push(CHARSET[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
        if chunk.len() > 2 {
            result.push(CHARSET[(triple & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
    }
    result
}

fn url_encode_tts_text(input: &str) -> String {
    let mut encoded = String::new();
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.' || b == b'~' {
            encoded.push(b as char);
        } else if b == b' ' {
            encoded.push('+');
        } else {
            encoded.push_str(&format!("%{:02X}", b));
        }
    }
    encoded
}

static CURRENT_TTS_PID: AtomicU32 = AtomicU32::new(0);

fn get_voice_cache_dir() -> std::path::PathBuf {
    let base = std::env::var("APPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("AngelAI").join("voice_cache");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn hash_tts_key(text: &str, lang: &str, gender: &str) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut hasher = DefaultHasher::new();
    text.trim().to_lowercase().hash(&mut hasher);
    lang.trim().to_lowercase().hash(&mut hasher);
    gender.trim().to_lowercase().hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

#[tauri::command]
fn stop_native_tts() {
    #[cfg(target_os = "windows")]
    {
        send_mci_command("stop angel_voice");
        send_mci_command("close angel_voice");
        send_mci_command("close all");
    }

    let pid = CURRENT_TTS_PID.swap(0, Ordering::SeqCst);
    if pid > 0 {
        #[cfg(target_os = "windows")]
        {
            let _ = Command::new("taskkill")
                .args(["/F", "/PID", &pid.to_string()])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
    }
}

fn fetch_tts_mp3_bytes(clean_text: &str, target_lang: &str) -> Result<Vec<u8>, String> {
    let words = clean_text.split_whitespace().collect::<Vec<_>>();
    let mut chunks = Vec::new();
    let mut current_chunk = String::new();
    for word in words {
        if current_chunk.len() + word.len() + 1 > 180 {
            if !current_chunk.is_empty() {
                chunks.push(current_chunk);
                current_chunk = String::new();
            }
        }
        if !current_chunk.is_empty() {
            current_chunk.push(' ');
        }
        current_chunk.push_str(word);
    }
    if !current_chunk.is_empty() {
        chunks.push(current_chunk);
    }

    if chunks.is_empty() {
        return Err("No text chunks available for audio synthesis.".into());
    }

    let temp_dir = std::env::temp_dir();
    let mut full_audio_bytes = Vec::new();

    for (idx, chunk) in chunks.iter().enumerate() {
        let encoded_q = url_encode_tts_text(chunk);
        let url = format!(
            "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl={}&q={}",
            target_lang, encoded_q
        );

        let chunk_temp = temp_dir.join(format!(
            "angel_tts_chunk_{}_{}_{}.mp3",
            std::process::id(),
            idx,
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis()
        ));

        let mut curl_cmd = Command::new("curl.exe");
        #[cfg(target_os = "windows")]
        curl_cmd.creation_flags(CREATE_NO_WINDOW);

        curl_cmd
            .arg("-s")
            .arg("-S")
            .arg("-m")
            .arg("10")
            .arg("--connect-timeout")
            .arg("5")
            .arg("-A")
            .arg("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
            .arg(&url)
            .arg("-o")
            .arg(&chunk_temp);

        let res = curl_cmd.output();
        if let Ok(out) = res {
            if out.status.success() && chunk_temp.exists() {
                if let Ok(bytes) = std::fs::read(&chunk_temp) {
                    if bytes.len() > 100 {
                        full_audio_bytes.extend_from_slice(&bytes);
                    }
                }
                let _ = std::fs::remove_file(&chunk_temp);
            } else if chunk_temp.exists() {
                let _ = std::fs::remove_file(&chunk_temp);
            }
        }
    }

    if full_audio_bytes.is_empty() {
        return Err("Audio synthesis failed to fetch MP3 audio stream.".into());
    }

    Ok(full_audio_bytes)
}

#[tauri::command]
async fn speak_tamil_native(
    text: String,
    lang: Option<String>,
    gender: Option<String>,
    volume: Option<f64>,
    _rate: Option<f64>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // 1. Stop any currently playing TTS
        let old_pid = CURRENT_TTS_PID.swap(0, Ordering::SeqCst);
        if old_pid > 0 {
            #[cfg(target_os = "windows")]
            {
                let _ = Command::new("taskkill")
                    .args(["/F", "/PID", &old_pid.to_string()])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
            }
        }

        let clean_text = text
            .replace("[ACTION:", "")
            .replace(']', "")
            .replace('*', "")
            .replace('#', "")
            .replace('_', "")
            .replace('`', "")
            .trim()
            .to_string();

        if clean_text.is_empty() {
            return Err("Empty text provided for speech.".into());
        }

        let has_tamil = clean_text.chars().any(|c| ('\u{0B80}'..='\u{0BFF}').contains(&c));
        let target_lang = if has_tamil {
            "ta"
        } else if let Some(ref l) = lang {
            let trimmed = l.trim();
            if trimmed == "ta" || trimmed == "ta-IN" {
                "ta"
            } else if trimmed.starts_with("en") {
                "en-IN"
            } else {
                trimmed
            }
        } else {
            "en-IN"
        };

        let voice_gender = gender.unwrap_or_else(|| "female".to_string());
        let cache_key = hash_tts_key(&clean_text, target_lang, &voice_gender);
        let cache_dir = get_voice_cache_dir();
        let cached_file = cache_dir.join(format!("{}.mp3", cache_key));

        // Check persistent disk cache (<15ms instantaneous resolution)
        let (audio_bytes, playback_path) = if cached_file.exists() && std::fs::metadata(&cached_file).map(|m| m.len()).unwrap_or(0) > 100 {
            let bytes = std::fs::read(&cached_file).unwrap_or_default();
            (bytes, cached_file.clone())
        } else {
            let downloaded = fetch_tts_mp3_bytes(&clean_text, target_lang)?;
            let _ = std::fs::write(&cached_file, &downloaded);
            (downloaded, cached_file.clone())
        };

        #[cfg(target_os = "windows")]
        if playback_path.exists() {
            let escaped_path = playback_path.to_string_lossy();
            // Sub-20ms in-process hardware playback using WinMM MCI
            send_mci_command("stop angel_voice");
            send_mci_command("close angel_voice");
            let open_cmd = format!("open \"{}\" type mpegvideo alias angel_voice", escaped_path);
            let open_res = send_mci_command(&open_cmd);
            if open_res == 0 {
                // Set volume (0 to 1000 scale in WinMM)
                let vol_val = (volume.unwrap_or(0.85).clamp(0.0, 1.0) * 1000.0) as u32;
                send_mci_command(&format!("setaudio angel_voice volume to {}", vol_val));
                // Play synchronously to duration or until complete
                let (_, len_str) = send_mci_command_with_return("status angel_voice length");
                let duration_ms = len_str.trim().parse::<u64>().unwrap_or(2500);
                send_mci_command("play angel_voice from 0");

                let start_time = std::time::Instant::now();
                while start_time.elapsed().as_millis() < (duration_ms + 150) as u128 {
                    std::thread::sleep(std::time::Duration::from_millis(50));
                    let (_, status) = send_mci_command_with_return("status angel_voice mode");
                    if status.trim() == "stopped" {
                        break;
                    }
                }
                send_mci_command("close angel_voice");
            } else {
                // Fallback to minimal sound command if mci alias error
                let ps_script = format!(
                    r#"$p = New-Object System.Media.SoundPlayer; $p.SoundLocation = '{}'; $p.PlaySync()"#,
                    escaped_path.replace('\'', "''")
                );
                let _ = Command::new("powershell.exe")
                    .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
            }
        }

        let b64 = to_base64_string(&audio_bytes);
        Ok(format!("data:audio/mp3;base64,{}", b64))
    })
    .await
    .map_err(|e| format!("Native TTS task error: {e}"))?
}

#[tauri::command]
async fn prewarm_voice_cache(
    gender: Option<String>,
    _lang: Option<String>,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let voice_gender = gender.unwrap_or_else(|| "female".to_string());
        let phrases_ta = [
            "வணக்கம் ராஜா",
            "நான் ஏஞ்சல் ஏஐ",
            "உங்களுக்கு என்ன உதவி வேண்டும்?",
            "கட்டளை ஏற்றுக்கொள்ளப்பட்டது",
            "செயல்பாடு வெற்றிகரமாக முடிந்தது",
            "அனைத்து அமைப்புகளும் சரியாக இயங்குகின்றன",
            "தயாராக உள்ளேன் ராஜா",
            "ஒரு நிமிடம் ராஜா",
            "கணினி பாதுகாப்பு எச்சரிக்கை!",
            "வானிலை மற்றும் செய்திகள் தயாராக உள்ளன",
            "ஆணையிடுங்கள் ராஜா",
        ];

        let phrases_en = [
            "Hello Raja",
            "I am Angel AI",
            "How can I help you today?",
            "Command received",
            "Task completed successfully",
            "All systems nominal and secure",
            "Standing by, Raja",
            "Processing your request",
            "Warning, security alert detected",
            "Welcome back Raja, all cores ready",
            "At your service, Raja",
        ];

        let cache_dir = get_voice_cache_dir();
        let mut cached_count = 0;

        for phrase in phrases_ta {
            let key = hash_tts_key(phrase, "ta", &voice_gender);
            let file = cache_dir.join(format!("{}.mp3", key));
            if !file.exists() || std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0) < 100 {
                if let Ok(bytes) = fetch_tts_mp3_bytes(phrase, "ta") {
                    let _ = std::fs::write(&file, &bytes);
                    cached_count += 1;
                }
            } else {
                cached_count += 1;
            }
        }

        for phrase in phrases_en {
            let key = hash_tts_key(phrase, "en-IN", &voice_gender);
            let file = cache_dir.join(format!("{}.mp3", key));
            if !file.exists() || std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0) < 100 {
                if let Ok(bytes) = fetch_tts_mp3_bytes(phrase, "en-IN") {
                    let _ = std::fs::write(&file, &bytes);
                    cached_count += 1;
                }
            } else {
                cached_count += 1;
            }
        }

        Ok(cached_count)
    })
    .await
    .map_err(|e| format!("Prewarm task error: {e}"))?
}

#[tauri::command]
async fn synthesize_neural_tts(
    text: String,
    lang: Option<String>,
    voice: Option<String>,
    _rate_percent: Option<i32>,
    _pitch_hz: Option<i32>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_text = text
            .replace("[ACTION:", "")
            .replace(']', "")
            .replace('*', "")
            .replace('#', "")
            .replace('_', "")
            .replace('`', "")
            .trim()
            .to_string();

        if clean_text.is_empty() {
            return Err("Empty text provided for TTS synthesis.".into());
        }

        let has_tamil = clean_text.chars().any(|c| ('\u{0B80}'..='\u{0BFF}').contains(&c));
        let target_lang = if has_tamil {
            "ta"
        } else if let Some(ref l) = lang {
            let trimmed = l.trim();
            if trimmed == "ta" || trimmed == "ta-IN" {
                "ta"
            } else if trimmed.starts_with("en") {
                "en-IN"
            } else {
                trimmed
            }
        } else if let Some(ref v) = voice {
            if v.starts_with("ta-") {
                "ta"
            } else if v.starts_with("en-GB") {
                "en-GB"
            } else {
                "en-IN"
            }
        } else {
            "en-IN"
        };

        let cache_key = hash_tts_key(&clean_text, target_lang, "female");
        let cache_dir = get_voice_cache_dir();
        let cached_file = cache_dir.join(format!("{}.mp3", cache_key));

        let full_audio_bytes = if cached_file.exists() && std::fs::metadata(&cached_file).map(|m| m.len()).unwrap_or(0) > 100 {
            std::fs::read(&cached_file).unwrap_or_default()
        } else {
            let downloaded = fetch_tts_mp3_bytes(&clean_text, target_lang)?;
            let _ = std::fs::write(&cached_file, &downloaded);
            downloaded
        };

        let b64 = to_base64_string(&full_audio_bytes);
        Ok(format!("data:audio/mp3;base64,{}", b64))
    })
    .await
    .map_err(|e| format!("TTS task error: {e}"))?
}

#[tauri::command]
fn get_active_window_context() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let ps_script = r#"
            $sig = '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr hWnd, out int processId);'
            Add-Type -MemberDefinition $sig -Name Win32Utils -Namespace Win32Focus -ErrorAction SilentlyContinue | Out-Null
            $hwnd = [Win32Focus.Win32Utils]::GetForegroundWindow()
            $sb = New-Object System.Text.StringBuilder 256
            [Win32Focus.Win32Utils]::GetWindowText($hwnd, $sb, 256) | Out-Null
            $title = $sb.ToString()
            $procId = 0
            [Win32Focus.Win32Utils]::GetWindowThreadProcessId($hwnd, [ref]$procId) | Out-Null
            $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
            $procName = if ($proc) { $proc.ProcessName } else { "Unknown" }
            $rawName = $procName.ToLower()
            $friendlyApp = switch -Wildcard ($rawName) {
                "*winword*" { "MS Word" }
                "*excel*" { "MS Excel" }
                "*powerpnt*" { "MS PowerPoint" }
                "*photoshop*" { "Adobe Photoshop" }
                "*coreldrw*" { "CorelDRAW" }
                "*illustrator*" { "Adobe Illustrator" }
                "*code*" { "VS Code" }
                "*devenv*" { "Visual Studio" }
                "*chrome*" { "Google Chrome" }
                "*msedge*" { "Microsoft Edge" }
                "*firefox*" { "Firefox" }
                "*notepad*" { "Notepad" }
                "*terminal*" { "Windows Terminal" }
                "*cmd*" { "Command Prompt" }
                "*powershell*" { "PowerShell" }
                "*project_angel*" { "Angel AI" }
                default { if ($proc) { $proc.ProcessName } else { "Active Application" } }
            }
            [PSCustomObject]@{
                app_name = $friendlyApp
                process_name = "$procName.exe"
                window_title = $title
                is_supported_copilot = ($friendlyApp -in @("MS Word", "Adobe Photoshop", "CorelDRAW", "VS Code", "Notepad", "Visual Studio"))
            } | ConvertTo-Json -Compress
        "#;

        let output = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", ps_script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to get active window context: {e}"))?;

        let res = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if res.is_empty() {
            Ok(r#"{"app_name":"Active Application","process_name":"desktop.exe","window_title":"Windows Desktop","is_supported_copilot":false}"#.to_string())
        } else {
            Ok(res)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(r#"{"app_name":"Active Application","process_name":"desktop","window_title":"Active Workspace","is_supported_copilot":false}"#.to_string())
    }
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct ActiveAppContextWithSelection {
    pub app_name: String,
    pub process_name: String,
    pub window_title: String,
    pub is_supported_copilot: bool,
    pub selected_text: String,
}

#[tauri::command]
fn get_active_app_and_selection() -> Result<ActiveAppContextWithSelection, String> {
    #[cfg(target_os = "windows")]
    {
        let ps_script = r#"
            Add-Type @"
                using System;
                using System.Runtime.InteropServices;
                using System.Text;
                public class Win32Focus {
                    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
                    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
                    [DllImport("user32.dll", SetLastError = true)] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
                }
"@ -ErrorAction SilentlyContinue

            $hwnd = [Win32Focus]::GetForegroundWindow()
            $sb = New-Object System.Text.StringBuilder 512
            [Win32Focus]::GetWindowText($hwnd, $sb, 512) | Out-Null
            $title = $sb.ToString()
            $procId = 0
            [Win32Focus]::GetWindowThreadProcessId($hwnd, [ref]$procId) | Out-Null
            $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
            $procName = if ($proc) { $proc.ProcessName } else { "Unknown" }
            $rawName = $procName.ToLower()
            $friendlyApp = switch -Wildcard ($rawName) {
                "*winword*" { "MS Word" }
                "*excel*" { "MS Excel" }
                "*powerpnt*" { "MS PowerPoint" }
                "*photoshop*" { "Adobe Photoshop" }
                "*coreldrw*" { "CorelDRAW" }
                "*illustrator*" { "Adobe Illustrator" }
                "*code*" { "VS Code" }
                "*devenv*" { "Visual Studio" }
                "*chrome*" { "Google Chrome" }
                "*msedge*" { "Microsoft Edge" }
                "*firefox*" { "Firefox" }
                "*notepad*" { "Notepad" }
                "*terminal*" { "Windows Terminal" }
                "*cmd*" { "Command Prompt" }
                "*powershell*" { "PowerShell" }
                "*project_angel*" { "Angel AI" }
                default { if ($proc) { $proc.ProcessName } else { "Active Application" } }
            }

            # Optional quick non-destructive clipboard selection probe
            $selected = ""
            Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
            if ([System.Windows.Forms.Clipboard]::ContainsText()) {
                $rawClip = [System.Windows.Forms.Clipboard]::GetText()
                if ($rawClip.Length -gt 0 -and $rawClip.Length -lt 2000) {
                    $selected = $rawClip
                }
            }

            [PSCustomObject]@{
                app_name = $friendlyApp
                process_name = "$procName.exe"
                window_title = $title
                is_supported_copilot = ($friendlyApp -in @("MS Word", "Adobe Photoshop", "CorelDRAW", "VS Code", "Notepad", "Visual Studio", "Google Chrome", "Firefox", "Microsoft Edge"))
                selected_text = $selected
            } | ConvertTo-Json -Compress
        "#;

        let output = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", ps_script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to get active window context: {e}"))?;

        let res = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if let Ok(ctx) = serde_json::from_str::<ActiveAppContextWithSelection>(&res) {
            Ok(ctx)
        } else {
            Ok(ActiveAppContextWithSelection {
                app_name: "Active Application".into(),
                process_name: "desktop.exe".into(),
                window_title: "Windows Desktop".into(),
                is_supported_copilot: true,
                selected_text: "".into(),
            })
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(ActiveAppContextWithSelection {
            app_name: "Active Application".into(),
            process_name: "desktop".into(),
            window_title: "Active Workspace".into(),
            is_supported_copilot: true,
            selected_text: "".into(),
        })
    }
}

#[tauri::command]
fn insert_text_at_active_cursor(text: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        // If we captured an external foreground window, restore focus to it first
        let fg_hwnd = LAST_EXTERNAL_HWND.load(std::sync::atomic::Ordering::SeqCst);
        if fg_hwnd != 0 {
            unsafe {
                SetForegroundWindow(fg_hwnd as *mut std::ffi::c_void);
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }

        let temp_dir = std::env::temp_dir();
        let buf_path = temp_dir.join("angel_paste_buffer.txt");
        std::fs::write(&buf_path, text.as_bytes())
            .map_err(|e| format!("Failed to write paste buffer: {e}"))?;

        let escaped_path = buf_path.to_string_lossy().replace('\\', "\\\\");
        let ps_cmd = format!(
            r#"Add-Type -AssemblyName System.Windows.Forms; $txt = [System.IO.File]::ReadAllText('{}', [System.Text.Encoding]::UTF8); [System.Windows.Forms.Clipboard]::SetText($txt); Start-Sleep -Milliseconds 60; [System.Windows.Forms.SendKeys]::SendWait('^v')"#,
            escaped_path
        );

        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &ps_cmd])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to send paste event: {e}"))?;

        Ok("Text pasted into active application cursor successfully.".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = text;
        Ok("Text pasted.".to_string())
    }
}

#[tauri::command]
fn type_text_into_active_app(text: String) -> Result<String, String> {
    insert_text_at_active_cursor(text)
}

#[tauri::command]
fn hide_copilot_popup(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("copilot_popup") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn show_copilot_popup(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("copilot_popup") {
        #[cfg(target_os = "windows")]
        unsafe {
            let fg_hwnd = GetForegroundWindow() as usize;
            if fg_hwnd != 0 {
                LAST_EXTERNAL_HWND.store(fg_hwnd, std::sync::atomic::Ordering::SeqCst);
            }
            let mut pt = POINT { x: 0, y: 0 };
            if GetCursorPos(&mut pt) != 0 {
                let _ = win.set_position(tauri::PhysicalPosition::new((pt.x + 16).max(20), (pt.y + 16).max(20)));
            }
        }
        let _ = win.set_size(tauri::LogicalSize::new(450.0, 330.0));
        let _ = win.set_ignore_cursor_events(false);
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
    Ok(())
}

#[tauri::command]
fn toggle_cursor_orb(app: tauri::AppHandle, _enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("cursor_orb") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn set_cursor_orb_interactive(app: tauri::AppHandle, _interactive: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("cursor_orb") {
        let _ = win.hide();
    }
    Ok(())
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct LearnedRecipe {
    pub id: String,
    pub name: String,
    pub triggers: Vec<String>,
    pub action_type: String, // "HTTP_GET_RSS" | "HTTP_REST" | "SKILL_ID" | "LOCAL_COMMAND"
    pub endpoint: String,
    pub description: String,
}

fn get_learned_recipes_file() -> std::path::PathBuf {
    let base = std::env::var("APPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("AngelAI");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("learned_recipes.json")
}

fn load_learned_recipes() -> Vec<LearnedRecipe> {
    let file = get_learned_recipes_file();
    if file.exists() {
        if let Ok(content) = std::fs::read_to_string(&file) {
            if let Ok(recipes) = serde_json::from_str::<Vec<LearnedRecipe>>(&content) {
                return recipes;
            }
        }
    }

    // Default built-in 0-token recipes
    let defaults = vec![
        LearnedRecipe {
            id: "recipe_news_tamil".into(),
            name: "Live Tamil Headlines".into(),
            triggers: vec![
                "news in tamil".into(),
                "tamil news".into(),
                "today news in tamil".into(),
                "செய்தி".into(),
                "செய்திகள்".into(),
                "இன்றைய செய்திகள்".into(),
                "daily news tamil".into(),
            ],
            action_type: "HTTP_GET_RSS".into(),
            endpoint: "https://news.google.com/rss?hl=ta&gl=IN&ceid=IN:ta".into(),
            description: "Fetches live Google News Tamil RSS headlines in <400ms with 0 LLM tokens.".into(),
        },
        LearnedRecipe {
            id: "recipe_news_english".into(),
            name: "Live English Headlines".into(),
            triggers: vec![
                "today news".into(),
                "news".into(),
                "headlines".into(),
                "latest news".into(),
                "breaking news".into(),
                "current news".into(),
                "tell me today news".into(),
            ],
            action_type: "HTTP_GET_RSS".into(),
            endpoint: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en".into(),
            description: "Fetches live Google News English RSS headlines in <400ms with 0 LLM tokens.".into(),
        },
    ];

    let _ = std::fs::write(&file, serde_json::to_string_pretty(&defaults).unwrap_or_default());
    defaults
}

#[tauri::command]
fn list_learned_recipes() -> Result<Vec<LearnedRecipe>, String> {
    Ok(load_learned_recipes())
}

#[tauri::command]
fn save_learned_recipe(recipe: LearnedRecipe) -> Result<String, String> {
    let file = get_learned_recipes_file();
    let mut recipes = load_learned_recipes();
    recipes.retain(|r| r.id != recipe.id);
    recipes.push(recipe);
    let json = serde_json::to_string_pretty(&recipes).map_err(|e| e.to_string())?;
    std::fs::write(file, json).map_err(|e| e.to_string())?;
    Ok("Learned recipe saved successfully.".to_string())
}

#[tauri::command]
async fn fetch_live_news(is_tamil: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let endpoint = if is_tamil {
            "https://news.google.com/rss?hl=ta&gl=IN&ceid=IN:ta"
        } else {
            "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en"
        };

        let mut cmd = Command::new("curl.exe");
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        cmd.arg("-s")
            .arg("-m")
            .arg("6")
            .arg("--connect-timeout")
            .arg("4")
            .arg("-L")
            .arg("-A")
            .arg("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .arg(endpoint);

        let output = cmd.output().map_err(|e| format!("Failed to execute news fetcher: {e}"))?;
        if !output.status.success() {
            return Err("Google News service temporarily unreachable. Check network.".to_string());
        }

        let xml_str = String::from_utf8_lossy(&output.stdout);
        let mut headlines = Vec::new();

        // Extract <item><title>...</title></item>, skipping channel title
        for item in xml_str.split("<item>").skip(1).take(6) {
            if let Some(title_start) = item.find("<title>") {
                if let Some(title_end) = item.find("</title>") {
                    let raw_title = &item[title_start + 7..title_end];
                    let clean_title = raw_title
                        .replace("<![CDATA[", "")
                        .replace("]]>", "")
                        .replace("&amp;", "&")
                        .replace("&quot;", "\"")
                        .replace("&#39;", "'")
                        .replace("&lt;", "<")
                        .replace("&gt;", ">")
                        .replace("&nbsp;", " ")
                        .trim()
                        .to_string();

                    if !clean_title.is_empty() && clean_title.to_lowercase() != "google news" {
                        headlines.push(clean_title);
                    }
                }
            }
        }

        if headlines.is_empty() {
            return Err("No live news headlines found in current feed.".to_string());
        }

        let header = if is_tamil {
            "📰 இன்றைய முக்கிய நேரலை செய்திகள் (Google News Live Feed):"
        } else {
            "📰 Today's Live Top Headlines (Google News Live Feed):"
        };

        let mut formatted = format!("{}\n\n", header);
        for (i, h) in headlines.iter().enumerate() {
            formatted.push_str(&format!("{}. {}\n", i + 1, h));
        }

        Ok(formatted.trim().to_string())
    })
    .await
    .map_err(|e| format!("Live news task error: {e}"))?
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct RecipeExecutionResult {
    pub matched: bool,
    pub recipe_id: String,
    pub recipe_name: String,
    pub result_text: String,
    pub execution_time_ms: u64,
}

#[tauri::command]
async fn execute_learned_recipe(user_prompt: String) -> Result<RecipeExecutionResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let start = std::time::Instant::now();
        let prompt_lower = user_prompt.trim().to_lowercase();
        let recipes = load_learned_recipes();

        for recipe in recipes {
            let matches = recipe.triggers.iter().any(|t| {
                let t_lower = t.trim().to_lowercase();
                !t_lower.is_empty() && (prompt_lower == t_lower || prompt_lower.contains(&t_lower))
            });

            if matches {
                if recipe.action_type == "HTTP_GET_RSS" {
                    let mut cmd = Command::new("curl.exe");
                    #[cfg(target_os = "windows")]
                    cmd.creation_flags(CREATE_NO_WINDOW);

                    cmd.arg("-s")
                        .arg("-m")
                        .arg("5")
                        .arg("--connect-timeout")
                        .arg("3")
                        .arg("-L")
                        .arg("-A")
                        .arg("Mozilla/5.0")
                        .arg(&recipe.endpoint);

                    if let Ok(output) = cmd.output() {
                        if output.status.success() {
                            let xml_str = String::from_utf8_lossy(&output.stdout);
                            let mut headlines = Vec::new();
                            for item in xml_str.split("<item>").skip(1).take(5) {
                                if let Some(title_start) = item.find("<title>") {
                                    if let Some(title_end) = item.find("</title>") {
                                        let raw_title = &item[title_start + 7..title_end];
                                        let clean_title = raw_title
                                            .replace("<![CDATA[", "")
                                            .replace("]]>", "")
                                            .replace("&amp;", "&")
                                            .replace("&quot;", "\"")
                                            .replace("&#39;", "'")
                                            .replace("&lt;", "<")
                                            .replace("&gt;", ">")
                                            .trim()
                                            .to_string();
                                        if !clean_title.is_empty() {
                                            headlines.push(clean_title);
                                        }
                                    }
                                }
                            }

                            if !headlines.is_empty() {
                                let is_tamil = recipe.endpoint.contains("hl=ta");
                                let header = if is_tamil {
                                    "இன்றைய முக்கிய நேரலை செய்திகள் (0 டோக்கன்கள் நேரடி தகவல்கள்):"
                                } else {
                                    "Today's Live Top Headlines (0 LLM Tokens • Live Feed):"
                                };

                                let mut formatted = format!("{}\n\n", header);
                                for (i, h) in headlines.iter().enumerate() {
                                    formatted.push_str(&format!("{}. {}\n", i + 1, h));
                                }

                                return Ok(RecipeExecutionResult {
                                    matched: true,
                                    recipe_id: recipe.id,
                                    recipe_name: recipe.name,
                                    result_text: formatted.trim().to_string(),
                                    execution_time_ms: start.elapsed().as_millis() as u64,
                                });
                            }
                        }
                    }
                }
            }
        }

        Ok(RecipeExecutionResult {
            matched: false,
            recipe_id: String::new(),
            recipe_name: String::new(),
            result_text: String::new(),
            execution_time_ms: start.elapsed().as_millis() as u64,
        })
    })
    .await
    .map_err(|e| format!("Recipe execution error: {e}"))?
}

fn resolve_repo_root() -> std::path::PathBuf {
    let cwd = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
    if cwd.ends_with("src-tauri") {
        cwd.parent().map(|p| p.to_path_buf()).unwrap_or(cwd)
    } else {
        cwd
    }
}

fn run_git_cmd(repo_root: &std::path::Path, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(repo_root);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map_err(|e| format!("Failed to invoke git: {e}"))
}

fn redact_remote_url(raw: &str) -> String {
    if let Some(scheme_idx) = raw.find("://") {
        let rest = &raw[scheme_idx + 3..];
        if let Some(at_idx) = rest.find('@') {
            return format!("{}://***@{}", &raw[..scheme_idx], &rest[at_idx + 1..]);
        }
    }
    raw.to_string()
}

#[tauri::command]
fn get_git_backup_status() -> Result<serde_json::Value, String> {
    let repo_root = resolve_repo_root();

    let branch_out = run_git_cmd(&repo_root, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    if !branch_out.status.success() {
        return Err("Workspace is not a valid Git repository.".to_string());
    }
    let branch = String::from_utf8_lossy(&branch_out.stdout).trim().to_string();

    let remote_out = run_git_cmd(&repo_root, &["remote", "get-url", "origin"])?;
    let remote_url = if remote_out.status.success() {
        redact_remote_url(String::from_utf8_lossy(&remote_out.stdout).trim())
    } else {
        "Not configured".to_string()
    };

    let status_out = run_git_cmd(&repo_root, &["status", "--porcelain"])?;
    let changed_files: Vec<String> = String::from_utf8_lossy(&status_out.stdout)
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();

    let log_out = run_git_cmd(&repo_root, &["log", "-1", "--pretty=format:%h %s (%cr)"])?;
    let last_commit_summary = if log_out.status.success() {
        String::from_utf8_lossy(&log_out.stdout).trim().to_string()
    } else {
        "No commits yet".to_string()
    };

    Ok(serde_json::json!({
        "branch": branch,
        "remote_url": remote_url,
        "modified_files_count": changed_files.len(),
        "changed_files": changed_files,
        "last_commit_summary": last_commit_summary
    }))
}

#[tauri::command]
async fn run_github_backup(commit_message: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_root = resolve_repo_root();

        // 1. Verify valid git repository & origin remote
        let branch_out = run_git_cmd(&repo_root, &["rev-parse", "--abbrev-ref", "HEAD"])?;
        if !branch_out.status.success() {
            return Err("Workspace is not a valid Git repository.".to_string());
        }
        let branch = String::from_utf8_lossy(&branch_out.stdout).trim().to_string();

        let remote_out = run_git_cmd(&repo_root, &["remote", "get-url", "origin"])?;
        if !remote_out.status.success() {
            return Err("Remote 'origin' is not configured in this repository.".to_string());
        }

        // 2. Check pending changes
        let status_out = run_git_cmd(&repo_root, &["status", "--porcelain"])?;
        let changed_lines: Vec<String> = String::from_utf8_lossy(&status_out.stdout)
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect();

        if changed_lines.is_empty() {
            return Ok("No pending local changes to back up — repository is already up to date.".to_string());
        }

        // 3. Scan changed paths for obvious secret patterns
        let secret_markers = [".env", "api_key", "secret", "private_key", "id_rsa"];
        for line in &changed_lines {
            let lower = line.to_lowercase();
            for marker in secret_markers {
                if lower.contains(marker) && !lower.contains(".env.example") {
                    return Err(format!(
                        "Backup aborted by secret guard: suspicious file '{}' matches '{}'.",
                        line, marker
                    ));
                }
            }
        }

        // 4. Stage all safe changes
        let add_out = run_git_cmd(&repo_root, &["add", "-A"])?;
        if !add_out.status.success() {
            return Err(format!(
                "git add failed: {}",
                String::from_utf8_lossy(&add_out.stderr)
            ));
        }

        // Timestamped commit message
        let ts_out = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", "Get-Date -Format 'yyyy-MM-dd HH:mm'"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        let timestamp = ts_out
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "session".to_string());

        let final_msg = commit_message
            .map(|m| m.trim().to_string())
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| format!("Backup: Angel AI progress ({timestamp})"));

        let commit_out = run_git_cmd(&repo_root, &["commit", "-m", &final_msg])?;
        if !commit_out.status.success() {
            return Err(format!(
                "git commit failed: {}",
                String::from_utf8_lossy(&commit_out.stderr)
            ));
        }

        let hash_out = run_git_cmd(&repo_root, &["rev-parse", "--short", "HEAD"])?;
        let commit_hash = String::from_utf8_lossy(&hash_out.stdout).trim().to_string();

        // 5. Push to origin/<branch>
        let push_out = run_git_cmd(&repo_root, &["push", "-u", "origin", &branch])?;
        if !push_out.status.success() {
            return Err(format!(
                "Committed ({commit_hash}), but git push failed: {}",
                String::from_utf8_lossy(&push_out.stderr)
            ));
        }

        Ok(format!(
            "Backup complete! Pushed {} file(s) to origin/{} (commit {}) at {}.",
            changed_lines.len(),
            branch,
            commit_hash,
            timestamp
        ))
    })
    .await
    .map_err(|e| format!("Backup worker error: {e}"))?
}

#[tauri::command]
fn write_generated_component(file_name: String, content: String) -> Result<String, String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || !trimmed.ends_with(".tsx")
    {
        return Err("Invalid component filename; must be a clean <Name>.tsx".to_string());
    }
    let stem = trimmed.trim_end_matches(".tsx");
    if stem.is_empty() || !stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("Filename must contain only alphanumeric, '-' or '_' characters".to_string());
    }

    let repo_root = resolve_repo_root();
    let gen_dir = repo_root.join("src").join("components").join("generated");
    std::fs::create_dir_all(&gen_dir)
        .map_err(|e| format!("Failed to create generated directory: {e}"))?;

    let target_path = gen_dir.join(trimmed);
    std::fs::write(&target_path, content.as_bytes())
        .map_err(|e| format!("Failed to write component file: {e}"))?;

    Ok(format!("src/components/generated/{trimmed}"))
}

fn resolve_agent_path(path: &str) -> Result<std::path::PathBuf, String> {
    let mut trimmed = path.trim().to_string();
    if trimmed.is_empty() {
        return Err("File path cannot be empty".to_string());
    }
    if let Ok(home) = std::env::var("USERPROFILE") {
        if trimmed == "~" {
            trimmed = home.clone();
        } else if let Some(rest) = trimmed.strip_prefix("~/").or_else(|| trimmed.strip_prefix("~\\")) {
            trimmed = format!("{}\\{}", home, rest);
        }
        trimmed = trimmed
            .replace("%USERPROFILE%", &home)
            .replace("$env:USERPROFILE", &home)
            .replace("$ENV:USERPROFILE", &home);
    }
    let candidate = std::path::PathBuf::from(&trimmed);
    if candidate.is_absolute() {
        Ok(candidate)
    } else {
        Ok(resolve_repo_root().join(candidate))
    }
}

#[tauri::command]
async fn agent_exec_shell(
    command: String,
    allow_once: Option<bool>,
    idempotency_key: Option<String>,
) -> Result<serde_json::Value, String> {
    let trimmed = command.trim().to_string();
    if trimmed.is_empty() {
        return Err("Shell command cannot be empty".to_string());
    }
    let brain_root = angel_brain_guard::ensure_second_brain_layout()?;
    let safety = angel_brain_guard::load_safety_config(&brain_root);
    let allow_now = allow_once.unwrap_or(false);
    let audit_key = idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| k.to_string())
        .unwrap_or_else(|| format!("agent_shell_{}", trimmed.chars().take(48).collect::<String>()));

    if !safety.allow_actions && !safety.skip_allow && !allow_now {
        let _ = angel_brain_guard::record_audit_event(
            &brain_root,
            &audit_key,
            "agent_shell",
            &trimmed,
            "denied",
            "approval_required",
            "Autonomous shell command blocked pending Action Approval",
        );
        return Err(format!("APPROVAL_REQUIRED: Shell command '{trimmed}' requires approval."));
    }

    let lower = trimmed.to_lowercase();
    let blocked = [
        "format ",
        "format-volume",
        "clear-disk",
        "diskpart",
        "bcdedit",
        "cipher /w",
        "rd /s /q c:\\",
        "rmdir /s /q c:\\",
        "del /s /q c:\\windows",
        "del /f /s /q c:\\",
        "remove-item -recurse -force c:\\",
        "rm -rf /",
        "stop-computer",
        "restart-computer",
    ];
    if blocked.iter().any(|b| lower.contains(b)) {
        let _ = angel_brain_guard::record_audit_event(
            &brain_root,
            &audit_key,
            "agent_shell",
            &trimmed,
            "denied",
            "safety_blocked",
            "Blocked destructive disk/system command by Angel Safety Guard",
        );
        return Err("Blocked destructive disk/system command by Angel Safety Guard".to_string());
    }

    let gate = if allow_now { "allow_once" } else { "allow_actions" };
    let active_key = angel_brain_guard::begin_idempotent_action(
        &brain_root,
        idempotency_key.as_deref(),
        "agent_shell",
        &trimmed,
        gate,
    )?;

    let repo_root = resolve_repo_root();
    let cmd_for_worker = trimmed.clone();
    let exec_res = tauri::async_runtime::spawn_blocking(move || -> Result<serde_json::Value, String> {
        let mut cmd = Command::new("powershell");
        cmd.current_dir(&repo_root);
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", &cmd_for_worker]);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to execute PowerShell: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        Ok(serde_json::json!({
            "ok": output.status.success(),
            "stdout": stdout,
            "stderr": stderr,
        }))
    })
    .await
    .map_err(|e| format!("Shell worker error: {e}"))?;

    match exec_res {
        Ok(val) => {
            let ok = val.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
            angel_brain_guard::finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                "agent_shell",
                &trimmed,
                if ok { "completed" } else { "failed" },
                gate,
                if ok { "Autonomous shell command executed" } else { "Autonomous shell command returned non-zero status" },
            );
            Ok(val)
        }
        Err(e) => {
            angel_brain_guard::finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                "agent_shell",
                &trimmed,
                "failed",
                gate,
                &e,
            );
            Err(e)
        }
    }
}

#[tauri::command]
fn agent_read_file(path: String) -> Result<String, String> {
    let resolved = resolve_agent_path(&path)?;
    std::fs::read_to_string(&resolved)
        .map_err(|e| format!("Failed to read '{}': {e}", resolved.display()))
}

#[tauri::command]
fn agent_write_file(
    path: String,
    content: String,
    allow_once: Option<bool>,
    idempotency_key: Option<String>,
) -> Result<String, String> {
    let resolved = resolve_agent_path(&path)?;
    let brain_root = angel_brain_guard::ensure_second_brain_layout()?;
    let safety = angel_brain_guard::load_safety_config(&brain_root);
    let allow_now = allow_once.unwrap_or(false);
    let resolved_str = resolved.to_string_lossy().to_string();
    let audit_key = idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| k.to_string())
        .unwrap_or_else(|| format!("agent_write_{}", resolved_str));

    if angel_brain_guard::is_raw_path(&resolved) {
        let _ = angel_brain_guard::record_audit_event(
            &brain_root,
            &audit_key,
            "agent_write",
            &resolved_str,
            "denied",
            "raw_read_only_violation",
            "Blocked attempt to write into _raw/",
        );
        return Err("SAFETY_BLOCKED: _raw/ is strictly read-only.".to_string());
    }

    let lower = resolved_str.to_lowercase();
    if lower.starts_with("c:\\windows") || lower.starts_with("c:\\program files") {
        let _ = angel_brain_guard::record_audit_event(
            &brain_root,
            &audit_key,
            "agent_write",
            &resolved_str,
            "denied",
            "safety_blocked",
            "Blocked write to protected Windows system directory",
        );
        return Err("Blocked write to protected Windows system directory by Angel Safety Guard".to_string());
    }

    if !safety.allow_actions && !safety.skip_allow && !allow_now {
        let _ = angel_brain_guard::record_audit_event(
            &brain_root,
            &audit_key,
            "agent_write",
            &resolved_str,
            "denied",
            "approval_required",
            "Autonomous file write blocked pending Action Approval",
        );
        return Err(format!("APPROVAL_REQUIRED: Write to '{}' requires approval.", resolved_str));
    }

    let gate = if allow_now { "allow_once" } else { "allow_actions" };
    let active_key = angel_brain_guard::begin_idempotent_action(
        &brain_root,
        idempotency_key.as_deref(),
        "agent_write",
        &resolved_str,
        gate,
    )?;

    if let Some(parent) = resolved.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent dirs: {e}"))?;
    }
    match std::fs::write(&resolved, content.as_bytes()) {
        Ok(_) => {
            angel_brain_guard::finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                "agent_write",
                &resolved_str,
                "completed",
                gate,
                &format!("Wrote {} bytes to {}", content.len(), resolved_str),
            );
            Ok(resolved_str)
        }
        Err(e) => {
            let err_msg = format!("Failed to write '{}': {e}", resolved.display());
            angel_brain_guard::finish_idempotent_action(
                &brain_root,
                active_key.as_deref().or(Some(&audit_key)),
                "agent_write",
                &resolved_str,
                "failed",
                gate,
                &err_msg,
            );
            Err(err_msg)
        }
    }
}

fn decode_base64_bytes(input: &str) -> Result<Vec<u8>, String> {
    let clean = input.trim().rsplit(',').next().unwrap_or(input).trim();
    let mut table = [-1i8; 256];
    for (i, &b) in b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".iter().enumerate() {
        table[b as usize] = i as i8;
    }
    let mut out = Vec::with_capacity((clean.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for &b in clean.as_bytes() {
        if b == b'=' || b.is_ascii_whitespace() {
            continue;
        }
        let val = table[b as usize];
        if val < 0 {
            return Err("Invalid base64 character in image payload".to_string());
        }
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

#[tauri::command]
fn save_studio_image_png(base64_png: String, filename: Option<String>) -> Result<String, String> {
    let bytes = decode_base64_bytes(&base64_png)?;
    if bytes.is_empty() {
        return Err("Empty PNG image payload".to_string());
    }
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .map_err(|_| "Could not resolve user home directory".to_string())?;
    let studio_dir = std::path::PathBuf::from(home)
        .join("Pictures")
        .join("ProjectAngel_Studio");
    std::fs::create_dir_all(&studio_dir)
        .map_err(|e| format!("Failed to create ProjectAngel_Studio directory: {e}"))?;
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let safe_name = filename
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("angel_edit_{ts}.png"));
    let out_path = studio_dir.join(safe_name);
    std::fs::write(&out_path, &bytes)
        .map_err(|e| format!("Failed to write studio PNG: {e}"))?;
    Ok(out_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn pick_folder_dialog() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let out = tauri::async_runtime::spawn_blocking(|| -> Result<Option<String>, String> {
            let mut cmd = Command::new("powershell");
            cmd.args([
                "-NoProfile",
                "-STA",
                "-NonInteractive",
                "-Command",
                "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Select Folder or Drive for Angel OS Doctor'; if ($d.ShowDialog() -eq 'OK') { Write-Output $d.SelectedPath }",
            ]);
            cmd.creation_flags(CREATE_NO_WINDOW);
            let output = cmd.output().map_err(|e| format!("Folder dialog failed: {e}"))?;
            let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        })
        .await
        .map_err(|e| format!("Dialog worker error: {e}"))??;
        return Ok(out);
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(None)
    }
}

#[tauri::command]
fn open_youtube_routine_url(url: String) -> Result<String, String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Only http/https YouTube URLs are allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open YouTube URL: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = trimmed;
    }
    Ok(format!("Opened {trimmed}"))
}

#[tauri::command]
fn stop_youtube_routine_audio() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        // VK_MEDIA_STOP (0xB2 = 178) stops active browser/media audio cleanly without closing browser tabs
        Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "(New-Object -ComObject WScript.Shell).SendKeys([char]178)",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to send media stop key: {e}"))?;
    }
    Ok("Media stop signal sent".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_handle = app.handle().clone();

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.maximize();
            }

            // 1. Start 24/7 Aegis Folder Watcher & Initialize Second Brain Layout
            let _ = angel_brain_guard::ensure_second_brain_layout();
            aegis_av::start_realtime_watcher(app_handle.clone());

            // 2. Start Autonomous Background Scheduler & Watchdogs (60s ticker)
            scheduler::start_scheduler(app_handle.clone());

            // 3. Start Native Windows Alt + Space Global Hotkey Listener
            start_global_hotkey_listener(app_handle.clone());

            // 3.1 Setup System-Wide Transparent Alt+Space Co-Pilot Window (Kept hidden until Alt+Space)
            let copilot_window_opt = if let Some(win) = app.get_webview_window("copilot_popup") {
                Some(win)
            } else {
                let copilot_route = "/?mode=copilot_popup";
                let copilot_builder = WebviewWindowBuilder::new(
                    &app_handle,
                    "copilot_popup",
                    WebviewUrl::App(copilot_route.into()),
                )
                .title("Angel Co-Pilot")
                .inner_size(450.0, 330.0)
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .visible(false);
                copilot_builder.build().ok()
            };

            if let Some(copilot_win) = copilot_window_opt {
                let _ = copilot_win.set_shadow(false);
                let _ = copilot_win.hide();
            }

            // Ensure any legacy cursor_orb window is closed/hidden on startup
            if let Some(orb_win) = app.get_webview_window("cursor_orb") {
                let _ = orb_win.hide();
                let _ = orb_win.close();
            }

            // 3.2 Initialize Phase 1 Desktop Companion Avatar (angel-pet) & 3D Desktop Companion (companion_avatar)
            phase1_companion::init_phase1_companion(app_handle.clone());
            #[cfg(not(target_os = "android"))]
            companion_avatar::init_companion_avatar(app_handle.clone());

            // 4. Background Pre-warm Voice Cache for Sub-10ms Instant Audio
            std::thread::spawn(|| {
                let cache_dir = get_voice_cache_dir();
                let phrases = [
                    ("வணக்கம் ராஜா", "ta"),
                    ("நான் ஏஞ்சல் ஏஐ", "ta"),
                    ("உங்களுக்கு என்ன உதவி வேண்டும்?", "ta"),
                    ("கட்டளை ஏற்றுக்கொள்ளப்பட்டது", "ta"),
                    ("செயல்பாடு வெற்றிகரமாக முடிந்தது", "ta"),
                    ("தயாராக உள்ளேன் ராஜா", "ta"),
                    ("Hello Raja", "en-IN"),
                    ("I am Angel AI", "en-IN"),
                    ("Task completed successfully", "en-IN"),
                    ("Standing by, Raja", "en-IN"),
                ];
                for (phrase, lang) in phrases {
                    let key = hash_tts_key(phrase, lang, "female");
                    let file = cache_dir.join(format!("{}.mp3", key));
                    if !file.exists() || std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0) < 100 {
                        if let Ok(bytes) = fetch_tts_mp3_bytes(phrase, lang) {
                            let _ = std::fs::write(&file, &bytes);
                        }
                    }
                }
            });

            // 3. System Tray Menu & Persistence
            let show_item = MenuItem::with_id(app, "show", "Show Angel HUD", true, None::<&str>)?;
            let scan_item = MenuItem::with_id(app, "scan", "Run AI Antivirus Scan", true, None::<&str>)?;
            let lockdown_item = MenuItem::with_id(app, "lockdown", "Toggle Internet Lockdown", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Project Angel", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &scan_item, &lockdown_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| {
                    match event.id.as_ref() {
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                            }
                        }
                        "scan" => {
                            let handle = app.clone();
                            std::thread::spawn(move || {
                                let scan = aegis_av::scan_target_folders();
                                if !scan.threats_found.is_empty() {
                                    use tauri::Emitter;
                                    let _ = handle.emit("aegis_threat_detected", &scan.threats_found[0]);
                                    let _ = handle.emit("aegis_security_alert", &scan.threats_found[0]);
                                }
                            });
                        }
                        "lockdown" => {
                            let is_locked = smart_firewall::check_lockdown_active();
                            let _ = smart_firewall::firewall_toggle_lockdown(!is_locked);
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let is_vis = window.is_visible().unwrap_or(false);
                            if is_vis {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                            }
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _ = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                tauri::WindowEvent::CloseRequested { .. } => {
                    if window.label() == "main" {
                        // X button cleanly terminates and exits the entire Angel AI application
                        window.app_handle().exit(0);
                    }
                }
                tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) => {
                    let path_strings: Vec<String> = paths
                        .iter()
                        .map(|p| p.to_string_lossy().to_string())
                        .collect();
                    if window.label() == "angel-pet" {
                        let _ = window.emit(
                            "angel-pet-file-drop",
                            phase1_companion::PetFileDropPayload {
                                paths: path_strings,
                                prompt_ta: "இந்த ஃபைலோட பேக்ரவுண்ட் ரிமூவ் பண்ணட்டுமா, இல்ல Grace Church App-ல ஏத்தட்டுமா?".to_string(),
                            },
                        );
                    } else {
                        #[cfg(not(target_os = "android"))]
                        if window.label() == "companion_avatar" {
                            let _ = window.emit("angel-companion-file-drop", path_strings);
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_angel_ram_mb,
            minimize_to_tray,
            execute_os_reflex,
            open_system_target,
            launch_cybershield_suite,
            get_machine_id,
            open_menu_window,
            set_auto_start,
            proxy_local_llm_request,
            voice_bridge::offline_speech_to_text,
            voice_bridge::speak_offline_tts,
            os_automation::control_system_volume,
            os_automation::set_system_volume,
            os_automation::set_screen_brightness,
            os_automation::control_media_playback,
            os_automation::media_control,
            os_automation::take_desktop_screenshot,
            os_automation::capture_screen_base64,
            os_automation::search_user_files,
            os_automation::capture_screen_to_pictures,
            os_automation::get_system_telemetry,
            scheduler::list_scheduled_tasks,
            scheduler::add_scheduled_task,
            scheduler::delete_scheduled_task,
            aegis_av::aegis_scan_system,
            aegis_av::run_aegis_quick_scan,
            aegis_av::run_aegis_deep_scan,
            aegis_av::scan_removable_drives,
            aegis_av::quarantine_file,
            aegis_av::aegis_quarantine_file,
            aegis_av::aegis_restore_file,
            aegis_av::restore_quarantined_file,
            aegis_av::aegis_list_quarantine,
            aegis_av::list_quarantined_files,
            aegis_av::delete_quarantined_file,
            smart_firewall::firewall_get_status,
            smart_firewall::get_network_status,
            smart_firewall::firewall_toggle_lockdown,
            smart_firewall::set_firewall_lockdown,
            smart_firewall::firewall_block_ip,
            smart_firewall::firewall_get_connections,
            smart_firewall::get_active_network_apps,
            smart_firewall::block_network_app,
            smart_firewall::block_app_internet,
            os_doctor::os_doctor_diagnose,
            os_doctor::scan_windows_errors,
            os_doctor::os_doctor_heal_audio,
            os_doctor::os_doctor_heal_network,
            os_doctor::os_doctor_clean_temp,
            os_doctor::heal_windows_services,
            os_doctor::os_doctor_create_restore_point,
            os_doctor::os_doctor_repair_system,
            os_doctor::run_deep_os_repair,
            os_doctor::start_ransomware_canary_guard,
            os_doctor::check_canary_status,
            os_doctor::quarantine_suspicious_process,
            os_doctor::scan_usb_and_network_anomalies,
            os_doctor::approve_security_baseline,
            os_doctor::audit_windows_hardening,
            os_doctor::apply_defensive_hardening,
            os_doctor::scan_active_ports_and_processes,
            os_doctor::inspect_file_forensics,
            os_doctor::update_threat_definitions,
            os_doctor::unlock_and_repair_path,
            plugin_forge::plugin_forge_list,
            plugin_forge::plugin_forge_save,
            plugin_forge::forge_new_skill,
            plugin_forge::plugin_forge_execute,
            plugin_forge::plugin_forge_delete,
            plugin_forge::update_forged_skill,
            plugin_forge::delete_forged_skill,
            plugin_forge::plugin_forge_match_and_run,
            plugin_forge::run_forged_skill,
            plugin_forge::list_forged_skills,
            plugin_forge::inspect_local_project_folder,
            plugin_forge::inspect_github_repo,
            plugin_forge::dry_run_plugin_security,
            export_workshop_stl_files,
            send_discord_webhook,
            send_n8n_whatsapp_webhook,
            test_n8n_webhook,
            synthesize_neural_tts,
            speak_tamil_native,
            stop_native_tts,
            prewarm_voice_cache,
            os_doctor::get_system_health_report,
            get_active_window_context,
            insert_text_at_active_cursor,
            list_learned_recipes,
            save_learned_recipe,
            execute_learned_recipe,
            fetch_live_news,
            get_active_app_and_selection,
            type_text_into_active_app,
            toggle_cursor_orb,
            set_cursor_orb_interactive,
            hide_copilot_popup,
            show_copilot_popup,
            phase1_companion::get_work_timer_status,
            phase1_companion::reset_work_timer,
            phase1_companion::trigger_hydration_test,
            phase1_companion::show_main_dashboard,
            phase1_companion::toggle_angel_pet,
            phase1_companion::run_autonomous_dev_task,
            os_control::os_read_safe_file,
            os_control::os_write_safe_file,
            os_control::os_launch_application,
            os_control::os_get_clipboard_text,
            os_control::os_set_clipboard_text,
            os_control::os_inspect_active_window,
            os_control::os_capture_active_screen_base64,
            window_manager::spawn_studio_window,
            window_manager::broadcast_studio_state,
            window_manager::close_studio_window,
            companion_avatar::set_companion_visible,
            companion_avatar::move_companion_window,
            companion_avatar::get_global_cursor_and_window_rect,
            companion_avatar::toggle_main_dashboard_window,
            get_git_backup_status,
            write_generated_component,
            agent_exec_shell,
            agent_read_file,
            agent_write_file,
            angel_brain_guard::init_second_brain,
            angel_brain_guard::get_second_brain_overview,
            angel_brain_guard::read_second_brain_file,
            angel_brain_guard::write_second_brain_research,
            angel_brain_guard::update_second_brain_safety,
            angel_brain_guard::get_action_audit_log,
            angel_brain_guard::check_action_idempotency,
            angel_brain_guard::record_action_audit,
            angel_coding_tools::read_workspace_file,
            angel_coding_tools::list_workspace_files,
            angel_coding_tools::search_workspace_text,
            angel_coding_tools::write_workspace_file,
            angel_coding_tools::run_shell_command,
            open_youtube_routine_url,
            stop_youtube_routine_audio,
            save_studio_image_png,
            pick_folder_dialog,
            run_github_backup
        ])
        .run(tauri::generate_context!())
        .expect("error while running Project Angel");
}

#[cfg(test)]
mod tests {
    use super::is_http_url;

    #[test]
    fn accepts_http_urls_with_query_parameters() {
        assert!(is_http_url(
            "https://www.youtube.com/results?search_query=tamil+melody&feature=share"
        ));
        assert!(is_http_url("http://localhost:3000"));
    }

    #[test]
    fn rejects_non_http_urls_and_whitespace() {
        assert!(!is_http_url("file:///C:/Windows/notepad.exe"));
        assert!(!is_http_url("https://example.com & calc"));
        assert!(!is_http_url("https://example.com/\"notepad"));
        assert!(!is_http_url("https://"));
    }
}
