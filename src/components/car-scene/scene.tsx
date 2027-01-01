"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, MeshReflectorMaterial, PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ModelCar, WHEEL_R } from "./model-car";
import { drawPlate, loadPlateFont, PLATE_H, PLATE_W } from "./plate-canvas";

export type Paint = { color: string; metalness: number; roughness: number };

export type CarSceneProps = {
  /** The registration on the car right now. */
  registration: string;
  paint: Paint;
  /** "drive" rolls the car in and swings round to the plate; "reveal" just swings round. */
  intro?: "drive" | "reveal";
  reducedMotion?: boolean;
  onReady?: () => void;
  /** 0 → 1 as the scene scrolls out of view, for a little parallax. */
  scroll?: React.RefObject<number>;
  /** Push the car down the frame by this share of its height, leaving room for text above. */
  lift?: number;
  /** Camera distance multiplier. */
  zoom?: number;
};

const TARGET = new THREE.Vector3(0, 0.55, 0);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type BrakeLight = { material: THREE.MeshStandardMaterial; base: number };

/** Roll the wheels by the distance travelled. Rolling forwards is a negative turn about the axle (z). */
function rollWheels(wheels: THREE.Group[], travelled: number) {
  for (const wheel of wheels) wheel.rotation.z -= travelled / WHEEL_R;
}

/** 0 is the normal tail light glow, 1 is full brakes. */
function glowBrakeLights(lights: BrakeLight[], amount: number) {
  for (const { material, base } of lights) material.emissiveIntensity = base * (1 + amount * 2.6);
}

function fadePaint(material: THREE.MeshPhysicalMaterial, color: THREE.Color, paint: Paint, t: number) {
  material.color.lerp(color, t);
  material.metalness += (paint.metalness - material.metalness) * t;
  material.roughness += (paint.roughness - material.roughness) * t;
}

// Timeline, in seconds.
const DRIVE = 2.4;
const SWING_START = 2.1;
const SWING = 2.6;
const PLATE_AT = 3.9;

/** Plate textures that redraw themselves when the registration changes, with a rolling transition. */
function usePlateTextures(registration: string, startAt: React.RefObject<number>, time: React.RefObject<number>) {
  const [rear, front] = useMemo(
    () =>
      (["rear", "front"] as const).map((variant) => {
        const canvas = document.createElement("canvas");
        canvas.width = PLATE_W;
        canvas.height = PLATE_H;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 8;
        return { canvas, ctx: canvas.getContext("2d")!, texture, variant };
      }),
    [],
  );
  const state = useRef({ from: "", to: "", started: null as number | null, done: false, blank: false, font: false });

  useEffect(() => {
    let cancelled = false;
    loadPlateFont().then(() => {
      if (cancelled) return;
      Object.assign(state.current, { font: true, started: null, done: false, blank: false });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const s = state.current;
    Object.assign(s, { from: s.to, to: registration, started: null, done: false });
  }, [registration]);

  useFrame(() => {
    const s = state.current;
    if (!s.font) return;
    const now = time.current;
    const draw = (opts: { to: string; from?: string; progress?: number }) => {
      for (const p of [rear, front]) {
        drawPlate(p.ctx, { ...opts, variant: p.variant });
        p.texture.needsUpdate = true;
      }
    };
    if (now < startAt.current) {
      if (!s.blank) draw({ to: " " });
      s.blank = true;
      return;
    }
    if (s.done) return;
    s.started ??= now;
    const progress = clamp01((now - s.started) / 0.9);
    draw({ to: s.to, from: s.from, progress });
    if (progress >= 1) s.done = true;
  });

  useEffect(() => () => [rear, front].forEach((p) => p.texture.dispose()), [rear, front]);
  return { rear: rear.texture, front: front.texture };
}

function blobShadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, "rgba(0,0,0,0.9)");
  g.addColorStop(0.6, "rgba(0,0,0,0.5)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function Rig({ registration, paint, intro = "drive", reducedMotion, onReady, scroll, lift = 0, zoom = 1 }: CarSceneProps) {
  const car = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const brakeLights = useRef<BrakeLight[]>([]);
  const braking = useRef(0);
  const { camera, size, gl } = useThree();
  const time = useRef(0);
  const t0 = useRef<number | null>(null);
  const plateAt = useRef(Infinity);
  const drag = useRef({ active: false, x: 0, offset: 0, velocity: 0 });
  const pointer = useRef({ x: 0, y: 0 });
  const lastX = useRef(0);
  const paintMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: paint.color,
        metalness: paint.metalness,
        roughness: paint.roughness,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.25,
      }),
    // Created once; later paint changes fade in useFrame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const targetPaint = useMemo(() => new THREE.Color(paint.color), [paint.color]);
  const shadow = useMemo(() => blobShadowTexture(), []);

  const { rear, front } = usePlateTextures(registration, plateAt, time);
  const onWheels = useCallback((list: THREE.Group[]) => {
    wheels.current = list;
  }, []);
  const onBrakeLights = useCallback((list: THREE.MeshStandardMaterial[]) => {
    brakeLights.current = list.map((material) => ({ material, base: material.emissiveIntensity }));
  }, []);
  const skipIntro = reducedMotion;

  // Drag anywhere on the canvas to spin the camera round the car, with inertia.
  useEffect(() => {
    const el = gl.domElement;
    const down = (e: PointerEvent) => {
      drag.current.active = true;
      drag.current.x = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.current.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.current.y = ((e.clientY - r.top) / r.height) * 2 - 1;
      if (!drag.current.active) return;
      const dx = e.clientX - drag.current.x;
      drag.current.x = e.clientX;
      drag.current.velocity = dx * 0.006;
      drag.current.offset += dx * 0.006;
    };
    const up = () => {
      drag.current.active = false;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [gl]);

  useEffect(() => {
    onReady?.();
  }, [onReady]);

  useFrame((state, delta) => {
    // Scene time. Long frames are clamped, so the first frame's shader compile can't skip the intro.
    time.current += Math.min(delta, 1 / 30);
    const now = time.current;
    if (t0.current === null) {
      t0.current = now;
      const start = skipIntro ? 0 : intro === "drive" ? PLATE_AT : PLATE_AT - SWING_START;
      plateAt.current = now + start;
    }
    const t = skipIntro ? 100 : now - t0.current + (intro === "reveal" ? SWING_START : 0);

    // Car rolls in from the dark and stops on its mark.
    const d = intro === "drive" ? clamp01(t / DRIVE) : 1;
    const x = lerp(-15, 0, easeOut(d));
    if (car.current) {
      car.current.position.x = x;
      // A touch of nose dive as it brakes.
      const dive = intro === "drive" ? Math.sin(clamp01((t - DRIVE * 0.7) / 0.6) * Math.PI) * 0.012 : 0;
      car.current.rotation.z = -dive;
    }
    const travelled = x - lastX.current;
    lastX.current = x;
    rollWheels(wheels.current, travelled);

    // Brake lights flare as the car pulls up.
    const onBrakes = intro === "drive" && t > DRIVE * 0.55 && t < DRIVE + 0.5 ? 1 : 0;
    braking.current = THREE.MathUtils.damp(braking.current, onBrakes, 8, delta);
    glowBrakeLights(brakeLights.current, braking.current);

    // Paint changes fade rather than snap.
    fadePaint(paintMaterial, targetPaint, paint, 1 - Math.exp(-6 * delta));

    // Camera: low at the front while the car arrives, then a slow swing round to the plate.
    const s = easeInOut(clamp01((t - SWING_START) / SWING));
    const aspect = size.width / size.height;
    const fit = Math.max(1, (aspect < 0.8 ? 1.05 : 1.5) / aspect);
    let az = lerp(0.38, Math.PI - 0.62, s);
    let el = lerp(0.03, 0.085, s);
    const r = lerp(7.4, 6.6, s) * fit * zoom;

    if (!drag.current.active) {
      drag.current.offset += drag.current.velocity;
      drag.current.velocity *= Math.pow(0.9, delta * 60);
    }
    const idle = clamp01((t - SWING_START - SWING) / 1.5);
    const sway = reducedMotion ? 0 : Math.sin((t - SWING_START - SWING) * 0.35) * 0.16 * idle;
    az += drag.current.offset + sway + pointer.current.x * 0.08 * idle;
    el += pointer.current.y * -0.03 * idle + (scroll?.current ?? 0) * 0.18;
    el = Math.min(Math.max(el, 0.02), 0.5);

    camera.position.set(
      TARGET.x + r * Math.cos(el) * Math.cos(az),
      TARGET.y + r * Math.sin(el),
      TARGET.z + r * Math.cos(el) * Math.sin(az),
    );
    camera.lookAt(TARGET);
    // Fog follows the camera distance, so a far-off camera on a phone still sees the car.
    const fog = state.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.near = r * 1.15;
      fog.far = r * 2.1;
    }
    // Shift the picture rather than the camera, so the low, dramatic angle survives.
    const shift = lift + (scroll?.current ?? 0) * 0.12;
    const cam = camera as THREE.PerspectiveCamera;
    if (shift) {
      cam.setViewOffset(size.width, size.height, 0, -size.height * shift, size.width, size.height);
    } else if (cam.view) {
      cam.clearViewOffset();
    }

  });

  return (
    <>
      <ModelCar
        ref={car}
        paint={paintMaterial}
        rearPlate={rear}
        frontPlate={front}
        onWheels={onWheels}
        onBrakeLights={onBrakeLights}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} scale={[5.6, 2.7, 1]} renderOrder={1}>
        <planeGeometry />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={0.85} />
      </mesh>

    </>
  );
}

function Floor({ reflective }: { reflective: boolean }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[60, 60]} />
      {reflective ? (
        <MeshReflectorMaterial
          blur={[400, 120]}
          resolution={1024}
          mixBlur={1}
          mixStrength={30}
          roughness={1}
          depthScale={1.1}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#0c0d0e"
          metalness={0.6}
          mirror={0}
        />
      ) : (
        <meshStandardMaterial color="#0c0d0e" roughness={0.9} />
      )}
    </mesh>
  );
}

/** Studio lighting: soft boxes that the clear coat picks up as long, clean reflections. */
function Studio() {
  return (
    <Environment resolution={256} frames={1}>
      <Lightformer form="rect" intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 3, 1]} />
      <Lightformer form="rect" intensity={1.2} position={[0, 4, -6]} scale={[14, 1.2, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[-7, 1.5, 0]} rotation-y={Math.PI / 2} scale={[10, 1, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[7, 1.5, 0]} rotation-y={-Math.PI / 2} scale={[10, 1, 1]} />
      <Lightformer form="rect" color="#fdd000" intensity={0.8} position={[0, 1, 8]} rotation-y={Math.PI} scale={[8, 0.6, 1]} />
      <Lightformer form="ring" intensity={3} position={[-4, 4, 4]} scale={2} onUpdate={(self) => self.lookAt(0, 0, 0)} />
    </Environment>
  );
}

export default function CarScene(props: CarSceneProps) {
  const [degraded, setDegraded] = useState(false);
  const [visible, setVisible] = useState(true);
  const wrap = useRef<HTMLDivElement>(null);

  // Stop rendering when the scene is off screen.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0">
      <Canvas
        frameloop={visible ? "always" : "never"}
        dpr={degraded ? 1 : [1, 1.75]}
        camera={{ fov: 30, near: 0.1, far: 60, position: [6, 1, 3] }}
        gl={{ antialias: true, powerPreference: "high-performance", alpha: false }}
        style={{ touchAction: "pan-y", cursor: "grab" }}
        aria-hidden
      >
        <color attach="background" args={["#08090a"]} />
        <fog attach="fog" args={["#08090a", 9, 22]} />
        <PerformanceMonitor onDecline={() => setDegraded(true)} flipflops={2}>
          <ambientLight intensity={0.15} />
          <spotLight position={[0, 8, 0]} angle={0.5} penumbra={1} intensity={60} color="#ffffff" />
          <spotLight position={[-6, 3, 4]} angle={0.6} penumbra={1} intensity={30} color="#fff2d6" />
          <Suspense fallback={null}>
            <Rig {...props} />
          </Suspense>
          <Floor reflective={!degraded} />
          <Studio />
          {!degraded && (
            <EffectComposer multisampling={4}>
              <Bloom mipmapBlur luminanceThreshold={1} intensity={0.9} radius={0.7} />
              <Vignette offset={0.25} darkness={0.7} />
              <ToneMapping mode={ToneMappingMode.AGX} />
            </EffectComposer>
          )}
        </PerformanceMonitor>
      </Canvas>
    </div>
  );
}
