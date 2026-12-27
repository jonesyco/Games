// MissionManager: what each mission needs from the map, how it is won, and how it is lost.
import { flat, Rand, type V3 } from '../core/math.ts';
import { MISSIONS, type MissionType } from '../config/missions.ts';
import type { BiomeId } from '../config/biomes.ts';
import type { EnemyId } from '../config/enemies.ts';
import type { Spot } from './terrain.ts';
import type { Marker, Unit } from './types.ts';
import type { World } from './world.ts';

export interface MissionSpec { type: MissionType; biome: BiomeId; difficulty: number; seed: number; boss?: EnemyId }

export const ZONE_R = 17;
/** Places the map has to keep clear. The first is always where you start. */
export function layout(spec: MissionSpec): Spot[] {
  const r = new Rand(spec.seed ^ 0x5bd1), start = { x: r.range(-60, 60), z: 185, r: 18 }, out: Spot[] = [start];
  const place = (count: number, size: number, apart: number) => {
    for (let n = 0, tries = 0; n < count && tries < 3000; tries++) {
      const room = tries > 1500 ? .6 : 1, p = { x: r.range(-175, 175), z: r.range(-185, 130), r: size };
      if (out.every(o => flat(o, p) > apart * room)) { out.push(p); n++; }
    }
  };
  switch (spec.type) {
    case 'defend': out.push({ x: r.range(-30, 30), z: r.range(20, 60), r: 26 }); break;
    case 'escort': out.push({ x: start.x > 0 ? start.x - 30 : start.x + 30, z: 160, r: 12 }, { x: r.range(110, 170) * r.sign(), z: r.range(20, 60), r: 14 }); out.push({ x: -out[2].x * .9, z: r.range(-60, -20), r: 14 }, { x: r.range(-60, 60), z: -195, r: 18 }); break;
    case 'generators': place(3 + +(spec.difficulty >= 5), 13, 110); break;
    case 'capture': place(3, ZONE_R + 3, 115); break;
    case 'recover': place(3 + +(spec.difficulty >= 6), 10, 105); break;
    case 'boss': out.push({ x: 0, z: -70, r: 34 }); break;
  }
  return out;
}

interface Objective { setup(w: World, m: Mission): void; update(w: World, m: Mission, dt: number): void }
export class Mission {
  readonly spec: MissionSpec;
  state: 'active' | 'won' | 'lost' = 'active';
  reason = '';
  /** One line for the cockpit. */
  status = '';
  markers: Marker[] = [];
  /** Counts down, for timed missions. */
  clock = 0;
  asset: Unit | null = null;
  units: Unit[] = [];
  path: V3[] = []; step = 0;
  constructor(spec: MissionSpec) { this.spec = spec; }
  setup(w: World) { OBJECTIVES[this.spec.type].setup(w, this); }
  update(w: World, dt: number) {
    if (this.state !== 'active') return;
    if (w.player.dead) return this.finish(w, 'lost', 'Your tank was destroyed');
    if (this.asset?.dead) return this.finish(w, 'lost', `The ${this.asset.name.toLowerCase()} was destroyed`);
    OBJECTIVES[this.spec.type].update(w, this, dt);
  }
  finish(w: World, state: 'won' | 'lost', reason: string) {
    if (this.state !== 'active') return;
    this.state = state; this.reason = reason; w.emit({ t: 'cue', name: state === 'won' ? 'win' : 'lose' }); w.emit({ t: 'say', text: state === 'won' ? 'MISSION COMPLETE' : reason.toUpperCase(), tone: state === 'won' ? 'good' : 'bad' });
  }
}

const spotAt = (w: World, i: number): V3 => { const s = w.terrain.spots[i]; return { x: s.x, y: w.terrain.height(s.x, s.z), z: s.z }; };
/** Guards who patrol a place. */
function garrison(w: World, at: V3, budget: number) {
  w.director.compose(w, budget).forEach((id, i, all) => { const a = i / all.length * 6.28 + 1, p = w.nav.nearest(at.x + Math.sin(a) * 24, at.z + Math.cos(a) * 24); w.spawnEnemy(id, { ...p, y: p.y + 2 }, false, at); });
}
const left = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many} left`;

const OBJECTIVES: Record<MissionType, Objective> = {
  eliminate: {
    setup(w) { w.director.plan(w, w.difficulty < 2 ? 3 : w.difficulty < 4 ? 4 : 5, .68); },
    update(w, m) {
      const n = w.director.alive(w) + w.director.pending; m.status = left(n, 'enemy', 'enemies');
      if (n === 0) m.finish(w, 'won', 'Sector cleared');
    },
  },
  defend: {
    setup(w, m) {
      const p = spotAt(w, 1); m.asset = w.addBuilding('station', 'Relay station', p, 9, 950 + w.difficulty * 210, 80, 0);
      w.director.sappers = .45; w.director.plan(w, w.difficulty < 4 ? 4 : 5, .75); m.markers.push({ pos: p, label: 'RELAY', kind: 'ally' });
    },
    update(w, m) {
      const n = w.director.alive(w) + w.director.pending; m.status = `Relay ${Math.ceil(m.asset!.armor / m.asset!.maxArmor * 100)}%, ${left(n, 'attacker')}`;
      m.markers[0].progress = m.asset!.armor / m.asset!.maxArmor;
      if (n === 0) m.finish(w, 'won', 'The relay is safe');
    },
  },
  escort: {
    setup(w, m) {
      const start = spotAt(w, 1); let here = start;
      for (let i = 2; i < w.terrain.spots.length; i++) { const to = spotAt(w, i); m.path.push(...w.nav.path(here, to)); here = to; }
      m.asset = w.addTransport({ ...start, y: start.y + 2 }, 300 + w.difficulty * 38);
      w.director.sappers = .4; w.director.endless = 5 + w.difficulty * .85;
      m.markers.push({ pos: m.asset.pos, label: 'TRANSPORT', kind: 'ally' }, { pos: here, label: 'GATE', kind: 'goal', r: 14 });
    },
    update(w, m) {
      const a = m.asset!, close = flat(w.player.pos, a.pos) < 95, next = m.path[m.step];
      m.markers[0].pos = a.pos; m.markers[0].progress = a.armor / a.maxArmor;
      w.driveTransport(a, close ? next ?? null : null);
      if (next && flat(a.pos, next) < 5) m.step++;
      let rest = next ? flat(a.pos, next) : 0; for (let i = m.step + 1; i < m.path.length; i++) rest += flat(m.path[i - 1], m.path[i]);
      m.status = `Transport ${Math.ceil(a.armor / a.maxArmor * 100)}%, ${close ? `${Math.round(rest)} m to go` : 'waiting for you'}`;
      if (rest < 130) w.director.endless = 0;
      if (m.step >= m.path.length) m.finish(w, 'won', 'The transport is through');
    },
  },
  generators: {
    setup(w, m) {
      for (let i = 1; i < w.terrain.spots.length; i++) {
        const p = spotAt(w, i); m.units.push(w.addBuilding('generator', 'Generator', p, 5.5, 170 + w.difficulty * 16, 60, 1)); m.markers.push({ pos: p, label: `GENERATOR ${'ABCD'[i - 1]}`, kind: 'goal' }); garrison(w, p, 3 + w.difficulty * .7);
      }
    },
    update(w, m) {
      let up = 0;
      m.units.forEach((u, i) => {
        const k = m.markers[i]; k.progress = u.armor / u.maxArmor; if (!u.dead) up++;
        if (u.dead && !k.done) { k.done = true; w.emit({ t: 'say', text: `${k.label} destroyed`, tone: 'good' }); w.emit({ t: 'cue', name: 'objective' }); if (m.units.some(o => !o.dead)) w.director.reinforce(w, 3 + w.difficulty * .7); }
      });
      m.status = left(up, 'generator'); if (!up) m.finish(w, 'won', 'The generators are down');
    },
  },
  survive: {
    setup(w, m) { m.clock = Math.min(150, 80 + w.difficulty * 7); w.director.endless = 4.5 + w.difficulty * .8; },
    update(w, m, dt) { m.clock = Math.max(0, m.clock - dt); m.status = `Hold for ${Math.floor(m.clock / 60)}:${String(Math.floor(m.clock % 60)).padStart(2, '0')}`; if (m.clock <= 0) m.finish(w, 'won', 'You held out'); },
  },
  capture: {
    setup(w, m) { for (let i = 1; i < w.terrain.spots.length; i++) { const p = spotAt(w, i); m.markers.push({ pos: p, label: `UPLINK ${'ABC'[i - 1]}`, kind: 'zone', r: ZONE_R, progress: 0 }); garrison(w, p, 2.5 + w.difficulty * .65); } },
    update(w, m, dt) {
      let done = 0, now = '';
      for (const k of m.markers) {
        if (k.done) { done++; continue; }
        const inside = flat(w.player.pos, k.pos) < k.r!, held = w.units.some(u => u.team === 1 && !u.dead && u.disabled <= 0 && flat(u.pos, k.pos) < k.r!);
        if (inside) now = held ? 'contested: clear the zone' : `capturing ${Math.round(k.progress! * 100)}%`;
        k.progress = Math.max(0, Math.min(1, k.progress! + (inside ? held ? 0 : dt / 8 : -dt / 30)));
        if (k.progress >= 1) { k.done = true; done++; w.emit({ t: 'say', text: `${k.label} captured`, tone: 'good' }); w.emit({ t: 'cue', name: 'objective' }); if (done < m.markers.length) w.director.reinforce(w, 3 + w.difficulty * .8); }
      }
      m.status = `Uplinks ${done} of ${m.markers.length}${now ? ', ' + now : ''}`;
      if (done === m.markers.length) m.finish(w, 'won', 'Every uplink is yours');
    },
  },
  recover: {
    setup(w, m) { for (let i = 1; i < w.terrain.spots.length; i++) { const p = spotAt(w, i); m.markers.push({ pos: p, label: 'TECH', kind: 'item', r: 7 }); garrison(w, p, 3.5 + w.difficulty * .65); } },
    update(w, m, dt) {
      const items = m.markers.filter(k => k.kind === 'item');
      for (const k of items) if (!k.done && flat(w.player.pos, k.pos) < k.r!) { k.done = true; w.emit({ t: 'say', text: 'Technology recovered', tone: 'good' }); w.emit({ t: 'cue', name: 'objective' }); w.director.reinforce(w, 3 + w.difficulty * .7); }
      const got = items.filter(k => k.done).length;
      if (got < items.length) { m.status = `Recovered ${got} of ${items.length}`; return; }
      if (items.length === m.markers.length) { m.markers.push({ pos: spotAt(w, 0), label: 'EXTRACTION', kind: 'goal', r: 14, progress: 0 }); w.emit({ t: 'say', text: 'All recovered: get to extraction', tone: 'info' }); }
      const x = m.markers[m.markers.length - 1], on = flat(w.player.pos, x.pos) < x.r!;
      x.progress = Math.max(0, x.progress! + (on ? dt / 2 : -dt / 2)); m.status = on ? 'Extracting' : 'Reach the extraction point';
      if (x.progress! >= 1) m.finish(w, 'won', 'The technology is safe');
    },
  },
  boss: {
    setup(w, m) { const p = spotAt(w, 1), u = w.spawnEnemy(m.spec.boss ?? 'warden', { ...p, y: p.y + 4 }, true); m.units.push(u); m.markers.push({ pos: u.pos, label: u.name, kind: 'boss' }); w.scatterPickups(5); },
    update(w, m) {
      const u = m.units[0], e = u.parts!.filter(p => p.kind === 'emitter' && p.left > 0).length;
      m.markers[0].pos = u.pos; m.markers[0].progress = u.armor / u.maxArmor;
      m.status = u.boss!.vent > 0 ? `${u.name} is venting: fire at will` : e ? `${u.name}: ${left(e, 'emitter')}` : `${u.name}: hit the core behind it`;
      if (u.dead) m.finish(w, 'won', `${u.name} destroyed`);
    },
  },
};
export const missionTitle = (s: MissionSpec) => MISSIONS[s.type].name;
