/**
 * Matnni qo'lda yozilgandek ko'rsatish.
 *
 * Har harf shriftdan chiziladi, uning o'q chizig'i (skeleti) topiladi va ruchka yuradigan yo'lga
 * aylantiriladi. Natija — siyoh xaritasi, "qachon yozildi" xaritasi va ruchka uchining yo'li.
 */
import { makeRandom } from "./util.js";

const EM = 84; // tahlil qilinadigan harf o'lchami, piksel
const PAD = 14;
const NEVER = 65535;
const AROUND = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

/** Zhang–Suen ingichkalashtirish. */
const thin = (mask, width, height) => {
  const image = mask.slice();
  const doomed = [];
  const ring = new Uint8Array(8);
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass += 1) {
      doomed.length = 0;
      for (let y = 1; y < height - 1; y += 1) {
        for (let x = 1; x < width - 1; x += 1) {
          const at = y * width + x;
          if (!image[at]) continue;
          let filled = 0;
          for (let n = 0; n < 8; n += 1) filled += ring[n] = image[at + AROUND[n][1] * width + AROUND[n][0]];
          if (filled < 2 || filled > 6) continue;
          let turns = 0;
          for (let n = 0; n < 8; n += 1) if (!ring[n] && ring[(n + 1) & 7]) turns += 1;
          if (turns !== 1) continue;
          const [north, , east, , south, , west] = ring;
          if (pass ? north * east * west || north * south * west : north * east * south || east * south * west) continue;
          doomed.push(at);
        }
      }
      for (const at of doomed) image[at] = 0;
      changed ||= doomed.length > 0;
    }
  }
  return image;
};

const labelParts = (mask, width) => {
  const label = new Int32Array(mask.length).fill(-1);
  const parts = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || label[start] >= 0) continue;
    const pixels = [start];
    label[start] = parts.length;
    for (let head = 0; head < pixels.length; head += 1) {
      for (const [dx, dy] of AROUND) {
        const next = pixels[head] + dy * width + dx;
        if (mask[next] && label[next] < 0) {
          label[next] = parts.length;
          pixels.push(next);
        }
      }
    }
    parts.push(pixels);
  }
  return parts;
};

/** Bitta bog'langan bo'lakning skeletini ruchka chiziqlariga ajratadi. */
const traceStrokes = (pixels, bone, width) => {
  const left = new Set(pixels.filter((at) => bone[at]));
  if (!left.size) {
    const middle = pixels[pixels.length >> 1];
    return [[[middle % width, Math.floor(middle / width)]]];
  }
  const neighbours = (at) => AROUND.map(([dx, dy]) => at + dy * width + dx).filter((next) => left.has(next));
  const rank = (at) => (at % width) + 0.35 * Math.floor(at / width);
  const ends = [...left].filter((at) => neighbours(at).length === 1);
  let at = (ends.length ? ends : [...left]).reduce((best, next) => (rank(next) < rank(best) ? next : best));
  const strokes = [];
  while (left.size) {
    const stroke = [];
    while (at !== undefined) {
      left.delete(at);
      const x = at % width;
      const y = Math.floor(at / width);
      stroke.push([x, y]);
      const [bx, by] = stroke[Math.max(0, stroke.length - 6)];
      const hx = x - bx || 0.01;
      const hy = y - by;
      let best = -Infinity;
      let next;
      for (const option of neighbours(at)) {
        const dx = (option % width) - x;
        const dy = Math.floor(option / width) - y;
        const straight = (dx * hx + dy * hy) / Math.hypot(dx, dy);
        if (straight > best) {
          best = straight;
          next = option;
        }
      }
      at = next;
    }
    if (stroke.length > 3 || !strokes.length) strokes.push(stroke);
    const [ex, ey] = stroke[stroke.length - 1];
    let nearest = Infinity;
    for (const option of left) {
      const far = Math.hypot((option % width) - ex, Math.floor(option / width) - ey);
      if (far < nearest) {
        nearest = far;
        at = option;
      }
    }
  }
  return strokes;
};

const analyseGlyph = (ctx, char, font) => {
  ctx.font = `${EM}px ${font}`;
  const box = ctx.measureText(char);
  const ox = Math.ceil(box.actualBoundingBoxLeft) + PAD;
  const oy = Math.ceil(box.actualBoundingBoxAscent) + PAD;
  const width = ox + Math.ceil(box.actualBoundingBoxRight) + PAD;
  const height = oy + Math.ceil(box.actualBoundingBoxDescent) + PAD;
  ctx.canvas.width = width;
  ctx.canvas.height = height;
  ctx.font = `${EM}px ${font}`;
  ctx.fillText(char, ox, oy);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const alpha = new Uint8Array(width * height);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i += 1) {
    alpha[i] = rgba[i * 4 + 3];
    mask[i] = alpha[i] > 100 ? 1 : 0;
  }
  const parts = labelParts(mask, width);
  const largest = Math.max(0, ...parts.map((part) => part.length));
  const minX = (part) => part.reduce((least, at) => Math.min(least, at % width), Infinity);
  // Nuqta va tutuq belgisi harf tanasidan keyin qo'yiladi.
  parts.sort((a, b) => (a.length < largest * 0.2) - (b.length < largest * 0.2) || minX(a) - minX(b));
  const bone = thin(mask, width, height);

  const path = []; // [x, y, vaqt, yangi chiziqmi]
  let clock = 0;
  for (const part of parts) {
    for (const stroke of traceStrokes(part, bone, width)) {
      stroke.forEach(([x, y], i) => {
        const last = path[path.length - 1];
        const step = last ? Math.hypot(x - last[0], y - last[1]) : 0;
        clock += i ? step : Math.min(14, step * 0.45);
        path.push([x, y, clock, i === 0]);
      });
    }
  }

  const when = new Float32Array(width * height).fill(-1);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let near = 110; // 10.5 piksel radius
      for (const [px, py, time] of path) {
        const far = (px - x) ** 2 + (py - y) ** 2;
        if (far < near) {
          near = far;
          when[y * width + x] = time;
        }
      }
    }
  }
  return { width, height, ox, oy, alpha, when, path, length: clock };
};

const glyphs = new Map(); // hamma varaqqa umumiy: harf bir marta tahlil qilinadi

/** So'zlarni qatorlarga bo'ladi; tire qator boshiga tushmaydi. */
const wrapWords = (ctx, text, limit) => {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+(?![–—])/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > limit) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  return lines;
};

/**
 * @param blocks [{ text, size, align: "left" | "right", gap, whole }] — `size` sahifa pikselida,
 *               `whole` — bo'linmaydigan qator (she'r misrasi)
 * @param area   { left, right, top, bottom } — matn sig'ishi kerak bo'lgan joy
 */
export const writeByHand = ({ width, height, font, blocks, area }) => {
  const page = document.createElement("canvas");
  page.width = width;
  page.height = height;
  const ctx = page.getContext("2d", { willReadFrequently: true });
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

  // Matn uzun bo'lsa, harflar joyga sig'guncha kichrayadi.
  let scale = 1;
  let lines;
  for (; ; scale *= 0.97) {
    lines = [];
    let wide = false;
    let y = area.top;
    for (const block of blocks) {
      const size = block.size * scale;
      ctx.font = `${size}px ${font}`;
      y += (block.gap ?? 0) * scale;
      for (const text of block.whole ? [block.text] : wrapWords(ctx, block.text, area.right - area.left)) {
        y += size * 1.28;
        const span = ctx.measureText(text).width;
        wide ||= span > area.right - area.left;
        lines.push({ text, size, y, x: block.align === "right" ? area.right - span : area.left });
      }
    }
    if ((y <= area.bottom && !wide) || scale < 0.35) break;
  }

  // Qisqa matn varaq tepasida yig'ilib qolmaydi.
  const slack = Math.max(0, area.bottom - (lines.at(-1)?.y ?? area.bottom)) * 0.42;
  for (const line of lines) line.y += slack;

  const random = makeRandom(77);
  const when = new Uint8Array(width * height * 2).fill(255);
  const owner = new Uint8Array(width * height);
  const path = [];
  let clock = 0;
  ctx.fillStyle = "#000";
  for (const { text, size, x, y } of lines) {
    const drift = (random() - 0.5) * 0.012;
    [...text].forEach((char, i, chars) => {
      if (char === " ") {
        clock += 16;
        return;
      }
      if (!glyphs.has(char)) glyphs.set(char, analyseGlyph(probe, char, font));
      const glyph = glyphs.get(char);
      ctx.font = `${size}px ${font}`;
      const gx = x + ctx.measureText(chars.slice(0, i).join("")).width;
      const gy = y + (gx - x) * drift + (random() - 0.5) * size * 0.045;
      const zoom = (size / EM) * (0.97 + random() * 0.06);
      const turn = (random() - 0.5) * 0.05;
      const cos = Math.cos(turn) * zoom;
      const sin = Math.sin(turn) * zoom;

      ctx.setTransform(cos, sin, -sin, cos, gx, gy);
      ctx.font = `${EM}px ${font}`;
      ctx.globalAlpha = 0.86 + random() * 0.14;
      ctx.fillText(char, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      const first = glyph.path[0];
      const toPage = (px, py) => {
        const ax = px - glyph.ox;
        const ay = py - glyph.oy;
        return [gx + ax * cos - ay * sin, gy + ax * sin + ay * cos];
      };
      const last = path[path.length - 1];
      if (last) {
        const [sx, sy] = toPage(first[0], first[1]);
        clock += Math.min(40, Math.hypot(sx - last[0], sy - last[1]) * 0.4);
      }
      for (const [px, py, time, lifted] of glyph.path) path.push([...toPage(px, py), clock + time * zoom, lifted]);

      const reach = Math.max(glyph.width, glyph.height) * zoom;
      const x0 = Math.max(0, Math.floor(gx - glyph.ox * zoom - 8));
      const x1 = Math.min(width - 1, Math.ceil(gx + reach + 8));
      const y0 = Math.max(0, Math.floor(gy - glyph.oy * zoom - 8));
      const y1 = Math.min(height - 1, Math.ceil(gy + reach + 8));
      const inverse = 1 / (zoom * zoom);
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) {
          const ax = px - gx;
          const ay = py - gy;
          const u = Math.round((ax * cos + ay * sin) * inverse + glyph.ox);
          const v = Math.round((ay * cos - ax * sin) * inverse + glyph.oy);
          if (u < 0 || v < 0 || u >= glyph.width || v >= glyph.height) continue;
          const local = glyph.when[v * glyph.width + u];
          const at = py * width + px;
          const strength = 1 + Math.min(254, glyph.alpha[v * glyph.width + u]);
          if (local < 0 || owner[at] >= strength) continue;
          owner[at] = strength;
          const time = Math.min(NEVER - 1, Math.round(clock + local * zoom));
          when[at * 2] = time >> 8;
          when[at * 2 + 1] = time & 255;
        }
      }
      clock += glyph.length * zoom;
      if (/[.,!?–—]/.test(char)) clock += 70;
    });
    clock += 30;
  }

  const rgba = ctx.getImageData(0, 0, width, height).data;
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i += 1) ink[i] = rgba[i * 4 + 3];
  return { ink, when, path, length: clock, bottom: lines.length ? lines[lines.length - 1].y : area.top };
};

/** Ruchka uchining `time` paytidagi o'rni: { x, y, lift } (sahifa pikselida). */
export const makePenTrack = (path) => {
  let at = 0;
  return (time) => {
    if (!path.length) return { x: 0, y: 0, lift: 1 };
    if (time < path[at][2]) at = 0;
    while (at < path.length - 2 && path[at + 1][2] <= time) at += 1;
    const a = path[at];
    const b = path[Math.min(at + 1, path.length - 1)];
    const k = b[2] > a[2] ? Math.min(1, (time - a[2]) / (b[2] - a[2])) : 1;
    const lift = b[3] ? Math.sin(k * Math.PI) * Math.min(1, Math.hypot(b[0] - a[0], b[1] - a[1]) / 60) : 0;
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, lift };
  };
};
