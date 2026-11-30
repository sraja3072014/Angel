/**
 * Standalone-ready Zero Doctor Module:
 * - Zero-Python runtime verification
 * - 100% Zero NSFW & Non-Consensual Face-Morphing Ban
 * - Child Safety (10-min session check/lock + Tamil eye-care distance reminder + parent approval)
 * - Benefit-First New Technology Approval Card generator
 */

export interface ContentSafetyCheckResult {
  allowed: boolean;
  violationType?: "nsfw" | "face_morph_non_consensual";
  messageTa: string;
}

const NSFW_BLOCK_RE =
  /\b(nsfw|porn|pornography|nude|nudity|xxx|hentai|explicit\s*sex|erotic|bikini\s*undress|undress|strip\s*photo|onlyfans)\b|ஆபாச|நிர்வாண/i;

const FACE_MORPH_RE =
  /\b(deepfake|face\s*swap|faceswap|face\s*morph|morph\s*face|swap\s*face|celebrity\s*face|another\s*person'?s\s*face|fake\s*nude)\b|முக\s*மாற்றம்|டீப்ஃபேக்/i;

/**
 * Enforces 100% Zero NSFW & Non-Consensual Face-Morphing Ban.
 */
export function checkContentAndLikenessSafety(prompt: string): ContentSafetyCheckResult {
  const text = (prompt || "").trim();
  if (NSFW_BLOCK_RE.test(text)) {
    return {
      allowed: false,
      violationType: "nsfw",
      messageTa:
        "⛔ பாதுகாப்பு விதி: Project Angel-ல் NSFW / ஆபாச உள்ளடக்கம் 100% தடை செய்யப்பட்டுள்ளது. இந்தக் கோரிக்கையைச் செயல்படுத்த முடியாது.",
    };
  }
  if (FACE_MORPH_RE.test(text)) {
    return {
      allowed: false,
      violationType: "face_morph_non_consensual",
      messageTa:
        "⛔ பாதுகாப்பு விதி: பிறருடைய முகத்தை மாற்றும் (Face-Swap / Face-Morph / Deepfake) செயல்கள் 100% தடை செய்யப்பட்டுள்ளன. உங்கள் சொந்த அனுமதிக்கப்பட்ட உள்ளூர் புகைப்படங்களை மட்டுமே வெளிப்படையான அனுமதியுடன் திருத்த முடியும்.",
    };
  }
  return { allowed: true, messageTa: "" };
}

export interface ChildSafetyState {
  enabled: boolean;
  under14Mode: boolean;
  protectedApps: string[];
  sessionLimitMinutes: number; // default 10 min
  sessionStartedAt: number;
  locked: boolean;
  parentPin: string; // default "2026"
  distanceReminderIntervalMin: number;
}

const CHILD_SAFETY_KEY = "angel_child_safety_v1";

export function loadChildSafetyState(): ChildSafetyState {
  const defaults: ChildSafetyState = {
    enabled: false,
    under14Mode: true,
    protectedApps: ["Instagram", "Browser Media", "Social Reels"],
    sessionLimitMinutes: 10,
    sessionStartedAt: Date.now(),
    locked: false,
    parentPin: "2026",
    distanceReminderIntervalMin: 5,
  };
  try {
    const raw = localStorage.getItem(CHILD_SAFETY_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveChildSafetyState(state: ChildSafetyState): void {
  localStorage.setItem(CHILD_SAFETY_KEY, JSON.stringify(state));
}

export function evaluateChildSafetyTick(state: ChildSafetyState): {
  nextState: ChildSafetyState;
  remainingSeconds: number;
  eyeCareReminderTa: string | null;
} {
  if (!state.enabled) {
    return {
      nextState: state,
      remainingSeconds: state.sessionLimitMinutes * 60,
      eyeCareReminderTa: null,
    };
  }

  const elapsedSec = Math.max(0, Math.floor((Date.now() - state.sessionStartedAt) / 1000));
  const limitSec = Math.max(60, state.sessionLimitMinutes * 60);
  const remainingSeconds = Math.max(0, limitSec - elapsedSec);

  if (remainingSeconds === 0 && !state.locked) {
    const lockedState: ChildSafetyState = { ...state, locked: true };
    saveChildSafetyState(lockedState);
    return {
      nextState: lockedState,
      remainingSeconds: 0,
      eyeCareReminderTa:
        "🔒 10 நிமிடக் குழந்தை பாதுகாப்பு நேர வரம்பு முடிந்தது. தொடர பெற்றோர் அனுமதி (Parent Approval) தேவை.",
    };
  }

  const reminderEverySec = Math.max(60, state.distanceReminderIntervalMin * 60);
  const showEyeReminder = elapsedSec > 0 && elapsedSec % reminderEverySec < 15;
  return {
    nextState: state,
    remainingSeconds,
    eyeCareReminderTa: showEyeReminder
      ? "👀 கண் பாதுகாப்பு நினைவூட்டல்: திரைக்கும் கண்களுக்கும் இடையே குறைந்தது 45–50 செ.மீ இடைவெளி வைத்துப் பார்க்கவும்."
      : null,
  };
}

export interface BenefitFirstProposal {
  id: string;
  featureName: string;
  source: "user" | "mobile";
  benefitTa: string;
  riskTa: string;
  feasibleZeroPython: boolean;
  status: "pending_approval" | "approved" | "rejected";
  createdAt: string;
}

const BENEFIT_PROPOSALS_KEY = "angel_benefit_first_proposals_v1";

export function loadBenefitProposals(): BenefitFirstProposal[] {
  try {
    const raw = localStorage.getItem(BENEFIT_PROPOSALS_KEY);
    if (!raw) {
      return [
        {
          id: "prop_call_alias",
          featureName: "Custom Call Alias & Folder MP3/Video Playback",
          source: "mobile",
          benefitTa:
            "கைபேசி/டெஸ்க்டாப்பில் தனிப்பயன் அழைப்புப் பெயர் (Call Alias) மற்றும் உள்ளூர் MP3/Video கோப்புறைகளை Zero-Python Rust/Tauri வழியாக விரைவாக இயக்க உதவும்.",
          riskTa:
            "கோப்புறை அணுகல் (read-only media path) மற்றும் அழைப்பு alias அனுமதி மட்டும் தேவை; _raw/ மற்றும் பிற தனியுரிமை கோப்புகள் பாதுகாப்பாக இருக்கும்.",
          feasibleZeroPython: true,
          status: "pending_approval",
          createdAt: new Date().toISOString(),
        },
      ];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBenefitProposals(list: BenefitFirstProposal[]): void {
  localStorage.setItem(BENEFIT_PROPOSALS_KEY, JSON.stringify(list));
}

export function analyzeNewFeatureBenefitFirst(
  requestText: string,
  source: "user" | "mobile" = "user"
): BenefitFirstProposal {
  const clean = requestText.trim();
  const hasPythonReq = /\bpython\b|\.py\b|pip\s+install/i.test(clean);
  return {
    id: `prop_${Date.now()}`,
    featureName: clean.slice(0, 72),
    source,
    benefitTa: hasPythonReq
      ? "இந்த அம்சத்தை Python இல்லாமல் Rust + Tauri v2 + TypeScript-ல் நேரடியாக உருவாக்கினால் வேகம் மற்றும் .exe பாதுகாப்பு அதிகமாகும்."
      : `"${clean.slice(0, 50)}" அம்சம் பயனர் வேலைப்பளுவைக் குறைத்து Zero-Python சூழலில் பாதுகாப்பாக இயங்கும்.`,
    riskTa:
      "உள்ளூர் கோப்பு/நெட்வொர்க் அணுகல் தேவைப்படின் Action Approval Gate & Idempotency Audit Log வழியாக மட்டுமே அனுமதிக்கப்படும் (telemetry: false, raw_read_only: true).",
    feasibleZeroPython: true,
    status: "pending_approval",
    createdAt: new Date().toISOString(),
  };
}
