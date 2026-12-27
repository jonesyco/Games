// TerrainGenerator: the ground, what stands on it, and where the dangerous spots are.
import { clamp, flat, lerp, noise2, Rand, smooth, type V3 } from '../core/math.ts';
import { BIOMES, type BiomeDef, type BiomeId, type Look } from '../config/biomes.ts';
import type { Hazard } from './types.ts';

export interface Obstacle { x: number; z: number; look: Look; shape: 'round' | 'box'; r: number; hx: number; hz: number; base: number; top: number; seed: number }
export interface Spot { x: number; z: number; r: number }

export const HALF = 240, EDGE = 400, CELL = 5, N = EDGE * 2 / CELL + 1;

export class Terrain {
  readonly biome: BiomeDef;
  readonly heights = new Float32Array(N * N);
  readonly obstacles: Obstacle[] = [];
  readonly hazards: Hazard[] = [];
  readonly spots: Spot[];
  readonly gap: number;

  /** `spots` are places that must stay clear and level: where you start and where the mission happens. */
  constructor(biome: BiomeId, seed: number, spots: Spot[], gap = 13, density = 1) {
    this.biome = BIOMES[biome]; this.spots = spots; this.gap = gap;
    const rand = new Rand(seed);
    this.raise(rand);
    this.scatter(rand, density);
    this.placeHazards(rand);
  }

  private raise(rand: Rand) {
    const b = this.biome, n1 = noise2(rand.int(1, 1e6)), n2 = noise2(rand.int(1, 1e6));
    const craters = Array.from({ length: b.shape === 'crater' ? 16 : 0 }, () => ({ x: rand.range(-HALF, HALF), z: rand.range(-HALF, HALF), r: rand.range(18, 46) }));
    const raw = (x: number, z: number) => {
      const k = 1 / b.scale, a = n1(x * k, z * k), fine = n2(x * k * 2.7, z * k * 2.7);
      let h = a * .8 + fine * .2;
      if (b.shape === 'dunes') h = .55 * h + .45 * (.5 + .5 * Math.sin((x * .8 + z * .45) * .045 + a * 5));
      if (b.shape === 'ridge') h = .35 * fine + .65 * (1 - Math.abs(a * 2 - 1)) ** 1.6;
      if (b.shape === 'terrace' || b.shape === 'plateau' || b.shape === 'flat') {
        // Level steps joined by ramps gentle enough to drive up.
        const steps = b.shape === 'terrace' ? 4 : 3, s = h * steps, i = Math.floor(s);
        h = (i + smooth((s - i - .2) / .6)) / steps;
      }
      let y = h * b.height;
      for (const c of craters) { const d = Math.hypot(x - c.x, z - c.z) / c.r; if (d < 1.5) y += d < 1 ? lerp(-c.r * .13, c.r * .07, smooth(d)) : c.r * .07 * (1 - smooth((d - 1) / .5)); }
      return y;
    };
    const levels = this.spots.map(s => raw(s.x, s.z));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - EDGE, z = j * CELL - EDGE;
      let y = raw(x, z);
      this.spots.forEach((s, n) => { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r + 24) y = lerp(levels[n], y, smooth((d - s.r) / 24)); });
      // Outside the arena the land climbs into a wall.
      const out = Math.max(Math.abs(x), Math.abs(z)) - HALF;
      if (out > 0) y += smooth(out / 60) * 26 + out * .08;
      this.heights[j * N + i] = y;
    }
  }

  private scatter(rand: Rand, density: number) {
    const want = Math.round(this.biome.obstacles * density);
    for (let tries = 0; this.obstacles.length < want && tries < want * 30; tries++) {
      const look = rand.pick(this.biome.looks), box = look === 'tower' || look === 'container', big = rand.chance(.3);
      const x = rand.range(-HALF + 14, HALF - 14), z = rand.range(-HALF + 14, HALF - 14);
      let r = look === 'pylon' ? rand.range(1.8, 2.6) : big ? rand.range(8, 14) : rand.range(3.5, 7), hx = 0, hz = 0;
      if (box) { hx = look === 'tower' ? rand.range(5, 10) : rand.range(4, 9); hz = look === 'tower' ? rand.range(5, 10) : rand.range(3, 5); if (rand.chance(.5)) [hx, hz] = [hz, hx]; r = Math.hypot(hx, hz); }
      if (this.spots.some(s => Math.hypot(x - s.x, z - s.z) < s.r + r + 6)) continue;
      if (this.obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.r + r + this.gap)) continue;
      const tall = { mesa: 1.5, rock: 1.2, ice: 2, basalt: 1.9, boulder: 1, tower: 2.6, container: .9, crystal: 2.2, pylon: 9 }[look];
      const base = Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => this.height(x + a, z + b)));
      this.obstacles.push({ x, z, look, shape: box ? 'box' : 'round', r, hx, hz, base: base - 1, top: this.height(x, z) + Math.max(5.5, (box ? Math.min(hx, hz) * 1.6 : r) * tall * rand.range(.8, 1.2)), seed: rand.int(1, 1e6) });
    }
  }

  private placeHazards(rand: Rand) {
    for (let tries = 0; this.hazards.length < this.biome.hazards && tries < 400; tries++) {
      const r = this.biome.hazard === 'slick' ? rand.range(18, 30) : rand.range(9, 16), x = rand.range(-HALF + 30, HALF - 30), z = rand.range(-HALF + 30, HALF - 30);
      if (this.spots.some(s => Math.hypot(x - s.x, z - s.z) < s.r + r + 8) || this.hazards.some(h => Math.hypot(x - h.x, z - h.z) < h.r + r + 20)) continue;
      if (this.obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.r + r * .6)) continue;
      this.hazards.push({ x, z, r, kind: this.biome.hazard, phase: rand.range(0, 6), live: false, warn: false });
    }
  }

  /** Ground height, on exactly the triangles that are drawn. */
  height(x: number, z: number): number {
    const fx = clamp((x + EDGE) / CELL, 0, N - 1.001), fz = clamp((z + EDGE) / CELL, 0, N - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j;
    const h = this.heights, a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
    return u + w <= 1 ? a + (b - a) * u + (c - a) * w : d + (c - d) * (1 - u) + (b - d) * (1 - w);
  }
  slope(x: number, z: number) { const e = 3; return { x: (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), z: (this.height(x, z + e) - this.height(x, z - e)) / (2 * e) }; }

  /** Fraction along a-b where it first meets ground or an obstacle, or null if the way is clear. */
  raycast(a: V3, b: V3): number | null {
    let best: number | null = null;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const keep = (t: number, top: number, base: number) => { const y = a.y + dy * t; if (t >= 0 && t <= 1 && y <= top && y >= base && (best === null || t < best)) best = t; };
    for (const o of this.obstacles) {
      // Skip anything the line passes well clear of.
      const l2 = dx * dx + dz * dz || 1e-9, k = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / l2, 0, 1);
      if (Math.hypot(a.x + dx * k - o.x, a.z + dz * k - o.z) > o.r) continue;
      if (o.shape === 'round') {
        const mx = a.x - o.x, mz = a.z - o.z, B = mx * dx + mz * dz, C = mx * mx + mz * mz - o.r * o.r, D = B * B - l2 * C;
        if (D < 0) continue;
        const q = Math.sqrt(D); keep(C <= 0 ? 0 : (-B - q) / l2, o.top, o.base);
        if (dy < 0) { const t = (o.top - a.y) / dy, x = a.x + dx * t - o.x, z = a.z + dz * t - o.z; if (x * x + z * z <= o.r * o.r) keep(t, o.top + .01, o.base); }
      } else {
        const inv = (d: number) => 1 / (Math.abs(d) < 1e-9 ? 1e-9 : d);
        const x1 = (o.x - o.hx - a.x) * inv(dx), x2 = (o.x + o.hx - a.x) * inv(dx), y1 = (o.base - a.y) * inv(dy), y2 = (o.top - a.y) * inv(dy), z1 = (o.z - o.hz - a.z) * inv(dz), z2 = (o.z + o.hz - a.z) * inv(dz);
        const t0 = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), 0), t1 = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2), 1);
        if (t0 <= t1) keep(t0, Infinity, -Infinity);
      }
    }
    const steps = Math.ceil(Math.hypot(dx, dz) / 4) + 1, end = best ?? 1;
    for (let s = 1, last = 0; s <= steps; s++) {
      const t = s / steps * end;
      if (a.y + dy * t < this.height(a.x + dx * t, a.z + dz * t)) {
        let lo = last, hi = t;
        for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (a.y + dy * m < this.height(a.x + dx * m, a.z + dz * m)) hi = m; else lo = m; }
        return hi;
      }
      last = t;
    }
    return best;
  }
  clear(a: V3, b: V3) { return this.raycast(a, b) === null; }

  /** Pushes a circle out of anything solid. Returns the push direction, or null. */
  resolve(p: V3, r: number): { x: number; z: number } | null {
    let hit: { x: number; z: number } | null = null;
    for (const o of this.obstacles) {
      if (flat(p, o) > o.r + r) continue;
      if (o.shape === 'round') {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1e-6;
        hit = { x: dx / d, z: dz / d }; p.x = o.x + hit.x * (o.r + r); p.z = o.z + hit.z * (o.r + r);
      } else {
        const cx = clamp(p.x, o.x - o.hx, o.x + o.hx), cz = clamp(p.z, o.z - o.hz, o.z + o.hz), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d > 1e-6) { hit = { x: dx / d, z: dz / d }; p.x = cx + hit.x * r; p.z = cz + hit.z * r; }
        else {
          // The centre is inside: leave by the nearest side.
          const px = o.hx - Math.abs(p.x - o.x), pz = o.hz - Math.abs(p.z - o.z);
          if (px < pz) { hit = { x: Math.sign(p.x - o.x) || 1, z: 0 }; p.x = o.x + hit.x * (o.hx + r); } else { hit = { x: 0, z: Math.sign(p.z - o.z) || 1 }; p.z = o.z + hit.z * (o.hz + r); }
        }
      }
    }
    const lim = HALF - r;
    if (Math.abs(p.x) > lim) { hit = { x: -Math.sign(p.x), z: 0 }; p.x = Math.sign(p.x) * lim; }
    if (Math.abs(p.z) > lim) { hit = { x: 0, z: -Math.sign(p.z) }; p.z = Math.sign(p.z) * lim; }
    return hit;
  }
}
