/** Sahna: yorug'lik, atrof aksi, atlas mato va atirgul barglari. */
import {
  BackSide, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  PMREMGenerator, PlaneGeometry, Scene, SphereGeometry,
} from "../vendor/three.js";
import { gridGeometry, lerp, makeNoise, makeRandom, smooth } from "./util.js";
import { petalTexture } from "./textures.js";

/** Mum, zarhal va atlasda aks etadigan yumshoq studiya chiroqlari. */
const softboxes = (renderer) => {
  const room = new Scene();
  const wall = new MeshBasicMaterial({ color: new Color(0.055, 0.032, 0.034), side: BackSide });
  room.add(new Mesh(new SphereGeometry(20, 24, 16), wall));
  const panel = (color, power, width, height, x, y, z) => {
    const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide });
    const mesh = new Mesh(new PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel("#fff1e4", 9, 7, 5, -8, 9, 8);
  panel("#ffe4d8", 3.2, 3, 10, 11, 2, 6);
  panel("#ff9f8c", 1.6, 12, 3, 0, -11, 7);
  panel("#fff1e2", 5, 1.6, 6, 3, 10, 9);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.025);
  generator.dispose();
  return texture;
};

/** Atlas matoning yumshoq burmalari; kanvert yotgan o'rta qismi tekisroq. */
const satinHeight = () => {
  const noise = makeNoise(42);
  return (x, y) => {
    const wx = x + noise(x * 0.22 + 7, y * 0.22) * 1.9;
    const wy = y + noise(x * 0.2, y * 0.24 + 3) * 1.9;
    const along = wx * 0.62 + wy * 0.78;
    const across = wx * 0.78 - wy * 0.62;
    const ridge = Math.exp(-5 * noise(along * 0.8, across * 0.18) ** 2);
    const second = Math.exp(-7 * noise(along * 1.35 + 20, across * 0.26 + 9) ** 2);
    const folds = ridge * 0.5 + second * 0.2 + noise(wx * 0.3, wy * 0.3) * 0.2;
    // Kanvert ostida mato bosilib, past burma bo'lib yotadi.
    const calm = smooth(0.75, 1.5, Math.hypot(x / 1.75, y / (y > 0 ? 1.95 : 1.3)));
    return lerp(folds * 0.3 - 0.36, folds - 0.62, calm);
  };
};

const petalGeometry = (cup, curl) =>
  gridGeometry(18, 18, (u, v) => {
    const a = u * 2 - 1;
    const length = v;
    const width = 0.36 * Math.sin(Math.PI * Math.min(1, length * 0.86 + 0.06)) ** 0.62;
    const notch = 0.05 * Math.exp(-(a * a) / 0.05) * smooth(0.75, 1, length);
    const x = a * width;
    const y = (length - 0.5) * 0.74 - notch * length;
    const z = cup * (a * a * width * 1.5 + (length - 0.4) ** 2 * 0.5) + curl * smooth(0.72, 1, length) * 0.16 * (0.6 + a * a);
    return [x, y, z, u, v];
  });

export const createStage = (renderer) => {
  const scene = new Scene();
  scene.background = new Color("#12040a");
  scene.environment = softboxes(renderer);

  const key = new DirectionalLight("#fff4e9", 2.7);
  key.position.set(-5.2, 6.4, 7.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -5.2, right: 5.2, top: 5.2, bottom: -5.2, near: 1, far: 22 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.004;
  key.shadow.radius = 4;
  const fill = new HemisphereLight("#fff3ee", "#5a2430", 0.62);
  scene.add(key, fill);

  const backdrop = new Group();
  const height = satinHeight();
  const size = 21;
  const satin = new Mesh(
    gridGeometry(340, 340, (u, v) => {
      const x = (u - 0.5) * size;
      const y = (v - 0.5) * size;
      return [x, y, height(x, y), u, v];
    }),
    new MeshPhysicalMaterial({
      color: "#580a1d", roughness: 0.34, specularIntensity: 1, specularColor: new Color("#ff9aa6"), sheen: 1, sheenColor: new Color("#b03a52"), sheenRoughness: 0.35,
    }),
  );
  satin.receiveShadow = true;
  backdrop.add(satin);

  const shapes = [petalGeometry(0.34, 0.55), petalGeometry(0.2, -0.3), petalGeometry(0.46, 0.3)];
  const petalMap = petalTexture();
  const tones = ["#ffffff", "#d8c0c4", "#fff0e8"].map(
    (color) => new MeshPhysicalMaterial({
      map: petalMap, color, roughness: 0.62, sheen: 0.5, sheenColor: new Color("#e06078"), sheenRoughness: 0.5, side: DoubleSide,
    }),
  );
  const random = makeRandom(19);
  const spots = [
    [-1.95, 1.62], [-1.35, 1.95], [2.02, -1.45], [1.35, -1.85], [1.98, 1.55], [-2.05, -1.35], [-0.55, -2.05],
    [-2.9, 0.3], [3.0, 0.45], [-0.9, 3.1], [1.5, 3.4], [-1.6, -3.0], [0.75, -3.3], [-3.6, -2.2], [3.7, 2.6], [3.4, -2.6], [-3.5, 2.7],
  ];
  spots.forEach(([x, y], i) => {
    const petal = new Mesh(shapes[i % 3], tones[(i * 2) % 3]);
    // Barg burma ustida yotadi, uni teshib o'tmaydi.
    let top = height(x, y);
    for (let n = 0; n < 8; n += 1) top = Math.max(top, height(x + Math.cos(n * 0.785) * 0.26, y + Math.sin(n * 0.785) * 0.26) - 0.05);
    petal.position.set(x, y, top + 0.07);
    petal.rotation.set((random() - 0.5) * 0.36, (random() - 0.5) * 0.36, random() * Math.PI * 2);
    petal.scale.setScalar(0.72 + random() * 0.45);
    petal.castShadow = petal.receiveShadow = true;
    backdrop.add(petal);
  });
  scene.add(backdrop);

  return {
    scene,
    backdrop,
    /** 0 — yorug' xona, 1 — zarralar uchun qorong'i. */
    setNight(k) {
      key.intensity = lerp(2.7, 0.05, k);
      fill.intensity = lerp(0.62, 0.05, k);
      scene.environmentIntensity = lerp(0.85, 0.07, k);
    },
  };
};
