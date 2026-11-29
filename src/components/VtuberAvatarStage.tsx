import { DragEvent, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type Avatar3DState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "greeting"
  | "alert"
  | "happy";

interface VtuberAvatarStageProps {
  speaking?: boolean;
  listening?: boolean;
  thinking?: boolean;
  alertActive?: boolean;
  happyActive?: boolean;
  compact?: boolean;
}

export const DEFAULT_HUMAN_GLB = "/assets/avatar/angel_human.glb";
export const CHOREOGRAPHY_62_GLB = "/assets/avatar/robot.glb";

const CLIP_SPEEDS: Record<string, number> = {
  Walk_2: 0.95,
  Jog: 1.05,
  Sprint: 1.15,
  "Turn Left 90": 1.05,
  "Turn Right 90": 1.05,
  "Turn Left 180": 1.05,
  "Turn Right 180": 1.05,
  "Sitting Exit": 1.05,
  Greeting: 1.0,
  "Victory Fist Pump": 1.05,
  Victory: 1.05,
  "Jump Land": 1.1,
  "Land Three Point": 1.1,
  Confused: 1.0,
  Interact: 1.05,
  "Cheer One arm": 1.05,
  "Cheering Two Hands": 1.05,
  "Jumping Jacks": 1.05,
  "Dance Simple": 1.0,
};

const NON_IK_CLIPS = new Set<string>([
  "Sleeping",
  "Kneeling Tired",
  "Meditate",
  "Roll",
  "Death D",
  "Jump air",
  "Jump Land",
  "Land Three Point",
  "Turn Left 90",
  "Turn Right 90",
  "Turn Left 180",
  "Turn Right 180",
  "Walk_2",
  "Jog",
  "Sprint",
  "Greeting",
  "Sitting Enter",
  "Sitting Exit",
]);

export function emitCompanionClip(clip: string, once = true) {
  window.dispatchEvent(new CustomEvent("angel-avatar-clip", { detail: { clip, once } }));
}

function detectSpeechGesture(text?: string): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  if (/\b(success|done|complete|passed|victory|awesome|great|நன்றி|முடிந்தது)\b/i.test(lower)) {
    return "Cheering Two Hands";
  }
  if (/\b(no|cannot|error|failed|blocked|warning|முடியாது|தவறு)\b/i.test(lower)) {
    return "Reject";
  }
  if (/\b(yes|sure|okay|agreed|சரி|ஆமாம்)\b/i.test(lower)) {
    return "Yes";
  }
  return "Head Nod";
}

function disposeSceneResources(root: THREE.Object3D | null) {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (!mat) continue;
      const anyMat = mat as any;
      ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"].forEach((k) => {
        if (anyMat[k] && typeof anyMat[k].dispose === "function") {
          anyMat[k].dispose();
        }
      });
      if (typeof mat.dispose === "function") mat.dispose();
    }
  });
}

export function VtuberAvatarStage({
  speaking = false,
  listening = false,
  thinking = false,
  alertActive = false,
  happyActive = false,
  compact = false,
}: VtuberAvatarStageProps) {
  const glbHostRef = useRef<HTMLDivElement>(null);

  const [glbSrc, setGlbSrc] = useState<string>(() => {
    return localStorage.getItem("angel_custom_avatar_glb") || DEFAULT_HUMAN_GLB;
  });
  const [glbReady, setGlbReady] = useState<boolean>(false);
  const [activeClipLabel, setActiveClipLabel] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const [speechEventActive, setSpeechEventActive] = useState(false);
  const [speechPreviewText, setSpeechPreviewText] = useState<string | null>(null);
  const [startupGreeting, setStartupGreeting] = useState(true);

  const gazeTargetRef = useRef({ x: 0, y: 0 });
  const gazeSmoothRef = useRef({ x: 0, y: 0 });
  const activeStateRef = useRef<Avatar3DState>("idle");
  const playClipRef = useRef<((name: string, once?: boolean) => void) | null>(null);
  const pendingClipRef = useRef<{ name: string; once: boolean } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setStartupGreeting(false), 2800);
    return () => clearTimeout(t);
  }, []);

  // Hot-swap .glb source on preset or custom upload
  useEffect(() => {
    const onGlbUpdate = () => {
      setGlbSrc(localStorage.getItem("angel_custom_avatar_glb") || DEFAULT_HUMAN_GLB);
    };
    const u1 = listen("angel-custom-avatar-updated", onGlbUpdate);
    const u2 = listen("angel-custom-avatar-changed", onGlbUpdate);
    window.addEventListener("angel-custom-avatar-updated", onGlbUpdate);
    window.addEventListener("angel-avatar-preset-changed", onGlbUpdate);
    return () => {
      u1.then((f) => f());
      u2.then((f) => f());
      window.removeEventListener("angel-custom-avatar-updated", onGlbUpdate);
      window.removeEventListener("angel-avatar-preset-changed", onGlbUpdate);
    };
  }, []);

  // Listen for direct clip triggers (Mood Reactor, Focus Coach, File Drop)
  useEffect(() => {
    const onClip = (e: any) => {
      const clipName = e?.detail?.clip;
      const once = e?.detail?.once !== false;
      if (clipName) {
        if (playClipRef.current) {
          playClipRef.current(clipName, once);
        } else {
          pendingClipRef.current = { name: clipName, once };
        }
      }
    };
    window.addEventListener("angel-avatar-clip", onClip);
    return () => window.removeEventListener("angel-avatar-clip", onClip);
  }, []);

  // 3D-Only Stage: 62-Clip Animation Mixer + ARKit Blendshapes + Relaxed Arms + Non-IK Guard
  useEffect(() => {
    const host = glbHostRef.current;
    if (!host) return;

    let disposed = false;
    setGlbReady(false);

    const width = compact ? 220 : 320;
    const height = compact ? 250 : 390;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 50);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1.15);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
    keyLight.position.set(1.2, 2.2, 2.0);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-1.5, 1.8, -1.4);
    scene.add(rimLight);

    const morphMeshes: THREE.Mesh[] = [];
    const bones: Record<string, THREE.Object3D> = {};
    const restQuat: Record<string, THREE.Quaternion> = {};
    const relaxedArmEuler: Record<string, { rx: number; ry: number; rz: number }> = {};
    let modelRoot: THREE.Object3D | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    const actions: Record<string, THREE.AnimationAction> = {};
    let activeAction: THREE.AnimationAction | null = null;
    let activeClipName = "";
    let isSitting = false;

    const getIdleClipName = (): string => {
      if (isSitting && actions["Sitting Idle"]) return "Sitting Idle";
      if (actions["Idle Subtle"]) return "Idle Subtle";
      if (actions["Sitting Idle"]) return "Sitting Idle";
      const firstIdle = Object.keys(actions).find((k) => k.toLowerCase().includes("idle"));
      return firstIdle || Object.keys(actions)[0] || "";
    };

    const playClip = (name: string, once = false) => {
      if (!mixer || !actions[name]) return;
      const next = actions[name];
      if (activeAction === next && !once) return;

      const globalSpeed = Math.max(
        0.25,
        Math.min(2.0, parseFloat(localStorage.getItem("angel_avatar_speed") || "1.0") || 1.0)
      );
      const baseSpeed = CLIP_SPEEDS[name] ?? 1.0;

      next.reset();
      next.setEffectiveTimeScale(baseSpeed * globalSpeed);
      next.setEffectiveWeight(1);
      if (once) {
        next.setLoop(THREE.LoopOnce, 1);
        next.clampWhenFinished = true;
      } else {
        next.setLoop(THREE.LoopRepeat, Infinity);
        next.clampWhenFinished = false;
      }

      if (name.startsWith("Sitting")) isSitting = name !== "Sitting Exit";

      if (activeAction && activeAction !== next) {
        activeAction.crossFadeTo(next, 0.3, true);
      }
      next.play();
      activeAction = next;
      activeClipName = name;
      setActiveClipLabel(name);
    };

    playClipRef.current = playClip;

    const loader = new GLTFLoader();
    loader.load(
      glbSrc,
      (gltf) => {
        if (disposed) {
          disposeSceneResources(gltf.scene);
          return;
        }
        modelRoot = gltf.scene;

        const matchBone = (raw: string): string | null => {
          const n = raw.replace(/^mixamorig[:_]?/i, "");
          if (n === "Head" || n === "Neck" || n === "LeftEye" || n === "RightEye" || n === "Spine" || n === "Spine1") {
            return n;
          }
          if (/^(LeftShoulder|clavicle_l|Shoulder_L)$/i.test(n)) return "LeftShoulder";
          if (/^(RightShoulder|clavicle_r|Shoulder_R)$/i.test(n)) return "RightShoulder";
          if (/^(LeftArm|LeftUpperArm|upperarm_l|UpperArm_L)$/i.test(n)) return "LeftArm";
          if (/^(RightArm|RightUpperArm|upperarm_r|UpperArm_R)$/i.test(n)) return "RightArm";
          if (/^(LeftForeArm|LeftLowerArm|lowerarm_l|LowerArm_L)$/i.test(n)) return "LeftForeArm";
          if (/^(RightForeArm|RightLowerArm|lowerarm_r|LowerArm_R)$/i.test(n)) return "RightForeArm";
          return null;
        };

        modelRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
            morphMeshes.push(mesh);
          }
          const mapped = matchBone(obj.name);
          if (mapped && !bones[mapped]) {
            bones[mapped] = obj;
            restQuat[mapped] = obj.quaternion.clone();
          }
        });

        // Compute natural downward resting pose on arm & shoulder bones so arms never stay raised
        const computeRelaxedArm = (armKey: "LeftArm" | "RightArm", foreKey: "LeftForeArm" | "RightForeArm") => {
          const arm = bones[armKey];
          const rq = restQuat[armKey];
          if (!arm || !rq) return;
          const probe = bones[foreKey] || arm.children[0];
          const wp = new THREE.Vector3();
          const testRot = (rz: number) => {
            arm.quaternion.copy(rq).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0, rz)));
            arm.updateMatrixWorld(true);
            if (probe) {
              probe.getWorldPosition(wp);
              return wp.y;
            }
            const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(arm.getWorldQuaternion(new THREE.Quaternion()));
            return axis.y;
          };
          const yPos = testRot(1.22);
          const yNeg = testRot(-1.22);
          const chosenRz = yNeg < yPos ? -1.22 : 1.22;
          relaxedArmEuler[armKey] = { rx: 0.05, ry: 0, rz: chosenRz };
          arm.quaternion.copy(rq).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0, chosenRz)));
          arm.updateMatrixWorld(true);
        };

        const hasClips = Boolean(gltf.animations && gltf.animations.length > 0);
        if (!hasClips) {
          computeRelaxedArm("LeftArm", "LeftForeArm");
          computeRelaxedArm("RightArm", "RightForeArm");
        }

        // Normalize & frame full body (head to feet) inside stage with comfortable margin
        const box = new THREE.Box3().setFromObject(modelRoot);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const targetHeight = 1.65;
        const scale = size.y > 0.01 ? targetHeight / size.y : 1;
        modelRoot.scale.setScalar(scale);
        modelRoot.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        modelRoot.updateMatrixWorld(true);

        const fittedBox = new THREE.Box3().setFromObject(modelRoot);
        const fittedSize = new THREE.Vector3();
        const fittedCenter = new THREE.Vector3();
        fittedBox.getSize(fittedSize);
        fittedBox.getCenter(fittedCenter);
        const vFovRad = THREE.MathUtils.degToRad(camera.fov);
        const aspect = width / height;
        const distH = (fittedSize.y * 0.58) / Math.tan(vFovRad / 2);
        const distW = (fittedSize.x * 0.65) / (Math.tan(vFovRad / 2) * aspect);
        const camDist = Math.max(distH, distW, 2.4);
        camera.position.set(0, fittedCenter.y + fittedSize.y * 0.02, fittedCenter.z + camDist);
        camera.lookAt(0, fittedCenter.y, fittedCenter.z);
        camera.updateProjectionMatrix();

        if (hasClips) {
          mixer = new THREE.AnimationMixer(modelRoot);
          for (const clip of gltf.animations) {
            actions[clip.name] = mixer.clipAction(clip);
          }
          mixer.addEventListener("finished", () => {
            const idleName = getIdleClipName();
            if (idleName && activeClipName !== idleName) {
              playClip(idleName, false);
            }
          });
          const pending = pendingClipRef.current;
          if (pending && actions[pending.name]) {
            playClip(pending.name, pending.once);
            pendingClipRef.current = null;
          } else {
            const initial = actions["Greeting"] ? "Greeting" : getIdleClipName();
            if (initial) {
              playClip(initial, initial === "Greeting");
            }
          }
        }

        scene.add(modelRoot);
        setGlbReady(true);
      },
      undefined,
      () => {
        if (!disposed) setGlbReady(false);
      }
    );

    const setMorph = (name: string, val: number) => {
      for (const m of morphMeshes) {
        const idx = m.morphTargetDictionary?.[name];
        if (idx !== undefined && m.morphTargetInfluences) {
          m.morphTargetInfluences[idx] = THREE.MathUtils.lerp(m.morphTargetInfluences[idx], val, 0.35);
        }
      }
    };

    let rafId = 0;
    let prevMs = performance.now();
    const startMs = prevMs;
    let nextBlinkAt = 2.6;
    let jawSmooth = 0;
    let ikWeight = 1;
    const tempEuler = new THREE.Euler();
    const tempQuat = new THREE.Quaternion();
    const targetQuat = new THREE.Quaternion();

    const tick = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      const dtSec = Math.min(0.05, (now - prevMs) / 1000);
      prevMs = now;
      const t = (now - startMs) / 1000;
      const st = activeStateRef.current;

      // Update gaze smoothing
      gazeSmoothRef.current.x += (gazeTargetRef.current.x - gazeSmoothRef.current.x) * 0.1;
      gazeSmoothRef.current.y += (gazeTargetRef.current.y - gazeSmoothRef.current.y) * 0.1;

      if (mixer) {
        mixer.update(dtSec);
        if (st === "speaking") {
          const talkClip = isSitting && actions["Sitting Talking"] ? "Sitting Talking" : actions["Idle Talking"] ? "Idle Talking" : "";
          if (talkClip && activeClipName !== talkClip && !NON_IK_CLIPS.has(activeClipName)) {
            playClip(talkClip, false);
          }
        } else if (activeClipName === "Sitting Talking" || activeClipName === "Idle Talking") {
          const idleClip = getIdleClipName();
          if (idleClip) playClip(idleClip, false);
        }
      }

      // 1. Natural Periodic Eye Blinking (~every 3.5s)
      let blinkTarget = 0;
      if (t >= nextBlinkAt) {
        const dt = t - nextBlinkAt;
        if (dt < 0.18) {
          blinkTarget = Math.sin((dt / 0.18) * Math.PI);
        } else {
          nextBlinkAt = t + 3.2 + Math.random() * 1.4;
        }
      }
      setMorph("eyeBlinkLeft", blinkTarget);
      setMorph("eyeBlinkRight", blinkTarget);

      // 2. Speech-Reactive Lip-Sync (jawOpen, mouthFunnel, mouthSmileLeft/Right)
      const isTalk = st === "speaking";
      const targetJaw = isTalk ? 0.12 + 0.44 * (0.5 + 0.5 * Math.sin(t * 16.5) * Math.cos(t * 7.2)) : 0;
      const targetFunnel = isTalk ? 0.08 + 0.18 * (0.5 + 0.5 * Math.sin(t * 11.3)) : 0;
      const targetSmile = st === "happy" || st === "greeting" ? 0.35 : isTalk ? 0.16 : 0.08;
      jawSmooth = THREE.MathUtils.lerp(jawSmooth, targetJaw, 0.32);

      setMorph("jawOpen", jawSmooth);
      setMorph("mouthFunnel", targetFunnel);
      setMorph("mouthSmileLeft", targetSmile);
      setMorph("mouthSmileRight", targetSmile);

      // 3. Non-IK Clip Guard + Gentle Breathing, Relaxed Arms & Smooth Cursor Eye/Head Tracking
      const guardActive = NON_IK_CLIPS.has(activeClipName);
      ikWeight = THREE.MathUtils.lerp(ikWeight, guardActive ? 0 : 1, 0.12);

      const gx = THREE.MathUtils.clamp(gazeSmoothRef.current.x, -1, 1);
      const gy = THREE.MathUtils.clamp(gazeSmoothRef.current.y, -1, 1);
      const breathe = Math.sin(t * 2.1);

      const applyBoneOffset = (boneName: string, rx: number, ry: number, rz: number, scaleByIk = true) => {
        const b = bones[boneName];
        const rq = restQuat[boneName];
        if (!b || !rq) return;
        const w = scaleByIk ? ikWeight : 1;
        tempEuler.set(rx * w, ry * w, rz * w);
        tempQuat.setFromEuler(tempEuler);
        targetQuat.copy(rq).multiply(tempQuat);
        b.quaternion.slerp(targetQuat, 0.25);
      };

      if (!mixer) {
        applyBoneOffset("Spine", breathe * 0.015, 0, 0, false);
        applyBoneOffset("Spine1", breathe * 0.018, 0, 0, false);
        applyBoneOffset("LeftShoulder", 0, 0, breathe * 0.01, false);
        applyBoneOffset("RightShoulder", 0, 0, -breathe * 0.01, false);
        const lRelax = relaxedArmEuler.LeftArm || { rx: 0.05, ry: 0, rz: -1.22 };
        const rRelax = relaxedArmEuler.RightArm || { rx: 0.05, ry: 0, rz: 1.22 };
        applyBoneOffset("LeftArm", lRelax.rx, lRelax.ry, lRelax.rz + Math.sin(t * 1.4) * 0.015, false);
        applyBoneOffset("RightArm", rRelax.rx, rRelax.ry, rRelax.rz - Math.sin(t * 1.4) * 0.015, false);
        applyBoneOffset("LeftForeArm", 0.14, 0, 0, false);
        applyBoneOffset("RightForeArm", 0.14, 0, 0, false);
      }

      if (ikWeight > 0.01) {
        const thinkTilt = st === "thinking" ? -0.09 : 0;
        applyBoneOffset("Neck", gy * 0.06, gx * 0.12, 0);
        applyBoneOffset(
          "Head",
          gy * 0.12 + (isTalk ? Math.sin(t * 5) * 0.02 : 0),
          gx * 0.22 + Math.sin(t * 0.8) * 0.025,
          thinkTilt
        );
        applyBoneOffset("LeftEye", gy * 0.12, gx * 0.18, 0);
        applyBoneOffset("RightEye", gy * 0.12, gx * 0.18, 0);
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      playClipRef.current = null;
      cancelAnimationFrame(rafId);
      if (mixer) mixer.stopAllAction();
      disposeSceneResources(modelRoot);
      renderer.dispose();
      host.innerHTML = "";
    };
  }, [glbSrc, compact]);

  // Listen to speech events
  useEffect(() => {
    const onSpeechStart = (payloadText?: string) => {
      setSpeechEventActive(true);
      if (payloadText) setSpeechPreviewText(payloadText);
      const gesture = detectSpeechGesture(payloadText);
      if (gesture && playClipRef.current) {
        playClipRef.current(gesture, true);
      }
    };
    const onSpeechEnd = () => {
      setSpeechEventActive(false);
      setSpeechPreviewText(null);
    };

    const unlistenStart = listen<{ text?: string }>("angel-speech-start", (e) => onSpeechStart(e.payload?.text));
    const unlistenEnd = listen("angel-speech-end", onSpeechEnd);
    const onWinSpeechStart = (e: any) => onSpeechStart(e?.detail?.text);
    window.addEventListener("angel-speech-start", onWinSpeechStart);
    window.addEventListener("angel-speech-end", onSpeechEnd);

    return () => {
      unlistenStart.then((f) => f());
      unlistenEnd.then((f) => f());
      window.removeEventListener("angel-speech-start", onWinSpeechStart);
      window.removeEventListener("angel-speech-end", onSpeechEnd);
    };
  }, []);

  // Track pointer position smoothly across viewport
  useEffect(() => {
    const onPointerMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      gazeTargetRef.current = { x: nx, y: ny };
    };
    window.addEventListener("mousemove", onPointerMove, { passive: true });
    return () => window.removeEventListener("mousemove", onPointerMove);
  }, []);

  const activeState: Avatar3DState = alertActive
    ? "alert"
    : speaking || speechEventActive
    ? "speaking"
    : listening
    ? "listening"
    : thinking
    ? "thinking"
    : happyActive
    ? "happy"
    : startupGreeting
    ? "greeting"
    : "idle";

  useEffect(() => {
    activeStateRef.current = activeState;
  }, [activeState]);

  const handleDropFile = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    playClipRef.current?.("Interact", true);
    let previewText = "";
    if (file.size < 256 * 1024 && /\.(txt|md|json|ts|tsx|js|jsx|rs|toml|css|html|csv)$/i.test(file.name)) {
      try {
        previewText = (await file.text()).slice(0, 1200);
      } catch {}
    }
    window.dispatchEvent(
      new CustomEvent("angel-avatar-file-dropped", {
        detail: { fileName: file.name, sizeBytes: file.size, type: file.type || "unknown", previewText },
      })
    );
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDropFile}
      className={`relative w-full h-full flex flex-col items-center justify-end select-none overflow-visible ${
        dragOver ? "ring-2 ring-cyan-400/70 rounded-2xl bg-cyan-500/10" : ""
      }`}
    >
      {speechPreviewText && !compact && (
        <div className="mb-1.5 max-w-[260px] px-3 py-1.5 rounded-2xl bg-slate-950/90 border border-cyan-400/50 backdrop-blur-xl text-[11px] text-cyan-100 text-center shadow-lg">
          {speechPreviewText}
        </div>
      )}

      <div
        ref={glbHostRef}
        style={{
          width: compact ? 220 : 320,
          height: compact ? 250 : 390,
        }}
        className="block pointer-events-none"
      />

      <div className="z-20 mt-0.5 px-3 py-0.5 rounded-full bg-slate-950/85 border border-white/15 backdrop-blur-xl text-[10px] font-bold tracking-widest uppercase text-cyan-200 flex items-center gap-1.5 shadow-lg">
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            activeState === "speaking"
              ? "bg-emerald-400 animate-ping"
              : activeState === "listening"
              ? "bg-rose-400 animate-ping"
              : activeState === "alert"
              ? "bg-amber-400 animate-ping"
              : activeState === "thinking"
              ? "bg-purple-400 animate-pulse"
              : "bg-cyan-400"
          }`}
        />
        <span>ANGEL • {glbReady && activeClipLabel ? activeClipLabel : activeState}</span>
      </div>
    </div>
  );
}
