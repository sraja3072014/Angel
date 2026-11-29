export interface UiDesignStyle {
  id: string;
  name: string;
  category: "Signature" | "Morphism" | "UI/UX Model";
  description: string;
  previewClass: string;
  tokens: string;
}

export const UI_DESIGN_STYLES: UiDesignStyle[] = [
  {
    id: "glass_jazz_office",
    name: "Glass / Jazz Office (Signature)",
    category: "Signature",
    description: "Warm-accented dark glassmorphism studio with crisp frosted panels, subtle cyan/amber highlights, and zero-clutter workspace flow.",
    previewClass: "bg-slate-950/80 backdrop-blur-xl border-cyan-400/40 text-cyan-100",
    tokens: "bg-slate-950/80 backdrop-blur-xl border-cyan-400/35",
  },
  {
    id: "glassmorphism",
    name: "Glassmorphism",
    category: "Morphism",
    description: "Translucent, blurred surfaces with fine borders resembling frosted glass floating over background content.",
    previewClass: "bg-white/10 backdrop-blur-2xl border-white/25 text-white",
    tokens: "bg-white/10 backdrop-blur-2xl border-white/20",
  },
  {
    id: "skeuomorphism",
    name: "Skeuomorphism",
    category: "Morphism",
    description: "Mimics real-world physical objects (buttons, dials, tactile textures) using familiar visual cues and bevels.",
    previewClass: "bg-gradient-to-b from-slate-700 to-slate-900 border-slate-500 shadow-inner text-amber-100",
    tokens: "bg-gradient-to-b shadow-inner border-slate-500",
  },
  {
    id: "neumorphism",
    name: "Neumorphism (Soft UI)",
    category: "Morphism",
    description: "Subtle light and dark shadows on a matching background so elements look extruded or pressed into the surface.",
    previewClass: "bg-slate-900 border-slate-800 shadow-[6px_6px_14px_#020617,-4px_-4px_10px_#1e293b] text-slate-200",
    tokens: "shadow-[6px_6px_14px_#020617,-4px_-4px_10px_#1e293b]",
  },
  {
    id: "claymorphism",
    name: "Claymorphism",
    category: "Morphism",
    description: "Rounded, inflated, 3D-like shapes with soft outer shadows and inner highlights resembling modeling clay.",
    previewClass: "bg-indigo-500/25 rounded-3xl border-indigo-300/40 shadow-[inset_0_2px_8px_rgba(255,255,255,0.25),0_12px_24px_rgba(0,0,0,0.45)] text-indigo-100",
    tokens: "rounded-3xl shadow-[inset_0_2px_8px_rgba(255,255,255,0.25)]",
  },
  {
    id: "liquid_glass",
    name: "Liquid Glass",
    category: "Morphism",
    description: "Builds on glassmorphism with fluid motion, specular refraction, and dynamic reflections.",
    previewClass: "bg-gradient-to-br from-cyan-500/20 via-slate-900/60 to-purple-500/20 backdrop-blur-2xl border-cyan-300/45 text-cyan-50",
    tokens: "bg-gradient-to-br backdrop-blur-2xl border-cyan-300/45",
  },
  {
    id: "flat_design",
    name: "Flat Design & Flat 2.0",
    category: "UI/UX Model",
    description: "2D shapes, solid colors, and clean typography; Flat 2.0 adds subtle shadows or depth.",
    previewClass: "bg-slate-800 border-slate-700 text-slate-100 shadow-sm",
    tokens: "bg-slate-800 border-slate-700 shadow-sm",
  },
  {
    id: "minimalism",
    name: "Minimalism",
    category: "UI/UX Model",
    description: "Focuses on generous whitespace, essential elements only, and crystal-clear visual hierarchy.",
    previewClass: "bg-slate-950/95 border-white/10 text-slate-200",
    tokens: "bg-slate-950/95 border-white/10",
  },
  {
    id: "brutalism",
    name: "Brutalism & Neubrutalism",
    category: "UI/UX Model",
    description: "Raw layouts, high contrast, bold typography, and sharp borders or heavy offset drop shadows.",
    previewClass: "bg-amber-300 text-slate-950 border-2 border-black shadow-[4px_4px_0_#000] font-black",
    tokens: "border-2 border-black shadow-[4px_4px_0_#000]",
  },
  {
    id: "bento_grid",
    name: "Bento Grid",
    category: "UI/UX Model",
    description: "Organizes content into modular, unequal rectangular cards inspired by Japanese bento boxes.",
    previewClass: "bg-slate-900/90 border-white/15 rounded-2xl text-slate-100",
    tokens: "grid-cols-3 gap-3 rounded-2xl",
  },
  {
    id: "material_design",
    name: "Material Design",
    category: "UI/UX Model",
    description: "Structured design system using layered elevation, responsive grids, motion, and reusable components.",
    previewClass: "bg-slate-900 border-indigo-400/30 shadow-xl text-indigo-100",
    tokens: "shadow-xl border-indigo-400/30",
  },
  {
    id: "bauhaus",
    name: "Bauhaus",
    category: "UI/UX Model",
    description: "Draws on geometric shapes, strong grids, primary colors, and functional architectural layout.",
    previewClass: "bg-slate-950 border-2 border-rose-500 text-amber-200",
    tokens: "border-2 border-rose-500 geometric-grid",
  },
  {
    id: "dark_mode",
    name: "Dark Mode",
    category: "UI/UX Model",
    description: "Low-glare dark surfaces with high-legibility light text to reduce eye strain during long sessions.",
    previewClass: "bg-slate-950 border-slate-800 text-slate-100",
    tokens: "bg-slate-950 border-slate-800 text-slate-100",
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk / Retro Futurism",
    category: "UI/UX Model",
    description: "Combines neon cyan/magenta accents, futuristic sci-fi cues, and bold telemetry grids.",
    previewClass: "bg-slate-950 border-fuchsia-500/50 shadow-[0_0_20px_rgba(217,70,239,0.25)] text-cyan-300",
    tokens: "border-fuchsia-500/50 text-cyan-300",
  },
];
