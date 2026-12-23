/** Zar zarralar: xatdan ko'tarilib yurakka, undan keyin rasmga yig'iladi. */
import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Sphere, Vector3 } from "../vendor/three.js";
import { clamp, makeNoise, makeRandom, smooth } from "./util.js";

export const PICTURE_HEIGHT = 4.1;
const DUST = 0.035; // rasm atrofida suzib yuradigan zarralar ulushi

const vertexShader = /* glsl */ `
  attribute vec3 aFrom; attribute vec3 aHeart; attribute vec3 aColor; attribute vec4 aSeed;
  uniform float uTime, uRise, uForm, uBeat, uPixels, uSize, uMotion, uHeartSize;
  uniform vec3 uSource; uniform vec3 uRipple; // xy — markaz, z — o'tgan vaqt (manfiy — o'chiq)
  varying vec3 vColor; varying float vRound;

  float staged(float k, float delay, float spread) {
    float t = clamp((k * (1.0 + spread) - delay * spread), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }
  vec3 flow(vec3 p, float t) {
    return vec3(
      sin(p.y * 1.7 + t) + sin(p.z * 2.3 - t * 0.7) * 0.6,
      sin(p.z * 1.9 + t * 0.8) + sin(p.x * 2.1 + t) * 0.6,
      sin(p.x * 1.6 - t * 0.9) + sin(p.y * 2.4 + t * 0.6) * 0.6);
  }
  void main() {
    bool dust = aSeed.w > 1.5;
    // Xat yurakchadan boshlab tarqaladi.
    float turn = clamp(distance(aFrom.xy, uSource.xy) * 0.2 + aSeed.x * 0.16, 0.0, 1.0);
    float rise = staged(uRise, turn, 0.9);
    float form = staged(uForm, clamp(length(position.xy) * 0.24 + aSeed.y * 0.35, 0.0, 1.0), 0.9);

    vec3 heart = aHeart * (uHeartSize * (1.0 + uBeat * 0.13));
    vec3 lifted = mix(aFrom, heart, rise);
    float air = sin(rise * 3.14159);
    lifted += (flow(aFrom * 0.8 + aSeed.xyz * 1.4, uTime * 1.1) * 0.62 + vec3(0.0, 0.35, 0.9)) * air * uMotion;

    vec3 goal = position;
    if (dust) goal += flow(position * 0.5 + aSeed.xyz * 6.0, uTime * 0.23) * 0.24 * uMotion;
    else goal += flow(position * 1.1, uTime * 0.55) * 0.009 * uMotion; // birga "nafas oladi", oraliq ochilmaydi

    vec3 p = mix(lifted, goal, form);
    float burst = sin(form * 3.14159);
    vec3 away = normalize(aHeart + (aSeed.xyz - 0.5) * 0.9 + vec3(0.0001));
    p += (away * (0.7 + aSeed.z * 1.5) + flow(aHeart * 1.6 + aSeed.xyz * 2.0, uTime) * 0.4) * burst * uMotion;

    float wave = 0.0;
    if (uRipple.z >= 0.0) {
      float d = distance(position.xy, uRipple.xy) - uRipple.z * 3.4;
      wave = exp(-d * d * 16.0) * exp(-uRipple.z * 1.5) * form;
      p.z += wave * 0.5;
    }

    float glint = pow(0.5 + 0.5 * sin(uTime * (1.2 + aSeed.z * 3.4) + aSeed.x * 50.0), 24.0);
    vec3 gold = mix(vec3(0.72, 0.42, 0.14), vec3(1.0, 0.86, 0.56), aSeed.y);
    float lit = dot(normalize(vec3(aHeart.x, aHeart.y - 0.1, aHeart.z * 2.6)), normalize(vec3(-0.5, 0.62, 0.72)));
    lit = clamp(lit * 0.72 + 0.2 + (aSeed.y - 0.5) * 0.3, 0.0, 1.0);
    vec3 rose = mix(vec3(0.30, 0.0, 0.06), vec3(0.86, 0.09, 0.20), smoothstep(0.0, 0.55, lit));
    rose = mix(rose, vec3(1.0, 0.62, 0.58), smoothstep(0.62, 1.0, lit));
    float shine = 0.85 + glint * 1.6;
    vec3 body = mix(gold * shine, mix(rose, gold * shine, step(0.9, aSeed.z)), rise);
    float settled = smoothstep(0.55, 1.0, form);
    vec3 last = dust ? gold * (0.7 + glint * 1.4) : aColor + vec3(1.0, 0.84, 0.55) * glint * step(0.985, aSeed.x) * step(0.9, aSeed.w) * 0.8;
    vColor = mix(mix(body, gold * shine, burst * 0.75), last, dust ? form : settled) + vec3(0.30, 0.20, 0.09) * wave;

    vec4 view = modelViewMatrix * vec4(p, 1.0);
    float size = mix(0.62 + aSeed.y * 0.55, dust ? 0.45 + aSeed.y * 0.9 : aSeed.w + wave * 0.6, form);
    float seen = smoothstep(0.0, 0.04, uRise * 1.9 - turn * 0.9);
    gl_Position = projectionMatrix * view;
    gl_PointSize = seen * size * uSize * uPixels / -view.z;
    // Nol o'lchamli nuqtani videokarta 1 piksel qilib chizadi — hali ko'tarilmagani kadrdan chiqariladi.
    if (seen <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    // Juda mayda nuqtani yumaloqlash rangini yo'qotadi, shuning uchun u to'liq piksel bo'lib qoladi.
    vRound = smoothstep(2.6, 5.0, gl_PointSize);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor; varying float vRound;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float soft = fwidth(d);
    float alpha = mix(1.0, 1.0 - smoothstep(0.5 - soft, 0.5, d), vRound);
    if (alpha < 0.05) discard;
    // Ranglar allaqachon sRGB: rasm tuslari o'zgarmasdan chiqadi.
    gl_FragColor = vec4(vColor, alpha);
  }
`;

const insideHeart = (u, v) => (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0;

/** Hajmli yurak: hoshiya tomon yupqalashadi. */
const heartCloud = (count, random) => {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    let u;
    let v;
    do {
      u = random() * 2.4 - 1.2;
      v = random() * 2.4 - 1.1;
    } while (!insideHeart(u, v));
    let low = 1;
    let high = 8;
    for (let n = 0; n < 9; n += 1) {
      const mid = (low + high) / 2;
      if (insideHeart(u * mid, v * mid)) low = mid;
      else high = mid;
    }
    const depth = Math.sqrt(Math.max(0, 1 - 1 / (low * low))) * 0.52;
    const shell = 1 - random() ** 3 * 0.5;
    out.set([u, v - 0.1, depth * shell * (random() < 0.5 ? -1 : 1)], i * 3);
  }
  return out;
};

const dustPoint = (random) => {
  const angle = random() * Math.PI * 2;
  const reach = 1.7 + random() ** 0.7 * 2.6;
  const x = Math.cos(angle) * reach * 0.8;
  const y = Math.sin(angle) * reach * 0.95;
  // Rasm oldini to'smasligi uchun o'rtadagilari orqada suzadi.
  const covers = Math.abs(x) < 2.1 && Math.abs(y) < 2.5;
  return [x, y, covers ? -0.5 - random() * 1.6 : (random() - 0.5) * 3.2];
};

const blur = (source, width, height, radius) => {
  let from = source;
  for (let pass = 0; pass < 4; pass += 1) {
    const to = new Float32Array(from.length);
    const [lines, length, step, jump] = pass % 2 ? [width, height, width, 1] : [height, width, 1, width];
    for (let line = 0; line < lines; line += 1) {
      const start = line * jump;
      const at = (n) => from[start + clamp(n, 0, length - 1) * step];
      let sum = 0;
      for (let n = -radius; n <= radius; n += 1) sum += at(n);
      for (let n = 0; n < length; n += 1) {
        to[start + n * step] = sum / (radius * 2 + 1);
        sum += at(n + radius + 1) - at(n - radius);
      }
    }
    from = to;
  }
  return from;
};

/** Yorug'likdan taxminiy hajm: relyef fayli bo'lmagan rasm uchun. */
const guessDepth = (pixels, columns, rows) => {
  const light = new Float32Array(columns * rows);
  for (let i = 0; i < light.length; i += 1) {
    light[i] = (pixels[i * 4] * 0.3 + pixels[i * 4 + 1] * 0.59 + pixels[i * 4 + 2] * 0.11) / 255;
  }
  const broad = blur(light, columns, rows, Math.max(2, Math.round(columns / 16)));
  const fine = blur(light, columns, rows, Math.max(1, Math.round(columns / 90)));
  return light.map((_, i) => {
    const u = ((i % columns) / columns) * 2 - 1;
    const v = (Math.floor(i / columns) / rows) * 2 - 1;
    return (broad[i] - 0.5) * 0.5 + (fine[i] - broad[i]) * 0.3 + (1 - u * u * 0.55 - v * v * 0.45) * 0.6 - 0.3;
  });
};

/** Rasmni markazdan kesib, `columns`×`rows` piksel qilib o'qiydi. */
const readPixels = (image, aspect, columns, rows) => {
  const element = document.createElement("canvas");
  element.width = columns;
  element.height = rows;
  const ctx = element.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  const width = Math.min(image.naturalWidth, image.naturalHeight * aspect);
  const height = width / aspect;
  ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, 0, 0, columns, rows);
  return ctx.getImageData(0, 0, columns, rows).data;
};

/**
 * Rasmdan hajmli nuqtalar.
 * `relief` (ixtiyoriy) — rasm bilan bir xil nisbatdagi xarita: R — chuqurlik (0 — orqada, 255 — oldinda),
 * G — to'rt baravar zich zarra kerak bo'lgan joylar (yuz, qo'l), B — orqasidan fon ko'rinadigan joylar.
 * `backdrop` (ixtiyoriy) — odamlarsiz fon: aylantirganda ular ortida bo'shliq ochilmaydi.
 */
export const pictureCloud = (image, relief, backdrop, count) => {
  const aspect = clamp(image.naturalWidth / image.naturalHeight, 0.5, 1.6);
  // Har katakka o'rtacha nechta zarra ketishi — to'r shunga qarab tanlanadi.
  let load = 1;
  if (relief) {
    const sample = readPixels(relief, aspect, 120, 160);
    for (let i = 0; i < sample.length; i += 4) {
      if (sample[i + 1] > 127) load += 3 / 19200;
      if (backdrop && sample[i + 2] > 127) load += 0.5 / 19200;
    }
  }
  const usable = (count * (1 - DUST)) / load;
  const columns = Math.floor(Math.sqrt(usable * aspect));
  const rows = Math.floor(usable / columns);
  // Hamma o'qish ikki baravar mayda to'rda: oddiy katak undan 2×2 ni o'rtachalaydi.
  const wide = columns * 2;
  const pixels = readPixels(image, aspect, wide, rows * 2);
  const map = relief && readPixels(relief, aspect, wide, rows * 2);
  const behind = map && backdrop && readPixels(backdrop, aspect, columns, rows);
  const guess = map ? null : guessDepth(pixels, wide, rows * 2);

  const random = makeRandom(12);
  const noise = makeNoise(6);
  const height = PICTURE_HEIGHT * Math.min(1, 0.98 / aspect);
  const width = height * aspect;
  const cell = height / rows;
  const position = new Float32Array(count * 3);
  const color = new Uint8Array(count * 3);
  const grade = new Float32Array(count);
  const depthOf = (level) => ((level / 255) * 1.28 - 0.66) * (height / PICTURE_HEIGHT);
  const depthAt = map ? (at) => depthOf(map[at * 4]) : (at) => guess[at];
  let used = 0;
  const put = (x, y, z, red, green, blue, scale) => {
    if (used >= count) return;
    position.set([x, y, z], used * 3);
    color.set([red, green, blue], used * 3);
    grade[used] = scale;
    used += 1;
  };
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const u = (column + 0.5) / columns;
      const v = (row + 0.5) / rows;
      // Hoshiya kesilgan emas, zarga sochilib ketadi.
      const border = Math.min(Math.min(u, 1 - u) * aspect, v, 1 - v);
      const keep = smooth(0, 0.075, border + noise(u * 14 * aspect, v * 14) * 0.028);
      if (random() > keep * 1.02 + 0.015) continue;
      const loose = (1 - keep) * 0.4;
      const shake = () => (random() - 0.5) * (cell * 0.22 + loose * 0.3);
      const x = (u - 0.5) * width;
      const y = (0.5 - v) * height;
      const corner = row * 2 * wide + column * 2;
      if (behind && map[corner * 4 + 2] > 127 && (row + column) % 2 === 0) {
        const at = (row * columns + column) * 4;
        put(x + shake(), y + shake(), depthOf(16) + (random() - 0.5) * loose, behind[at], behind[at + 1], behind[at + 2], 1.45);
      }
      const four = [corner, corner + 1, corner + wide, corner + wide + 1];
      if (map && map[corner * 4 + 1] > 127) {
        four.forEach((at, n) => {
          const dx = (n % 2 ? 0.25 : -0.25) * cell;
          const dy = (n < 2 ? 0.25 : -0.25) * cell;
          put(x + dx, y + dy, depthAt(at), pixels[at * 4], pixels[at * 4 + 1], pixels[at * 4 + 2], 0.58);
        });
        continue;
      }
      const mean = (channel) => four.reduce((sum, at) => sum + pixels[at * 4 + channel], 0) / 4;
      put(x + shake(), y + shake(), depthAt(corner) + (random() - 0.5) * loose, mean(0), mean(1), mean(2), 1);
    }
  }
  // Ortgan zarralarning ozgina qismi havoda suzadi, qolgani rasmni zichlashtiradi.
  const kept = used;
  while (used < count) {
    if (used - kept < count * DUST) put(...dustPoint(random), 0, 0, 0, 2);
    else {
      const twin = Math.floor(random() * kept);
      const [x, y, z] = position.subarray(twin * 3, twin * 3 + 3);
      const spread = cell * grade[twin];
      put(x + (random() - 0.5) * spread, y + (random() - 0.5) * spread, z - 0.004, ...color.subarray(twin * 3, twin * 3 + 3), grade[twin]);
    }
  }
  return { position, color, grade, size: cell * 1.95 };
};

/** Rasm qo'yilmaguncha ko'rinadigan atirgul (matematik sirt). */
export const roseCloud = (count) => {
  const random = makeRandom(21);
  const position = new Float32Array(count * 3);
  const color = new Uint8Array(count * 3);
  const grade = new Float32Array(count).fill(1);
  const petal = (x, theta) => {
    const phi = (Math.PI / 2) * Math.exp(-theta / (8 * Math.PI));
    const wave = (((3.6 * theta) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const edge = 1 - 0.5 * (1.25 * (1 - wave / Math.PI) ** 2 - 0.25) ** 2;
    const bulge = 1.95653 * x * x * (1.27689 * x - 1) ** 2 * Math.sin(phi);
    const r = edge * (x * Math.sin(phi) + bulge * Math.cos(phi));
    return [r * Math.sin(theta), r * Math.cos(theta), edge * (x * Math.cos(phi) - bulge * Math.sin(phi))];
  };
  /** Birlik normal va parallelogramm yuzi. */
  const cross = (a, b, o) => {
    const [x1, y1, z1] = [a[0] - o[0], a[1] - o[1], a[2] - o[2]];
    const [x2, y2, z2] = [b[0] - o[0], b[1] - o[1], b[2] - o[2]];
    const n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2];
    const length = Math.hypot(...n) || 1;
    return [n.map((value) => value / length), length];
  };
  const patch = () => {
    const x = random();
    const theta = -2 * Math.PI + random() * 17 * Math.PI;
    const o = petal(x, theta);
    const [n, area] = cross(petal(Math.min(1.02, x + 0.004), theta), petal(x, theta + 0.004), o);
    return { x, o, n, area };
  };
  // Zarralar sirtga yuzasiga mutanosib taqsimlanadi — tashqi barglar siyrak qolmaydi.
  const widest = Array.from({ length: 600 }, () => patch().area).sort((a, b) => b - a)[12];
  const light = [-0.42, 0.55, 0.72];
  const tilt = 0.62;
  for (let i = 0; i < count; i += 1) {
    if (random() < DUST) {
      position.set(dustPoint(random), i * 3);
      grade[i] = 2;
      continue;
    }
    if (random() < 0.2) {
      // Poya va ikki barg.
      const leaf = random();
      let p;
      let shade;
      if (leaf < 0.34) {
        const t = random();
        const a = random() * Math.PI * 2;
        p = [Math.sin(t * 2.2) * 0.22 + Math.cos(a) * 0.05, 0.1 - t * 2.35, Math.sin(a) * 0.05 - 0.15];
        shade = 0.35 + 0.45 * Math.max(0, Math.cos(a - 2));
      } else {
        const sign = leaf < 0.67 ? 1 : -1;
        const t = random();
        const across = random() * 2 - 1;
        const wide = Math.sin(Math.PI * t ** 0.8) * 0.27;
        const reach = 0.03 + t * 1.2;
        p = [
          sign * reach + 0.16, -0.95 - (sign > 0 ? 0.25 : 0) + t * 0.55 + across * wide, Math.abs(across) * wide * 0.6 + Math.sin(t * 2.6) * 0.18 - 0.15,
        ];
        shade = (Math.abs(across) < 0.035 ? 0.95 : 0.42 + 0.3 * t + across * 0.16) + Math.sin((t * 3 - Math.abs(across)) * 22) * 0.05;
      }
      position.set(p, i * 3);
      color.set([34 + shade * 70, 52 + shade * 105, 34 + shade * 48], i * 3);
      continue;
    }
    let spot = patch();
    while (spot.area < widest * random()) spot = patch();
    const { x, o } = spot;
    let { n } = spot;
    const place = ([px, py, pz]) => [
      px * 1.42, (py * Math.cos(tilt) + pz * Math.sin(tilt)) * 1.42 + 0.42, (pz * Math.cos(tilt) - py * Math.sin(tilt)) * 1.42,
    ];
    n = [n[0], n[1] * Math.cos(tilt) + n[2] * Math.sin(tilt), n[2] * Math.cos(tilt) - n[1] * Math.sin(tilt)];
    if (n[2] < 0) n = n.map((value) => -value);
    const lit = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
    const hollow = 0.32 + 0.68 * smooth(0.25, 1, x);
    const tone = (0.2 + lit * 0.8) * hollow + smooth(0.93, 1, x) * 0.16;
    position.set(place(o), i * 3);
    color.set([Math.min(255, 48 + tone * 215), Math.min(255, 4 + tone * tone * 88), Math.min(255, 18 + tone * tone * 92)], i * 3);
  }
  return { position, color, grade, size: 0.024 };
};

export const createParticles = (count) => {
  const random = makeRandom(3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i += 1) seed[i] = random();
  const geometry = new BufferGeometry();
  geometry.setAttribute("aHeart", new BufferAttribute(heartCloud(count, random), 3));
  geometry.setAttribute("aSeed", new BufferAttribute(seed, 4));
  geometry.setAttribute("aFrom", new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.boundingSphere = new Sphere(new Vector3(), 50);
  const uniforms = {
    uTime: { value: 0 }, uRise: { value: 0 }, uForm: { value: 0 }, uBeat: { value: 0 }, uPixels: { value: 1 }, uSize: { value: 0.016 },
    uMotion: { value: 1 }, uHeartSize: { value: 1.2 }, uSource: { value: new Vector3() }, uRipple: { value: new Vector3(0, 0, -1) },
  };
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, alphaToCoverage: true, toneMapped: false });
  const points = new Points(geometry, material);
  points.visible = false;
  return {
    count,
    points,
    uniforms,
    /** `grade`: 2 — havodagi zar, boshqasi — rasm zarrasining nisbiy kattaligi. */
    setCloud({ position, color, grade, size }) {
      for (let i = 0; i < count; i += 1) seed[i * 4 + 3] = grade[i];
      geometry.attributes.aSeed.needsUpdate = true;
      geometry.setAttribute("position", new BufferAttribute(position, 3));
      geometry.setAttribute("aColor", new BufferAttribute(color, 3, true));
      uniforms.uSize.value = size;
    },
    /** `pick(u, v, out)` — zarra ko'tariladigan joy (xat yuzasi). */
    setOrigin(pick) {
      const from = geometry.attributes.aFrom;
      const spot = new Vector3();
      const draw = makeRandom(15);
      for (let i = 0; i < count; i += 1) pick(draw(), draw(), spot).toArray(from.array, i * 3);
      from.needsUpdate = true;
    },
  };
};
