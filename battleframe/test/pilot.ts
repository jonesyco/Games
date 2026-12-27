// A simulated player, so missions can be played thousands of times without a person.
import { add, clamp, dist, flat, norm, pitchOf, sub, turnTo, wrap, yawOf, type V3 } from '../src/core/math.ts';
import { IDLE, World } from '../src/sim/world.ts';
import { blocked, leadPoint } from '../src/sim/weapons.ts';
import type { MissionSpec } from '../src/sim/missions.ts';
import type { Loadout, PlayerInput, Unit } from '../src/sim/types.ts';

/** react: seconds between decisions. shake: aiming error in radians. */
export interface Skill { name: string; react: number; shake: number; turn: number; dodge: boolean }
export const SKILLS: Record<string, Skill> = {
  beginner: { name: 'beginner', react: .55, shake: .055, turn: 1.8, dodge: false },
  decent: { name: 'decent', react: .3, shake: .026, turn: 3.2, dodge: true },
  expert: { name: 'expert', react: .14, shake: .01, turn: 6, dodge: true },
};
export const DT = 1 / 60;

export class Pilot {
  private t = 0; private yaw = 0; private pitch = 0; private foe: Unit | null = null; private go: V3 | null = null; private path: V3[] = []; private pathT = 0; private side = 1; private sideT = 0; private slot = 0; private cover = 0;
  private s: Skill;
  constructor(s: Skill) { this.s = s; }

  input(w: World): PlayerInput {
    const p = w.player, i: PlayerInput = { ...IDLE };
    if ((this.t -= DT) <= 0) { this.t = this.s.react; this.decide(w); }
    const foe = this.foe && !this.foe.dead ? this.foe : null;
    // Aim
    let on = false;
    if (foe) {
      let at = leadPoint(w, p, foe, w.weapon.def) ?? w.centre(foe);
      const em = foe.parts?.find(q => q.left > 0 && q.kind === 'emitter');
      if (em) { const c = Math.cos(foe.yaw), s = Math.sin(foe.yaw); at = add(at, { x: em.x * c - em.z * s, y: em.y - 2, z: em.x * s + em.z * c }); }
      const to = sub(at, w.eye(p)), k = w.time * 1.9, y = yawOf(to) + Math.sin(k) * this.s.shake, q = pitchOf(to) + Math.sin(k * 1.4) * this.s.shake * .5;
      this.yaw = turnTo(this.yaw, y, this.s.turn * DT); this.pitch += clamp(q - this.pitch, -this.s.turn * DT, this.s.turn * DT);
      on = Math.abs(wrap(yawOf(to) - p.gunYaw)) < .035 + foe.radius / dist(p.pos, foe.pos) && dist(p.pos, foe.pos) < w.weapon.def.range && w.terrain.clear(w.eye(p), w.centre(foe));
    } else if (this.path[0]) this.yaw = turnTo(this.yaw, yawOf(sub(this.path[0], p.pos)), this.s.turn * DT);
    i.yaw = this.yaw; i.pitch = this.pitch; i.steer = wrap(this.yaw - p.yaw); i.slot = this.slot;
    i.fire = on && p.heat < 88 && (w.weapon.def.kind !== 'missile' || w.lock.full);
    // Drive
    let d: V3 = { x: 0, y: 0, z: 0 };
    if ((this.pathT -= DT) <= 0 && this.go) { this.pathT = .6; this.path = w.nav.path(p.pos, this.go); }
    while (this.path.length > 1 && flat(p.pos, this.path[0]) < 6) this.path.shift();
    if (this.go && this.path[0] && flat(p.pos, this.go) > 5) d = norm({ ...sub(this.path[0], p.pos), y: 0 });
    else if (foe) {
      if ((this.sideT -= DT) <= 0) { this.sideT = w.rand.range(1.2, 2.6); this.side *= -1; }
      const n = norm({ ...sub(foe.pos, p.pos), y: 0 }), gap = flat(foe.pos, p.pos), k = gap > 80 ? .7 : gap < 40 ? -.7 : 0;
      d = { x: n.x * k - n.z * this.side, y: 0, z: n.z * k + n.x * this.side };
      if (!w.nav.isFree(p.pos.x + d.x * 12, p.pos.z + d.z * 12)) this.side *= -1;
    }
    const s = w.strikes.find(x => flat(x.pos, p.pos) < x.r + 4), h = w.terrain.hazards.find(x => x.kind !== 'slick' && x.live && flat(x, p.pos) < x.r + 2);
    if (this.s.dodge && (s || h)) { const n = sub(p.pos, s ? s.pos : { ...h!, y: 0 }); d = norm({ x: n.x || 1, y: 0, z: n.z }); i.boost = true; }
    if (this.s.dodge && w.incoming[0] && dist(w.incoming[0].pos, p.pos) < 45) i.boost = p.energy > 35;
    const c = Math.cos(p.yaw), q = Math.sin(p.yaw); i.forward = d.x * q - d.z * c; i.strafe = d.x * c + d.z * q;
    return i;
  }

  private decide(w: World) {
    const p = w.player, m = w.mission, foes = w.units.filter(u => u.team === 1 && !u.dead), sees = (u: Unit) => w.terrain.clear(w.eye(p), w.centre(u));
    const worth = (u: Unit) => flat(u.pos, p.pos) + (sees(u) ? 0 : 130) - (u === this.foe ? 12 : 0) - (u.def?.style === 'support' ? 25 : 0) + (u.fixed ? 60 : 0);
    this.foe = foes.sort((a, b) => worth(a) - worth(b))[0] ?? null;
    if (this.foe && !sees(this.foe)) this.foe = null;
    // Hurt and out of shields: get out of sight for a while, as people do.
    this.cover -= this.s.react;
    const next = m.markers.find(k => !k.done && (k.kind === 'zone' || k.kind === 'item' || k.kind === 'goal'));
    this.go = null;
    if (this.s.dodge && p.shield < p.maxShield * .15 && p.armor < p.maxArmor * .55 && this.cover < -9 && this.foe) this.cover = 5;
    const pick = w.pickups.filter(k => k.kind === 'repair' ? p.armor < p.maxArmor * .7 : k.kind === 'boost' ? p.shield < p.maxShield * .4 : false).sort((a, b) => flat(a.pos, p.pos) - flat(b.pos, p.pos))[0];
    if (pick && flat(pick.pos, p.pos) < 110) this.go = pick.pos;
    else if (this.cover > 0 && this.foe) {
      const f = this.foe.pos, o = [...w.terrain.obstacles].filter(k => k.r > 4).sort((a, b) => flat(a, p.pos) - flat(b, p.pos))[0];
      if (o) { const n = norm({ x: o.x - f.x, y: 0, z: o.z - f.z }); this.go = w.nav.nearest(o.x + n.x * (o.r + 8), o.z + n.z * (o.r + 8)); }
    } else if (m.spec.type === 'escort' && m.asset && flat(m.asset.pos, p.pos) > 45) this.go = m.asset.pos;
    else if (m.spec.type === 'defend' && m.asset && flat(m.asset.pos, p.pos) > 80) this.go = m.asset.pos;
    else if (m.spec.type === 'capture' && next && (!this.foe || flat(this.foe.pos, next.pos) > 60)) this.go = next.pos;
    else if (!this.foe && next) this.go = next.pos;
    else if (!this.foe && m.spec.type !== 'survive') { const f = foes.sort((a, b) => flat(a.pos, p.pos) - flat(b.pos, p.pos))[0]; if (f) this.go = f.pos; }
    if (w.hazardAt(p.pos) && !this.go) this.go = w.nav.nearest(p.pos.x + 25, p.pos.z);
    // Weapon: the strongest one that can fire and reaches.
    const gap = this.foe ? dist(this.foe.pos, p.pos) : 999, score = p.weapons.map((s, n) => {
      const why = blocked(p, s); if (why === 'empty' || why === 'reloading') return -1;
      const d = s.def; if (gap > d.range || d.emp && !(this.foe && this.foe.shield > 20) || d.kind === 'shock' && gap > 25) return -1;
      return (d.kind === 'beam' ? d.damage * .8 : d.damage * d.salvo * Math.min(2, d.rate) * (d.speed && d.speed < 150 && gap > 90 ? .4 : 1)) * (p.heat + d.heat > 90 ? .3 : 1) + (n === w.slot ? 8 : 0);
    });
    const best = score.indexOf(Math.max(...score)); if (score[best] > 0) this.slot = best;
  }
}

export interface Outcome { won: boolean; time: number; armor: number; kills: number; why: string; world: World }
export function play(spec: MissionSpec, loadout: Loadout, skill: Skill, limit = 600): Outcome {
  const w = new World(spec, structuredClone(loadout)), pilot = new Pilot(skill);
  while (w.mission.state === 'active' && w.time < limit) { w.step(DT, pilot.input(w)); w.events.length = 0; }
  return { won: w.mission.state === 'won', time: w.time, armor: w.player.armor / w.player.maxArmor, kills: w.stats.kills, why: w.mission.reason || 'ran out of time', world: w };
}
