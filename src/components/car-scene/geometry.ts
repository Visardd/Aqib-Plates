import * as THREE from "three";

// An original, stylised grand tourer built from extruded profiles, so there's no model file
// to download or license. Units are metres: the car faces +x, y is up, z is across.

export const WHEEL_R = 0.34;
export const WHEEL_Y = WHEEL_R;
export const FRONT_X = 1.32;
export const REAR_X = -1.3;
export const ARCH_R = 0.39;
export const TRACK = 0.79;

/**
 * Bend an extruded slab into a car: narrow the nose and tail, pull the sides in near the top.
 * The flat sides get exact normals from the bend itself, because their long, thin triangles
 * would otherwise show creases in the reflections. Everything else is smoothed by position.
 */
function shape(geo: THREE.BufferGeometry, taper: (x: number, y: number) => number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const count = pos.count;
  const side = new Uint8Array(count);
  const z0 = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    side[i] = Math.abs(nrm.getZ(i)) > 0.9999 ? 1 : 0;
    z0[i] = pos.getZ(i);
    pos.setZ(i, z0[i] * taper(pos.getX(i), pos.getY(i)));
  }

  const key = (i: number) =>
    `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const sums = new Map<string, THREE.Vector3>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    if (side[i] && side[i + 1] && side[i + 2]) continue;
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const face = c.sub(b).cross(a.sub(b)); // area-weighted
    for (let j = i; j < i + 3; j++) {
      if (side[j]) continue;
      const k = key(j);
      const sum = sums.get(k);
      if (sum) sum.add(face);
      else sums.set(k, face.clone());
    }
  }

  const h = 1e-3;
  const n = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (side[i]) {
      const kx = (taper(x + h, y) - taper(x - h, y)) / (2 * h);
      const ky = (taper(x, y + h) - taper(x, y - h)) / (2 * h);
      const sign = Math.sign(z0[i]) || 1;
      n.set(-z0[i] * kx, -z0[i] * ky, 1).multiplyScalar(sign).normalize();
    } else {
      n.copy(sums.get(key(i)) ?? n.set(0, 1, 0)).normalize();
    }
    nrm.setXYZ(i, n.x, n.y, n.z);
  }
  nrm.needsUpdate = true;
  geo.deleteAttribute("uv");
  return geo;
}

function extrude(path: THREE.Shape, width: number, bevel: number, taper: (x: number, y: number) => number) {
  const depth = width - bevel * 2;
  const geo = new THREE.ExtrudeGeometry(path, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 10,
    curveSegments: 40,
  });
  geo.translate(0, 0, -depth / 2);
  return shape(geo, taper);
}

export function bodyGeometry() {
  const s = new THREE.Shape();
  s.moveTo(2.1, 0.22);
  s.lineTo(FRONT_X + ARCH_R, 0.22);
  s.absarc(FRONT_X, WHEEL_Y, ARCH_R, 0, Math.PI, false);
  s.lineTo(FRONT_X - ARCH_R, 0.2);
  s.lineTo(REAR_X + ARCH_R, 0.2);
  s.absarc(REAR_X, WHEEL_Y, ARCH_R, 0, Math.PI, false);
  s.lineTo(REAR_X - ARCH_R, 0.22);
  s.lineTo(-2.1, 0.25);
  s.quadraticCurveTo(-2.24, 0.27, -2.24, 0.44);
  s.lineTo(-2.21, 0.66);
  s.quadraticCurveTo(-2.17, 0.83, -2.02, 0.86);
  s.lineTo(-1.55, 0.88);
  s.quadraticCurveTo(-0.3, 0.9, 0.95, 0.87);
  s.quadraticCurveTo(1.62, 0.9, 2.02, 0.71);
  s.quadraticCurveTo(2.22, 0.62, 2.23, 0.48);
  s.lineTo(2.19, 0.3);
  s.quadraticCurveTo(2.17, 0.22, 2.1, 0.22);

  return extrude(s, 1.86, 0.055, (x, y) => {
    let k = 1;
    if (x > 1.55) k -= 0.13 * ((x - 1.55) / 0.68) ** 2;
    if (x < -1.6) k -= 0.12 * ((-1.6 - x) / 0.64) ** 2;
    if (y > 0.6) k -= 0.1 * ((y - 0.6) / 0.3);
    if (y < 0.34) k -= 0.05 * ((0.34 - y) / 0.14);
    return k;
  });
}

export function cabinGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-1.74, 0.66);
  s.lineTo(-1.66, 0.86);
  s.quadraticCurveTo(-1.1, 1.16, -0.62, 1.23);
  s.quadraticCurveTo(-0.2, 1.28, 0.22, 1.25);
  s.quadraticCurveTo(0.62, 1.17, 1.1, 0.86);
  s.lineTo(1.14, 0.66);
  s.closePath();
  return extrude(s, 1.58, 0.07, (x, y) => {
    let k = 1;
    if (y > 0.86) k -= 0.28 * ((y - 0.86) / 0.42);
    if (x < -1.3) k -= 0.05 * ((-1.3 - x) / 0.36);
    return k;
  });
}

export function tyreGeometry() {
  const pts = [
    [0.235, -0.13],
    [0.3, -0.13],
    [0.33, -0.115],
    [0.343, -0.07],
    [0.345, 0],
    [0.343, 0.07],
    [0.33, 0.115],
    [0.3, 0.13],
    [0.235, 0.13],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function archLinerGeometry() {
  const geo = new THREE.CylinderGeometry(ARCH_R - 0.01, ARCH_R - 0.01, 1.5, 32, 1, true, Math.PI / 2, Math.PI);
  geo.rotateX(Math.PI / 2);
  return geo;
}

