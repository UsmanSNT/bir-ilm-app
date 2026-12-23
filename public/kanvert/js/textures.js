/** Protsedurali teksturalar: tashqi rasm ishlatilmaydi. */
import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
} from "../vendor/three.js";
import { clamp, makeNoise, makeRandom } from "./util.js";

const TAU = Math.PI * 2;

const canvas = (width, height) => {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return [element, element.getContext("2d")];
};

const colorTexture = (element, anisotropy) => {
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
};

/** Balandlik maydonidan normal xarita. `wrap` — chekkalari choksiz ulanadi. */
export const normalMapFrom = (height, width, rows, strength, wrap) => {
  const data = new Uint8Array(width * rows * 4);
  const pick = wrap
    ? (x, y) => height[((y + rows) % rows) * width + ((x + width) % width)]
    : (x, y) => height[clamp(y, 0, rows - 1) * width + clamp(x, 0, width - 1)];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const nx = (pick(x - 1, y) - pick(x + 1, y)) * strength;
      const ny = (pick(x, y - 1) - pick(x, y + 1)) * strength;
      const inv = 127.5 / Math.hypot(nx, ny, 1);
      const i = (y * width + x) * 4;
      data[i] = 127.5 + nx * inv;
      data[i + 1] = 127.5 + ny * inv;
      data[i + 2] = 127.5 + inv;
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, width, rows, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  if (wrap) texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
};

/** Paxta qog'ozining donadorligi (choksiz). */
export const paperGrain = (anisotropy) => {
  const size = 384;
  const noise = makeNoise(11);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let value = 0;
      for (const [cells, gain] of [[12, 0.7], [48, 0.3], [128, 0.3], [192, 0.34]]) {
        value += noise((x / size) * cells, (y / size) * cells, cells) * gain;
      }
      height[y * size + x] = value;
    }
  }
  const texture = normalMapFrom(height, size, size, 0.16, true);
  texture.anisotropy = anisotropy;
  return texture;
};

/** Qog'oz rangi: mayda tolalar va bir tekis bo'lmagan ohang. */
const paintPaper = (ctx, width, height, tint, seed) => {
  const random = makeRandom(seed);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 26; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const r = (0.12 + random() * 0.3) * width;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, random() > 0.5 ? "rgba(255,250,240,0.10)" : "rgba(120,70,50,0.045)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.lineWidth = Math.max(0.6, width / 1400);
  for (let i = 0; i < 900; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const angle = random() * TAU;
    const length = (0.004 + random() * 0.012) * width;
    ctx.strokeStyle = random() > 0.45 ? "rgba(255,255,250,0.16)" : "rgba(110,70,50,0.09)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
      x + Math.cos(angle + 0.7) * length * 1.7,
      y + Math.sin(angle + 0.7) * length * 1.7,
    );
    ctx.stroke();
  }
};

export const paperColor = (width, height, tint, seed, anisotropy) => {
  const [element, ctx] = canvas(width, height);
  paintPaper(ctx, width, height, tint, seed);
  return colorTexture(element, anisotropy);
};

/** Bitta novda: egri poya, barglar va uchida g'uncha. */
const sprig = (ctx, random, x, y, angle, length) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const bend = (random() - 0.5) * length * 0.5;
  const at = (k) => [k * length, Math.sin(k * Math.PI * 0.75) * bend];
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let k = 0.05; k <= 1; k += 0.05) ctx.lineTo(...at(k));
  ctx.stroke();
  const leaf = (k, side, size) => {
    const [px, py] = at(k);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(side * (0.75 + random() * 0.25) + bend / length);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(size * 0.25, -size * 0.3, size * 0.75, -size * 0.26, size, 0);
    ctx.bezierCurveTo(size * 0.75, size * 0.2, size * 0.25, size * 0.24, 0, 0);
    ctx.fill();
    ctx.restore();
  };
  for (let k = 0.2; k < 0.92; k += 0.14) {
    const size = length * 0.24 * (1.05 - k * 0.55);
    leaf(k, 1, size);
    leaf(k + 0.05, -1, size * 0.94);
  }
  leaf(1, 0.001, length * 0.17);
  ctx.restore();
};

/**
 * Kanvert astari: to'q olcha fonda zarhal novdalar.
 * `metal` xaritasi zarhalni haqiqiy metall qiladi — yorug'likda yaltiraydi.
 */
export const linerTextures = (anisotropy) => {
  const width = 1024;
  const height = 720;
  const [color, c] = canvas(width, height);
  const [metal, m] = canvas(width, height);
  c.fillStyle = "#4b0c1c";
  c.fillRect(0, 0, width, height);
  // G kanali — g'adir-budurlik, B kanali — metall.
  m.fillStyle = "rgb(0,205,0)";
  m.fillRect(0, 0, width, height);
  c.fillStyle = c.strokeStyle = "#e3b566";
  m.fillStyle = m.strokeStyle = "rgb(0,78,255)";
  c.lineWidth = m.lineWidth = 2.2;
  const random = makeRandom(5);
  const step = 118;
  for (let row = 0; row * step * 0.8 < height + step; row += 1) {
    for (let col = 0; col * step < width + step; col += 1) {
      const x = col * step + (row % 2 ? step / 2 : 0) + (random() - 0.5) * 16;
      const y = row * step * 0.8 + (random() - 0.5) * 16;
      const angle = -Math.PI / 2 + (random() - 0.5) * 1.5 + (row % 2 ? 0.5 : -0.5);
      const length = 74 + random() * 18;
      const seed = (row * 97 + col) * 13 + 1;
      sprig(c, makeRandom(seed), x, y, angle, length);
      sprig(m, makeRandom(seed), x, y, angle, length);
    }
  }
  const metalTexture = new CanvasTexture(metal);
  metalTexture.anisotropy = anisotropy;
  return { map: colorTexture(color, anisotropy), metal: metalTexture };
};

const heartPath = (ctx, x, y, size) => {
  ctx.beginPath();
  for (let i = 0; i <= 80; i += 1) {
    const a = (i / 80) * TAU;
    const px = x + (size * 16 * Math.sin(a) ** 3) / 17;
    const py = y - (size * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))) / 17;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
};

/** Marka: tishli chet, gravyura uslubidagi yurak. */
const paintStamp = (ctx, x, y, width, height) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = "rgba(70,30,20,0.45)";
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  const tooth = width / 12;
  const edge = (x0, y0, x1, y1) => {
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / tooth);
    const heading = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < n; i += 1) {
      const k = (i + 0.5) / n;
      ctx.arc(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, tooth * 0.3, heading + Math.PI, heading, true);
    }
  };
  edge(0, 0, width, 0);
  edge(width, 0, width, height);
  edge(width, height, 0, height);
  edge(0, height, 0, 0);
  ctx.closePath();
  ctx.fillStyle = "#fbf3e6";
  ctx.fill();
  ctx.shadowColor = "transparent";
  const pad = width * 0.1;
  ctx.fillStyle = "#8c1f33";
  ctx.fillRect(pad, pad, width - pad * 2, height - pad * 2);
  ctx.beginPath();
  ctx.rect(pad, pad, width - pad * 2, height - pad * 2);
  ctx.clip();
  ctx.strokeStyle = "rgba(255,226,205,0.30)";
  ctx.lineWidth = 1;
  for (let r = 6; r < height; r += 5) {
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.45, r, 0, TAU);
    ctx.stroke();
  }
  heartPath(ctx, width / 2, height * 0.43, width * 0.25);
  ctx.fillStyle = "#fbe9dc";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(140,31,51,0.55)";
  for (let i = -height; i < width; i += 5) {
    ctx.beginPath();
    ctx.moveTo(i, height);
    ctx.lineTo(i + height, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "#fbe9dc";
  ctx.font = `600 ${width * 0.12}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText("SEVGI", width / 2, height * 0.84);
  ctx.restore();
};

const paintPostmark = (ctx, x, y, radius) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.22);
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = ctx.fillStyle = "#2b2230";
  ctx.lineWidth = 2.6;
  for (const r of [radius, radius * 0.64]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  }
  ctx.font = `700 ${radius * 0.23}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = "YURAKDAN YURAKKA · ";
  for (let i = 0; i < text.length; i += 1) {
    ctx.save();
    ctx.rotate((i / text.length) * TAU);
    ctx.fillText(text[i], 0, -radius * 0.82);
    ctx.restore();
  }
  heartPath(ctx, 0, 0, radius * 0.27);
  ctx.fill();
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    for (let k = 0; k <= 60; k += 1) {
      const px = -radius * (1.05 + (k / 60) * 2.1);
      const py = i * radius * 0.32 + Math.sin(k * 0.42) * radius * 0.08;
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.stroke();
  }
  // Muhr bir tekis bosilmaydi: ayrim joylari o'chgan.
  const random = makeRandom(31);
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 260; i += 1) {
    ctx.beginPath();
    ctx.arc((random() * 4.2 - 3.2) * radius, (random() * 2 - 1) * radius, random() * 2.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
};

/** Kanvertning manzil tomoni: marka, pochta muhri va qo'lda yozilgan ism. */
export const addressTexture = (width, height, tint, name, font, ink, anisotropy) => {
  const [element, ctx] = canvas(width, height);
  paintPaper(ctx, width, height, tint, 3);
  const stampWidth = width * 0.135;
  paintStamp(ctx, width * 0.825, height * 0.075, stampWidth, stampWidth * 1.24);

  const [mark, markCtx] = canvas(width, height);
  paintPostmark(markCtx, width * 0.775, height * 0.225, width * 0.075);
  ctx.globalCompositeOperation = "multiply";
  ctx.drawImage(mark, 0, 0);

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  let size = height * 0.26;
  ctx.font = `${size}px ${font}`;
  size *= Math.min(1, (width * 0.7) / ctx.measureText(name).width);
  ctx.font = `${size}px ${font}`;
  ctx.translate(width * 0.47, height * 0.64);
  ctx.rotate(-0.035);
  ctx.fillText(name, 0, 0);
  return colorTexture(element, anisotropy);
};

/** Qopqoq: cheti bo'ylab bosilgan ingichka zarhal chiziq. `line` — [s, t] nuqtalar (t yuqoridan). */
export const flapTextures = (width, height, tint, line, anisotropy) => {
  const [color, c] = canvas(width, height);
  const [metal, m] = canvas(width, height);
  paintPaper(c, width, height, tint, 14);
  m.fillStyle = "rgb(0,220,0)";
  m.fillRect(0, 0, width, height);
  c.strokeStyle = "#dca24c";
  m.strokeStyle = "rgb(0,84,255)";
  for (const ctx of [c, m]) {
    ctx.lineJoin = "round";
    for (const [shift, thick] of [[0, 6], [-13, 2]]) {
      ctx.lineWidth = thick;
      ctx.beginPath();
      line.forEach(([s, t], i) => ctx[i ? "lineTo" : "moveTo"](s * width, t * height + shift));
      ctx.stroke();
    }
  }
  const metalTexture = new CanvasTexture(metal);
  metalTexture.anisotropy = anisotropy;
  return { map: colorTexture(color, anisotropy), metal: metalTexture };
};

/** Barg: tubi och, cheti to'q, mayda tomirlar. */
export const petalTexture = () => {
  const size = 256;
  const [element, ctx] = canvas(size, size);
  const shade = ctx.createLinearGradient(0, size, 0, 0);
  shade.addColorStop(0, "#f3c9b4");
  shade.addColorStop(0.16, "#d24a58");
  shade.addColorStop(0.6, "#a80f2a");
  shade.addColorStop(1, "#6f0719");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);
  const random = makeRandom(8);
  for (let i = 0; i < 90; i += 1) {
    const s = random();
    ctx.strokeStyle = random() > 0.5 ? "rgba(255,190,190,0.10)" : "rgba(60,0,12,0.16)";
    ctx.lineWidth = 0.6 + random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(size * (0.5 + (s - 0.5) * 0.35), size);
    ctx.quadraticCurveTo(size * (0.5 + (s - 0.5) * 0.9), size * 0.5, size * s, 0);
    ctx.stroke();
  }
  return colorTexture(element, 4);
};
