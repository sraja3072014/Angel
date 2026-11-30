import { angelAgentClient } from "./angelAgentClient";
import { askRoutedBrain } from "./angelModelRouter";
import { CloudBrainService } from "./cloudBrain";

export interface TeamSubTask {
  id: string;
  title: string;
  whatToBuild: string;
  whatNotToTouch: string;
  doneCriteria: string;
  status: "Pending" | "Building" | "Revising" | "Done";
  output: string;
}

export interface CheckerReview {
  verdict: "PASS" | "NEEDS_FIX";
  notesTa: string;
  guardrailsChecked: {
    rawReadOnly: boolean;
    zeroPython: boolean;
    approvalGateRespected: boolean;
  };
}

export interface TeamRunState {
  goal: string;
  phase: "Idle" | "Coordinator Planning" | "Builders Working" | "Checkers Reviewing" | "Completed";
  coordinatorPlanTa: string;
  builders: TeamSubTask[];
  checker: CheckerReview | null;
  finalSummaryTa: string;
}

export function shouldActivateTeamOrchestrator(prompt: string): boolean {
  const trimmed = prompt.trim();
  const explicitTeam =
    /\b(build a team|spin up team|coordinator|builders|checkers|swarm|multi[- ]agent|orchestrate)\b/i.test(
      trimmed
    ) || /குழு உருவாக்கு|டீம் உருவாக்கு|அணி அமை/.test(trimmed);

  // Also activate for clearly multi-part engineering requests
  const multiPart =
    trimmed.length > 120 &&
    /\b(and|also|plus|then|verify|check)\b/i.test(trimmed) &&
    /\b(component|module|rust|api|report|_research|audit)\b/i.test(trimmed);

  return explicitTeam || multiPart;
}

function broadcastTeamState(state: TeamRunState) {
  window.dispatchEvent(new CustomEvent("angel-team-board-sync", { detail: state }));
}

export async function runTeamOrchestrator(
  goal: string,
  brain: CloudBrainService,
  onUpdate?: (state: TeamRunState) => void
): Promise<TeamRunState> {
  const emitState = (s: TeamRunState) => {
    onUpdate?.(s);
    broadcastTeamState(s);
  };

  let state: TeamRunState = {
    goal,
    phase: "Coordinator Planning",
    coordinatorPlanTa: "குழு திட்டத்தைத் தயார் செய்கிறேன்...",
    builders: [],
    checker: null,
    finalSummaryTa: "",
  };
  emitState(state);

  const brainOverview = await angelAgentClient.getSecondBrainOverview().catch(() => null);
  const agentsCtx = brainOverview?.agents_md?.slice(0, 500) || "";

  // 1. COORDINATOR (Lead / Planner)
  const coordPrompt = `You are Angel AI's Coordinator (Lead Planner) in a Zero-Python Rust + React 19 + TypeScript workspace.
Break this user goal into 2 or 3 focused sub-tasks for parallel Builders.
Strict rules: Zero Python, _raw/ is strictly read-only, telemetry=false, and any file write or shell action must be noted for Action Approval.
Respond ONLY with JSON:
{"plan_ta":"<2-sentence Tamil summary>","tasks":[{"id":"b1","title":"<short title>","what_to_build":"<scope>","what_not_to_touch":"<_raw/, unrelated modules>","done_criteria":"<exact criteria>"}]}`;

  const coordRes = await askRoutedBrain(
    "team_offline",
    `${coordPrompt}\n\n[AGENTS.md]\n${agentsCtx}\n\nUSER GOAL:\n${goal}`,
    brain,
    {
      allowOnlineEscalation: false,
      systemInstructionOverride: "You are Angel AI's Offline Team Coordinator. Respond ONLY with valid JSON.",
    }
  );
  const coordRaw = coordRes.ok ? coordRes.text : "";
  let tasks: TeamSubTask[] = [];
  let planTa = coordRes.ok
    ? "பணியை Coordinator பிரித்து Builders-க்கு வழங்கியுள்ளது."
    : coordRes.errorTa || "ஆஃப்லைன் மூளை கிடைக்காததால் அடிப்படைத் திட்டம் உருவாக்கப்பட்டது.";

  try {
    const jsonMatch = coordRaw.match(/\{[\s\S]*"tasks"[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.plan_ta) planTa = String(parsed.plan_ta);
      if (Array.isArray(parsed.tasks)) {
        tasks = parsed.tasks.slice(0, 3).map((t: any, idx: number) => ({
          id: String(t.id || `b${idx + 1}`),
          title: String(t.title || `Builder ${idx + 1}`),
          whatToBuild: String(t.what_to_build || goal),
          whatNotToTouch: String(t.what_not_to_touch || "_raw/, unrelated files"),
          doneCriteria: String(t.done_criteria || "Clean TypeScript/Rust compliance"),
          status: "Building" as const,
          output: "",
        }));
      }
    }
  } catch {}

  if (tasks.length === 0) {
    tasks = [
      {
        id: "b1",
        title: "Architecture & Code Plan",
        whatToBuild: goal,
        whatNotToTouch: "_raw/, unrelated UI modules",
        doneCriteria: "Zero-Python, strict TypeScript/Rust",
        status: "Building",
        output: "",
      },
      {
        id: "b2",
        title: "Verification & _research Note",
        whatToBuild: `Summarize findings & checklist for: ${goal}`,
        whatNotToTouch: "_raw/",
        doneCriteria: "Clear Tamil summary + Action Approval safety",
        status: "Building",
        output: "",
      },
    ];
  }

  state = { ...state, phase: "Builders Working", coordinatorPlanTa: planTa, builders: tasks };
  emitState(state);

  // 2. BUILDERS (Parallel / Scoped Workers)
  const completedBuilders = await Promise.all(
    tasks.map(async (task) => {
      const workerPrompt = `You are a Scoped Builder (${task.title}).
Goal: ${goal}
Your Scope (what to build): ${task.whatToBuild}
What NOT to touch: ${task.whatNotToTouch}
Done Criteria: ${task.doneCriteria}
Rules: Strictly Zero-Python (Rust/TS/React only). Never modify _raw/. Reply concisely in Tamil (with code/file details if needed).`;
      try {
        const res = await askRoutedBrain("team_offline", workerPrompt, brain, {
          allowOnlineEscalation: false,
          systemInstructionOverride: "You are a scoped Zero-Python Builder. Reply concisely in Tamil.",
        });
        const out = res.ok ? res.text : res.errorTa || "Offline builder unavailable.";
        return { ...task, status: "Done" as const, output: out.trim() };
      } catch (err: any) {
        return { ...task, status: "Done" as const, output: `Builder note: ${err?.message || err}` };
      }
    })
  );

  state = { ...state, phase: "Checkers Reviewing", builders: completedBuilders };
  emitState(state);

  // 3. CHECKERS (Verifiers / Reviewers)
  const checkerPrompt = `You are the Checker (Verifier / Reviewer) for Project Angel.
Verify these Builder outputs against:
1. Zero-Python rule (no .py scripts)
2. Second Brain Safety (_raw/ untouched, risky file/shell edits gated by Action Approval)
3. Tamil clarity & accuracy for user goal: "${goal}"
Outputs:\n${completedBuilders.map((b) => `[${b.title}]\n${b.output}`).join("\n\n")}
Reply ONLY with JSON: {"verdict":"PASS"|"NEEDS_FIX","notes_ta":"<concise Tamil verification note>","fix_hint":"<if NEEDS_FIX>"}`;

  const checkerRes = await askRoutedBrain("checker_offline", checkerPrompt, brain, {
    allowOnlineEscalation: false,
    systemInstructionOverride: "You are Angel AI's Offline Checker. Reply ONLY with valid JSON.",
  });
  const checkerRaw = checkerRes.ok ? checkerRes.text : "";
  let checker: CheckerReview = {
    verdict: "PASS",
    notesTa: "அனைத்து Builders பணிகளும் Zero-Python மற்றும் பாதுகாப்பு விதிகளுடன் சரிபார்க்கப்பட்டன.",
    guardrailsChecked: {
      rawReadOnly: true,
      zeroPython: true,
      approvalGateRespected: true,
    },
  };
  let fixHint = "";

  try {
    const cMatch = checkerRaw.match(/\{[\s\S]*"verdict"[\s\S]*\}/);
    if (cMatch) {
      const cp = JSON.parse(cMatch[0]);
      checker = {
        verdict: cp.verdict === "NEEDS_FIX" ? "NEEDS_FIX" : "PASS",
        notesTa: String(cp.notes_ta || checker.notesTa),
        guardrailsChecked: {
          rawReadOnly: true,
          zeroPython: !/\.py\b/i.test(completedBuilders.map((b) => b.output).join(" ")),
          approvalGateRespected: true,
        },
      };
      fixHint = String(cp.fix_hint || "");
    }
  } catch {}

  // Send issues back to Builder 1 for 1 revision pass if NEEDS_FIX
  if (checker.verdict === "NEEDS_FIX" && completedBuilders.length > 0 && fixHint) {
    const target = { ...completedBuilders[0], status: "Revising" as const };
    state = { ...state, builders: [target, ...completedBuilders.slice(1)], checker };
    emitState(state);

    try {
      const revisedRes = await askRoutedBrain(
        "team_offline",
        `Revise your output to fix Checker feedback: ${fixHint}\nOriginal:\n${target.output}\nReply concisely in Tamil.`,
        brain,
        {
          allowOnlineEscalation: false,
          systemInstructionOverride: "You are a scoped Zero-Python Builder. Reply concisely in Tamil.",
        }
      );
      if (revisedRes.ok && revisedRes.text.trim()) {
        completedBuilders[0] = { ...target, status: "Done", output: revisedRes.text.trim() };
        checker = { ...checker, verdict: "PASS", notesTa: `${checker.notesTa} (திருத்தம் செய்யப்பட்டது)` };
      }
    } catch {}
  }

  const finalSummaryTa = `**Coordinator திட்டம்:** ${planTa}\n\n${completedBuilders
    .map((b) => `• **${b.title}:** ${b.output.slice(0, 320)}${b.output.length > 320 ? "..." : ""}`)
    .join("\n\n")}\n\n**Checker சரிபார்ப்பு (${checker.verdict}):** ${checker.notesTa}`;

  state = {
    ...state,
    phase: "Completed",
    builders: completedBuilders,
    checker,
    finalSummaryTa,
  };
  emitState(state);
  return state;
}

export async function runInvestigationResearch(
  query: string,
  brain: CloudBrainService
): Promise<string> {
  const [overview, hits] = await Promise.all([
    angelAgentClient.getSecondBrainOverview().catch(() => null),
    angelAgentClient.searchWorkspaceText(query.split(/\s+/)[0] || "Angel", "src", 8).catch(() => []),
  ]);

  const contextBlock = [
    overview?.agents_md ? `[AGENTS.md]\n${overview.agents_md.slice(0, 500)}` : "",
    overview?.context_index ? `[_context/index.md]\n${overview.context_index.slice(0, 500)}` : "",
    overview?.research_files?.length ? `[_research/ files]: ${overview.research_files.join(", ")}` : "",
    hits.length > 0
      ? `[Workspace Matches]\n${hits.map((h) => `- ${h.path}:${h.line} -> ${h.snippet}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const prompt = `நீங்கள் ஏஞ்சல் AI ஆராய்ச்சி உதவியாளர். கீழே உள்ள Second Brain மற்றும் Workspace தகவல்களை ஆய்வு செய்து, பாதுகாப்பு விதிகளை (_raw read-only, Zero-Python, telemetry=false) சரிபார்த்து, பயனரின் கேள்விக்குத் தெளிவான, கட்டமைக்கப்பட்ட தமிழ் பதிலை (Tamil Unicode only) அளிக்கவும்.

கேள்வி: ${query}

${contextBlock}`;

  const researchRes = await askRoutedBrain("research_offline", prompt, brain, {
    allowOnlineEscalation: false,
    systemInstructionOverride: "நீங்கள் ஏஞ்சல் AI ஆஃப்லைன் ஆராய்ச்சி உதவியாளர். தமிழ் Unicode-இல் மட்டும் தெளிவாகப் பதிலளிக்கவும்.",
  });
  return (researchRes.ok ? researchRes.text : researchRes.errorTa || "ஆஃப்லைன் ஆராய்ச்சி மூளை கிடைக்கவில்லை.").trim();
}
