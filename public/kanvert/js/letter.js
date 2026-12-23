/** Uchga buklangan xat: ochilishi, siyohi va zarraga aylanishi. */
import {
  Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NearestFilter, RGFormat, RedFormat, Vector3,
} from "../vendor/three.js";
import { Sheet } from "./sheet.js";
import { paperColor } from "./textures.js";
import { lerp, smooth } from "./util.js";

export const LETTER = { width: 2.86, height: 4.5, pixels: 1280 };
export const LETTER_ROWS = Math.round((LETTER.pixels * LETTER.height) / LETTER.width);
const THICKNESS = 0.007;
const LOW_FOLD = 1.5;
const HIGH_FOLD = 3.0;
const LOW_BEND = 0.034; // pastki buklama ichkarida, shuning uchun torroq
const HIGH_BEND = 0.085;
const COLUMNS = 14;

/** Buklama atrofida zich, qolgan joyda siyrak qatorlar. */
const rowStops = () => {
  const stops = new Set();
  for (let i = 0; i <= 42; i += 1) stops.add((i / 42) * LETTER.height);
  for (const [fold, bend] of [[LOW_FOLD, LOW_BEND], [HIGH_FOLD, HIGH_BEND]]) {
    for (let i = 0; i <= 14; i += 1) stops.add(fold + (i / 14 - 0.5) * bend * 1.1);
  }
  return [...stops].sort((a, b) => a - b);
};

export const createLetter = ({ grain, anisotropy, ink }) => {
  const stops = rowStops();
  const middle = (LOW_FOLD + HIGH_FOLD) / 2;
  const sheet = new Sheet(COLUMNS, stops.length - 1, THICKNESS, (i, j) => [i / COLUMNS, stops[j] / LETTER.height]);
  const grained = grain.clone();
  grained.repeat.set(3, 4.7);
  const map = paperColor(1024, 1611, "#fbf5ec", 9, anisotropy);

  const blank = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  const never = new DataTexture(new Uint8Array([255, 255]), 1, 1, RGFormat);
  blank.needsUpdate = never.needsUpdate = true;
  const uniforms = {
    uInk: { value: blank },
    uWhen: { value: never },
    uPen: { value: -10 },
    uInkColor: { value: new Color(ink) },
    uDissolve: { value: 0 },
    uSource: { value: new Vector3(0.5, 0.13, 0) },
  };
  const face = new MeshStandardMaterial({ map, roughness: 0.88, normalMap: grained, envMapIntensity: 0.8 });
  face.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = `
      uniform sampler2D uInk; uniform sampler2D uWhen; uniform float uPen; uniform vec3 uInkColor;
      uniform float uDissolve; uniform vec3 uSource;
      float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float grainy(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + 1.0), f.x), f.y);
      }
      float inkWet; vec3 emberGlow;
      ${shader.fragmentShader}`
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec2 inkUv = vec2(vMapUv.x, 1.0 - vMapUv.y);
        vec2 stamp = texture2D(uWhen, inkUv).rg * 255.0;
        float age = uPen - (stamp.r * 256.0 + stamp.g);
        float written = pow(texture2D(uInk, inkUv).r, 0.72) * smoothstep(-3.0, 3.0, age);
        inkWet = written * (1.0 - smoothstep(0.0, 2200.0, age));
        float pooled = 0.84 + 0.16 * grainy(inkUv * vec2(90.0, 140.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, uInkColor, clamp(written * pooled * 1.08, 0.0, 0.97));
        float burn = distance(vMapUv * vec2(1.0, 1.57), uSource.xy * vec2(1.0, 1.57)) / 1.6;
        burn = burn * 0.75 + 0.18 * grainy(vMapUv * vec2(26.0, 41.0)) + 0.07 * hash21(floor(vMapUv * vec2(300.0, 470.0)));
        float rest = burn - uDissolve * 1.08;
        if (uDissolve > 0.0 && rest < 0.0) discard;
        emberGlow = uDissolve > 0.0 ? vec3(1.0, 0.62, 0.22) * 2.6 * (1.0 - smoothstep(0.0, 0.035, rest)) : vec3(0.0);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.2, inkWet * 0.85);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += emberGlow;`);
  };
  const back = new MeshStandardMaterial({ map, roughness: 0.9, normalMap: grained, envMapIntensity: 0.75 });
  const edge = new MeshStandardMaterial({ color: "#fbf4ea", roughness: 0.9 });
  const mesh = new Mesh(sheet.geometry, [face, back, edge]);
  mesh.castShadow = mesh.receiveShadow = true;

  /** Balandlik bo'yicha (y, z) kesim: o'rta bo'lakdan ikki tomonga integrallanadi. */
  const profile = new Float32Array(stops.length * 2);
  const integrate = (top, low) => {
    const start = stops.findIndex((s) => s >= middle);
    for (const direction of [1, -1]) {
      let y = stops[start] - middle;
      let z = 0;
      profile.set([y, z], start * 2);
      for (let n = start; n + direction >= 0 && n + direction < stops.length; n += direction) {
        const from = stops[n];
        const to = stops[n + direction];
        const parts = 6;
        for (let k = 0; k < parts; k += 1) {
          const s = lerp(from, to, (k + 0.5) / parts);
          const angle = direction > 0
            ? top * smooth(HIGH_FOLD - HIGH_BEND / 2, HIGH_FOLD + HIGH_BEND / 2, s)
            : low * smooth(LOW_FOLD + LOW_BEND / 2, LOW_FOLD - LOW_BEND / 2, s);
          const step = Math.abs(to - from) / parts;
          y += Math.cos(angle) * step * direction;
          z += Math.sin(angle) * step;
        }
        profile.set([y, z], (n + direction) * 2);
      }
    }
  };
  /** Qog'ozning kengligi bo'ylab juda yengil egilishi. */
  let bow = 0;
  const lift = (u) => bow * (1 - (u * 2 - 1) ** 2);

  const api = {
    mesh,
    uniforms,
    middle,
    /** @param top, low buklama burchaklari (π — yopiq, 0 — tekis) */
    setFold(top, low, curve = 0) {
      bow = curve;
      integrate(top, low);
      sheet.update((i, j, out) => {
        const u = i / COLUMNS;
        out.set((u - 0.5) * LETTER.width, profile[j * 2], profile[j * 2 + 1] - lift(u));
      });
    },
    /** Sahifadagi (u, v — yuqoridan) nuqtaning xat fazosidagi o'rni. */
    pointAt(u, v, out) {
      const s = (1 - v) * LETTER.height;
      let j = 0;
      while (j < stops.length - 2 && stops[j + 1] < s) j += 1;
      const k = (s - stops[j]) / (stops[j + 1] - stops[j]);
      return out.set(
        (u - 0.5) * LETTER.width,
        lerp(profile[j * 2], profile[j * 2 + 2], k),
        lerp(profile[j * 2 + 1], profile[j * 2 + 3], k) - lift(u) + THICKNESS / 2,
      );
    },
    setWriting({ ink: coverage, when }, width, height) {
      const cover = new DataTexture(coverage, width, height, RedFormat);
      cover.magFilter = LinearFilter;
      cover.minFilter = LinearMipmapLinearFilter;
      cover.generateMipmaps = true;
      cover.anisotropy = anisotropy;
      const stamps = new DataTexture(when, width, height, RGFormat);
      stamps.magFilter = stamps.minFilter = NearestFilter;
      cover.needsUpdate = stamps.needsUpdate = true;
      uniforms.uInk.value = cover;
      uniforms.uWhen.value = stamps;
    },
  };
  api.setFold(Math.PI, Math.PI);
  return api;
};
