const TA_DAYS = [
  "ஞாயிற்றுக்கிழமை",
  "திங்கட்கிழமை",
  "செவ்வாய்க்கிழமை",
  "புதன்கிழமை",
  "வியாழக்கிழமை",
  "வெள்ளிக்கிழமை",
  "சனிக்கிழமை",
];

const TA_MONTHS = [
  "ஜனவரி",
  "பிப்ரவரி",
  "மார்ச்",
  "ஏப்ரல்",
  "மே",
  "ஜூன்",
  "ஜூலை",
  "ஆகஸ்ட்",
  "செப்டம்பர்",
  "அக்டோபர்",
  "நவம்பர்",
  "டிசம்பர்",
];

function formatNaturalTamilTime(now: Date): string {
  const hours24 = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, "0");
  const h12 = hours24 % 12 || 12;
  const period =
    hours24 >= 4 && hours24 < 12
      ? "காலை"
      : hours24 >= 12 && hours24 < 16
      ? "மதியம்"
      : hours24 >= 16 && hours24 < 19
      ? "மாலை"
      : "இரவு";
  return `${period} ${h12}:${mins}`
    .replace(/பிற்பகல்/g, "மதியம்")
    .replace(/நள்ளிரவு/g, "இரவு")
    .replace(/(இரவு|மாலை|மதியம்|காலை)\s+(காலை|மதியம்|மாலை|இரவு|நள்ளிரவு|அதிகாலை|பிற்பகல்)/g, "$1");
}

export function tryHandleLocalTimeOrDate(prompt: string): { handled: boolean; reply: string } {
  const trimmed = prompt.trim();
  if (!trimmed) return { handled: false, reply: "" };

  const lower = trimmed.toLowerCase();
  const isTimeQuery =
    /\b(what(?:'s| is)?(?: the)?(?: current| local)? time|current time|time now|time in (?:your|my) location|tell(?: me)?(?: the)? time|what time is it|time.*in\s+tamil)\b/i.test(
      lower
    ) || /இப்ப\s*டைம்|இப்போ\s*டைம்|டைம்\s*என்ன|நேரம்\s*என்ன|மணி\s*என்ன/.test(trimmed);

  const isDateQuery =
    /\b(what(?:'s| is)?(?: today'?s| the)? date|current date|today'?s date|what day is (?:it|today))\b/i.test(
      lower
    ) || /இன்னைக்கு\s*தேதி|இன்றைய\s*தேதி|தேதி\s*என்ன|என்ன\s*கிழமை/.test(trimmed);

  if (!isTimeQuery && !isDateQuery) {
    return { handled: false, reply: "" };
  }

  const now = new Date();
  const isTamil = /[\u0B80-\u0BFF]/.test(trimmed) || /\b(?:in\s+)?tamil\b|தமிழ்/i.test(trimmed);

  if (isTamil) {
    const taTime = formatNaturalTamilTime(now);
    const taDate = `${TA_DAYS[now.getDay()]}, ${now.getDate()} ${TA_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    if (isTimeQuery && isDateQuery) {
      return {
        handled: true,
        reply: `இப்போது நேரம் ${taTime}, ${taDate}.`,
      };
    }
    if (isDateQuery) {
      return {
        handled: true,
        reply: `இன்றைய தேதி ${taDate}, நேரம் ${taTime}.`,
      };
    }
    return {
      handled: true,
      reply: `இப்போது நேரம் ${taTime}, ${taDate}.`,
    };
  }

  const timeEn = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
  const dateEn = now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local Time";

  if (isDateQuery && !isTimeQuery) {
    return {
      handled: true,
      reply: `Today's date is ${dateEn} (Local time: ${timeEn}, ${tz}).`,
    };
  }
  return {
    handled: true,
    reply: `The current local time is ${timeEn} (${dateEn}, ${tz}).`,
  };
}
