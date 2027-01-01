"use client";

import { RoundedBox } from "@react-three/drei";
import { forwardRef, useMemo } from "react";
import * as THREE from "three";

import {
  archLinerGeometry,
  bodyGeometry,
  cabinGeometry,
  FRONT_X,
  REAR_X,
  TRACK,
  tyreGeometry,
  WHEEL_R,
  WHEEL_Y,
} from "./geometry";

export type CarHandles = {
  wheels: THREE.Group[];
  brake: THREE.MeshStandardMaterial;
};

type CarProps = {
  paint: THREE.Material;
  rearPlate: THREE.Texture;
  frontPlate: THREE.Texture;
  onWheel: (index: number, wheel: THREE.Group | null) => void;
  brakeRef: React.RefObject<THREE.MeshStandardMaterial | null>;
};

type WheelProps = { x: number; side: 1 | -1; index: number; onWheel: CarProps["onWheel"] };

function Wheel({ x, side, index, onWheel }: WheelProps) {
  const tyre = useMemo(() => tyreGeometry(), []);
  const spokes = useMemo(() => Array.from({ length: 5 }, (_, i) => (i / 5) * Math.PI * 2), []);
  return (
    <group position={[x, WHEEL_Y, TRACK * side]} rotation={[0, side === 1 ? 0 : Math.PI, 0]}>
      {/* Caliper doesn't spin with the wheel. */}
      <mesh position={[x > 0 ? -0.13 : 0.13, 0.08, 0.04]} rotation={[0, 0, x > 0 ? 0.5 : -0.5]}>
        <boxGeometry args={[0.09, 0.16, 0.06]} />
        <meshStandardMaterial color="#f5c518" roughness={0.4} metalness={0.2} />
      </mesh>
      <group
        ref={(g) => onWheel(index, g)}
      >
        <mesh geometry={tyre}>
          <meshStandardMaterial color="#0d0d0e" roughness={0.85} metalness={0} />
        </mesh>
        {/* Rim barrel and brake disc */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.238, 0.238, 0.22, 48, 1, true]} />
          <meshStandardMaterial color="#1a1b1d" roughness={0.35} metalness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.01]}>
          <cylinderGeometry args={[0.19, 0.19, 0.025, 40]} />
          <meshStandardMaterial color="#5b5d61" roughness={0.45} metalness={0.8} />
        </mesh>
        {/* Spokes */}
        {spokes.map((a) => (
          <mesh key={a} rotation={[0, 0, a]} position={[0, 0, 0.09]}>
            <mesh position={[0, 0.12, 0]}>
              <boxGeometry args={[0.055, 0.22, 0.03]} />
              <meshStandardMaterial color="#c8cace" roughness={0.22} metalness={1} />
            </mesh>
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.1]}>
          <cylinderGeometry args={[0.045, 0.05, 0.03, 24]} />
          <meshStandardMaterial color="#111" roughness={0.3} metalness={0.9} />
        </mesh>
      </group>
    </group>
  );
}

export const Car = forwardRef<THREE.Group, CarProps>(function Car(
  { paint, rearPlate, frontPlate, onWheel, brakeRef },
  ref,
) {
  const body = useMemo(() => bodyGeometry(), []);
  const cabin = useMemo(() => cabinGeometry(), []);
  const liner = useMemo(() => archLinerGeometry(), []);

  return (
    <group ref={ref}>
      {/* Paint: metallic base under a clear coat */}
      <mesh geometry={body} material={paint} />
      {/* Blacked-out glasshouse */}
      <mesh geometry={cabin}>
        <meshPhysicalMaterial color="#050607" metalness={0.9} roughness={0.05} clearcoat={1} envMapIntensity={1.6} />
      </mesh>

      {/* Wheel arch liners so you can't see through the body */}
      {[FRONT_X, REAR_X].map((x) => (
        <mesh key={x} geometry={liner} position={[x, WHEEL_Y, 0]}>
          <meshStandardMaterial color="#050505" roughness={1} side={THREE.DoubleSide} />
        </mesh>
      ))}

      {/* Sills, splitter and diffuser in satin black */}
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[1.5, 0.06, 1.8]} />
        <meshStandardMaterial color="#0a0a0b" roughness={0.6} />
      </mesh>
      <RoundedBox args={[0.3, 0.06, 1.6]} radius={0.025} position={[2.08, 0.22, 0]}>
        <meshStandardMaterial color="#0a0a0b" roughness={0.5} />
      </RoundedBox>
      <group position={[-2.13, 0.26, 0]}>
        <RoundedBox args={[0.24, 0.1, 1.5]} radius={0.03}>
          <meshStandardMaterial color="#0a0a0b" roughness={0.5} />
        </RoundedBox>
        {[-0.45, -0.15, 0.15, 0.45].map((z) => (
          <mesh key={z} position={[-0.02, 0.01, z]}>
            <boxGeometry args={[0.22, 0.1, 0.015]} />
            <meshStandardMaterial color="#1b1c1e" roughness={0.4} metalness={0.5} />
          </mesh>
        ))}
      </group>

      {/* Front intake */}
      <RoundedBox args={[0.08, 0.13, 1.0]} radius={0.03} position={[2.17, 0.38, 0]}>
        <meshStandardMaterial color="#050505" roughness={0.7} />
      </RoundedBox>

      {/* Headlights: slim LED blades joined by a light bar */}
      {[1, -1].map((side) => (
        <group key={side}>
          <RoundedBox args={[0.06, 0.045, 0.34]} radius={0.018} position={[2.08, 0.655, 0.6 * side]}>
            <meshStandardMaterial color="#fff" emissive="#eaf3ff" emissiveIntensity={6} toneMapped={false} />
          </RoundedBox>
          {/* Mirrors */}
          <RoundedBox args={[0.16, 0.08, 0.14]} radius={0.03} position={[0.78, 0.98, 0.8 * side]} material={paint} />
        </group>
      ))}
      <mesh position={[2.1, 0.64, 0]}>
        <boxGeometry args={[0.02, 0.008, 0.86]} />
        <meshStandardMaterial color="#fff" emissive="#eaf3ff" emissiveIntensity={3} toneMapped={false} />
      </mesh>

      {/* Full-width tail light, brighter when braking */}
      <mesh position={[-2.185, 0.74, 0]}>
        <boxGeometry args={[0.04, 0.035, 1.5]} />
        <meshStandardMaterial
          ref={brakeRef}
          color="#ff1a1a"
          emissive="#ff1020"
          emissiveIntensity={2.5}
          toneMapped={false}
        />
      </mesh>

      {/* Rear plate in a black surround, with a lamp above it */}
      <group position={[-2.247, 0.52, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, 0, -0.006]}>
          <planeGeometry args={[0.56, 0.15]} />
          <meshStandardMaterial color="#060606" roughness={0.6} />
        </mesh>
        <mesh>
          <planeGeometry args={[0.52, 0.111]} />
          <meshStandardMaterial
            map={rearPlate}
            emissiveMap={rearPlate}
            emissive="#ffffff"
            emissiveIntensity={0.55}
            roughness={0.25}
            metalness={0}
            transparent
          />
        </mesh>
      </group>

      {/* Front plate */}
      <group position={[2.222, 0.43, 0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh>
          <planeGeometry args={[0.52, 0.111]} />
          <meshStandardMaterial
            map={frontPlate}
            emissiveMap={frontPlate}
            emissive="#ffffff"
            emissiveIntensity={0.25}
            roughness={0.25}
            transparent
          />
        </mesh>
      </group>

      {[FRONT_X, REAR_X].flatMap((x, i) => [
        <Wheel key={`${x}l`} x={x} side={1} onWheel={onWheel} index={i * 2} />,
        <Wheel key={`${x}r`} x={x} side={-1} onWheel={onWheel} index={i * 2 + 1} />,
      ])}
    </group>
  );
});

export { WHEEL_R };
