import { invoke } from "@tauri-apps/api/core";
import { extractKeysList, loadAIProviders, loadAngelConfig, loadCloudStorageConfig } from "./cloudBrain";
import { callGeminiGenerateContent } from "./geminiClient";
import { getActiveSpecialist } from "./agencyAgentsService";

export interface GeneratedProjectFile {
  path: string;
  content: string;
  language: string;
}

export interface GeneratedProjectSpec {
  appName: string;
  slug: string;
  appId: string;
  summary: string;
  features: string[];
  previewHtml: string;
  files: GeneratedProjectFile[];
}

export interface GitHubBuildStatus {
  state: "idle" | "pushing" | "queued" | "in_progress" | "completed" | "failed";
  conclusion?: string | null;
  repoFullName?: string;
  runUrl?: string;
  artifactUrl?: string;
  message: string;
}

export function resolveBuilderGeminiKeys(): string[] {
  const keys: string[] = [];
  const pushKeys = (raw: string | null | undefined) => {
    if (!raw) return;
    for (const k of extractKeysList(raw)) {
      const clean = k.trim();
      if (clean && !keys.includes(clean)) keys.push(clean);
    }
  };
  try {
    pushKeys(localStorage.getItem("angel_gemini_key"));
    pushKeys(localStorage.getItem("angel_gemini_api_key"));
    pushKeys(localStorage.getItem("gemini_api_key"));

    const providers = loadAIProviders();
    const gemProv = providers.find((p) => p.id === "gemini");
    if (gemProv?.apiKey) pushKeys(gemProv.apiKey);

    const rawBrainCfg = localStorage.getItem("angel_ai_brain_config");
    if (rawBrainCfg) {
      const parsed = JSON.parse(rawBrainCfg);
      const brainProvs = Array.isArray(parsed?.providers) ? parsed.providers : [];
      const brainGem = brainProvs.find((p: any) => p?.id === "gemini");
      if (brainGem?.apiKey) pushKeys(brainGem.apiKey);
    }

    pushKeys(loadAngelConfig().geminiKey);

    const envKey =
      typeof import.meta !== "undefined"
        ? String((import.meta as any).env?.VITE_GEMINI_API_KEY || "").trim()
        : "";
    pushKeys(envKey);
  } catch {}
  return keys;
}

export function resolveBuilderGeminiKey(): string {
  return resolveBuilderGeminiKeys()[0] || "";
}

export async function generateGeminiJsonWithMainClient(
  promptText: string,
  systemInstruction?: string
): Promise<any> {
  const candidateKeys = resolveBuilderGeminiKeys();
  if (candidateKeys.length === 0) {
    throw new Error("Gemini API Key not found. Please add your key in Settings -> AI Brain.");
  }

  const configuredModel = (localStorage.getItem("angel_primary_model") || "")
    .replace(/^models\//i, "")
    .trim();
  const models = Array.from(
    new Set([
      ...(configuredModel && /gemini/i.test(configuredModel) ? [configuredModel] : []),
      "gemini-3-flash-preview",
      "gemini-3.1-pro-preview",
      "gemini-2.5-flash",
    ])
  );

  let lastErr = "Gemini request failed.";
  for (const apiKey of candidateKeys) {
    for (const model of models) {
      try {
        const bodyPayload: Record<string, any> = {
          ...(systemInstruction
            ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
            : {}),
          contents: [{ role: "user", parts: [{ text: promptText }] }],
          generationConfig: { responseMimeType: "application/json" },
        };
        const data = await callGeminiGenerateContent(model, apiKey, bodyPayload, 45000);
        const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
        const rawText = parts.map((p) => p?.text || "").join("").trim();
        const clean = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        if (clean) return JSON.parse(clean);
      } catch (err: any) {
        lastErr = `${model}: ${err?.message || err}`;
      }
    }
  }
  throw new Error(lastErr);
}

export function resolveGithubCredentials(): { token: string; repoSlug: string } {
  const cloud = loadCloudStorageConfig() as any;
  const token =
    (localStorage.getItem("angel_github_token") || "").trim() ||
    String(cloud.githubBackupToken || cloud.githubToken || "").trim();
  const repoSlug =
    (localStorage.getItem("angel_github_repo") || "").trim() ||
    String(cloud.githubBackupRepo || cloud.githubRepo || "").trim() ||
    "Project_Angel_Tauri";
  return { token, repoSlug };
}

function buildApkWorkflowYaml(appName: string): string {
  return `name: Build Android APK (${appName})

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Setup JDK 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Setup Android SDK
        uses: android-actions/setup-android@v3

      - name: Install dependencies & build web bundle
        run: |
          npm install
          npm run build

      - name: Initialize & sync Capacitor Android
        run: |
          if [ ! -d "android" ]; then
            npx cap add android
          fi
          npx cap sync android

      - name: Build Android Debug APK
        run: |
          cd android
          chmod +x gradlew
          ./gradlew assembleDebug

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${appName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
`;
}

export async function generateAppProjectWithGemini(userPrompt: string): Promise<GeneratedProjectSpec> {
  const activeSpec = getActiveSpecialist();
  const specialistHint = activeSpec
    ? `\n\nActive Agency Specialist Persona (${activeSpec.name}):\n${activeSpec.markdown}\nApply this specialist's standards to the generated app.`
    : "";
  const systemPrompt = `You are a Principal Full-Stack Mobile Architect.${specialistHint}
Design and generate a complete, self-contained, production-ready React + TypeScript + Tailwind + Capacitor Android app for the user's request.
Return STRICTLY valid JSON (no markdown fences) with this exact schema:
{
  "appName": "Readable App Name",
  "slug": "kebab-case-slug",
  "appId": "com.kingofking.slug",
  "summary": "2-sentence overview of the app",
  "features": ["Feature 1", "Feature 2", "Feature 3", "Feature 4"],
  "appTsx": "complete src/App.tsx TypeScript React code with state, realistic sample data, and clean mobile-first Tailwind UI",
  "previewHtml": "complete standalone <!DOCTYPE html> interactive preview page using Tailwind CDN (<script src='https://cdn.tailwindcss.com'></script>) and vanilla JS so the user can test every button, form, and calculation live inside an iframe"
}`;

  try {
    const parsed = await generateGeminiJsonWithMainClient(
      `Build this complete app: ${userPrompt}`,
      systemPrompt
    );

    const appName = String(parsed.appName || "Angel Generated App").trim();
    const slug =
      String(parsed.slug || appName)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "angel-app";
    const appId = `com.kingofking.${slug.replace(/-/g, "")}`;
    const appTsx = String(parsed.appTsx || "").trim();
    const previewHtml =
      String(parsed.previewHtml || "").trim() ||
      `<!DOCTYPE html><html><body style="background:#04070d;color:#fff;font-family:sans-serif;padding:24px;"><h2>${appName}</h2><p>${parsed.summary || ""}</p></body></html>`;

    const packageJson = JSON.stringify(
      {
        name: slug,
        version: "1.0.0",
        private: true,
        type: "module",
        scripts: {
          dev: "vite",
          build: "tsc && vite build",
        },
        dependencies: {
          "@capacitor/core": "^7.0.0",
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          "lucide-react": "^0.469.0",
        },
        devDependencies: {
          "@capacitor/android": "^7.0.0",
          "@capacitor/cli": "^7.0.0",
          "@types/react": "^19.0.0",
          "@types/react-dom": "^19.0.0",
          "@vitejs/plugin-react": "^4.3.4",
          tailwindcss: "^3.4.15",
          typescript: "^5.6.3",
          vite: "^6.0.0",
        },
      },
      null,
      2
    );

    const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${appName}</title>
  </head>
  <body class="bg-slate-950 text-white">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

    const mainTsx = `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`;

    const indexCss = `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`;

    const capacitorConfigTs = `import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "${appId}",
  appName: "${appName}",
  webDir: "dist",
};

export default config;
`;

    const files: GeneratedProjectFile[] = [
      { path: "package.json", content: packageJson, language: "json" },
      { path: "index.html", content: indexHtml, language: "html" },
      { path: "capacitor.config.ts", content: capacitorConfigTs, language: "typescript" },
      { path: "src/main.tsx", content: mainTsx, language: "tsx" },
      { path: "src/index.css", content: indexCss, language: "css" },
      { path: "src/App.tsx", content: appTsx, language: "tsx" },
      {
        path: ".github/workflows/build-android-apk.yml",
        content: buildApkWorkflowYaml(appName),
        language: "yaml",
      },
    ];

    return {
      appName,
      slug,
      appId,
      summary: String(parsed.summary || "Generated mobile & web application."),
      features: Array.isArray(parsed.features) ? parsed.features.map(String) : [],
      previewHtml,
      files,
    };
  } catch (err: any) {
    throw new Error(`App Builder generation failed: ${err?.message || err}`);
  }
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function upsertGithubFile(
  owner: string,
  repo: string,
  path: string,
  content: string,
  token: string,
  commitMessage: string
): Promise<void> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };

  let existingSha: string | undefined;
  const checkRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`,
    { headers }
  );
  if (checkRes.ok) {
    const existingJson = await checkRes.json();
    existingSha = existingJson?.sha;
  }

  const putRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`,
    {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: commitMessage,
        content: toBase64Utf8(content),
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    }
  );
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => putRes.statusText);
    throw new Error(`GitHub push failed for ${path}: HTTP ${putRes.status} ${errText}`);
  }
}

export async function pushProjectAndTriggerApkWorkflow(
  project: GeneratedProjectSpec,
  token: string,
  customRepoName?: string
): Promise<{ owner: string; repo: string; repoUrl: string }> {
  if (!token.trim()) {
    throw new Error("GitHub Personal Access Token is required for Cloud APK Build.");
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.trim()}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };

  const userRes = await fetch("https://api.github.com/user", { headers });
  if (!userRes.ok) {
    throw new Error(`GitHub authentication failed (HTTP ${userRes.status}). Check your token.`);
  }
  const userJson = await userRes.json();
  const owner = String(userJson.login || "").trim();
  const repo = (customRepoName || project.slug).trim().replace(/[^a-zA-Z0-9._-]/g, "-");

  // Ensure repo exists
  const repoCheck = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (repoCheck.status === 404) {
    const createRes = await fetch("https://api.github.com/user/repos", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: repo,
        description: `${project.appName} — Generated by Project Angel Autonomous App Builder`,
        private: false,
        auto_init: true,
      }),
    });
    if (!createRes.ok) {
      throw new Error(`Could not create repository ${repo}: HTTP ${createRes.status}`);
    }
    await new Promise((r) => setTimeout(r, 1200));
  }

  for (const file of project.files) {
    await upsertGithubFile(
      owner,
      repo,
      file.path,
      file.content,
      token.trim(),
      `feat: generate ${file.path} via Angel App Builder`
    );
  }

  return {
    owner,
    repo,
    repoUrl: `https://github.com/${owner}/${repo}`,
  };
}

export async function pollGithubActionsApkBuild(
  owner: string,
  repo: string,
  token: string
): Promise<GitHubBuildStatus> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.trim()}`,
    Accept: "application/vnd.github+json",
  };
  const runsRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/actions/runs?per_page=3`,
    { headers }
  );
  if (!runsRes.ok) {
    return {
      state: "failed",
      repoFullName: `${owner}/${repo}`,
      message: `Failed to query GitHub Actions (HTTP ${runsRes.status})`,
    };
  }
  const runsJson = await runsRes.json();
  const latest = runsJson?.workflow_runs?.[0];
  if (!latest) {
    return {
      state: "queued",
      repoFullName: `${owner}/${repo}`,
      message: "Waiting for GitHub Actions runner to start...",
    };
  }

  const runStatus = String(latest.status || "queued");
  const conclusion = latest.conclusion ? String(latest.conclusion) : null;
  const runUrl = String(latest.html_url || `https://github.com/${owner}/${repo}/actions`);

  if (runStatus !== "completed") {
    return {
      state: runStatus === "in_progress" ? "in_progress" : "queued",
      repoFullName: `${owner}/${repo}`,
      runUrl,
      message: `GitHub Actions CI/CD: ${runStatus.replace("_", " ")}...`,
    };
  }

  if (conclusion !== "success") {
    return {
      state: "failed",
      conclusion,
      repoFullName: `${owner}/${repo}`,
      runUrl,
      message: `Build finished with status: ${conclusion || "failed"}`,
    };
  }

  let artifactUrl = runUrl;
  try {
    const artRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repo
      )}/actions/runs/${latest.id}/artifacts`,
      { headers }
    );
    if (artRes.ok) {
      const artJson = await artRes.json();
      const firstArt = artJson?.artifacts?.[0];
      if (firstArt?.id) {
        artifactUrl = `${runUrl}/artifacts/${firstArt.id}`;
      }
    }
  } catch {}

  return {
    state: "completed",
    conclusion: "success",
    repoFullName: `${owner}/${repo}`,
    runUrl,
    artifactUrl,
    message: "Android APK build succeeded! Ready to download or scan QR.",
  };
}

export async function runLocalDesktopApkBuild(project: GeneratedProjectSpec): Promise<string> {
  const baseDir = `generated_apps/${project.slug}`;
  for (const file of project.files) {
    await invoke("agent_write_file", {
      path: `${baseDir}/${file.path}`,
      content: file.content,
    });
  }
  const output = await invoke<string>("agent_exec_shell", {
    command: `cd ${baseDir} && npm install && npm run build`,
  });
  return `Written to ${baseDir} & built locally.\n${output}`;
}
