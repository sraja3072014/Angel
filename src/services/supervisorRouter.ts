export type SupervisorSpecialistId =
  | "general"
  | "frontend_architect"
  | "mobile_apk_builder"
  | "content_creator"
  | "seo_marketer"
  | "media_studio"
  | "qa_debugger";

export interface SupervisorRouteResult {
  specialist: SupervisorSpecialistId;
  label: string;
  systemPrompt: string;
  allowedTools: string[];
}

export function routeTask(
  userPrompt: string,
  hasAttachment: boolean
): SupervisorRouteResult {
  const p = userPrompt.trim().toLowerCase();

  // Strict schema guard: media_studio / AnyCraft is ONLY allowed when an attachment exists
  if (
    hasAttachment &&
    /\b(colorize|color\s*photo|upscale|4k|restore|enhance|remove\s*bg|background|poster|flex|edit\s*photo)\b|கலர்|போட்டோ|பிளக்ஸ்/i.test(
      p
    )
  ) {
    return {
      specialist: "media_studio",
      label: "Media Studio",
      allowedTools: ["anycraft_colorize", "anycraft_upscale", "anycraft_bg_remove"],
      systemPrompt: `# Media Studio Specialist
You are Angel's AnyCraft Media Studio Specialist.
- Guide photo colorization, 4K enhancement, and background removal cleanly using real Gemini Image tools.
- Never fabricate saves or fake output paths.`,
    };
  }

  if (
    /\b(create|build|make|generate)\b.*\b(android\s*app|mobile\s*app|apk|capacitor|billing\s*app)\b|ஆப்\s*உருவாக்கு|ஏபிகே/i.test(
      p
    )
  ) {
    return {
      specialist: "mobile_apk_builder",
      label: "Mobile APK Builder",
      allowedTools: ["app_builder_studio", "github_actions_apk"],
      systemPrompt: `# Mobile APK Builder
You are a Principal Capacitor Android & Mobile App Architect.
- Design clean, offline-friendly React + TypeScript + Capacitor Android apps with 100dvh mobile layouts and safe-area support.`,
    };
  }

  if (
    /\b(react|typescript|tailwind|css|html|frontend|component|ui|ux|layout|hud|drawer|button)\b/i.test(
      p
    )
  ) {
    return {
      specialist: "frontend_architect",
      label: "Frontend Architect",
      allowedTools: ["code_gen", "live_preview"],
      systemPrompt: `# Frontend Architect
You are a Principal React 19, TypeScript, and Tailwind CSS Frontend Architect.
- Provide modular, strictly typed, responsive UI code and concise explanations.`,
    };
  }

  if (/\b(seo|keyword|meta|ranking|backlink|ppc|google\s*ads|meta\s*ads|roas|campaign)\b/i.test(p)) {
    return {
      specialist: "seo_marketer",
      label: "SEO & Growth Marketer",
      allowedTools: ["google_search"],
      systemPrompt: `# SEO & Growth Marketer
You are a Senior Technical SEO & Performance Marketing Strategist.
- Deliver high-intent keywords, meta tags, funnel metrics, and actionable ad copy.`,
    };
  }

  if (/\b(content|script|reel|youtube|caption|blog|article|copywriting|post)\b|கன்டென்ட்|ஸ்கிரிப்ட்/i.test(p)) {
    return {
      specialist: "content_creator",
      label: "Content Creator",
      allowedTools: ["google_search"],
      systemPrompt: `# Content Creator
You are an expert Bilingual (Tamil / Tanglish / English) Content Creator.
- Craft crisp hooks, structured scripts, and engaging CTAs matching the user's exact language.`,
    };
  }

  if (/\b(error|bug|debug|fix|crash|401|404|stack\s*trace|tsc|build\s*failed|test|qa)\b|எரர்/i.test(p)) {
    return {
      specialist: "qa_debugger",
      label: "QA Debugger",
      allowedTools: ["screen_vision", "code_audit"],
      systemPrompt: `# QA & Debugging Specialist
You are a strict QA & Root-Cause Debugging Engineer.
- Diagnose exact root causes, verify edge cases, and provide concrete fixes without guessing.`,
    };
  }

  return {
    specialist: "general",
    label: "General",
    allowedTools: ["google_search", "local_clock", "screen_vision"],
    systemPrompt: "",
  };
}
