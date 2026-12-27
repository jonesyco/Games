// NavigationSystem: a grid over the arena, with A* and line-of-travel smoothing.
import { clamp, flat, type V3 } from '../core/math.ts';
import { HALF, type Terrain } from './terrain.ts';

const SIZE = 6, W = HALF * 2 / SIZE;
export class Navigation {
  readonly free = new Uint8Array(W * W);
  /** Which connected area each cell belongs to. 0 is blocked. */
  readonly area = new Uint16Array(W * W);
  private readonly extra = new Float32Array(W * W);
  private readonly terrain: Terrain;

  constructor(terrain: Terrain, clearance = 4.4) {
    this.terrain = terrain;
    for (let i = 0; i < W * W; i++) {
      const p = this.centre(i), edge = HALF - clearance;
      this.free[i] = +(Math.abs(p.x) < edge && Math.abs(p.z) < edge && !terrain.obstacles.some(o => this.gapTo(o, p.x, p.z) < clearance));
      // Hazards can be crossed, but going round is better.
      for (const h of terrain.hazards) if (h.kind !== 'slick' && flat(p, h) < h.r + 3) this.extra[i] = 6;
    }
    let n = 0;
    for (let s = 0; s < W * W; s++) if (this.free[s] && !this.area[s]) {
      const todo = [s]; this.area[s] = ++n;
      while (todo.length) { const c = todo.pop()!; for (const [m] of this.around(c)) if (!this.area[m]) { this.area[m] = n; todo.push(m); } }
    }
  }
  private gapTo(o: Terrain['obstacles'][number], x: number, z: number) {
    if (o.shape === 'round') return Math.hypot(x - o.x, z - o.z) - o.r;
    return Math.hypot(Math.max(0, Math.abs(x - o.x) - o.hx), Math.max(0, Math.abs(z - o.z) - o.hz));
  }
  private centre(i: number) { return { x: (i % W + .5) * SIZE - HALF, z: (Math.floor(i / W) + .5) * SIZE - HALF }; }
  private cell(x: number, z: number) { return clamp(Math.floor((z + HALF) / SIZE), 0, W - 1) * W + clamp(Math.floor((x + HALF) / SIZE), 0, W - 1); }
  private around(c: number): [number, number][] {
    const x = c % W, z = Math.floor(c / W), out: [number, number][] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz || x + dx < 0 || z + dz < 0 || x + dx >= W || z + dz >= W) continue;
      const m = c + dz * W + dx;
      // No cutting across the corners of obstacles.
      if (this.free[m] && this.free[c + dx] && this.free[c + dz * W]) out.push([m, dx && dz ? 1.414 : 1]);
    }
    return out;
  }
  /** The nearest cell a vehicle can stand in. */
  private snap(x: number, z: number) {
    const c = this.cell(x, z);
    if (this.free[c]) return c;
    let best = -1, bd = Infinity;
    for (let i = 0; i < W * W; i++) if (this.free[i]) { const d = flat(this.centre(i), { x, z }); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  areaAt(x: number, z: number) { return this.area[this.snap(x, z)]; }
  connected(a: { x: number; z: number }, b: { x: number; z: number }) { return this.areaAt(a.x, a.z) === this.areaAt(b.x, b.z); }
  isFree(x: number, z: number) { return Math.abs(x) < HALF && Math.abs(z) < HALF && !!this.free[this.cell(x, z)]; }
  nearest(x: number, z: number): V3 { if (this.isFree(x, z)) return { x, y: this.terrain.height(x, z), z }; const p = this.centre(this.snap(x, z)); return { ...p, y: this.terrain.height(p.x, p.z) }; }

  /** True when a vehicle can drive straight from a to b. */
  straight(a: { x: number; z: number }, b: { x: number; z: number }) {
    const d = flat(a, b), n = Math.ceil(d / 2.5);
    for (let i = 1; i <= n; i++) { const c = this.cell(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n); if (!this.free[c] || this.extra[c]) return false; }
    return true;
  }

  path(from: { x: number; z: number }, to: { x: number; z: number }): V3[] {
    const at = (p: { x: number; z: number }): V3 => ({ x: p.x, y: this.terrain.height(p.x, p.z), z: p.z });
    if (this.straight(from, to)) return [at(to)];
    const s = this.snap(from.x, from.z), e = this.snap(to.x, to.z);
    if (s < 0 || e < 0 || this.area[s] !== this.area[e]) return [];
    const cost = new Float32Array(W * W).fill(Infinity), prev = new Int32Array(W * W).fill(-1), heap: [number, number][] = [[0, s]];
    const goal = this.centre(e), guess = (c: number) => flat(this.centre(c), goal) / SIZE;
    cost[s] = 0;
    while (heap.length) {
      const [f, c] = pop(heap);
      if (c === e) break;
      if (f > cost[c] + guess(c) + 1e-3) continue;
      for (const [m, d] of this.around(c)) { const k = cost[c] + d + this.extra[m]; if (k < cost[m]) { cost[m] = k; prev[m] = c; push(heap, [k + guess(m), m]); } }
    }
    const cells: { x: number; z: number }[] = [];
    for (let c = e; c !== -1; c = prev[c]) cells.push(this.centre(c));
    cells.reverse(); cells[cells.length - 1] = this.free[this.cell(to.x, to.z)] ? { x: to.x, z: to.z } : cells[cells.length - 1];
    // Drop the corners that can be cut.
    const out: V3[] = []; let here = { x: from.x, z: from.z }, i = 0;
    while (i < cells.length) {
      let j = Math.min(cells.length - 1, i + 14);
      while (j > i && !this.straight(here, cells[j])) j--;
      here = cells[j]; out.push(at(here)); i = j + 1;
    }
    return out;
  }
}
function push(h: [number, number][], n: [number, number]) {
  let i = h.push(n) - 1;
  while (i) { const p = i - 1 >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; }
}
function pop(h: [number, number][]) {
  const top = h[0], last = h.pop()!;
  if (h.length) { h[0] = last; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < h.length && h[c][0] < h[m][0]) m = c; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } }
  return top;
}
