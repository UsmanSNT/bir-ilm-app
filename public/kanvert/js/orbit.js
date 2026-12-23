/** Barmoq va sichqoncha bilan boshqarish: aylantirish, kattalashtirish, surish. */
import { clamp, damp } from "./util.js";

const TAP_SLOP = 8;

export class Orbit {
  constructor(element) {
    this.yaw = this.pitch = 0;
    this.spin = { yaw: 0, pitch: 0 };
    this.shift = { x: 0, y: 0 };
    this.zoom = 1;
    this.idle = 0;
    this.maxPitch = 1.25;
    /** Kattalashtirish va surish faqat yakuniy rasmda yoqiladi. */
    this.free = false;
    this.enabled = true;
    this.onTap = null;
    this.pointers = new Map();
    this.moved = 0;
    this.element = element;

    element.addEventListener("pointerdown", (event) => this.down(event));
    element.addEventListener("pointermove", (event) => this.move(event));
    for (const type of ["pointerup", "pointercancel"]) element.addEventListener(type, (event) => this.up(event));
    element.addEventListener("wheel", (event) => {
      if (!this.free) return;
      event.preventDefault();
      this.setZoom(this.zoom * Math.exp(-event.deltaY * 0.0014));
    }, { passive: false });
    element.addEventListener("contextmenu", (event) => event.preventDefault());
    // Aylantirib qo'yib yuborish tugmani bosish hisoblanmaydi.
    element.addEventListener("click", (event) => {
      if (this.moved <= TAP_SLOP || event.detail === 0) return;
      event.stopPropagation();
      event.preventDefault();
    }, true);
  }

  get dragging() {
    return this.pointers.size > 0 && this.moved > TAP_SLOP;
  }

  setZoom(value) {
    this.zoom = clamp(value, 0.55, 3.2);
    this.idle = 0;
  }

  reset() {
    this.yaw = this.pitch = this.spin.yaw = this.spin.pitch = 0;
    this.shift.x = this.shift.y = 0;
    this.zoom = 1;
  }

  down(event) {
    if (!this.pointers.size) this.moved = 0;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.spin.yaw = this.spin.pitch = 0;
    this.last = event.timeStamp;
  }

  move(event) {
    const held = this.pointers.get(event.pointerId);
    if (!held) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    const before = [...this.pointers.values()].map((point) => ({ ...point }));
    held.x = event.clientX;
    held.y = event.clientY;
    this.moved += Math.hypot(dx, dy);
    if (this.moved <= TAP_SLOP || !this.enabled) return;
    if (!this.element.hasPointerCapture(event.pointerId)) this.element.setPointerCapture(event.pointerId);
    this.idle = 0;

    const span = Math.min(innerWidth, innerHeight);
    if (this.pointers.size > 1) {
      if (!this.free) return;
      const now = [...this.pointers.values()];
      const reach = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
      this.setZoom((this.zoom * reach(now)) / Math.max(1, reach(before)));
      this.slide(dx / 2, dy / 2);
      return;
    }
    if (this.free && (event.shiftKey || event.buttons === 2)) {
      this.slide(dx, dy);
      return;
    }
    const turn = 3.6 / span;
    this.yaw += dx * turn;
    this.pitch = clamp(this.pitch + dy * turn, -this.maxPitch, this.maxPitch);
    const dt = Math.max(1, event.timeStamp - this.last) / 1000;
    this.last = event.timeStamp;
    const mix = Math.min(1, dt * 22);
    this.spin.yaw += (clamp((dx * turn) / dt, -9, 9) - this.spin.yaw) * mix;
    this.spin.pitch += (clamp((dy * turn) / dt, -6, 6) - this.spin.pitch) * mix;
  }

  /** Piksel siljishini sahna birligiga o'tkazish `unit` ni bilgan tomon (main) tomonidan beriladi. */
  slide(dx, dy) {
    this.shift.x = clamp(this.shift.x + dx * this.unit, -3.5, 3.5);
    this.shift.y = clamp(this.shift.y - dy * this.unit, -3.5, 3.5);
  }

  up(event) {
    if (!this.pointers.delete(event.pointerId)) return;
    if (event.timeStamp - this.last > 90) this.spin.yaw = this.spin.pitch = 0;
    if (event.type === "pointerup" && !this.pointers.size && this.moved <= TAP_SLOP) this.onTap?.(event);
  }

  step(dt) {
    this.idle += dt;
    if (this.pointers.size) return;
    this.yaw += this.spin.yaw * dt;
    this.pitch = clamp(this.pitch + this.spin.pitch * dt, -this.maxPitch, this.maxPitch);
    const slow = 1 - damp(this.free ? 1.7 : 2.6, dt);
    this.spin.yaw *= slow;
    this.spin.pitch *= slow;
  }

  /** `yaw` ni `half` ga karrali eng yaqin holatga ohista qaytaradi. */
  settle(rate, dt, half) {
    const k = damp(rate, dt);
    this.yaw += (Math.round(this.yaw / half) * half - this.yaw) * k;
    this.pitch -= this.pitch * k;
  }
}
