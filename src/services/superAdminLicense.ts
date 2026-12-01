import { invoke } from "@tauri-apps/api/core";

export type LicensingMode = "TRIAL_OPEN" | "KEY_ENFORCED";
export type LicenseStatus = "TRIAL_ACTIVE" | "TRIAL_EXPIRED" | "LICENSED" | "REVOKED";

export interface SuperAdminLicenseState {
  appCode: string;
  machineId: string;
  licensingMode: LicensingMode;
  licenseStatus: LicenseStatus;
  allowed: boolean;
  daysLeft: number;
  latestVersion: string;
  manifestUrl: string;
  error: string | null;
  offlineFallback: boolean;
  checkedAt: string;
}

const LOCAL_TRIAL_KEY = "angel_super_admin_trial_start_";
const LOCAL_BOUND_KEY = "angel_super_admin_bound_key_";

export function isValid24CharKey(raw: string): boolean {
  return /^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(raw.trim().toUpperCase());
}

export async function resolveMachineId(): Promise<string> {
  try {
    const id = await invoke<string>("get_machine_id");
    if (id && id.trim()) return id.trim();
  } catch {
    // Fallback for web preview
  }
  const existing = localStorage.getItem("angel_web_machine_id");
  if (existing) return existing;
  const generated = `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem("angel_web_machine_id", generated);
  return generated;
}

function getSupabaseEnv(): { url: string; anonKey: string } {
  const env = (import.meta as any).env || {};
  const url = String(env.VITE_SUPABASE_URL || env.VITE_SUPER_ADMIN_URL || "").trim().replace(/\/+$/, "");
  const anonKey = String(
    env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || ""
  ).trim();
  return { url, anonKey };
}

function computeLocalTrialDaysLeft(appCode: string): number {
  const k = `${LOCAL_TRIAL_KEY}${appCode}`;
  let start = Number(localStorage.getItem(k) || "0");
  if (!start || Number.isNaN(start)) {
    start = Date.now();
    localStorage.setItem(k, String(start));
  }
  const elapsedDays = (Date.now() - start) / 86_400_000;
  return Math.max(0, Math.ceil(90 - elapsedDays));
}

export async function heartbeatSuperAdminLicense(
  appCode: string,
  appVersion: string,
  deviceName = "Windows Workstation"
): Promise<SuperAdminLicenseState> {
  const machineId = await resolveMachineId();
  const { url, anonKey } = getSupabaseEnv();

  if (!url || !anonKey || !url.startsWith("http")) {
    const bound = localStorage.getItem(`${LOCAL_BOUND_KEY}${appCode}`);
    const daysLeft = computeLocalTrialDaysLeft(appCode);
    const envMode = ((import.meta as any).env?.VITE_LICENSE_MODE || "TRIAL_OPEN") as LicensingMode;
    const licensed = Boolean(bound && isValid24CharKey(bound));
    const allowed = licensed || (envMode === "TRIAL_OPEN" && daysLeft > 0);
    return {
      appCode,
      machineId,
      licensingMode: envMode,
      licenseStatus: licensed ? "LICENSED" : daysLeft > 0 ? "TRIAL_ACTIVE" : "TRIAL_EXPIRED",
      allowed,
      daysLeft,
      latestVersion: appVersion,
      manifestUrl: "",
      error: allowed ? null : "24-character Activation Key required",
      offlineFallback: true,
      checkedAt: new Date().toISOString(),
    };
  }

  try {
    const res = await fetch(`${url}/rest/v1/rpc/register_or_heartbeat_trial_device`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify({
        p_app_code: appCode,
        p_machine_id: machineId,
        p_device_name: deviceName,
        p_os_info: "Windows 11",
        p_app_version: appVersion,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const payload = (await res.json()) as any;
    return {
      appCode,
      machineId,
      licensingMode: (payload.licensing_mode as LicensingMode) || "TRIAL_OPEN",
      licenseStatus: (payload.license_status as LicenseStatus) || "TRIAL_ACTIVE",
      allowed: Boolean(payload.allowed),
      daysLeft: typeof payload.days_left === "number" ? payload.days_left : 90,
      latestVersion: String(payload.latest_version || appVersion),
      manifestUrl: String(payload.manifest_url || ""),
      error: payload.error ? String(payload.error) : null,
      offlineFallback: false,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    const bound = localStorage.getItem(`${LOCAL_BOUND_KEY}${appCode}`);
    const daysLeft = computeLocalTrialDaysLeft(appCode);
    const licensed = Boolean(bound && isValid24CharKey(bound));
    return {
      appCode,
      machineId,
      licensingMode: "TRIAL_OPEN",
      licenseStatus: licensed ? "LICENSED" : daysLeft > 0 ? "TRIAL_ACTIVE" : "TRIAL_EXPIRED",
      allowed: licensed || daysLeft > 0,
      daysLeft,
      latestVersion: appVersion,
      manifestUrl: "",
      error: err instanceof Error ? `Offline fallback (${err.message})` : "Offline fallback",
      offlineFallback: true,
      checkedAt: new Date().toISOString(),
    };
  }
}

export async function activate24CharKeyWithSuperAdmin(
  appCode: string,
  activationKey: string,
  deviceName = "Windows Workstation"
): Promise<{ activated: boolean; message: string }> {
  const normalized = activationKey.trim().toUpperCase();
  if (!isValid24CharKey(normalized)) {
    return {
      activated: false,
      message: "Invalid format. Expected XXXX-XXXX-XXXX-XXXX-XXXX-XXXX (24 characters).",
    };
  }

  const machineId = await resolveMachineId();
  const { url, anonKey } = getSupabaseEnv();

  if (!url || !anonKey || !url.startsWith("http")) {
    localStorage.setItem(`${LOCAL_BOUND_KEY}${appCode}`, normalized);
    return {
      activated: true,
      message: `Offline hardware-bound activation saved for machine ${machineId.slice(0, 12)}...`,
    };
  }

  try {
    const res = await fetch(`${url}/rest/v1/rpc/activate_24char_license`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify({
        p_app_code: appCode,
        p_activation_key: normalized,
        p_machine_id: machineId,
        p_device_name: deviceName,
      }),
      signal: AbortSignal.timeout(5000),
    });

    const payload = (await res.json()) as any;
    if (!res.ok || !payload?.activated) {
      return {
        activated: false,
        message: String(payload?.error || "Invalid or Already Used Key"),
      };
    }

    localStorage.setItem(`${LOCAL_BOUND_KEY}${appCode}`, normalized);
    return {
      activated: true,
      message: `Activated for ${payload.client_name || "Licensed Device"} (Machine ${machineId.slice(0, 12)}...)`,
    };
  } catch (err) {
    return {
      activated: false,
      message: err instanceof Error ? err.message : "Activation request failed",
    };
  }
}
