// EnemyAI: one state machine for every ordinary vehicle. What differs between classes is data (config/enemies.ts)
// plus a movement style. Each state says where to go, where to look and whether to shoot.
import { add, aimDir, clamp, dist, dot, flat, mad, norm, pitchOf, sub, turnTo, wrap, yawOf, type V3 } from '../core/math.ts';
import { boostShield } from './shields.ts';
import { moveVehicle } from './physics.ts';
import { leadPoint, tickWeapon } from './weapons.ts';
import type { Unit } from './types.ts';
import type { World } from './world.ts';

export type State = 'patrol' | 'investigate' | 'search' | 'pursue' | 'attack' | 'reposition' | 'retreat' | 'defend' | 'disabled' | 'destroyed';
interface Orders { /** Point to drive to along a path. */ go?: V3 | null; /** Or a direct heading. */ drift?: { x: number; z: number }; pace?: number; look?: V3 | null; fire?: boolean }

export class Brain {
  state: State = 'patrol';
  /** Seconds in this state. */
  t = 0;
  target: Unit | null = null;
  sees = false;
  /** Where the target was last seen or heard, and how long ago. */
  known: V3 | null = null; age = 0;
  /** Wave attackers always learn roughly where to go; guards have to notice you. */
  hunter: boolean;
  home: V3;
  leash: number;
  /** Goes for the mission's building or transport rather than you. */
  sapper = false;
  /** Allowed to press the attack. Handed out by the squad so you aren't rushed by everyone at once. */
  token = false;
  dodging = 0;
  private side: { x: number; z: number } = { x: 0, z: 0 };
  private think: number;
  private goal: V3 | null = null;
  private path: V3[] = []; private pathFor: V3 | null = null; private pathT = 0;
  private strafe = 1; private strafeT = 0;
  private recent = 0; private fled = -99; private stuck = 0; private legs = 0; private wobble: number; private blind = 0;
  private judged = new Set<number>();

  constructor(w: World, home: V3, hunter: boolean, leash = 60) {
    this.home = home; this.hunter = hunter; this.leash = leash;
    this.think = w.rand.range(0, .2); this.wobble = w.rand.range(0, 100); this.strafe = w.rand.sign();
    if (hunter) this.state = 'pursue';
  }

  private set(s: State) { if (s === this.state) return; this.state = s; this.t = 0; this.goal = null; this.legs = 0; this.blind = 0; }

  update(w: World, u: Unit, dt: number) {
    this.t += dt; this.age += dt; this.recent = Math.max(0, this.recent - u.maxArmor * .12 * dt); this.dodging = Math.max(0, this.dodging - dt);
    if (u.disabled > 0) this.set('disabled'); else if (this.state === 'disabled') this.set(this.known ? 'pursue' : 'search');
    if ((this.think -= dt) <= 0) { this.think = .16 + w.rand.next() * .08; this.perceive(w, u); if (u.disabled <= 0) this.watchForShots(w, u); }
    const o = STATES[this.state](this, w, u, dt);
    this.act(w, u, o, dt);
  }

  // ── Senses ──
  private perceive(w: World, u: Unit) {
    const d = u.def!, was = this.sees;
    let best: Unit | null = null, bd = Infinity;
    for (const o of w.units) {
      if (o.dead || o.team !== 0) continue;
      const k = dist(o.pos, u.pos) * (this.sapper === (o !== w.player) ? .4 : 1);
      if (k < bd) { bd = k; best = o; }
    }
    this.target = best;
    this.sees = false;
    if (!best) return;
    const gap = dist(best.pos, u.pos), alert = this.known !== null, front = Math.abs(wrap(yawOf(sub(best.pos, u.pos)) - u.gunYaw)) < 1.1;
    // Off guard, it only notices what is in front of it or close by.
    if (gap < d.sight * (alert ? 1 : .7) && (alert || front || gap < 38)) this.sees = w.terrain.clear(w.eye(u), w.centre(best));
    if (this.sees) {
      if (!alert) { if (best === w.player) w.emit({ t: 'cue', name: 'detected', pos: u.pos }); this.callOut(w, u, best.pos); }
      this.known = { ...best.pos }; this.age = 0; this.blind = 0;
    } else if (this.hunter && (this.age > 2.5 || !this.known)) { this.known = { ...best.pos }; this.age = 0; }
    if (was && !this.sees) this.blind = 0;
  }
  /** Tells nearby friends. */
  private callOut(w: World, u: Unit, at: V3) { for (const o of w.units) if (o !== u && o.brain && !o.dead && dist(o.pos, u.pos) < 80) o.brain.hear(at); }
  hear(at: V3) {
    if (this.sees) return;
    this.known = { ...at }; this.age = 0;
    if (this.state === 'patrol' || this.state === 'search' || this.state === 'defend') this.set('investigate');
  }
  hurt(w: World, u: Unit, amount: number, by: Unit | null) {
    this.recent += amount;
    if (by && !this.sees) { this.known = { ...by.pos }; this.age = 0; if (['patrol', 'search', 'investigate'].includes(this.state)) this.set('pursue'); this.callOut(w, u, by.pos); }
  }
  /** Sidesteps shots about to land. Better pilots manage it more often. */
  private watchForShots(w: World, u: Unit) {
    if (this.dodging > 0 || !u.def!.dodge) return;
    for (const p of w.projectiles) {
      if (p.team === u.team || p.dead || this.judged.has(p.id)) continue;
      const to = sub(w.centre(u), p.pos), sp = p.def.speed || 1, t = dot(to, p.vel) / (sp * sp);
      if (t < .12 || t > .8 || dist(mad(p.pos, p.vel, t), w.centre(u)) > u.radius + 2.5) continue;
      this.judged.add(p.id); if (this.judged.size > 60) this.judged.clear();
      if (!w.rand.chance(u.def!.dodge * w.skill)) continue;
      const v = norm(p.vel), s = w.rand.sign(), a = { x: -v.z * s, z: v.x * s };
      const free = w.nav.isFree(u.pos.x + a.x * 12, u.pos.z + a.z * 12);
      this.side = free ? a : { x: -a.x, z: -a.z }; this.dodging = .42;
      return;
    }
  }

  // ── Choices shared by several states ──
  /** Drops into a fight, or leaves it, when the situation calls for it. Returns true if the state changed. */
  consider(w: World, u: Unit): boolean {
    const d = u.def!;
    if (d.retreat && u.armor < u.maxArmor * d.retreat && w.time - this.fled > 22 && this.state !== 'retreat') { this.fled = w.time; this.set('retreat'); return true; }
    if (this.recent > u.maxArmor * .38 && this.state === 'attack' && d.style !== 'advance') { this.recent = 0; this.set('reposition'); return true; }
    return false;
  }
  leaveFor(s: State) { this.set(s); }

  /** Somewhere to stand at fighting distance with a view of the target, spread around it so the squad surrounds you. */
  firingSpot(w: World, u: Unit, centre: V3): V3 {
    const d = u.def!, base = yawOf(sub(u.pos, centre)), mates = w.units.filter(o => o !== u && o.brain && !o.dead);
    let best = u.pos, score = -Infinity;
    for (let i = 0; i < 9; i++) {
      const a = base + (i - 4) * .38 + w.rand.range(-.15, .15), r = w.rand.range(d.near, d.far), p = add(centre, { x: Math.sin(a) * r, y: 0, z: -Math.cos(a) * r });
      if (!w.nav.isFree(p.x, p.z)) continue;
      p.y = w.terrain.height(p.x, p.z) + u.hover;
      const open = w.terrain.clear(p, { ...centre, y: centre.y + 1 }), crowd = mates.reduce((s, m) => s + Math.max(0, 1 - flat(m.pos, p) / 40), 0);
      const s = (open ? 3 : 0) - crowd * 1.6 - flat(p, u.pos) / 60 + w.rand.next() * .6;
      if (s > score) { score = s; best = p; }
    }
    return { ...best };
  }
  /** Somewhere near that the target can't see. */
  coverSpot(w: World, u: Unit, from: V3): V3 {
    let best = { ...this.home }, score = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = w.rand.range(0, 6.28), r = w.rand.range(25, 95), p = { x: u.pos.x + Math.sin(a) * r, y: 0, z: u.pos.z + Math.cos(a) * r };
      if (!w.nav.isFree(p.x, p.z)) continue;
      p.y = w.terrain.height(p.x, p.z) + u.hover;
      const s = (w.terrain.clear(p, { ...from, y: from.y + 1 }) ? 0 : 3) + clamp(flat(p, from) / 60, 0, 2.5) - r / 90;
      if (s > score) { score = s; best = p; }
    }
    return best;
  }
  point(make: () => V3) { return this.goal ??= make(); }
  newPoint() { this.goal = null; this.legs++; }
  get trips() { return this.legs; }
  near(u: Unit, p: V3, r = 7) { return flat(u.pos, p) < r; }
  lostFor(dt: number) { return this.sees ? (this.blind = 0) : (this.blind += dt); }
  weave(w: World, dt: number, every: number) { if ((this.strafeT -= dt) <= 0) { this.strafeT = every * w.rand.range(.6, 1.4); this.strafe *= -1; } return this.strafe; }

  // ── Carrying it out ──
  private act(w: World, u: Unit, o: Orders, dt: number) {
    let x = 0, z = 0;
    const pace = (o.pace ?? 1) * (u.disabled > 0 ? 0 : 1);
    if (o.go) { const s = this.follow(w, u, o.go, dt); x = s.x; z = s.z; } else if (o.drift) { x = o.drift.x; z = o.drift.z; }
    if (this.dodging > 0) { x = this.side.x; z = this.side.z; }
    // Give each other room, and steer round whatever is just ahead.
    for (const m of w.units) if (m !== u && !m.dead && m.team === u.team) { const d = flat(m.pos, u.pos), r = m.radius + u.radius + 7; if (d < r && d > .01) { const k = (1 - d / r) * 1.1; x += (u.pos.x - m.pos.x) / d * k; z += (u.pos.z - m.pos.z) / d * k; } }
    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    if (l > .1 && !o.go) {
      const reach = u.radius + 7;
      if (!w.nav.isFree(u.pos.x + x * reach, u.pos.z + z * reach)) {
        this.strafe *= -1; this.strafeT = 1.5;
        const left = { x: z, z: -x }, ok = w.nav.isFree(u.pos.x + left.x * reach, u.pos.z + left.z * reach);
        x = ok ? left.x : -left.x; z = ok ? left.z : -left.z;
      }
    }
    // Not getting anywhere: throw the path away and pick another place to be.
    this.stuck = l > .5 && pace > .2 && u.disabled <= 0 && Math.hypot(u.vel.x, u.vel.z) < u.speed * .12 ? this.stuck + dt : 0;
    if (this.stuck > 1.2) { this.stuck = 0; this.pathFor = null; this.goal = null; this.side = { x: -x, z: -z }; this.dodging = .6; }

    const look = o.look ?? null, hull = u.def!.style === 'advance' && look ? yawOf(sub(look, u.pos)) : Math.hypot(x, z) > .15 ? yawOf({ x, z }) : u.yaw;
    moveVehicle(w, u, { x: x * pace, z: z * pace, yaw: hull, boost: this.dodging > 0 ? 1.35 : undefined }, u.disabled > 0 ? dt * .5 : dt);
    this.shoot(w, u, look, !!o.fire, dt);
  }

  private follow(w: World, u: Unit, to: V3, dt: number) {
    this.pathT -= dt;
    if (!this.pathFor || this.pathT <= 0 && flat(this.pathFor, to) > 8 || !this.path.length && flat(u.pos, to) > 6 && this.pathT <= 0) {
      this.path = w.nav.path(u.pos, to); this.pathFor = { ...to }; this.pathT = .7 + w.rand.next() * .4;
    }
    while (this.path.length > 1 && flat(u.pos, this.path[0]) < 5) this.path.shift();
    const p = this.path[0]; if (!p) return { x: 0, z: 0 };
    const d = flat(u.pos, p); if (d < 2) return { x: 0, z: 0 };
    const k = Math.min(1, d / 6);
    return { x: (p.x - u.pos.x) / d * k, z: (p.z - u.pos.z) / d * k };
  }

  private shoot(w: World, u: Unit, look: V3 | null, fire: boolean, dt: number) {
    const t = this.target;
    let on = false, range = 0;
    // The turret keeps turning towards the aim point; a shaky hand makes weaker pilots miss.
    if (u.disabled <= 0) {
      const eye = w.eye(u); let at = look;
      if (fire && t) at = leadPoint(w, u, t, u.weapons[0].def) ?? w.centre(t);
      if (at) {
        const to = sub(at, eye), miss = (1 - w.skill) * .075, k = w.time * 1.7 + this.wobble;
        const yaw = yawOf(to) + Math.sin(k) * miss, pitch = pitchOf(to) + Math.sin(k * 1.31 + 2) * miss * .5;
        u.gunYaw = turnTo(u.gunYaw, yaw, u.aim * dt); u.gunPitch = clamp(turnTo(u.gunPitch, pitch, u.aim * dt), -.7, .9);
        range = Math.hypot(to.x, to.y, to.z); on = Math.abs(wrap(yaw - u.gunYaw)) < .05 + u.radius * .004 && Math.abs(pitch - u.gunPitch) < .08;
      } else u.gunYaw = turnTo(u.gunYaw, u.yaw, u.aim * .5 * dt);
    }
    const aim = aimDir(u.gunYaw, u.gunPitch);
    u.weapons.forEach((s, i) => {
      // The second weapon is a special that harder missions bring in.
      const allowed = i === 0 || w.difficulty >= 6;
      tickWeapon(w, u, s, fire && on && this.sees && allowed && range < s.def.range && t !== null, aim, dt);
    });
  }
}

/** Where to drift while shooting, for each movement style. */
function dance(b: Brain, w: World, u: Unit, dt: number): { x: number; z: number } {
  const d = u.def!, t = b.target!, to = norm({ ...sub(t.pos, u.pos), y: 0 }), gap = flat(t.pos, u.pos), side = { x: -to.z, z: to.x };
  const need = t.radius + d.near, inOut = gap > d.far ? 1 : gap < need ? -1 : 0;
  const s = b.weave(w, dt, d.style === 'circle' ? 3.4 : d.style === 'strafe' ? 2.3 : 4.5), sway = { circle: 1, strafe: .8, advance: .25, kite: .55, support: .6, boss: 0 }[d.style];
  const press = d.style === 'advance' ? (gap > need ? .8 : 0) : inOut * .9;
  return { x: to.x * press + side.x * s * sway, z: to.z * press + side.z * s * sway };
}

const STATES: Record<State, (b: Brain, w: World, u: Unit, dt: number) => Orders> = {
  // Wander round home until something turns up.
  patrol(b, w, u) {
    if (b.sees) { b.leaveFor('attack'); return {}; }
    const p = b.point(() => { const a = w.rand.range(0, 6.28), r = w.rand.range(12, b.leash * .7); return w.nav.nearest(b.home.x + Math.sin(a) * r, b.home.z + Math.cos(a) * r); });
    if (b.near(u, p) || b.t > 14) { b.newPoint(); b.t = 0; }
    return { go: p, pace: .42 };
  },
  // Something was heard or a friend called: go and look.
  investigate(b, _w, u) {
    if (b.sees) { b.leaveFor('attack'); return {}; }
    if (!b.known || b.near(u, b.known, 12) || b.t > 16) { b.leaveFor('search'); return {}; }
    return { go: b.known, look: b.known, pace: .75 };
  },
  // Lost it: check a few places nearby, then give up.
  search(b, w, u) {
    if (b.sees) { b.leaveFor('attack'); return {}; }
    if (b.hunter) { b.leaveFor('pursue'); return {}; }
    const c = b.known ?? b.home, p = b.point(() => w.nav.nearest(c.x + w.rand.range(-45, 45), c.z + w.rand.range(-45, 45)));
    if (b.near(u, p)) b.newPoint();
    if (b.trips >= 3 || b.t > 18) { b.known = null; b.leaveFor('patrol'); }
    return { go: p, pace: .6 };
  },
  pursue(b, w, u) {
    if (b.consider(w, u)) return {};
    const t = b.target, d = u.def!;
    if (!t || !b.known) { b.leaveFor('search'); return {}; }
    if (d.style === 'support') { b.leaveFor('defend'); return {}; }
    if (b.sees && flat(u.pos, t.pos) < d.far + t.radius) { b.leaveFor(b.token || t !== w.player ? 'attack' : 'reposition'); return {}; }
    if (!b.hunter && b.age > 7) { b.leaveFor('search'); return {}; }
    if (!b.hunter && flat(u.pos, b.home) > b.leash * 2.6) { b.leaveFor('defend'); return {}; }
    return { go: b.known, look: b.sees ? t.pos : b.known, fire: b.sees };
  },
  attack(b, w, u, dt) {
    if (b.consider(w, u)) return {};
    const t = b.target;
    if (!t) { b.leaveFor('search'); return {}; }
    if (u.def!.style === 'support') { b.leaveFor('defend'); return {}; }
    if (b.lostFor(dt) > 1.3 || flat(u.pos, t.pos) > u.def!.far * 1.35 + t.radius) { b.leaveFor('pursue'); return {}; }
    if (!b.token && t === w.player && b.t > 1.5) { b.leaveFor('reposition'); return {}; }
    // Missile crews move after shooting; everyone shifts now and then.
    if (b.t > (u.def!.style === 'kite' ? 5 : 9) && u.def!.style !== 'advance') { b.leaveFor('reposition'); return {}; }
    return { drift: dance(b, w, u, dt), look: t.pos, fire: true };
  },
  // Take a new angle on the target.
  reposition(b, w, u) {
    if (b.consider(w, u)) return {};
    const t = b.target;
    if (!t || !b.known) { b.leaveFor('search'); return {}; }
    const p = b.point(() => b.firingSpot(w, u, b.known!));
    if (b.near(u, p) || b.t > 5) {
      if (b.token || t !== w.player) { b.leaveFor(b.sees ? 'attack' : 'pursue'); return {}; }
      b.newPoint(); b.t = 0;
    }
    // Without leave to press the attack it still fires if you are close.
    return { go: p, look: t.pos, fire: b.sees && (b.token || t !== w.player || flat(u.pos, t.pos) < 45) };
  },
  // Badly hurt: break contact behind cover, catch its breath, then come back.
  retreat(b, w, u) {
    const from = b.known ?? b.home, p = b.point(() => b.coverSpot(w, u, from));
    if (b.t > 8) { b.leaveFor(b.known ? 'pursue' : 'search'); return {}; }
    if (b.near(u, p)) return { look: from, fire: b.sees };
    return { go: p, look: from, pace: 1.1, fire: b.sees && b.t > 1 };
  },
  // Guards return to their post; drones shelter behind whoever needs them most.
  defend(b, w, u, dt) {
    if (u.def!.style === 'support') return support(b, w, u, dt);
    if (b.sees && b.target && flat(b.target.pos, b.home) < b.leash * 2) { b.leaveFor('attack'); return {}; }
    if (b.near(u, b.home, 12)) { b.known = null; b.leaveFor('patrol'); return {}; }
    return { go: b.home, look: b.sees ? b.target!.pos : null, fire: b.sees };
  },
  // Systems down: drifting and helpless.
  disabled: () => ({}),
  destroyed: () => ({}),
};

const HEAL_RANGE = 34;
function support(b: Brain, w: World, u: Unit, dt: number): Orders {
  const t = b.target, mates = w.units.filter(o => o !== u && o.team === 1 && !o.dead && o.def?.style !== 'support');
  const need = (o: Unit) => o.armor / o.maxArmor + flat(o.pos, u.pos) / 400, mate = mates.sort((a, c) => need(a) - need(c))[0];
  if (!mate) return t ? { drift: dance(b, w, u, dt), look: t.pos, fire: b.sees } : {};
  if (flat(mate.pos, u.pos) < HEAL_RANGE && u.disabled <= 0 && w.terrain.clear(w.centre(u), w.centre(mate))) {
    if (mate.armor < mate.maxArmor) { mate.armor = Math.min(mate.maxArmor, mate.armor + (mate.boss ? 4 : 7) * dt); mate.healed = .2; }
    if (mate.over <= 0 && b.t > 7) { b.t = 0; boostShield(mate, 22, 8); mate.healed = .8; w.emit({ t: 'ring', pos: mate.pos, r: 7, color: u.def!.color }); }
  }
  // Keep the friend between itself and you.
  const away = t ? norm({ ...sub(mate.pos, t.pos), y: 0 }) : { x: 0, y: 0, z: 1 }, p = w.nav.nearest(mate.pos.x + away.x * 20, mate.pos.z + away.z * 20);
  return { go: b.near(u, p, 6) ? null : p, look: t && b.sees ? t.pos : mate.pos, fire: b.sees && !!t && flat(t.pos, u.pos) < 85 };
}

/** Squad coordination: only so many may press an attack on you at once. The rest circle for a better angle. */
export function shareTokens(w: World) {
  const limit = 2 + Math.floor(w.difficulty / 3), able = w.units.filter(u => u.brain && !u.dead && u.disabled <= 0 && u.brain.target === w.player && u.brain.known && u.def!.style !== 'support' && u.brain.state !== 'retreat');
  // Whoever already has one keeps it unless someone is much better placed.
  const worth = (u: Unit) => flat(u.pos, w.player.pos) - (u.brain!.token ? 25 : 0) - (u.brain!.sees ? 20 : 0);
  able.sort((a, b) => worth(a) - worth(b)).forEach((u, i) => { u.brain!.token = i < limit; });
}
