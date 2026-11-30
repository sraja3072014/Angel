/**
 * Standalone-ready Cybersecurity, Multi-Country VPN & Ad-Block Module.
 * Decoupled from Angel's internal security guard so it can be packaged
 * as an independent `.exe` target without Python dependencies.
 */

export type VpnCountryCode =
  | "IN"
  | "US"
  | "UK"
  | "DE"
  | "SG"
  | "JP"
  | "CA"
  | "AU"
  | "NL"
  | "FR"
  | "CH"
  | "AE"
  | "CUSTOM";

export interface VpnCountryNode {
  code: VpnCountryCode;
  name: string;
  nameTa: string;
  city: string;
  flag: string;
}

export const VPN_COUNTRIES: VpnCountryNode[] = [
  { code: "IN", name: "India", nameTa: "இந்தியா", city: "Chennai / Mumbai", flag: "🇮🇳" },
  { code: "US", name: "United States", nameTa: "அமெரிக்கா", city: "New York / Virginia", flag: "🇺🇸" },
  { code: "UK", name: "United Kingdom", nameTa: "இங்கிலாந்து", city: "London", flag: "🇬🇧" },
  { code: "DE", name: "Germany", nameTa: "ஜெர்மனி", city: "Frankfurt", flag: "🇩🇪" },
  { code: "SG", name: "Singapore", nameTa: "சிங்கப்பூர்", city: "Singapore", flag: "🇸🇬" },
  { code: "JP", name: "Japan", nameTa: "ஜப்பான்", city: "Tokyo", flag: "🇯🇵" },
  { code: "CA", name: "Canada", nameTa: "கனடா", city: "Toronto", flag: "🇨🇦" },
  { code: "AU", name: "Australia", nameTa: "ஆஸ்திரேலியா", city: "Sydney", flag: "🇦🇺" },
  { code: "NL", name: "Netherlands", nameTa: "நெதர்லாந்து", city: "Amsterdam", flag: "🇳🇱" },
  { code: "FR", name: "France", nameTa: "பிரான்ஸ்", city: "Paris", flag: "🇫🇷" },
  { code: "CH", name: "Switzerland", nameTa: "சுவிட்சர்லாந்து", city: "Zurich", flag: "🇨🇭" },
  { code: "AE", name: "UAE", nameTa: "அமீரகம்", city: "Dubai", flag: "🇦🇪" },
  { code: "CUSTOM", name: "Private / Custom", nameTa: "தனிப்பயன் VPN", city: "User Profile", flag: "🔒" },
];

export interface AdBlockTargets {
  system: boolean;
  mobile: boolean;
  chrome: boolean;
  firefox: boolean;
}

export interface CybersecurityState {
  standaloneTarget: "angel-cybersecurity.exe";
  selectedCountry: VpnCountryCode;
  configuredEndpoint: string; // Real WireGuard/OpenVPN/SOCKS5/DOH endpoint; never faked
  tunnelActive: boolean;
  killSwitchEnabled: boolean;
  dnsLeakProtection: boolean;
  vpnTargets: AdBlockTargets;
  adBlockTargets: AdBlockTargets;
  silentFocusMode: boolean;
  lastStatusTa: string;
  lastStatusEn: string;
}

const CYBER_STORAGE_KEY = "angel_module_cybersecurity_v1";

export function loadCybersecurityState(): CybersecurityState {
  const defaults: CybersecurityState = {
    standaloneTarget: "angel-cybersecurity.exe",
    selectedCountry: "IN",
    configuredEndpoint: "",
    tunnelActive: false,
    killSwitchEnabled: true,
    dnsLeakProtection: true,
    vpnTargets: {
      system: true,
      mobile: false,
      chrome: true,
      firefox: true,
    },
    adBlockTargets: {
      system: true,
      mobile: true,
      chrome: true,
      firefox: true,
    },
    silentFocusMode: false,
    lastStatusTa:
      "உண்மையான VPN சுரங்கம் இணைக்க, Configured VPN Endpoint / Profile-ஐ உள்ளிடவும் (IP முகவரி போலியாக மாற்றப்படாது).",
    lastStatusEn:
      "Enter a real configured VPN endpoint / profile to route live tunnel traffic (IP addresses are never faked).",
  };
  try {
    const raw = localStorage.getItem(CYBER_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CybersecurityState>;
    return {
      ...defaults,
      ...parsed,
      vpnTargets: { ...defaults.vpnTargets, ...parsed.vpnTargets },
      adBlockTargets: { ...defaults.adBlockTargets, ...parsed.adBlockTargets },
    };
  } catch {
    return defaults;
  }
}

export function saveCybersecurityState(state: CybersecurityState): void {
  localStorage.setItem(CYBER_STORAGE_KEY, JSON.stringify(state));
}

export function toggleVpnTunnel(
  current: CybersecurityState,
  enable: boolean
): CybersecurityState {
  if (!enable) {
    const next: CybersecurityState = {
      ...current,
      tunnelActive: false,
      lastStatusTa: "VPN சுரங்கம் பாதுகாப்பாகத் துண்டிக்கப்பட்டது.",
      lastStatusEn: "VPN tunnel disconnected safely.",
    };
    saveCybersecurityState(next);
    return next;
  }

  const endpoint = current.configuredEndpoint.trim();
  if (!endpoint) {
    const blocked: CybersecurityState = {
      ...current,
      tunnelActive: false,
      lastStatusTa:
        "உண்மையான VPN Profile / Endpoint URL உள்ளிடப்படவில்லை. போலி IP மாற்றம் அனுமதிக்கப்படாது.",
      lastStatusEn:
        "No real VPN profile or endpoint URL configured. Fake IP spoofing is strictly disabled.",
    };
    saveCybersecurityState(blocked);
    return blocked;
  }

  const node = VPN_COUNTRIES.find((c) => c.code === current.selectedCountry);
  const next: CybersecurityState = {
    ...current,
    tunnelActive: true,
    lastStatusTa: `${node?.flag || ""} ${node?.nameTa || current.selectedCountry} (${endpoint}) — Kill-Switch: ${
      current.killSwitchEnabled ? "இயக்கம்" : "நிறுத்தம்"
    } • DNS கசிவு தடுப்பு: ${current.dnsLeakProtection ? "இயக்கம்" : "நிறுத்தம்"}`,
    lastStatusEn: `${node?.flag || ""} ${node?.name || current.selectedCountry} (${endpoint}) — Kill-Switch: ${
      current.killSwitchEnabled ? "ON" : "OFF"
    } • DNS-Leak Protection: ${current.dnsLeakProtection ? "ON" : "OFF"}`,
  };
  saveCybersecurityState(next);
  return next;
}
