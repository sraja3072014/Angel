import { extractKeysList, loadAIProviders, loadAngelConfig } from "./cloudBrain";
import { generatePosterOrImage } from "./imageGen";

export type AnyCraftToolId =
  | "anycraft-colorize"
  | "anycraft-upscale"
  | "anycraft-bg-remove"
  | "anycraft-poster"
  | "anycraft-img23d";

export interface AnyCraftSkillMeta {
  id: AnyCraftToolId;
  name: string;
  description: string;
  command: string;
}

export const ANYCRAFT_SKILLS: AnyCraftSkillMeta[] = [
  {
    id: "anycraft-colorize",
    name: "AnyCraft AI B&W Photo Colorizer",
    description: "Restores B&W photos with realistic skin tones, vibrant fabrics, and balanced lighting.",
    command: "anycraft_colorize",
  },
  {
    id: "anycraft-upscale",
    name: "AnyCraft 4K Ultra HD Upscaler",
    description: "Sharpens facial/product details, reduces noise, and upscales clarity up to 4K.",
    command: "anycraft_upscale",
  },
  {
    id: "anycraft-bg-remove",
    name: "AnyCraft Smart Background Remover",
    description: "Removes background or replaces it with a clean studio backdrop.",
    command: "anycraft_bg_remove",
  },
  {
    id: "anycraft-poster",
    name: "AnyCraft Flex & Poster Designer",
    description: "Generates print-ready promotional posters and banners from Tamil/English prompts.",
    command: "anycraft_poster",
  },
  {
    id: "anycraft-img23d",
    name: "AnyCraft Image-to-3D Stage",
    description: "Projects edited assets onto the interactive 3D Workspace stage.",
    command: "anycraft_img23d",
  },
];

const SKILL_STORAGE_KEY = "angel_anycraft_skills";

export function isAnyCraftSkillEnabled(id: AnyCraftToolId): boolean {
  try {
    const raw = localStorage.getItem(SKILL_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed[id] !== false;
  } catch {
    return true;
  }
}

export function setAnyCraftSkillEnabled(id: AnyCraftToolId, enabled: boolean): void {
  try {
    const raw = localStorage.getItem(SKILL_STORAGE_KEY);
    const parsed: Record<string, boolean> = raw ? JSON.parse(raw) : {};
    parsed[id] = enabled;
    localStorage.setItem(SKILL_STORAGE_KEY, JSON.stringify(parsed));
  } catch {}
}

function resolveGeminiKey(): string {
  const candidates: string[] = [];
  try {
    candidates.push(...extractKeysList(localStorage.getItem("angel_gemini_key") || ""));
    const geminiProv = loadAIProviders().find((p) => p.id === "gemini");
    if (geminiProv?.apiKey) candidates.push(...extractKeysList(geminiProv.apiKey));
    candidates.push(...extractKeysList(loadAngelConfig().geminiKey || ""));
    candidates.push(...extractKeysList((import.meta as any).env?.VITE_GEMINI_API_KEY || ""));
  } catch {}
  return candidates.map((k) => k.trim()).find((k) => k.length > 0) || "";
}

/**
 * Detect whether an uploaded image is predominantly monochrome / vintage B&W.
 */
export async function detectImageMonochrome(
  dataUrl: string
): Promise<{ isMonochrome: boolean; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const sampleW = 96;
        const sampleH = Math.max(1, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * sampleW));
        const canvas = document.createElement("canvas");
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ isMonochrome: false, width: img.naturalWidth, height: img.naturalHeight });
          return;
        }
        ctx.drawImage(img, 0, 0, sampleW, sampleH);
        const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
        let lowChromaCount = 0;
        const total = sampleW * sampleH;
        for (let i = 0; i < data.length; i += 4) {
          const spread = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
          if (spread < 18) lowChromaCount++;
        }
        resolve({
          isMonochrome: lowChromaCount / Math.max(1, total) > 0.86,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch {
        resolve({ isMonochrome: false, width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
      }
    };
    img.onerror = () => resolve({ isMonochrome: false, width: 0, height: 0 });
    img.src = dataUrl;
  });
}

const GEMINI_IMAGE_MODELS = [
  "gemini-2.5-flash-image",
  "gemini-3-pro-image-preview",
  "gemini-2.0-flash-exp-image-generation",
] as const;

async function callGeminiNativeImageEditor(
  editPrompt: string,
  sourceDataUrl?: string | null
): Promise<{ imageUrl: string; modelUsed: string }> {
  const apiKey = resolveGeminiKey();
  if (!apiKey) {
    throw new Error(
      "Google Gemini API Key கட்டமைக்கப்படவில்லை. Menu -> AI Brain-ல் உங்கள் Gemini API Key-ஐ உள்ளிடவும்."
    );
  }

  const parts: any[] = [{ text: editPrompt }];
  if (sourceDataUrl && sourceDataUrl.startsWith("data:image/")) {
    const match = sourceDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      throw new Error("Invalid uploaded image format. Please upload PNG, JPEG, or WebP.");
    }
    const [, mimeType, base64Data] = match;
    parts.push({ inlineData: { mimeType, data: base64Data } });
  }

  let lastError = "No image output returned by Gemini Image API.";

  for (const model of GEMINI_IMAGE_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseModalities: ["TEXT", "IMAGE"],
            },
          }),
          signal: AbortSignal.timeout(45_000),
        }
      );

      if (!res.ok) {
        let errText = `${res.status} ${res.statusText}`;
        try {
          const errJson = await res.json();
          errText = errJson?.error?.message || errText;
        } catch {}
        lastError = `${model}: HTTP ${res.status} — ${errText}`;
        continue;
      }

      const json = await res.json();
      const respParts: any[] = json?.candidates?.[0]?.content?.parts || [];
      const imgPart = respParts.find((p) => p?.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const outMime = imgPart.inlineData.mimeType || "image/png";
        return {
          imageUrl: `data:${outMime};base64,${imgPart.inlineData.data}`,
          modelUsed: model,
        };
      }
      const textPart = respParts.find((p) => typeof p?.text === "string")?.text;
      lastError = textPart
        ? `${model}: ${textPart}`
        : `${model}: API returned no image inlineData.`;
    } catch (err: any) {
      lastError = `${model}: ${err?.message || err}`;
    }
  }

  throw new Error(`Gemini Image Editor API error: ${lastError}`);
}

export async function processImageWithCanvas(
  dataUrl: string,
  mode: "colorize" | "upscale" | "bg-remove",
  intensityLevel = 1,
  brightnessDelta = 0
): Promise<string> {
  const level = Math.max(1, Math.min(3, intensityLevel));
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const scale = mode === "upscale" ? 2 : 1.5;
        const maxDim = 2560;
        const rawW = Math.round(img.naturalWidth * scale);
        const rawH = Math.round(img.naturalHeight * scale);
        const clampRatio = Math.min(1, maxDim / Math.max(rawW, rawH, 1));
        const targetW = Math.max(1, Math.round(rawW * clampRatio));
        const targetH = Math.max(1, Math.round(rawH * clampRatio));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas 2D context unavailable"));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        const satBoost = mode === "colorize" ? 1.32 + (level - 1) * 0.24 : 1.18 + (level - 1) * 0.12;
        const contrastBoost = 1.12 + (level - 1) * 0.06;
        const brightVal = Math.max(0.75, Math.min(1.3, 1.02 + brightnessDelta));
        ctx.filter = `contrast(${contrastBoost.toFixed(2)}) saturate(${satBoost.toFixed(2)}) brightness(${brightVal.toFixed(2)})`;
        ctx.drawImage(img, 0, 0, targetW, targetH);

        if (mode === "colorize") {
          const imgData = ctx.getImageData(0, 0, targetW, targetH);
          const d = imgData.data;
          const strength = 0.9 + (level - 1) * 0.35;
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i];
            const g = d[i + 1];
            const b = d[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const sat = Math.max(r, g, b) - Math.min(r, g, b);
            const stretched = Math.max(0, Math.min(255, (lum - 128) * (1.06 + (level - 1) * 0.05) + 128));

            if (sat < 18) {
              const pxIndex = i >> 2;
              const yNorm = Math.floor(pxIndex / targetW) / Math.max(1, targetH);
              let nr = stretched;
              let ng = stretched;
              let nb = stretched;
              if (stretched > 188) {
                nr = stretched * (1.02 + 0.02 * strength);
                ng = stretched * 1.01;
                nb = stretched * (0.97 + (yNorm < 0.35 ? 0.07 * strength : 0));
              } else if (stretched > 118) {
                nr = stretched * (1 + 0.18 * strength);
                ng = stretched * (1 + 0.04 * strength);
                nb = stretched * (1 - 0.14 * strength);
              } else if (stretched > 55) {
                if (yNorm > 0.55) {
                  nr = stretched * (1 - 0.06 * strength);
                  ng = stretched * (1 + 0.08 * strength);
                  nb = stretched * (1 + 0.19 * strength);
                } else {
                  nr = stretched * (1 + 0.05 * strength);
                  ng = stretched * (1 + 0.12 * strength);
                  nb = stretched * (1 - 0.08 * strength);
                }
              } else {
                nr = stretched * 0.92;
                ng = stretched * 0.96;
                nb = stretched * (1.05 + 0.05 * strength);
              }
              d[i] = Math.max(0, Math.min(255, Math.round(nr)));
              d[i + 1] = Math.max(0, Math.min(255, Math.round(ng)));
              d[i + 2] = Math.max(0, Math.min(255, Math.round(nb)));
            } else if (level > 1) {
              const chromaBoost = 1 + (level - 1) * 0.25;
              d[i] = Math.max(0, Math.min(255, Math.round(lum + (r - lum) * chromaBoost)));
              d[i + 1] = Math.max(0, Math.min(255, Math.round(lum + (g - lum) * chromaBoost)));
              d[i + 2] = Math.max(0, Math.min(255, Math.round(lum + (b - lum) * chromaBoost)));
            }
          }
          ctx.putImageData(imgData, 0, 0);
        } else if (mode === "bg-remove") {
          // Sample corner pixels to replace uniform backdrop with clean studio gradient
          const imgData = ctx.getImageData(0, 0, targetW, targetH);
          const d = imgData.data;
          const cornerR = d[0];
          const cornerG = d[1];
          const cornerB = d[2];
          for (let i = 0; i < d.length; i += 4) {
            const pxIndex = i >> 2;
            const yNorm = Math.floor(pxIndex / targetW) / Math.max(1, targetH);
            const dist =
              Math.abs(d[i] - cornerR) + Math.abs(d[i + 1] - cornerG) + Math.abs(d[i + 2] - cornerB);
            if (dist < 68) {
              d[i] = Math.round(14 + yNorm * 16);
              d[i + 1] = Math.round(23 + yNorm * 28);
              d[i + 2] = Math.round(42 + yNorm * 44);
            }
          }
          ctx.putImageData(imgData, 0, 0);
        }

        resolve(canvas.toDataURL("image/png"));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("Failed to load uploaded image"));
    img.src = dataUrl;
  });
}

export interface AnyCraftRunResult {
  imageUrl: string;
  usedEngine: string;
  toolId: AnyCraftToolId;
}

export async function runAnyCraftTool(
  toolId: AnyCraftToolId,
  options: {
    prompt: string;
    sourceImageDataUrl?: string | null;
    intensityLevel?: number;
    brightnessDelta?: number;
  }
): Promise<AnyCraftRunResult> {
  const level = options.intensityLevel || 1;

  if (toolId === "anycraft-img23d") {
    if (!options.sourceImageDataUrl) {
      throw new Error("3D Stage-ல் காட்ட முதலில் ஒரு புகைப்படத்தை அப்லோட் செய்யவும்.");
    }
    return {
      imageUrl: options.sourceImageDataUrl,
      usedEngine: "AnyCraft 3D Stage",
      toolId,
    };
  }

  if (toolId === "anycraft-poster") {
    const posterPrompt = `Create a crisp, print-ready promotional poster/flex banner based on this request: ${options.prompt}`;
    try {
      const nativePoster = await callGeminiNativeImageEditor(posterPrompt, options.sourceImageDataUrl);
      return {
        imageUrl: nativePoster.imageUrl,
        usedEngine: `AnyCraft (${nativePoster.modelUsed})`,
        toolId,
      };
    } catch (nativeErr: any) {
      if (!options.sourceImageDataUrl) {
        const generated = await generatePosterOrImage(options.prompt);
        return {
          imageUrl: generated.imageUrl,
          usedEngine: `AnyCraft (${generated.usedEngine})`,
          toolId,
        };
      }
      throw nativeErr;
    }
  }

  if (!options.sourceImageDataUrl) {
    throw new Error("இந்த AnyCraft டூலை இயக்க முதலில் ஒரு புகைப்படத்தை அப்லோட் செய்யவும்.");
  }

  const styleHint = options.prompt?.trim() ? ` Additional style & format instructions: ${options.prompt.trim()}.` : "";
  const editPrompts: Record<"anycraft-colorize" | "anycraft-upscale" | "anycraft-bg-remove", string> = {
    "anycraft-colorize": `Colorize and restore this black-and-white/vintage photo into rich, natural full color (Enhancement Level ${level}/3). Apply realistic warm skin tones, vibrant natural clothing/fabric colors, sharp facial clarity, scratch/noise removal, and balanced studio lighting while preserving the exact person and composition.${styleHint}`,
    "anycraft-upscale": `Upscale and restore this photo to 4K Ultra HD clarity (Level ${level}/3): sharpen fine facial and fabric details, remove compression noise, blur, and scratches, and balance dynamic range without altering the subject.${styleHint}`,
    "anycraft-bg-remove": `Remove the cluttered background from this photo and place the subject on a clean, modern dark-slate studio backdrop with soft rim lighting. Preserve the subject edges cleanly.${styleHint}`,
  };

  if (toolId === "anycraft-colorize" || toolId === "anycraft-upscale" || toolId === "anycraft-bg-remove") {
    const edited = await callGeminiNativeImageEditor(editPrompts[toolId], options.sourceImageDataUrl);
    return {
      imageUrl: edited.imageUrl,
      usedEngine: `AnyCraft (${edited.modelUsed} · L${level})`,
      toolId,
    };
  }

  throw new Error(`Unsupported AnyCraft tool: ${toolId}`);
}
