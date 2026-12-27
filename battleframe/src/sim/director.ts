// EncounterDirector: decides who comes, when and from where.
import { flat, sub, wrap, yawOf, type V3 } from '../core/math.ts';
import { ENEMIES, WAVE_ENEMIES, type EnemyId } from '../config/enemies.ts';
import type { World } from './world.ts';

/** Tuning for every encounter. */
export const DIRECTOR = {
  /** Points to spend per wave. */
  budget: (d: number) => 5 + d * 1.3,
  /** Most enemies in the field at once. */
  crowd: (d: number) => Math.min(10, 4 + Math.floor(d * .6)),
  /** Seconds between arrivals within a wave. */
  gap: 1.1,
  minRange: 95, maxRange: 215,
};
interface Order { id: EnemyId; sapper: boolean }

export class Director {
  /** Waves still to come. */
  waves: EnemyId[][] = [];
  wave = 0;
  /** Keeps sending enemies until told to stop, never more than this many points at once. */
  endless = 0;
  /** Share of attackers that go for the building or transport. */
  sappers = 0;
  private queue: Order[] = []; private t = 2; private rest = 0;

  /** Spends a budget on a mix of what this difficulty allows. Harder missions vary more, not just grow. */
  compose(w: World, budget: number): EnemyId[] {
    const open = WAVE_ENEMIES.filter(id => ENEMIES[id].from <= w.difficulty), out: EnemyId[] = [], cap: Partial<Record<EnemyId, number>> = { drone: 1 + +(w.difficulty > 6), missile: 1 + Math.floor(w.difficulty / 4), heavy: 1 + Math.floor(w.difficulty / 4) };
    while (budget >= 2 && out.length < 10) {
      const can = open.filter(id => ENEMIES[id].cost <= budget && out.filter(o => o === id).length < (cap[id] ?? 9) && (id !== 'drone' || out.length > 1));
      if (!can.length) break;
      const id = w.rand.weighted(can, i => ENEMIES[i].weight / (1 + out.filter(o => o === i).length)); out.push(id); budget -= ENEMIES[id].cost;
    }
    return out;
  }
  plan(w: World, count: number, scale = 1) { for (let i = 0; i < count; i++) this.waves.push(this.compose(w, DIRECTOR.budget(w.difficulty) * scale * (.8 + .2 * i))); }
  reinforce(w: World, budget: number, most = 9) { for (const id of this.compose(w, budget).slice(0, most)) this.queue.push({ id, sapper: w.rand.chance(this.sappers) }); }

  get pending() { return this.queue.length + this.waves.reduce((s, x) => s + x.length, 0); }
  alive(w: World) { return w.units.filter(u => u.team === 1 && u.kind === 'enemy' && !u.dead).length; }

  update(w: World, dt: number) {
    const alive = this.alive(w);
    this.rest -= dt;
    // The next wave comes as the last one is nearly beaten.
    if (!this.queue.length && this.waves.length && alive <= (w.difficulty >= 5 ? 1 : 0) && this.rest <= 0) {
      for (const id of this.waves.shift()!) this.queue.push({ id, sapper: w.rand.chance(this.sappers) });
      this.wave++; this.rest = 5; this.t = Math.max(this.t, this.wave > 1 ? 1.5 : 0);
      w.emit({ t: 'say', text: `Wave ${this.wave} of ${this.wave + this.waves.length}`, tone: 'info' }); w.emit({ t: 'cue', name: 'objective' });
    }
    if (this.endless && !this.queue.length && this.rest <= 0) {
      const out = w.units.reduce((s, u) => s + (u.team === 1 && !u.dead ? u.def?.cost ?? 0 : 0), 0);
      if (out < this.endless * .5) { this.reinforce(w, this.endless - out); this.rest = 6; }
    }
    if (this.queue.length && (this.t -= dt) <= 0 && alive < DIRECTOR.crowd(w.difficulty)) {
      this.t = DIRECTOR.gap; const o = this.queue.shift()!, at = this.findSpot(w, o.sapper);
      const u = w.spawnEnemy(o.id, at, true); u.brain!.sapper = o.sapper;
    }
  }

  /** Somewhere reachable, at a fair distance, and out of the player's sight. */
  findSpot(w: World, sapper = false): V3 {
    const p = w.player, asset = sapper ? w.units.find(u => u.team === 0 && u !== p && !u.dead) : undefined;
    let best: V3 | null = null, score = -Infinity;
    for (let i = 0; i < 40; i++) {
      const a = w.rand.range(0, 6.28), r = w.rand.range(DIRECTOR.minRange, DIRECTOR.maxRange), c = asset?.pos ?? p.pos, x = c.x + Math.sin(a) * r, z = c.z - Math.cos(a) * r;
      if (!w.nav.isFree(x, z) || !w.nav.connected({ x, z }, p.pos)) continue;
      const at = { x, y: w.terrain.height(x, z) + 2, z }, d = flat(at, p.pos);
      if (d < DIRECTOR.minRange * .8 || w.units.some(u => !u.dead && flat(u.pos, at) < 14)) continue;
      const seen = Math.abs(wrap(yawOf(sub(at, p.pos)) - p.gunYaw)) < 1 && w.terrain.clear(w.eye(p), { ...at, y: at.y + 2 });
      const s = (seen ? -10 : 0) - Math.abs(d - 135) / 50 + w.rand.next() * 2;
      if (s > score) { score = s; best = at; }
    }
    return best ?? w.nav.nearest(-p.pos.x || 150, -p.pos.z || 150);
  }
}
