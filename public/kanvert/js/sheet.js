/** Qalinligi bor, egiladigan qog'oz varag'i: tashqi yuz, ichki yuz va qirra. */
import { BufferAttribute, BufferGeometry, Vector3 } from "../vendor/three.js";

const du = new Vector3();
const dv = new Vector3();
const normal = new Vector3();
const along = new Vector3();

/**
 * @param columns, rows  to'r o'lchami
 * @param uvAt (i, j) → [s, t]
 * Material guruhlari: 0 — old yuz (+normal), 1 — orqa yuz, 2 — qirra.
 */
export class Sheet {
  constructor(columns, rows, thickness, uvAt) {
    this.columns = columns;
    this.rows = rows;
    this.half = thickness / 2;
    const stride = columns + 1;
    const count = stride * (rows + 1);
    this.count = count;
    this.mid = new Float32Array(count * 3);

    this.border = [];
    for (let i = 0; i < columns; i += 1) this.border.push(i);
    for (let j = 0; j < rows; j += 1) this.border.push(j * stride + columns);
    for (let i = columns; i > 0; i -= 1) this.border.push(rows * stride + i);
    for (let j = rows; j > 0; j -= 1) this.border.push(j * stride);
    const edge = this.border.length;

    const total = count * 2 + edge * 2;
    const uv = new Float32Array(total * 2);
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= columns; i += 1) {
        const k = j * stride + i;
        const pair = uvAt(i, j);
        uv.set(pair, k * 2);
        uv.set(pair, (count + k) * 2);
      }
    }
    this.border.forEach((k, n) => {
      uv.set([uv[k * 2], uv[k * 2 + 1]], (count * 2 + n * 2) * 2);
      uv.set([uv[k * 2], uv[k * 2 + 1]], (count * 2 + n * 2 + 1) * 2);
    });

    const index = [];
    for (const side of [0, 1]) {
      for (let j = 0; j < rows; j += 1) {
        for (let i = 0; i < columns; i += 1) {
          const p = side * count + j * stride + i;
          const q = p + stride;
          if (side) index.push(p, q, p + 1, q, q + 1, p + 1);
          else index.push(p, p + 1, q, q, p + 1, q + 1);
        }
      }
    }
    const face = index.length / 2;
    for (let n = 0; n < edge; n += 1) {
      const a = count * 2 + n * 2;
      const b = count * 2 + ((n + 1) % edge) * 2;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(total * 3), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(total * 3), 3));
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
    geometry.addGroup(0, face, 0);
    geometry.addGroup(face, face, 1);
    geometry.addGroup(face * 2, edge * 6, 2);
    this.geometry = geometry;
  }

  /** `place(i, j, out)` o'rta sirt nuqtasini `out` (Vector3) ga yozadi. */
  update(place) {
    const { columns, rows, count, half, mid, border, geometry } = this;
    const stride = columns + 1;
    const position = geometry.attributes.position.array;
    const normals = geometry.attributes.normal.array;
    const point = along;
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= columns; i += 1) {
        place(i, j, point);
        point.toArray(mid, (j * stride + i) * 3);
      }
    }
    const diff = (out, a, b) => out.set(mid[a] - mid[b], mid[a + 1] - mid[b + 1], mid[a + 2] - mid[b + 2]);
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= columns; i += 1) {
        const k = j * stride + i;
        diff(du, (j * stride + Math.min(columns, i + 1)) * 3, (j * stride + Math.max(0, i - 1)) * 3);
        diff(dv, (Math.min(rows, j + 1) * stride + i) * 3, (Math.max(0, j - 1) * stride + i) * 3);
        normal.crossVectors(du, dv);
        // Uchburchak burchagida ustun nolga siqiladi — tekis normal ishlatiladi.
        if (normal.lengthSq() < 1e-14) normal.set(0, 0, 1);
        normal.normalize();
        for (let axis = 0; axis < 3; axis += 1) {
          const n = normal.getComponent(axis);
          position[k * 3 + axis] = mid[k * 3 + axis] + n * half;
          position[(count + k) * 3 + axis] = mid[k * 3 + axis] - n * half;
          normals[k * 3 + axis] = n;
          normals[(count + k) * 3 + axis] = -n;
        }
      }
    }
    border.forEach((k, n) => {
      const next = border[(n + 1) % border.length];
      diff(along, next * 3, k * 3);
      normal.fromArray(normals, k * 3);
      along.cross(normal);
      if (along.lengthSq() < 1e-14) along.set(0, 1, 0);
      along.normalize();
      for (let layer = 0; layer < 2; layer += 1) {
        const to = (count * 2 + n * 2 + layer) * 3;
        const from = (layer * count + k) * 3;
        for (let axis = 0; axis < 3; axis += 1) position[to + axis] = position[from + axis];
        along.toArray(normals, to);
      }
    });
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.normal.needsUpdate = true;
    geometry.computeBoundingSphere();
    return this;
  }
}
