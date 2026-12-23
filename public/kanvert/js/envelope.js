/** Kanvert: qatlam-qatlam qog'oz, egilib ochiladigan qopqoq va mum muhr. */
import { Color, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from "../vendor/three.js";
import { SEAL_RADIUS, sealHalves, waxCrumbs, waxMaterial } from "./seal.js";
import { Sheet } from "./sheet.js";
import { addressTexture, flapTextures, linerTextures, paperColor } from "./textures.js";
import { lerp, roundedPeak, smooth } from "./util.js";

export const ENVELOPE = { width: 3.2, height: 2.2 };
const W = ENVELOPE.width / 2;
const H = ENVELOPE.height / 2;
const PAPER = 0.011;
const POCKET = -0.05; // manzil tomoni sathi
const FLAP = 1.36; // qopqoq uzunligi
const TINT = "#f2e8dd";
const SEAL_AT = FLAP - 0.12; // qopqoq bo'ylab bukilishdan masofa

export const createEnvelope = ({ name, font, ink, grain, anisotropy }) => {
  const group = new Group();
  const grainOf = (repeatX, repeatY) => {
    const texture = grain.clone();
    texture.repeat.set(repeatX, repeatY);
    return texture;
  };
  const paper = (map, rx = 3, ry = 2) =>
    new MeshStandardMaterial({ map, roughness: 0.86, normalMap: grainOf(rx, ry), envMapIntensity: 0.75 });
  const plain = paperColor(1024, 704, TINT, 1, anisotropy);
  const outside = paper(plain);
  const edge = new MeshStandardMaterial({ color: "#f3e7da", roughness: 0.9 });
  const address = paper(addressTexture(2048, 1408, TINT, name, font, ink, anisotropy));
  const foil = linerTextures(anisotropy);
  const liner = new MeshPhysicalMaterial({
    map: foil.map, metalnessMap: foil.metal, roughnessMap: foil.metal, metalness: 1, roughness: 1,
    sheen: 0.3, sheenColor: new Color("#b2455a"),
  });

  const add = (sheet, materials) => {
    const mesh = new Mesh(sheet.geometry, materials);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const uvOf = (x, y) => [x / (W * 2) + 0.5, y / (H * 2) + 0.5];
  /** Yon va pastki buklamalar kanvert chetida manzil tomoniga tutashadi. */
  const puff = (x, y, level, rim = -0.012) => lerp(rim, level, smooth(0, 0.16, Math.min(W - Math.abs(x), H + y)));

  // Manzil tomoni: tashqarisi −z ga qaraydi, matni teskari chiqmasligi uchun u o'qi aylantirilgan.
  const cols = 24;
  const rows = 18;
  const frontX = (i) => (i / cols) * W * 2 - W;
  const frontY = (j) => (j / rows) * H * 2 - H;
  const front = new Sheet(cols, rows, PAPER, (i, j) => uvOf(frontX(i), frontY(j)));
  // Og'iz cheti tekis: qopqoq shu yerda bukiladi.
  const frontZ = (x, y) => lerp(POCKET, puff(x, y, POCKET), smooth(0, 0.3, H - y));
  front.update((i, j, out) => out.set(frontX(i), frontY(j), frontZ(frontX(i), frontY(j))));
  const uv = front.geometry.attributes.uv;
  for (let k = front.count; k < front.count * 2; k += 1) uv.setX(k, 1 - uv.getX(k));
  add(front, [liner, address, edge]);

  const side = (sign) => {
    const reach = W * 0.99;
    const tip = (t) => roundedPeak(t, 0.1) * reach;
    const xy = (i, j) => {
      const y = (j / 22) * 2 - 1;
      const inward = (i / 16) * tip(y);
      return [sign < 0 ? -W + inward : W - tip(y) + inward, y * H];
    };
    const sheet = new Sheet(16, 22, PAPER, (i, j) => uvOf(...xy(i, j)));
    sheet.update((i, j, out) => {
      const [x, y] = xy(i, j);
      // Og'iz tomonda yon buklama qopqoq bukilishi ostiga kiradi.
      out.set(x, y, lerp(POCKET + 0.012, puff(x, y, 0.024), smooth(0, 0.3, H - y)));
    });
    add(sheet, [outside, liner, edge]);
  };
  side(-1);
  side(1);

  const lowTop = (x) => -H + roundedPeak(x / W, 0.12) * H * 1.13;
  const lowXY = (i, j) => {
    const x = (i / 40) * W * 2 - W;
    return [x, lerp(-H, lowTop(x), j / 16)];
  };
  const bottom = new Sheet(40, 16, PAPER, (i, j) => uvOf(...lowXY(i, j)));
  bottom.update((i, j, out) => {
    const [x, y] = lowXY(i, j);
    out.set(x, y, puff(x, y, 0.038, 0.003));
  });
  add(bottom, [outside, liner, edge]);

  // Qopqoq: `d` — bukilish chizig'idan masofa.
  const flapXD = (i, j) => {
    const x = (i / 44) * W * 2 - W;
    return [x, (1 - j / 20) * roundedPeak(x / W, 0.13) * FLAP];
  };
  const flap = new Sheet(44, 20, PAPER, (i, j) => {
    const [x, d] = flapXD(i, j);
    return [x / (W * 2) + 0.5, 1 - d / (H * 2)];
  });
  const border = Array.from({ length: 121 }, (_, i) => {
    const s = 0.045 + (i / 120) * 0.91;
    return [s, (roundedPeak(s * 2 - 1, 0.13) * FLAP - 0.085) / (H * 2)];
  }).filter(([, t]) => t > 0.02);
  const gilt = flapTextures(1600, 1100, TINT, border, anisotropy);
  const flapFace = paper(gilt.map);
  Object.assign(flapFace, { metalnessMap: gilt.metal, roughnessMap: gilt.metal, metalness: 1, roughness: 1 });
  add(flap, [flapFace, liner, new MeshStandardMaterial({ color: "#e6b35c", metalness: 1, roughness: 0.3 })]);

  const wax = waxMaterial();
  const halves = sealHalves();
  const upper = new Mesh(halves.upper, wax);
  const lower = new Mesh(halves.lower, wax);
  upper.castShadow = lower.castShadow = upper.receiveShadow = lower.receiveShadow = true;
  const crumbs = waxCrumbs(wax);
  group.add(upper, lower, ...crumbs.meshes);

  const STEPS = 48;
  const profile = new Float32Array((STEPS + 1) * 3);
  const sample = (d) => {
    const at = Math.min(STEPS - 1e-6, (d / FLAP) * STEPS);
    const i = Math.floor(at) * 3;
    const k = at - Math.floor(at);
    return [lerp(profile[i], profile[i + 3], k), lerp(profile[i + 1], profile[i + 4], k), lerp(profile[i + 2], profile[i + 5], k)];
  };

  /**
   * @param open 0 — yopiq, 1 — to'liq ochilgan
   * @param curl qog'ozning tortilgandagi egilishi
   */
  const setFlap = (open, curl) => {
    const swing = open * Math.PI * 0.975;
    let y = H;
    let z = POCKET + 0.022;
    const step = FLAP / STEPS;
    for (let n = 0; n <= STEPS; n += 1) {
      const d = n * step;
      profile.set([y, z, swing], n * 3);
      // Yopiq holatda qopqoq cho'ntak ustiga ko'tarilib yotadi.
      const near = Math.min(1, d / 0.2);
      const rise = Math.atan(((0.034 - POCKET) * 6 * near * (1 - near)) / 0.2) * (1 - open);
      const angle = swing + rise + curl * (d / FLAP - 0.25);
      profile[n * 3 + 2] = angle;
      y -= Math.cos(angle) * step;
      z += Math.sin(angle) * step;
    }
    flap.update((i, j, out) => {
      const [x, d] = flapXD(i, j);
      const [py, pz] = sample(d);
      // Muhr va burchak oralig'ida qog'oz cheti salgina ko'tarilib turadi.
      const s = Math.abs(x) / W;
      const far = roundedPeak(s, 0.13) * FLAP;
      out.set(x, py, pz + (1 - open) * 0.05 * smooth(0.55, 1, d / (far || 1)) * smooth(0.12, 0.4, s) * smooth(1, 0.7, s));
    });
    const [sy, sz, angle] = sample(SEAL_AT);
    upper.position.set(0, sy + Math.sin(angle) * 0.004, sz + Math.cos(angle) * 0.004);
    upper.rotation.x = -angle;
  };
  setFlap(0, 0);
  const sealHome = upper.position.clone();
  const sealTilt = upper.rotation.x;
  lower.position.copy(sealHome);
  lower.rotation.x = sealTilt;

  return {
    group,
    seal: upper,
    sealRadius: SEAL_RADIUS,
    setFlap,
    /** Muhrning sinishi: 0 — butun, 1 — bo'laklar ajralgan. */
    setCrack(k, time) {
      lower.position.set(sealHome.x + 0.012 * k, sealHome.y - 0.03 * k, sealHome.z);
      lower.rotation.z = -0.05 * k;
      crumbs.place(sealHome, time);
    },
  };
};
