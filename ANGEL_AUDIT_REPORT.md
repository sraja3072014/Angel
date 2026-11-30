# Project Angel (`Project_Angel_Tauri`) — Comprehensive Engineering Audit, Bottlenecks & Next-Step Roadmap

**Workspace:** `C:\Users\Public\Documents\Python Project\Project_Angel_Tauri`  
**Stack Verified:** **100% Zero-Python** (`Rust + Tauri v2` in `src-tauri/src/*.rs`, `React 19 + TypeScript` in `src/*.tsx`, `Tailwind CSS v4`, `Three.js`, `Lucide Icons`). `0` `.py` files found across the repository.

---

## 1. Completed Changes (What Is Actually Implemented & Wired)

### A. Core Desktop & UI Layer (`src/App.tsx`, `src/index.css`, `src/components/`)
- **Pitch-Black Glass Dashboard & Invisible Scrollbars:** `src/index.css` enforces `#030508` base background and global `scrollbar-width: none` / `::-webkit-scrollbar { display: none }` across containers.
- **Top-Left Transparent Clock & Weather Widget:** `src/components/AngelTopLeftWeatherClock.tsx` is wired into `App.tsx` with Koduvai, Tamil Nadu (`Asia/Kolkata`) context.
- **Clean Minimalist Prompt Box & `Auto` Selector:** `src/App.tsx` (`lines 1983–2215`) renders the raised prompt composer (`mb-10 pb-8`), `Ask Angel AI` placeholder, `+` attachment/submenu, Screen Vision eye button, `Auto` mode/model pill (`Sparkles` icon when `auto`/`auto-smart`/`Auto` is active), mic-to-stop toggle, and send button.
- **3D Satellite Earth & Workshop Scale:** `src/components/HoloEarthStage.tsx` renders the Three.js globe (`0.1–1.0` scale range, `0.62` default), and `MenuControlCenterWindow.tsx` exposes the `0.10–1.0` scale slider.
- **Search, Library & Modular Overlays:**
  - `GlobalSearchModal.tsx` (`Ctrl+K`) searches chat sessions and core features (`AnyCraft`, `3D Workshop`, `Library`, `AI Brain`, `Avatar & Voice`, `CyberShield`, `Today's Live News`).
  - `LibraryModal.tsx`, `ToolStoreModal.tsx`, `ArcadeTab.tsx`, `AngelLiveAtlasModule.tsx` (`Alt+M`), `AngelTeamWorkspace.tsx` (`Alt+T`), `AngelToolsSuite.tsx` (Replica, 42 Tools, Checker, VAPT, OpenAlternative), and `AngelToolsHub.tsx` (4-category Curated Resources Hub) are all mounted in `App.tsx`.

### B. Control Center & Brain Configuration (`src/components/MenuControlCenterWindow.tsx`, `src/components/ModelRoutingAuditPanel.tsx`)
- **AI Brain Tab Cleanup:** Hidden legacy provider card grid (`grid-cols-1 md:grid-cols-2 gap-3 hidden`) was removed; Online Brain table now displays the **`Auto / Live Model`** column showing `"Auto (Smart Failover)"` when `defaultModel` is `"Auto"` or empty (`lines 2114–2140`).
- **Morning YouTube Audio Routine:** `src/services/angelYoutubeRoutine.ts` + General tab UI + `App.tsx` (`lines 177–193`) 30-second scheduler + Rust commands `open_youtube_routine_url` and `stop_youtube_routine_audio` (`src-tauri/src/lib.rs`, `lines 1889–1926`) using `CREATE_NO_WINDOW`.
- **Model Routing & Audit Panel:** `ModelRoutingAuditPanel.tsx` exposes role-based Mode/Model selectors (`main_angel_online`, `team_offline`, `research_offline`, `checker_security_offline`) and reads the backend audit log.

### C. Deterministic Handlers & Guardrails (`src/utils/quickUtilities.ts`, `src-tauri/src/angel_brain_guard.rs`, `src-tauri/src/angel_coding_tools.rs`)
- **Deterministic Local Time/Date:** `tryHandleLocalTimeOrDate(prompt)` in `src/App.tsx` (`line 931`) intercepts time/date queries before any LLM call, returning exact local `new Date()` output. Local timestamp is also injected into `cloudBrain.ts` (`line 2138`).
- **Second Brain & Safety Guardrails (`angel_brain_guard.rs`):** Enforces `raw_read_only: true`, `allow_actions: false` default, IST audit logging (`now_ist_iso`, `record_audit_event`, `get_action_audit_log`), and idempotency checks (`begin_idempotent_action`, `finish_idempotent_action`, `check_action_idempotency`).
- **Rust Coding Tools (`angel_coding_tools.rs`):** `write_workspace_file` and `run_shell_command` accept `idempotency_key` and log to the audit trail with `CREATE_NO_WINDOW = 0x08000000`.

---

## 2. Unfinished / Missing / Broken or Partial Changes

1. **Two Disconnected Brain Routers (`angelModelRouter.ts` vs. `cloudBrain.ts`):**
   - `angelModelRouter.ts` (`askRoutedBrain`, `runOnlineAutoFailover`, `runOfflineAutoFailover`) is used by `angelTeamWorkflow.ts`, `angelReplicaAndTools.ts`, and `AngelToolsHub.tsx`.
   - However, **Main Chat (`App.tsx`)**, **Autonomous Agent (`autonomousAgent.ts`)**, and **Swarm Orchestrator (`angelSwarmOrchestrator.ts`)** all call `brain.askGemini(...)` (`cloudBrain.ts`) directly — bypassing `angel_model_routing_v1`!
   - **Impact:** `angelSwarmOrchestrator.ts` (`lines 83, 142, 162, 198, 247` — Coordinator, Builders, Checker, and `runInvestigationResearch`) runs on **Online Cloud Brain** instead of `team_offline` / `research_offline`, silently burning online quota.

2. **Autonomous Agent Bypasses `angel_brain_guard` & Idempotency:**
   - `autonomousAgent.ts` (`lines 151, 163, 175`) invokes `agent_exec_shell`, `agent_read_file`, and `agent_write_file` in `src-tauri/src/lib.rs` (`lines 1816–1886`), **not** `run_shell_command` / `write_workspace_file` in `angel_coding_tools.rs`.
   - Those `lib.rs` commands only check a hardcoded string blocklist (`format `, `diskpart`, `c:\windows`, etc.). They **do not** check `allow_actions` (Action Approval Gate), **do not** enforce `raw_read_only` on `_raw/`, **do not** use `idempotency_key`, and **do not** write to `AuditLogEntry`.

3. **Double Voice Playback on Streamed Chat Replies (`App.tsx`):**
   - In `App.tsx` (`lines 1335–1358`), `brain.askGemini` triggers `onFirstSentence` -> `voiceRef.current?.speak(firstSentence, ...)` during streaming, and immediately after `await Promise.race(...)` finishes, line 1357 calls `voiceRef.current?.speak(fullReply, ...)` again — speaking the first sentence twice or interrupting itself.

4. **Studio Sub-Window Spawns Before Deterministic Handlers (`App.tsx`):**
   - `detectStudioIntent(prompt)` runs at `line 532` of `App.tsx` *before* `tryHandleLocalTimeOrDate`, `ActionExecutor`, or `AutonomousAgent`, and without checking if the user just asked a question about video/3D/photo editing. It immediately spawns a Tauri studio sub-window (`spawnStudio`) even if a later handler also processes the same prompt.

5. **Model State Sync Split Across `localStorage` Keys:**
   - `App.tsx` and `MenuControlCenterWindow.tsx` read/write `angel_active_provider` and `angel_primary_model` (`"auto"` / `"auto-smart"` vs `"Auto"`), while `angelModelRouter.ts` reads `angel_model_routing_v1`. Switching model in the prompt box (`App.tsx:2175`) does not update `angel_model_routing_v1`.

6. **Morning YouTube Auto-Stop Limitation:**
   - `stop_youtube_routine_audio` (`lib.rs:1910`) sends `VK_MEDIA_STOP` (`[char]178`) via `WScript.Shell`, which only works if the browser/tab holds active Windows media-key focus and does not close the tab or work on `target: "mobile"` (auto-stop timer still calls desktop `stop_youtube_routine_audio` even when `cfg.target === "mobile"`).

---

## 3. Where Angel AI Is Lagging (Speed & UX Bottlenecks)

1. **Monolithic Components Causing Heavy Re-Renders:**
   - `MenuControlCenterWindow.tsx` is **5,651 lines (~292 KB)** and `App.tsx` is **2,553 lines (~114 KB)** with **13 `useEffect` hooks** and **32 `localStorage` reads/writes**.
   - During streaming (`onChunk` in `App.tsx:1330` and `parseWorkshopProtocolStream` in `App.tsx:806`), React re-renders the entire `App` tree on every token chunk, including Three.js/canvas wrappers and `messages` array updates.

2. **Aggressive Router Misclassification (`workshopBuilder.ts` & `autonomousAgent.ts`):**
   - `detectPhysicalBuildPrompt` (`workshopBuilder.ts:48–90`) matches common nouns like `"pc"`, `"computer"`, `"watch"`, `"camera"`, `"speaker"`, `"car"`, `"room"`, `"clock"`, `"table"` without requiring a 3D/build verb. Asking *"check my pc ram"* or *"watch a video"* or *"camera not working"* can accidentally switch the user into `workspaceMode = "workshop"` (`App.tsx:788`) and trigger heavy 3D part generation!
   - `shouldUseAutonomousAgent` (`autonomousAgent.ts:128–144`) matches broad pairs like `check ... pc/app/code` or `open ... app`, pushing simple single-step requests into a multi-turn 45s-per-step JSON loop.

3. **Unnecessary Serial Latency in Autonomous Agent:**
   - `autonomousAgent.ts` runs up to `MAX_STEPS = 6` sequential `askGemini` calls + 1 summary call (**up to 7 LLM round-trips**), with no streaming (`onChunk` unused) and a 45s timeout per step.
   - Worse, `turnPrompt` embeds `AGENT_SYSTEM_PROMPT` inside the *user* prompt while `cloudBrain.ts` prepends `DEFAULT_SYSTEM_INSTRUCTION` (which teaches `[ACTION:...]` tags, contradicting `AGENT_SYSTEM_PROMPT`'s JSON-only rule and causing model confusion/retries).

4. **30-Second Interval Polling & Synchronous `localStorage` Serialization:**
   - Chat sessions (`angel_chat_sessions`) are serialized with `JSON.stringify` into `localStorage` on every message update (`App.tsx:941, 1048, 1310, 1350`). As history grows, main-thread `JSON.stringify` causes micro-stutters on every send.

---

## 4. Where It Is Costly & How to Make the AI Better & Cheaper

### Where Tokens & Quota Are Wasted Today
1. **Swarm Orchestrator & Research Using Online Cloud (`angelSwarmOrchestrator.ts`):**
   - A single team run makes **5+ online LLM calls** (Coordinator + 2–3 parallel Builders + Checker + optional Revision) via `brain.askGemini` instead of local Ollama / FreeLLMAPI via `askRoutedBrain("team_offline", ...)`.
2. **Double System Prompt Overhead (`~500–900` wasted tokens per agent turn):**
   - `cloudBrain.ts` always injects `DEFAULT_SYSTEM_INSTRUCTION` (`lines 1373–1405`, including `[ACTION:...]` examples), even when `autonomousAgent.ts`, `angelSwarmOrchestrator.ts`, or `workshopBuilder.ts` supply their own system instructions.
3. **Autonomous Agent Summary Call:**
   - When `MAX_STEPS` completes or a simple 1-step shell/file action runs, `autonomousAgent.ts` always makes an extra LLM call to summarize or confirm what happened (`lines 220–293`), instead of returning a zero-token template for trivial `ui_action` / `write_file` success.
4. **No Deterministic Fast-Path for Simple OS Toggles & App Launches:**
   - Prompts like *"open notepad"*, *"mute volume"*, *"check disk space"* fall through to `shouldUseAutonomousAgent` -> Cloud LLM -> PowerShell -> Cloud LLM summary (2–3 cloud calls for a 5ms local task).

### How to Make It Faster, Better & Cheaper
- **Unify on One Router (`askRoutedBrain`) with Strict Role Isolation:** Route `angelSwarmOrchestrator.ts` (`Coordinator`, `Builders`, `Checker`, `Research`) through `askRoutedBrain("team_offline" | "research_offline" | "checker_security_offline")` so online quota is **only** spent on Main Angel interactive chat or explicit user escalation.
- **Add `systemInstructionOverride` to `GeminiAskOptions` in `cloudBrain.ts`:** Prevent `DEFAULT_SYSTEM_INSTRUCTION` (`[ACTION:...]` tags) from colliding with `AGENT_SYSTEM_PROMPT` and `WORKSHOP_BUILDER_SYSTEM_PROMPT`. Cuts prompt tokens by ~40% per agent step and eliminates format confusion.
- **Expand `quickUtilities.ts` / `actionExecutor.ts` Deterministic Fast-Paths:** Handle common app launches (`notepad`, `calc`, `explorer`), volume/brightness, and system stats locally in Rust/TS with **0 LLM tokens** and `<20ms` latency.
- **Fix `detectPhysicalBuildPrompt`:** Require **both** a build/3D verb (`build`, `create`, `design`, `model`, `render`, `3d`) **and** a physical noun (or explicit `3d` keyword) so normal queries about `"pc"`, `"watch"`, or `"camera"` never waste tokens on 3D generation.

---

## 5. Recommended Next Moves (Prioritized Action Plan)

1. **Priority 1 — Route Swarm & Research Strictly Through `angelModelRouter` (Zero Silent Cloud Burn):**
   - Update `angelSwarmOrchestrator.ts` to call `askRoutedBrain("team_offline", ...)` / `askRoutedBrain("research_offline", ...)` / `askRoutedBrain("checker_security_offline", ...)`, honoring the Escalation Approval banner when offline models are unavailable.
   - Sync `App.tsx`'s prompt-box selector with `angel_model_routing_v1` so there is a single source of truth.

2. **Priority 2 — Wire `autonomousAgent.ts` Through `angel_coding_tools.rs` + `angel_brain_guard.rs`:**
   - Replace `agent_exec_shell` / `agent_write_file` calls in `autonomousAgent.ts` with `run_shell_command` / `write_workspace_file` (passing `idempotency_key` and Action Approval state) so every autonomous file/shell action obeys `raw_read_only`, `allow_actions`, and appears in `get_action_audit_log`.
   - Add `systemInstructionOverride` to `cloudBrain.ts` so `autonomousAgent.ts` doesn't send conflicting system prompts.

3. **Priority 3 — Fix Lag & Misclassification Hotspots (`App.tsx` & `workshopBuilder.ts`):**
   - Fix `detectPhysicalBuildPrompt` (require verb + noun) and `detectStudioIntent` (check after deterministic handlers).
   - Remove the duplicate `voiceRef.current?.speak(fullReply)` call in `App.tsx:1357` when `onFirstSentence` already triggered speech.
   - Isolate chat message list + streaming state from the outer `App` shell (memoized message list / Zustand or context slice) so streaming tokens don't re-render the 3D stage and sidebar.

4. **Priority 4 — Split `MenuControlCenterWindow.tsx` (5,651 lines) & `App.tsx` (2,553 lines) by Domain:**
   - Extract each Control Center tab (`GeneralTab`, `BrainTab`, `AvatarVoiceTab`, `ToolsTab`, `SettingsTab`) into separate lazy-loaded components to cut bundle parse time, TypeScript check latency, and maintenance risk.
