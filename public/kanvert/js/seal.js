/** Mum muhr: ikki bo'lakka sinadigan disk, uvoqlar va xatdagi yurakcha. */
import { BufferAttribute, BufferGeometry, Mesh, MeshPhysicalMaterial, TetrahedronGeometry } from "../vendor/three.js";
import { clamp, gridGeometry, lerp, makeNoise, makeRandom, smooth } from "./util.js";

export const SEAL_RADIUS = 0.37;
const THICKNESS = 0.075;
const COLUMNS = 110;
const ROWS = 120; // o'rtadagi qator — sinish chizig'i

export const waxMaterial = () =>
  new MeshPhysicalMaterial({ color: "#7c0a1c", roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.28 });

const heartOutline = Array.from({ length: 121 }, (_, i) => {
  const t = (i / 120) * Math.PI * 2;
  return [
    Math.sin(t) ** 3,
    (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) / 16,
  ];
});

/** Birlik yurak chegarasigacha masofa (ichkarida manfiy). */
const heartDistance = (x, y) => {
  let near = Infinity;
  let inside = false;
  for (let i = 0; i < 120; i += 1) {
    const [ax, ay] = heartOutline[i];
    const [bx, by] = heartOutline[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    near = Math.min(near, Math.hypot(ax + dx * k - x, ay + dy * k - y));
    if (ay > y !== by > y && x < ax + (dx * (y - ay)) / dy) inside = !inside;
  }
  return inside ? -near : near;
};

const sealSurface = () => {
  const noise = makeNoise(8);
  const outline = (angle) =>
    SEAL_RADIUS * (1 + 0.045 * Math.sin(angle * 2 + 0.6) + 0.04 * Math.sin(angle * 3 + 2.1) + 0.022 * Math.sin(angle * 5 + 4) + 0.012 * Math.sin(angle * 9));
  return (a, b) => {
    const rho = Math.min(1, Math.hypot(a, b));
    const angle = Math.atan2(b, a);
    const x = a * outline(angle);
    const y = b * outline(angle);
    const wave = noise(a * 3.2 + 5, b * 3.2) * 0.14 + noise(a * 7, b * 7 + 3) * 0.05;
    // Tashqi yumaloq gardish.
    const lip = 0.8;
    const rim = rho > lip ? Math.sqrt(Math.max(0, 1 - ((rho - lip) / (1 - lip)) ** 2)) : 1;
    // Tamg'a biroz markazdan chetga bosilgan.
    const sx = x / SEAL_RADIUS - 0.025;
    const sy = y / SEAL_RADIUS + 0.02;
    const stamp = Math.hypot(sx, sy);
    const pressed = 1 - smooth(0.68, 0.76, stamp);
    const ring = Math.exp(-(((stamp - 0.61) / 0.02) ** 2)) * 0.17;
    const depth = stamp < 0.6 ? -heartDistance(sx / 0.4, sy / 0.4) * 0.4 : -1;
    const dome = smooth(-0.012, 0.05, depth) * 0.42 + smooth(0, 0.2, depth) * 0.22;
    return [x, y, THICKNESS * rim * (0.96 + wave * (1 - pressed)) - THICKNESS * pressed * (0.56 - ring - dome)];
  };
};

/** Butun muhr bitta to'rda hisoblanadi, shuning uchun sinishdan oldin chok ko'rinmaydi. */
export const sealHalves = () => {
  const noise = makeNoise(23);
  const surface = sealSurface();
  const crack = (a) => (0.05 + noise(a * 2.6, 1) * 0.2 + noise(a * 8, 4) * 0.075) * Math.sqrt(Math.max(0, 1 - a * a));
  const whole = gridGeometry(COLUMNS, ROWS, (u, v) => {
    const a = Math.sin((u - 0.5) * Math.PI);
    const edge = Math.sqrt(Math.max(0, 1 - a * a));
    const middle = crack(a);
    const b = v < 0.5
      ? lerp(middle, -edge, Math.sin((1 - v * 2) * Math.PI * 0.5))
      : lerp(middle, edge, Math.sin((v * 2 - 1) * Math.PI * 0.5));
    return [...surface(a, b), a * 0.5 + 0.5, b * 0.5 + 0.5];
  });

  const stride = COLUMNS + 1;
  const half = ROWS / 2;
  const cut = (firstRow, wallNormal) => {
    const cells = stride * (half + 1);
    const count = cells + stride * 2;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const from = firstRow * stride * 3;
    position.set(whole.attributes.position.array.subarray(from, from + cells * 3));
    normal.set(whole.attributes.normal.array.subarray(from, from + cells * 3));
    const index = [];
    for (let row = 0; row < half; row += 1) {
      for (let i = 0; i < COLUMNS; i += 1) {
        const p = row * stride + i;
        const q = p + stride;
        index.push(p, p + 1, q, q, p + 1, q + 1);
      }
    }
    // Singan joyning devori.
    const crackRow = (firstRow ? 0 : half) * stride;
    for (let i = 0; i <= COLUMNS; i += 1) {
      const top = cells + i * 2;
      for (let k = 0; k < 2; k += 1) {
        const to = (top + k) * 3;
        position[to] = position[(crackRow + i) * 3];
        position[to + 1] = position[(crackRow + i) * 3 + 1];
        position[to + 2] = k ? 0 : position[(crackRow + i) * 3 + 2];
        normal.set([0, wallNormal, 0], to);
      }
      if (i === COLUMNS) continue;
      if (wallNormal > 0) index.push(top, top + 1, top + 2, top + 2, top + 1, top + 3);
      else index.push(top, top + 2, top + 1, top + 2, top + 3, top + 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("normal", new BufferAttribute(normal, 3));
    geometry.setIndex(index);
    return geometry;
  };
  return { lower: cut(0, 1), upper: cut(half, -1) };
};

/** Sinishda sachraydigan mum uvoqlari. */
export const waxCrumbs = (material) => {
  const random = makeRandom(4);
  const shape = new TetrahedronGeometry(1, 0);
  const crumbs = Array.from({ length: 16 }, () => {
    const mesh = new Mesh(shape, material);
    mesh.scale.set(0.012 + random() * 0.024, 0.01 + random() * 0.016, 0.01 + random() * 0.014);
    mesh.castShadow = true;
    mesh.visible = false;
    return { mesh, x: (random() - 0.5) * 0.6, speed: [(random() - 0.5) * 1.5, (random() - 0.35) * 1.3, 1.1 + random() * 1.5], spin: random() * 9 };
  });
  return {
    meshes: crumbs.map((crumb) => crumb.mesh),
    place(origin, time) {
      const fade = 1 - smooth(1.1, 1.7, time);
      for (const { mesh, x, speed, spin } of crumbs) {
        mesh.visible = time > 0 && fade > 0;
        mesh.position.set(
          origin.x + x + speed[0] * time,
          origin.y + speed[1] * time - 1.4 * time * time,
          Math.max(origin.z - 0.02, origin.z + 0.04 + speed[2] * time - 3.6 * time * time),
        );
        mesh.rotation.set(spin * time, spin * 1.3 * time, spin);
      }
    },
  };
};

/** Do'mboq yurakcha. `size` — yarim kengligi. */
export const heartGeometry = (size, depth) =>
  gridGeometry(96, 28, (u, v) => {
    const t = u * Math.PI * 2;
    const reach = Math.sin(v * Math.PI * 0.5);
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5;
    return [(x * reach * size) / 16, (y * reach * size) / 16, depth * Math.sqrt(Math.max(0, 1 - reach * reach)), u, v];
  });
