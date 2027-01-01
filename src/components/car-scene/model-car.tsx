"use client";

import { useGLTF } from "@react-three/drei";
import { forwardRef, useEffect, useMemo } from "react";
import * as THREE from "three";

// BMW M4 Convertible (F83), converted from OBJ to a meshopt-compressed GLB, already in
// metres with the nose towards +x and the tyres on the ground (y = 0).
export const MODEL_URL = "/models/bmw-m4-convertible.glb";
export const WHEEL_R = 0.332;

type Category =
  | "paint"
  | "glass"
  | "lensFront"
  | "lensRear"
  | "lightFront"
  | "lightRear"
  | "plateLight"
  | "tyre"
  | "rim"
  | "rimLip"
  | "rotor"
  | "cap"
  | "caliper"
  | "bracket"
  | "chrome"
  | "trim"
  | "interior"
  | "leather"
  | "grey"
  | "mBlue"
  | "red";

/** Which part of the car a mesh is, from the names the model came with. */
function categorise(name: string): Category {
  const n = name.replace(/^Meshes/, "").toLowerCase();
  if (n === "rr1") return "lightRear";
  if (n.includes("paint") || n === "r1") return "paint";
  if (n.startsWith("gum")) return "tyre";
  if (n.startsWith("rotor")) return "rotor";
  if (n.startsWith("silver")) return "rimLip";
  if (n === "blue0011") return "mBlue";
  if (n.startsWith("blue")) return "cap";
  if (/^black(0021|0031|0041|11)$/.test(n)) return "rim";
  if (/^black00[5-7]1$/.test(n)) return "bracket";
  if (/^chrome00[1-4]1$/.test(n)) return "caliper";
  if (n === "chrome1") return "chrome";
  if (n === "redglass1") return "lensRear";
  if (n === "clearglass0031") return "lensFront";
  if (n === "clearglass0011" || n === "lights00321") return "plateLight";
  if (n.includes("glass") || n.includes("windows")) return "glass";
  if (/^lights(0081|0101|0111|0121)$/.test(n)) return "lightFront";
  if (/^lights(00611|00221)$/.test(n)) return "lightRear";
  if (n.startsWith("lights0091")) return "trim";
  if (n.startsWith("lights")) return "chrome";
  if (n.startsWith("int")) return "interior";
  if (n === "white1") return "leather";
  if (n === "grey1") return "grey";
  if (n === "red1") return "red";
  return "trim";
}

const SPINS = new Set<Category>(["tyre", "rim", "rimLip", "rotor", "cap"]);

function makeMaterials(paint: THREE.Material) {
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const phys = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);
  const chrome = std({ color: "#e4e6ea", metalness: 1, roughness: 0.08 });
  return {
    paint,
    glass: phys({
      color: "#07090c",
      metalness: 0,
      roughness: 0.02,
      transparent: true,
      opacity: 0.38,
      envMapIntensity: 2.5,
      depthWrite: false,
    }),
    lensFront: phys({ color: "#ffffff", roughness: 0, transparent: true, opacity: 0.14, envMapIntensity: 3, depthWrite: false }),
    // Dark smoked lens over the L-shaped light guides.
    lensRear: phys({
      color: "#4a0006",
      emissive: "#ff0818",
      emissiveIntensity: 0.22,
      roughness: 0.06,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.93,
    }),
    lightFront: std({ color: "#ffffff", emissive: "#e3ecff", emissiveIntensity: 2.2, roughness: 0.25, metalness: 0.3, toneMapped: false }),
    lightRear: std({ color: "#2a0003", emissive: "#ff0c16", emissiveIntensity: 3.2, roughness: 0.3, toneMapped: false }),
    plateLight: std({ color: "#ffffff", emissive: "#fff5dd", emissiveIntensity: 1.6, toneMapped: false }),
    tyre: std({ color: "#111112", roughness: 0.88, metalness: 0 }),
    rim: std({ color: "#2a2c31", metalness: 0.9, roughness: 0.3 }),
    rimLip: chrome,
    rotor: std({ color: "#5c5f65", metalness: 0.85, roughness: 0.42 }),
    cap: std({ color: "#1f5fc4", metalness: 0.4, roughness: 0.3 }),
    // M compound brakes come with blue calipers.
    caliper: phys({ color: "#1b48a6", metalness: 0.25, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }),
    bracket: std({ color: "#18191b", metalness: 0.5, roughness: 0.5 }),
    chrome,
    trim: std({ color: "#0b0c0d", metalness: 0.15, roughness: 0.5 }),
    interior: std({ color: "#161618", metalness: 0, roughness: 0.68 }),
    leather: std({ color: "#cfc7b6", metalness: 0, roughness: 0.55 }),
    grey: std({ color: "#2a2b2e", metalness: 0.1, roughness: 0.6 }),
    mBlue: std({ color: "#1d62d8", metalness: 0.2, roughness: 0.3 }),
    red: std({ color: "#c2160f", metalness: 0.1, roughness: 0.3 }),
  } satisfies Record<Category, THREE.Material>;
}

type Prepared = {
  root: THREE.Group;
  wheels: THREE.Group[];
  materials: ReturnType<typeof makeMaterials>;
  /** Geometry copied for the wheels, which is ours to free. */
  geometries: THREE.BufferGeometry[];
};

/** Give every part its material and put each wheel on its own pivot so it can roll. */
function prepare(source: THREE.Object3D, paint: THREE.Material): Prepared {
  const root = source.clone(true) as THREE.Group;
  const materials = makeMaterials(paint);
  const spinning: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const category = categorise(mesh.name);
    mesh.material = materials[category];
    if (SPINS.has(category)) spinning.push(mesh);
  });
  root.updateMatrixWorld(true);

  const groups = new Map<string, THREE.Mesh[]>();
  const centre = new THREE.Vector3();
  for (const mesh of spinning) {
    new THREE.Box3().setFromObject(mesh).getCenter(centre);
    const key = `${centre.x > 0 ? "f" : "r"}${centre.z > 0 ? "l" : "r"}`;
    groups.set(key, [...(groups.get(key) ?? []), mesh]);
  }

  const wheels: THREE.Group[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  for (const parts of groups.values()) {
    // The tyre's bounding box centre is the axle.
    const tyre = parts.find((p) => categorise(p.name) === "tyre") ?? parts[0];
    const axle = new THREE.Box3().setFromObject(tyre).getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.position.copy(axle);
    root.add(pivot);
    for (const part of parts) {
      // Clone before moving, so the cached model stays untouched for the next mount.
      part.geometry = part.geometry.clone();
      geometries.push(part.geometry);
      part.geometry.applyMatrix4(part.matrixWorld);
      part.geometry.translate(-axle.x, -axle.y, -axle.z);
      part.parent?.remove(part);
      part.position.set(0, 0, 0);
      part.rotation.set(0, 0, 0);
      part.scale.set(1, 1, 1);
      pivot.add(part);
    }
    wheels.push(pivot);
  }
  return { root, wheels, materials, geometries };
}

type ModelCarProps = {
  paint: THREE.Material;
  rearPlate: THREE.Texture;
  frontPlate: THREE.Texture;
  /** Called once with the wheel pivots (rotate them about z to roll forwards). */
  onWheels: (wheels: THREE.Group[]) => void;
  /** Called once with the rear light materials, whose emissive intensity the brake lights drive. */
  onBrakeLights: (materials: THREE.MeshStandardMaterial[]) => void;
};

function PlateMesh({ map, emissive }: { map: THREE.Texture; emissive: number }) {
  return (
    <mesh>
      <planeGeometry args={[0.52, 0.111]} />
      <meshStandardMaterial
        map={map}
        emissiveMap={map}
        emissive="#ffffff"
        emissiveIntensity={emissive}
        roughness={0.25}
        metalness={0}
        transparent
      />
    </mesh>
  );
}

export const ModelCar = forwardRef<THREE.Group, ModelCarProps>(function ModelCar(
  { paint, rearPlate, frontPlate, onWheels, onBrakeLights },
  ref,
) {
  const { scene } = useGLTF(MODEL_URL, false, true);
  const prepared = useMemo(() => prepare(scene, paint), [scene, paint]);

  useEffect(() => {
    onWheels(prepared.wheels);
    onBrakeLights([prepared.materials.lightRear, prepared.materials.lensRear]);
    const { materials, geometries } = prepared;
    return () => {
      for (const [key, material] of Object.entries(materials)) if (key !== "paint") material.dispose();
      for (const geometry of geometries) geometry.dispose();
    };
  }, [prepared, onWheels, onBrakeLights]);

  return (
    <group ref={ref}>
      <primitive object={prepared.root} />
      {/* Rear plate: on the bootlid's sloping face, under the chrome strip and plate lamps. */}
      <group position={[-2.211, 0.766, 0]} rotation={[0, 0, -0.303]}>
        <group rotation={[0, -Math.PI / 2, 0]}>
          <PlateMesh map={rearPlate} emissive={0.55} />
        </group>
      </group>
      {/* Front plate: centred on the bumper, below the kidney grilles. */}
      <group position={[2.34, 0.445, 0]} rotation={[0, 0, -0.168]}>
        <group rotation={[0, Math.PI / 2, 0]}>
          <PlateMesh map={frontPlate} emissive={0.25} />
        </group>
      </group>
    </group>
  );
});

useGLTF.preload(MODEL_URL, false, true);
