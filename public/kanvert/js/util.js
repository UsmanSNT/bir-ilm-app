/** Umumiy matematika, shovqin va sirt (grid) yordamchilari. */
import { BufferAttribute, BufferGeometry } from "../vendor/three.js";

export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, value) => {
  const k = clamp((value - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** Kadr tezligiga bog'liq bo'lmagan yaqinlashish koeffitsienti. */
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export const ease = {
  linear: (k) => k,
  inOut: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  out: (k) => 1 - (1 - k) ** 3,
  in: (k) => k ** 3,
};

/** Takrorlanuvchan tasodif: har ochilganda sahna bir xil ko'rinadi. */
export const makeRandom = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Silliq qiymatli shovqin, natija -1..1. `period` berilsa, tekstura choksiz takrorlanadi. */
export const makeNoise = (seed) => {
  const random = makeRandom(seed);
  const table = new Float32Array(4096);
  for (let i = 0; i < table.length; i += 1) table[i] = random() * 2 - 1;
  const at = (x, y) => table[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) & 4095];
  return (x, y, period = 0) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const wrap = period ? (n) => ((n % period) + period) % period : (n) => n;
    const xa = wrap(x0);
    const xb = wrap(x0 + 1);
    const ya = wrap(y0);
    const yb = wrap(y0 + 1);
    return lerp(lerp(at(xa, ya), at(xb, ya), u), lerp(at(xa, yb), at(xb, yb), u), v);
  };
};

/**
 * (nu+1)×(nv+1) nuqtali to'r. `place(u, v)` → [x, y, z, s, t] (u, v ∈ 0..1).
 * Uchlar shakl chegarasiga mos joylashadi, shuning uchun qog'oz silliq egiladi.
 */
export const gridGeometry = (nu, nv, place) => {
  const count = (nu + 1) * (nv + 1);
  const position = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let i = 0;
  for (let b = 0; b <= nv; b += 1) {
    for (let a = 0; a <= nu; a += 1, i += 1) {
      const [x, y, z, s, t] = place(a / nu, b / nv);
      position.set([x, y, z], i * 3);
      uv.set([s, t], i * 2);
    }
  }
  const index = new Uint32Array(nu * nv * 6);
  let k = 0;
  for (let b = 0; b < nv; b += 1) {
    for (let a = 0; a < nu; a += 1) {
      const p = b * (nu + 1) + a;
      const q = p + nu + 1;
      index.set([p, p + 1, q, q, p + 1, q + 1], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  return geometry;
};

/** Yumaloq uchli uchburchak profili: s=0 da 1 (uchi), |s|=1 da 0 (asosi). */
export const roundedPeak = (s, radius) => {
  const top = Math.sqrt(1 + radius * radius);
  return (top - Math.sqrt(s * s + radius * radius)) / (top - radius);
};
