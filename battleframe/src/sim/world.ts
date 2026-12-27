// One battle: everything in it, and a single step function that moves it all on. Knows nothing about drawing or sound;
// it reports what happened as events.
import { add, aimDir, clamp, copy, dist, dot, flat, norm, Rand, sub, turnTo, wrap, yawOf, type V3 } from '../core/math.ts';
import { TANKS, type TankDef } from '../config/tanks.ts';
import { ENEMIES, type EnemyId } from '../config/enemies.ts';
import { Terrain } from './terrain.ts';
import { Navigation } from './navigation.ts';
import { Brain, shareTokens } from './enemyAI.ts';
import { BossMind } from './boss.ts';
import { Director } from './director.ts';
import { layout, Mission, type MissionSpec } from './missions.ts';
import { damage, splash } from './damage.ts';
import { moveVehicle, separate } from './physics.ts';
import { boostShield, tickShield } from './shields.ts';
import { makeWeapon, reload, tickProjectiles, tickWeapon } from './weapons.ts';
import type { GameEvent, Hazard, Loadout, Pickup, PickupKind, PlayerInput, Projectile, Stats, Strike, Team, Unit } from './types.ts';

export const IDLE: PlayerInput = { forward: 0, strafe: 0, steer: 0, yaw: 0, pitch: 0, fire: false, boost: false, reload: false, slot: -1 };

export class World {
  readonly terrain: Terrain; readonly nav: Navigation; readonly rand: Rand; readonly difficulty: number;
  /** 0 to 1: how well enemies aim and dodge. */
  readonly skill: number;
  readonly director = new Director(); readonly mission: Mission; readonly loadout: Loadout; readonly tank: TankDef;
  units: Unit[] = []; projectiles: Projectile[] = []; pickups: Pickup[] = []; strikes: Strike[] = [];
  events: GameEvent[] = [];
  player: Unit;
  slot = 0;
  boosting = false;
  /** What the targeting computer is looking at, and how far a missile lock has got. */
  lock: { target: Unit | null; progress: number; full: boolean } = { target: null, progress: 0, full: false };
  stats: Stats = { kills: 0, shots: 0, hits: 0, taken: 0, dealt: 0, time: 0, salvage: 0 };
  time = 0;
  private ids = 0; private meteor = 6; private tokenT = 0; private lockT = 0;

  constructor(spec: MissionSpec, loadout: Loadout) {
    this.difficulty = spec.difficulty; this.skill = clamp(.36 + spec.difficulty * .058, 0, .94); this.loadout = loadout; this.tank = TANKS[loadout.tank]; this.rand = new Rand(spec.seed ^ 0x9e37);
    const spots = layout(spec), boss = spec.type === 'boss';
    // Every place that matters has to be reachable. If a map fails that, thin it out and try again.
    let terrain!: Terrain, nav!: Navigation;
    for (let i = 0; i < 6; i++) {
      terrain = new Terrain(spec.biome, spec.seed + i * 7919, spots, boss ? 24 : 13, boss ? .55 : 1 - i * .16); nav = new Navigation(terrain, boss ? 9.8 : 4.4);
      if (spots.every(s => nav.isFree(s.x, s.z) && nav.connected(spots[0], s))) break;
    }
    this.terrain = terrain; this.nav = nav;
    this.player = this.makePlayer(spots[0].x, spots[0].z);
    this.mission = new Mission(spec); this.mission.setup(this);
    if (!boss) this.scatterPickups(3);
  }

  nextId() { return ++this.ids; }
  emit(e: GameEvent) { this.events.push(e); }
  centre(u: Unit): V3 { return { x: u.pos.x, y: u.pos.y + (u.fixed ? u.radius * .55 : u.boss ? 2 : .5), z: u.pos.z }; }
  eye(u: Unit): V3 { const y = u === this.player ? this.tank.eye : u.boss ? 4 : .9; return { x: u.pos.x, y: u.pos.y + y, z: u.pos.z }; }
  get weapon() { return this.player.weapons[this.slot]; }

  // ── Making things ──
  private blank(kind: Unit['kind'], team: Team, name: string, pos: V3): Unit {
    const u: Unit = { id: this.nextId(), team, kind, name, pos: copy(pos), vel: { x: 0, y: 0, z: 0 }, yaw: 0, gunYaw: 0, gunPitch: 0, roll: 0, pitch: 0, radius: 3, hover: 1.4, mass: 3, fixed: false, speed: 0, accel: 0, turn: 2, aim: 2, armor: 100, maxArmor: 100, shield: 0, maxShield: 0, shieldRegen: 6, shieldDelay: 5, shieldUp: true, over: 0, overT: 0, sinceHit: 99, mitigation: 0, empResist: 0, rear: 1, disabled: 0, stalled: 0, energy: Infinity, maxEnergy: Infinity, energyRegen: 0, heat: 0, cooling: Infinity, hot: false, weapons: [], dead: false, healed: 0 };
    this.units.push(u); return u;
  }
  private makePlayer(x: number, z: number): Unit {
    const s = this.loadout.stats, k = this.tank, u = this.blank('player', 0, 'You', { x, y: this.terrain.height(x, z) + 1.6, z });
    return Object.assign(u, { radius: k.radius, hover: 1.5, mass: k.mass, speed: s.speed, accel: s.accel, turn: k.turn, aim: k.turret, maxArmor: s.armor, armor: Math.min(s.armor, this.loadout.armor), shield: s.shield, maxShield: s.shield, shieldRegen: s.shieldRegen, shieldDelay: s.shieldDelay, mitigation: s.mitigation, empResist: s.empResist, energy: s.energy, maxEnergy: s.energy, energyRegen: s.energyRegen, cooling: s.cooling, weapons: this.loadout.weapons.map(id => makeWeapon(id, s.ammo, this.loadout.marks[id] ?? 1)) });
  }
  spawnEnemy(id: EnemyId, pos: V3, hunter: boolean, home: V3 = pos): Unit {
    const d = ENEMIES[id], u = this.blank('enemy', 1, d.name, pos), tough = d.phases ? .75 + this.difficulty * .045 : 1 + (this.difficulty - 1) * .035;
    Object.assign(u, { def: d, radius: d.radius, hover: d.hover, mass: d.mass, speed: d.speed, accel: d.accel, turn: d.turn, aim: d.aim, armor: d.armor * tough, maxArmor: d.armor * tough, shield: d.shield, maxShield: d.shield, rear: d.rear, weapons: d.weapons.map(x => makeWeapon(x)) });
    if (d.phases) { u.boss = new BossMind(); u.parts = d.parts!.map(p => ({ ...p, left: p.hp * tough })); } else u.brain = new Brain(this, copy(home), hunter);
    for (const s of u.weapons) if (s.def.emp) s.cool = 6;
    u.yaw = u.gunYaw = yawOf(sub(this.player.pos, pos)); this.emit({ t: 'spawn', unit: u }); return u;
  }
  addBuilding(kind: 'station' | 'generator', name: string, at: V3, radius: number, armor: number, shield: number, team: Team): Unit {
    return Object.assign(this.blank(kind, team, name, at), { radius, fixed: true, mass: 1e6, armor, maxArmor: armor, shield, maxShield: shield, shieldRegen: team ? 9 : 5, shieldDelay: 6 });
  }
  addTransport(at: V3, armor: number): Unit { return Object.assign(this.blank('transport', 0, 'Transport', at), { radius: 4.2, hover: 1.6, mass: 9, speed: 7, accel: 9, turn: 1.1, armor, maxArmor: armor, shield: 60, maxShield: 60, shieldRegen: 8, shieldDelay: 5 }); }
  private haul: V3 | null = null;
  driveTransport(_u: Unit, to: V3 | null) { this.haul = to; }

  // ── Pickups ──
  dropFrom(u: Unit) {
    // Kinder when you are in trouble.
    const hurt = 1 - this.player.armor / this.player.maxArmor;
    if (!this.rand.chance(.24 + hurt * .3)) return;
    const kinds: [PickupKind, number][] = [['repair', .6 + hurt * 3], ['boost', 1], ['ammo', this.player.weapons.some(s => Number.isFinite(s.def.reserve)) ? 1.6 : 0], ['energy', .7]];
    this.drop(this.rand.weighted(kinds, k => k[1])[0], u.pos.x, u.pos.z);
  }
  drop(kind: PickupKind, x: number, z: number) { this.pickups.push({ id: this.nextId(), kind, pos: { x, y: this.terrain.height(x, z) + 2, z }, life: 60, dead: false }); }
  scatterPickups(n: number) { for (let i = 0; i < n; i++) { const p = this.nav.nearest(this.rand.range(-170, 170), this.rand.range(-170, 120)); this.drop((['repair', 'ammo', 'boost', 'repair', 'energy'] as const)[i % 5], p.x, p.z); this.pickups[this.pickups.length - 1].life = Infinity; } }
  private collect(p: Pickup) {
    const u = this.player; p.dead = true;
    if (p.kind === 'repair') u.armor = Math.min(u.maxArmor, u.armor + u.maxArmor * .25);
    if (p.kind === 'boost') { boostShield(u, 50, 15); u.shield = u.maxShield; u.shieldUp = true; }
    if (p.kind === 'energy') { u.energy = u.maxEnergy; u.heat = 0; u.hot = false; }
    if (p.kind === 'ammo') for (const s of u.weapons) if (Number.isFinite(s.def.reserve)) s.reserve += Math.ceil(s.def.reserve * .4);
    this.emit({ t: 'pickup', kind: p.kind, pos: p.pos });
    this.emit({ t: 'say', text: { repair: 'Armor repaired', boost: 'Shield boost', energy: 'Energy restored, guns cooled', ammo: 'Ammunition' }[p.kind], tone: 'good' });
  }

  /** Gunfire carries. */
  noise(u: Unit) { if (u === this.player) for (const o of this.units) if (o.brain && !o.dead && !o.brain.sees && flat(o.pos, u.pos) < 115 && (o.brain.age > 1 || !o.brain.known)) o.brain.hear(u.pos); }
  strike(pos: V3, r: number, secs: number, amount: number, team: Team | -1) { this.strikes.push({ pos: copy(pos), r, t: secs, total: secs, damage: amount, team, dead: false }); }

  hazardAt(p: V3, kind?: string): Hazard | null { return this.terrain.hazards.find(h => (!kind || h.kind === kind) && flat(h, p) < h.r) ?? null; }
  private hazards(dt: number) {
    const b = this.terrain.biome;
    for (const h of this.terrain.hazards) {
      const c = (this.time + h.phase) % (h.kind === 'geyser' ? 6.5 : 4.4);
      if (h.kind === 'geyser') { h.warn = c > 4 && c < 5.2; h.live = c >= 5.2; } else if (h.kind === 'arc') { h.warn = c > 1.8 && c < 2.7; h.live = c >= 2.7; } else h.live = true;
      if (!h.live || h.kind === 'slick') continue;
      const per = { geyser: 34, arc: 24, lava: 17 }[h.kind] ?? 0;
      for (const u of this.units) if (!u.dead && !u.fixed && u.hover < 4 && u.kind !== 'transport' && flat(u.pos, h) < h.r) {
        if (h.kind === 'drain') { u.stalled = .4; if (u === this.player) u.energy = Math.max(0, u.energy - 22 * dt); }
        else damage(this, u, per * dt * (u.boss ? .2 : 1), { def: null, by: null, at: { x: h.x, y: u.pos.y, z: h.z }, dir: { x: 0, y: 1, z: 0 }, show: false });
      }
    }
    if (b.hazard === 'meteor' && (this.meteor -= dt) <= 0) {
      this.meteor = this.rand.range(3.5, 7); const p = this.player, x = p.pos.x + p.vel.x * 1.5 + this.rand.range(-32, 32), z = p.pos.z + p.vel.z * 1.5 + this.rand.range(-32, 32);
      this.strike({ x, y: this.terrain.height(x, z), z }, 10, 2.4, 34, -1);
    }
  }

  // ── The step ──
  step(dt: number, input: PlayerInput) {
    this.time += dt;
    if (this.mission.state === 'active') this.stats.time += dt;
    if (!this.player.dead) this.control(dt, input);
    if ((this.tokenT -= dt) <= 0) { this.tokenT = .5; shareTokens(this); }
    for (const u of this.units) {
      if (u.dead) continue;
      tickShield(this, u, dt);
      if (this.mission.state === 'active' || u.team === 0) { u.brain?.update(this, u, dt); if (!u.dead) u.boss?.update(this, u, dt); }
      if (u.kind === 'transport') { const to = this.haul, d = to ? norm({ ...sub(to, u.pos), y: 0 }) : { x: 0, z: 0 }; moveVehicle(this, u, { x: d.x, z: d.z, yaw: to ? yawOf(d) : u.yaw }, dt); }
    }
    separate(this);
    tickProjectiles(this, dt);
    for (const s of this.strikes) if ((s.t -= dt) <= 0) { s.dead = true; if (s.damage) { this.emit({ t: 'boom', pos: s.pos, size: s.r * 1.2, color: 0xff7a2a }); splash(this, { ...s.pos, y: s.pos.y + 1 }, s.r, s.damage, s.team, { def: null, by: null }); } }
    this.hazards(dt);
    for (const p of this.pickups) { p.life -= dt; if (p.life <= 0) p.dead = true; else if (!this.player.dead && flat(p.pos, this.player.pos) < 6.5) this.collect(p); }
    this.director.update(this, this.mission.state === 'active' ? dt : 0);
    this.mission.update(this, dt);
    this.units = this.units.filter(u => !u.dead || u === this.player || u === this.mission.asset);
    this.projectiles = this.projectiles.filter(p => !p.dead); this.pickups = this.pickups.filter(p => !p.dead); this.strikes = this.strikes.filter(s => !s.dead);
  }

  private control(dt: number, i: PlayerInput) {
    const u = this.player, k = this.tank, s = this.loadout.stats, down = u.disabled > 0;
    if (i.slot >= 0 && i.slot < u.weapons.length && i.slot !== this.slot) { this.weapon.charge = 0; this.slot = i.slot; this.emit({ t: 'cue', name: 'switch' }); }
    if (i.reload) reload(this, u, this.weapon);
    // The gun has weight: it chases the view.
    u.gunYaw = turnTo(u.gunYaw, i.yaw, clamp(Math.abs(wrap(i.yaw - u.gunYaw)) * 14, .5, k.turret) * dt * (down ? .25 : 1));
    u.gunPitch += clamp(i.pitch - u.gunPitch, -k.turret * .8 * dt, k.turret * .8 * dt);
    const c = Math.cos(u.yaw), q = Math.sin(u.yaw), ahead = i.forward * (i.forward < 0 ? k.reverse : 1), side = i.strafe * k.strafe, x = q * ahead + c * side, z = -c * ahead + q * side, moving = Math.hypot(x, z) > .1;
    this.boosting = i.boost && moving && !down && u.energy > (this.boosting ? 1 : 12);
    if (this.boosting) u.energy = Math.max(0, u.energy - (s.boostCost + u.energyRegen) * dt);
    const slow = down ? .45 : 1;
    moveVehicle(this, u, { x: x * slow, z: z * slow, yaw: wrap(u.yaw + i.steer), boost: this.boosting ? k.boost : undefined }, dt);
    this.target(dt);
    const aim = aimDir(u.gunYaw, u.gunPitch);
    // Weapons you aren't holding still cool down and reload.
    u.weapons.forEach((w, n) => tickWeapon(this, u, w, n === this.slot && i.fire, aim, dt));
  }
  private target(dt: number) {
    const u = this.player, s = this.loadout.stats, l = this.lock;
    if ((this.lockT -= dt) <= 0) {
      this.lockT = .08; const aim = aimDir(u.gunYaw, u.gunPitch), eye = this.eye(u); let best: Unit | null = null, bc = 0;
      for (const o of this.units) {
        if (o.dead || o.team === 0) continue;
        const c = this.centre(o), d = dist(c, eye), k = dot(norm(sub(c, eye)), aim) + (o === l.target ? .012 : 0), cone = Math.cos(.13 + o.radius / d);
        if (d < Math.max(s.lockRange, 260) && k > cone && k > bc && this.terrain.clear(eye, add(c, { x: 0, y: 1, z: 0 }))) { bc = k; best = o; }
      }
      if (best !== l.target) { l.target = best; l.progress = 0; l.full = false; }
    }
    const can = l.target && this.weapon.def.kind === 'missile' && dist(l.target.pos, u.pos) < s.lockRange && u.disabled <= 0;
    l.progress = can ? Math.min(1, l.progress + dt / s.lockTime) : 0;
    if (l.progress >= 1 && !l.full) { l.full = true; this.emit({ t: 'cue', name: 'locked' }); } else if (l.progress < 1) l.full = false;
  }
  /** Missiles coming for you, nearest first. */
  get incoming() { return this.projectiles.filter(p => p.target === this.player).sort((a, b) => dist(a.pos, this.player.pos) - dist(b.pos, this.player.pos)); }
}
