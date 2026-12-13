import { invoke } from "@tauri-apps/api/core";
import { resolveBuilderGeminiKey, resolveGithubCredentials, upsertGithubFile } from "./appBuilderEngine";

export interface SelfUpgradeProposal {
  id: string;
  title: string;
  summary: string;
  targetPath: string;
  isNewFile: boolean;
  newContent: string;
  diffPreview: string;
  safetyNotes: string[];
}

export interface SelfUpgradeApplyResult {
  ok: boolean;
  mode: "desktop_local" | "mobile_github";
  message: string;
  buildRetriesUsed?: number;
}

async function askGeminiForUpgradeJson(promptText: string): Promise<any> {
  const apiKey = resolveBuilderGeminiKey();
  if (!apiKey) {
    throw new Error("Google Gemini API Key is required in Menu -> AI Brain.");
  }

  const models = ["gemini-3.1-pro-preview", "gemini-3-flash-preview", "gemini-2.5-flash"];
  let lastErr = "Self-upgrade generation failed.";
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(45_000),
        }
      );
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const clean = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      return JSON.parse(clean);
    } catch (err: any) {
      lastErr = `${model}: ${err?.message || err}`;
    }
  }
  throw new Error(lastErr);
}

export async function generateSelfUpgradeProposal(userRequest: string): Promise<SelfUpgradeProposal> {
  let contextSnippet = "";
  try {
    const appHead = await invoke<string>("agent_read_file", { path: "src/App.tsx" });
    if (appHead) {
      contextSnippet = appHead.slice(0, 2200);
    }
  } catch {
    // Running on mobile Capacitor where local fs isn't exposed; proceed cleanly
  }

  const prompt = `You are the Self-Upgrading Autonomous Architect for Project Angel (React 19 + TypeScript + Tailwind CSS + Lucide Icons, strictly Zero-Python).
The user asked to upgrade Angel AI itself: "${userRequest}"

${contextSnippet ? `Current src/App.tsx header context:\n${contextSnippet}\n` : ""}

Design a clean, modular, self-contained TypeScript/React module under src/components/ or src/services/ (do not overwrite src/App.tsx unless strictly necessary; prefer creating a clean modular file like src/components/CustomFeatureWidget.tsx).
Return STRICTLY valid JSON:
{
  "title": "Short upgrade title",
  "summary": "What this upgrade adds to Angel AI",
  "targetPath": "src/components/...",
  "isNewFile": true,
  "newContent": "complete valid TypeScript React file content with zero unused imports",
  "diffPreview": "+ export function ... (concise readable diff summary)",
  "safetyNotes": ["No Python files created", "Zero breaking changes to core voice/brain"]
}`;

  const parsed = await askGeminiForUpgradeJson(prompt);
  return {
    id: `upgrade_${Date.now()}`,
    title: String(parsed.title || "Angel AI Self-Upgrade"),
    summary: String(parsed.summary || userRequest),
    targetPath: String(parsed.targetPath || "src/components/AngelSelfUpgradeModule.tsx"),
    isNewFile: parsed.isNewFile !== false,
    newContent: String(parsed.newContent || ""),
    diffPreview: String(parsed.diffPreview || `+++ ${parsed.targetPath}`),
    safetyNotes: Array.isArray(parsed.safetyNotes)
      ? parsed.safetyNotes.map(String)
      : ["Approval-first gated", "Auto Git backup before write"],
  };
}

export async function applySelfUpgradeDesktop(
  proposal: SelfUpgradeProposal
): Promise<SelfUpgradeApplyResult> {
  // 1. Automatic Git backup commit & safety tag before modifying workspace
  try {
    await invoke("agent_exec_shell", {
      command: `git tag -f "angel-pre-${proposal.id}" && (git add -A && git commit -m "chore: pre-self-upgrade backup (${proposal.id})" || echo "clean")`,
    });
  } catch {}

  let currentCode = proposal.newContent;
  let retries = 0;

  for (let attempt = 0; attempt <= 2; attempt++) {
    await invoke("agent_write_file", {
      path: proposal.targetPath,
      content: currentCode,
    });

    try {
      await invoke("agent_exec_shell", { command: "npm run build" });
      return {
        ok: true,
        mode: "desktop_local",
        buildRetriesUsed: retries,
        message: `Upgrade "${proposal.title}" applied to ${proposal.targetPath} and verified with 0 build errors (retries: ${retries}).`,
      };
    } catch (buildErr: any) {
      if (attempt >= 2) {
        return {
          ok: false,
          mode: "desktop_local",
          buildRetriesUsed: retries,
          message: `Build failed after 2 auto-heal attempts: ${buildErr?.message || buildErr}. Use Rollback to restore.`,
        };
      }
      retries += 1;
      // Auto-heal via Gemini
      const healed = await askGeminiForUpgradeJson(
        `Fix the TypeScript/Vite build error in ${proposal.targetPath}.\nError:\n${String(
          buildErr?.message || buildErr
        ).slice(0, 1500)}\n\nCurrent code:\n${currentCode}\n\nReturn JSON: {"newContent": "fixed complete file"}`
      );
      if (healed?.newContent) {
        currentCode = String(healed.newContent);
      }
    }
  }

  return {
    ok: false,
    mode: "desktop_local",
    message: "Self-upgrade aborted.",
  };
}

export async function rollbackSelfUpgradeDesktop(proposal: SelfUpgradeProposal): Promise<string> {
  if (proposal.isNewFile) {
    return invoke<string>("agent_exec_shell", {
      command: `powershell -Command "if (Test-Path '${proposal.targetPath}') { Remove-Item -Force '${proposal.targetPath}' }"`,
    });
  }
  return invoke<string>("agent_exec_shell", {
    command: `git checkout -- "${proposal.targetPath}"`,
  });
}

export async function applySelfUpgradeMobileGithub(
  proposal: SelfUpgradeProposal,
  overrideToken?: string
): Promise<SelfUpgradeApplyResult> {
  const creds = resolveGithubCredentials();
  const token = (overrideToken || creds.token).trim();
  if (!token) {
    throw new Error(
      "GitHub Personal Access Token is required to sync self-upgrades from Mobile. Add it in Menu -> Cloud & Storage or in the prompt below."
    );
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
    },
  });
  if (!userRes.ok) {
    throw new Error(`GitHub authentication failed (HTTP ${userRes.status}).`);
  }
  const userJson = await userRes.json();
  const ownerFromSlug = creds.repoSlug.includes("/") ? creds.repoSlug.split("/")[0] : userJson.login;
  const repoName = creds.repoSlug.includes("/") ? creds.repoSlug.split("/")[1] : creds.repoSlug;

  await upsertGithubFile(
    ownerFromSlug,
    repoName,
    proposal.targetPath,
    proposal.newContent,
    token,
    `feat(self-upgrade): ${proposal.title}`
  );

  return {
    ok: true,
    mode: "mobile_github",
    message: `Self-upgrade "${proposal.title}" committed to ${ownerFromSlug}/${repoName} (${proposal.targetPath}). Vercel will auto-deploy the upgraded Angel AI in ~60 seconds!`,
  };
}
