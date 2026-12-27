// Vectors, angles and seeded randomness. Yaw 0 looks along -z and grows clockwise (to the right); y is up.
export interface V3 { x: number; y: number; z: number }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const mad = (a: V3, b: V3, k: number): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Distance over the ground, ignoring height. */
export const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
export const approach = (a: number, b: number, step: number) => a < b ? Math.min(b, a + step) : Math.max(b, a - step);
export const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const turnTo = (a: number, b: number, step: number) => wrap(a + clamp(wrap(b - a), -step, step));

export const aimDir = (yaw: number, pitch: number): V3 => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
export const yawOf = (d: { x: number; z: number }) => Math.atan2(d.x, -d.z);
export const pitchOf = (d: V3) => Math.atan2(d.y, Math.hypot(d.x, d.z));
/** A point given in a vehicle's own frame (x right, y up, z backwards), moved into the world. */
export const toWorld = (pos: V3, yaw: number, o: V3): V3 => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: pos.x + o.x * c - o.z * s, y: pos.y + o.y, z: pos.z + o.x * s + o.z * c };
};

/** Seconds until a shot at `speed` can meet something at relative position p moving at relative velocity v, or null. */
export function interceptTime(p: V3, v: V3, speed: number): number | null {
  const a = dot(v, v) - speed * speed, b = 2 * dot(p, v), c = dot(p, p);
  if (Math.abs(a) < 1e-6) return b < 0 ? -c / b : null;
  const d = b * b - 4 * a * c;
  if (d < 0) return null;
  const r = Math.sqrt(d), hits = [(-b - r) / (2 * a), (-b + r) / (2 * a)].filter(t => t > 0);
  return hits.length ? Math.min(...hits) : null;
}

/** Fraction along segment a-b where it first enters the sphere, or null. */
export function segSphere(a: V3, b: V3, c: V3, r: number): number | null {
  const d = sub(b, a), m = sub(a, c), A = dot(d, d), C = dot(m, m) - r * r;
  if (C <= 0) return 0;
  if (A < 1e-12) return null;
  const B = dot(m, d), D = B * B - A * C;
  if (D < 0) return null;
  const t = (-B - Math.sqrt(D)) / A;
  return t >= 0 && t <= 1 ? t : null;
}

/** Seeded random numbers: the same seed always gives the same game. */
export class Rand {
  private s: number;
  constructor(seed: number) { this.s = seed | 0; }
  next = (): number => {
    this.s = this.s + 0x6D2B79F5 | 0;
    let t = Math.imul(this.s ^ this.s >>> 15, 1 | this.s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
  };
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  sign() { return this.next() < .5 ? -1 : 1; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]; }
  shuffle<T>(list: readonly T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  weighted<T>(items: readonly T[], weight: (t: T) => number): T {
    let r = this.next() * items.reduce((s, i) => s + weight(i), 0);
    for (const i of items) if ((r -= weight(i)) <= 0) return i;
    return items[items.length - 1];
  }
}

/** Smooth 2D noise from 0 to 1. */
export function noise2(seed: number) {
  const h = (x: number, y: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 974711) | 0;
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 2 ** 32;
  };
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), u = smooth(x - ix), w = smooth(y - iy);
    return lerp(lerp(h(ix, iy), h(ix + 1, iy), u), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), u), w);
  };
}
