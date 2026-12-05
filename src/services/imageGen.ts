import { extractKeysList, loadAIProviders, loadAngelConfig } from "./cloudBrain";

function resolveGeminiImageKey(): string {
  const candidates: string[] = [];
  try {
    candidates.push(...extractKeysList(localStorage.getItem("angel_gemini_key") || ""));
    const geminiProv = loadAIProviders().find((p) => p.id === "gemini");
    if (geminiProv?.apiKey) candidates.push(...extractKeysList(geminiProv.apiKey));
    candidates.push(...extractKeysList(loadAngelConfig().geminiKey || ""));
    candidates.push(...extractKeysList((import.meta as any).env?.VITE_GEMINI_API_KEY || ""));
  } catch {}
  return candidates.map((k) => k.trim()).find((k) => k.startsWith("AIza") && k.length >= 20) || "";
}

export interface GeneratedImageResult {
  imageUrl: string;
  usedEngine: string;
}

/**
 * Generate a real downloadable PNG image from a visual prompt.
 * Tries Google Gemini Imagen 3 first (if an AIza... key is configured),
 * then falls back to Pollinations image synthesis.
 */
export async function generatePosterOrImage(visualPrompt: string): Promise<GeneratedImageResult> {
  const cleanPrompt = visualPrompt.trim().slice(0, 600);
  const apiKey = resolveGeminiImageKey();

  if (apiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instances: [{ prompt: cleanPrompt }],
            parameters: { sampleCount: 1 },
          }),
          signal: AbortSignal.timeout(25_000),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
        if (typeof b64 === "string" && b64.length > 100) {
          return {
            imageUrl: `data:image/png;base64,${b64}`,
            usedEngine: "Gemini Imagen 3",
          };
        }
      }
    } catch {}
  }

  // Fallback: Pollinations image synthesis endpoint (returns PNG/JPEG directly)
  const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(
    cleanPrompt
  )}?width=1024&height=1024&nologo=true`;

  try {
    const imgRes = await fetch(pollinationsUrl, { signal: AbortSignal.timeout(30_000) });
    if (imgRes.ok) {
      const blob = await imgRes.blob();
      const objUrl = URL.createObjectURL(blob);
      return {
        imageUrl: objUrl,
        usedEngine: "Pollinations AI",
      };
    }
  } catch {}

  return {
    imageUrl: pollinationsUrl,
    usedEngine: "Pollinations AI",
  };
}
