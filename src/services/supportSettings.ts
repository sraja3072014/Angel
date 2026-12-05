export interface SupportContactOverride {
  companyName?: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  address?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function getSupportSettingsCredentials(): { url: string; anonKey: string } {
  const env = import.meta.env;
  const url = String(env.VITE_SUPER_ADMIN_URL || env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const anonKey = String(
    env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || ""
  ).trim();
  return { url, anonKey };
}

export async function fetchSupportContactOverride(): Promise<SupportContactOverride | null> {
  const { url, anonKey } = getSupportSettingsCredentials();
  if (!url || !anonKey || !url.startsWith("http")) return null;

  const response = await fetch(`${url}/rest/v1/support_settings?select=*&limit=1`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`Support settings request failed (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  const rows = Array.isArray(payload) ? payload : [payload];
  const row = asRecord(rows[0]);
  if (!row) return null;

  let nested: Record<string, unknown> | null = asRecord(
    row.override_config ?? row.overrideConfig
  );
  const rawNested = row.override_config ?? row.overrideConfig;
  if (typeof rawNested === "string" && rawNested.trim()) {
    try {
      nested = asRecord(JSON.parse(rawNested));
    } catch {
      throw new Error("Support settings contain invalid override_config JSON");
    }
  }

  const read = (...keys: string[]): string | undefined => {
    for (const source of [nested, row]) {
      if (!source) continue;
      for (const key of keys) {
        const value = source[key];
        if (typeof value === "string" && value.trim()) return value.trim();
      }
    }
    return undefined;
  };

  const config: SupportContactOverride = {
    companyName: read("company_name", "companyName"),
    phone: read("phone", "phone_number", "phoneNumber"),
    whatsappNumber: read("whatsapp_number", "whatsappNumber", "whatsapp"),
    email: read("email", "support_email", "supportEmail"),
    address: read("address", "company_address", "companyAddress"),
  };

  return Object.values(config).some(Boolean) ? config : null;
}
