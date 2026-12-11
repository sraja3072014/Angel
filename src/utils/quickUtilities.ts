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

export function tryHandleLocalTimeOrDate(prompt: string, uiLang?: "ta" | "en"): { handled: boolean; reply: string } {
  const raw = prompt.trim();
  if (!raw) return { handled: false, reply: "" };

  // Strip wake words ("hey angel", "hi angel", "angel", "ஏஞ்சல்") and trailing punctuation
  const trimmed = raw
    .replace(/^(?:hey|hi|ok|okay)?\s*(?:angel|ஏஞ்சல்)[\s,.:;!?-]*/i, "")
    .replace(/[?!.,]+$/g, "")
    .trim();
  if (!trimmed) return { handled: false, reply: "" };

  const lower = trimmed.toLowerCase();
  const isNonClockTimePhrase =
    /\b(screen\s*time|part\s*time|full\s*time|build\s*time|first\s*time|next\s*time|last\s*time|one\s*time|any\s*time|all\s+the\s+time|long\s*time|save\s*time|waste\s*time|timer|timeline|timeout|time\s*out|time\s*table)\b/i.test(
      lower
    );

  const hasTimeWord = /\b(time|clock|mani|neram)\b|நேரம்|மணி|டைம்/i.test(trimmed);
  const hasTimeQueryContext =
    /\b(what|now|current|local|tell|show|say|is|ippo|ippozhudhu|enna|ennachu|aachu|aagudhu|sollu|in\s+tamil)\b|என்ன|ஆச்சு|சொல்லு|இப்ப|இப்போ|தற்போதைய/i.test(
      trimmed
    ) || /^(?:time|clock|mani|neram|நேரம்|மணி|டைம்)(?:\s+please)?$/i.test(trimmed);

  const isTimeQuery = !isNonClockTimePhrase && hasTimeWord && hasTimeQueryContext;

  const isDateQuery =
    /\b(what(?:'s| is)?(?: today'?s| the)? date|current date|today'?s date|what day is (?:it|today)|innaiku\s+date|date\s+enna)\b/i.test(
      lower
    ) || /இன்னைக்கு\s*தேதி|இன்றைய\s*தேதி|தேதி\s*என்ன|என்ன\s*கிழமை/.test(trimmed);

  if (!isTimeQuery && !isDateQuery) {
    return { handled: false, reply: "" };
  }

  const now = new Date();
  const hours24 = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, "0");
  const h12 = hours24 % 12 || 12;
  const ampm = hours24 >= 12 ? "PM" : "AM";
  const periodTa =
    hours24 >= 4 && hours24 < 12
      ? "காலை"
      : hours24 >= 12 && hours24 < 16
      ? "மதியம்"
      : hours24 >= 16 && hours24 < 19
      ? "மாலை"
      : "இரவு";
  const periodRoman =
    hours24 >= 4 && hours24 < 12
      ? "kaalai"
      : hours24 >= 12 && hours24 < 16
      ? "madhiyam"
      : hours24 >= 16 && hours24 < 19
      ? "maalai"
      : "iravu";

  const isExplicitTamil = /[\u0B80-\u0BFF]/.test(trimmed) || /\b(?:in\s+)?tamil\b|தமிழ்/i.test(trimmed);
  const isTanglish =
    !isExplicitTamil && /\b(ennachu|enna|ippo|mani|neram|aachu|aagudhu|innaiku|sollu)\b/i.test(lower);

  if (isExplicitTamil || (uiLang === "ta" && !isTanglish && !/\benglish\b/i.test(lower))) {
    const taDate = `${TA_DAYS[now.getDay()]}, ${now.getDate()} ${TA_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    if (isDateQuery && !isTimeQuery) {
      return {
        handled: true,
        reply: `இன்றைய தேதி ${taDate}, நேரம் ${periodTa} ${h12}:${mins} ${ampm}.`,
      };
    }
    if (isDateQuery && isTimeQuery) {
      return {
        handled: true,
        reply: `இப்போ மணி ${periodTa} ${h12}:${mins} ${ampm}, ${taDate}. வேற ஏதாவது உதவி வேணுமா?`,
      };
    }
    return {
      handled: true,
      reply: `இப்போ மணி ${periodTa} ${h12}:${mins} ${ampm}. வேற ஏதாவது உதவி வேணுமா?`,
    };
  }

  if (isTanglish) {
    return {
      handled: true,
      reply: `Ippo mani ${periodRoman} ${h12}:${mins} ${ampm}.`,
    };
  }

  const timeEn = `${h12}:${mins} ${ampm}`;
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
