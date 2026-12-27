// Boss behaviour: phases of armor, each with its own guns and announced special attacks. After each special the reactor
// vents, and for a moment the whole hull is soft.
import { aimDir, clamp, dist, flat, mad, norm, pitchOf, sub, turnTo, wrap, yawOf, type V3 } from '../core/math.ts';
import { WEAPONS } from '../config/weapons.ts';
import type { AbilityId, BossPhase } from '../config/enemies.ts';
import { moveVehicle } from './physics.ts';
import { leadPoint, shock, tickWeapon } from './weapons.ts';
import type { Unit } from './types.ts';
import type { World } from './world.ts';

const WARN: Record<AbilityId, { secs: number; text: string }> = {
  summon: { secs: 1.2, text: 'It is calling for help' },
  sweep: { secs: 1.9, text: 'SWEEP LASER CHARGING: get behind cover' },
  slam: { secs: 2, text: 'GROUND SLAM: back away' },
  barrage: { secs: .9, text: 'BARRAGE: keep moving' },
};
export class BossMind {
  phase = 0;
  /** Seconds of softness left after a special. */
  vent = 0;
  ability: AbilityId | null = null; charging = 0; acting = 0;
  private next = 7; private last: AbilityId | null = null;
  private path: V3[] = []; private pathT = 0; private side = 1; private sideT = 5; private arc = 0; private arcDir = 1; private drops = 0; private quake = 0;

  update(w: World, u: Unit, dt: number) {
    const t = w.player, d = u.def!, all = d.phases!, frac = u.armor / u.maxArmor;
    let n = 0; all.forEach((p, i) => { if (frac <= p.below) n = i; });
    if (n > this.phase) { this.phase = n; this.next = Math.min(this.next, 2.5); w.emit({ t: 'phase', name: all[n].name, n }); w.emit({ t: 'say', text: `${d.name}: ${all[n].name}`, tone: 'bad' }); }
    const p = all[this.phase], sees = w.terrain.clear(w.eye(u), w.centre(t));
    this.vent = Math.max(0, this.vent - dt);
    if (u.disabled <= 0) this.specials(w, u, p, dt);
    this.drive(w, u, p, dt, sees);
    this.guns(w, u, p, dt, sees);
  }

  private specials(w: World, u: Unit, p: BossPhase, dt: number) {
    if (this.ability && this.charging > 0) { if ((this.charging -= dt) <= 0) this.begin(w, u, this.ability); return; }
    if (this.ability) {
      this.acting -= dt;
      if (this.ability === 'sweep') this.arc += this.arcDir * dt * .62;
      if (this.ability === 'barrage' && (this.drops -= dt) <= 0) {
        this.drops = .32; const v = w.player.vel, k = w.rand.range(.4, 1.4), x = w.player.pos.x + v.x * k + w.rand.range(-13, 13), z = w.player.pos.z + v.z * k + w.rand.range(-13, 13);
        w.strike({ x, y: w.terrain.height(x, z), z }, 8.5, 1.7, 22, 1);
      }
      if (this.acting <= 0) { this.ability = null; this.vent = 4; this.next = p.every; w.emit({ t: 'say', text: 'Reactor venting: hit it now', tone: 'good' }); }
      return;
    }
    if (this.vent > 0 || (this.next -= dt) > 0) return;
    const near = flat(u.pos, w.player.pos), helpers = w.units.filter(o => o.team === 1 && !o.dead && o !== u).length;
    const can = p.abilities.filter(a => (a !== 'slam' || near < 70) && (a !== 'summon' || helpers < 2) && (a !== this.last || p.abilities.length < 2));
    if (!can.length) { this.next = 1; return; }
    this.ability = this.last = w.rand.pick(can); this.charging = WARN[this.ability].secs;
    w.emit({ t: 'telegraph', pos: u.pos, what: this.ability }); w.emit({ t: 'say', text: WARN[this.ability].text, tone: 'bad' });
    if (this.ability === 'slam') w.strike(u.pos, WEAPONS['b-shock'].range + u.radius * .5, this.charging, 0, 1);
    if (this.ability === 'sweep') { this.arcDir = w.rand.sign(); this.arc = -this.arcDir * .75; }
  }
  private begin(w: World, u: Unit, a: AbilityId) {
    this.acting = { summon: .3, sweep: 2.5, slam: .3, barrage: 2.4 }[a]; this.drops = 0;
    if (a === 'slam') { shock(w, u, WEAPONS['b-shock']); this.quake = .5; }
    if (a === 'summon') w.director.reinforce(w, 3 + Math.round(w.difficulty * .7), 2 + +(w.difficulty > 6));
  }

  private drive(w: World, u: Unit, p: BossPhase, dt: number, sees: boolean) {
    const t = w.player, d = u.def!, gap = flat(u.pos, t.pos), still = u.disabled > 0 || this.ability === 'sweep' || this.vent > 0 || this.charging > 0 || (this.quake -= dt) > 0;
    let x = 0, z = 0;
    if (!still && (!sees || gap > d.far)) {
      if ((this.pathT -= dt) <= 0) { this.pathT = 1; this.path = w.nav.path(u.pos, t.pos); }
      while (this.path.length > 1 && flat(u.pos, this.path[0]) < 8) this.path.shift();
      if (this.path[0]) { const v = norm({ ...sub(this.path[0], u.pos), y: 0 }); x = v.x; z = v.z; }
    } else if (!still) {
      if ((this.sideT -= dt) <= 0) { this.sideT = w.rand.range(3, 6); this.side *= -1; }
      const v = norm({ ...sub(t.pos, u.pos), y: 0 }), k = gap < d.near ? -.7 : .2; x = v.x * k - v.z * this.side * .7; z = v.z * k + v.x * this.side * .7;
    }
    u.speed = d.speed * p.speed;
    moveVehicle(w, u, { x, z, yaw: yawOf(sub(t.pos, u.pos)) }, dt);
  }

  private guns(w: World, u: Unit, p: BossPhase, dt: number, sees: boolean) {
    const t = w.player, eye = w.eye(u), at = leadPoint(w, u, t, u.weapons[0].def) ?? w.centre(t), to = sub(at, eye), sweeping = this.ability === 'sweep';
    const direct = sub(w.centre(t), eye), yaw = sweeping ? this.sweepYaw(direct) : yawOf(to), pitch = sweeping ? pitchOf(direct) : pitchOf(to);
    if (u.disabled <= 0) { u.gunYaw = turnTo(u.gunYaw, yaw, (sweeping ? 1.4 : u.aim) * dt); u.gunPitch = clamp(turnTo(u.gunPitch, pitch, u.aim * dt), -.6, .8); }
    const aim = aimDir(u.gunYaw, u.gunPitch), on = Math.abs(wrap(yaw - u.gunYaw)) < .09, busy = this.ability !== null || this.vent > 0;
    u.weapons.forEach((s, i) => {
      const beam = s.def.kind === 'beam', fire = beam ? sweeping && this.charging <= 0 : !busy && sees && on && p.weapons.includes(i) && dist(eye, w.centre(t)) < s.def.range;
      if (s.def.kind !== 'shock') tickWeapon(w, u, s, fire, aim, dt);
    });
    if (sweeping && this.charging > 0) w.emit({ t: 'beam', def: { ...WEAPONS['b-beam'], size: .3 }, from: eye, to: mad(eye, aim, WEAPONS['b-beam'].range * (w.terrain.raycast(eye, mad(eye, aim, WEAPONS['b-beam'].range)) ?? 1)), unit: u });
  }
  private base: number | null = null;
  /** The sweep crosses where you were when it began, so it can be outrun or hidden from. */
  private sweepYaw(direct: V3) { if (this.charging > 0) this.base = yawOf(direct); return wrap((this.base ?? 0) + this.arc); }
}
