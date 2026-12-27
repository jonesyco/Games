// WeaponSystem and ProjectileSystem.
import { add, aimDir, clamp, dist, dot, interceptTime, len, mad, mul, norm, segSphere, sub, toWorld, type V3 } from '../core/math.ts';
import { WEAPONS, type WeaponDef } from '../config/weapons.ts';
import { MARK } from '../config/upgrades.ts';
import { damage, partPos, splash } from './damage.ts';
import { push } from './physics.ts';
import type { Part, Projectile, Unit, WeaponState } from './types.ts';
import type { World } from './world.ts';

export function makeWeapon(id: string, ammo = 1, mark = 1): WeaponState {
  const d = WEAPONS[id], up = mark - 1;
  const def: WeaponDef = up ? { ...d, damage: d.damage * (1 + MARK.damage * up), energy: d.energy * (1 + MARK.draw * up), heat: d.heat * (1 + MARK.draw * up) } : d;
  return { def, ammo: def.mag, reserve: Number.isFinite(def.reserve) ? Math.round(def.reserve * ammo) : Infinity, cool: 0, reload: 0, charge: 0, queue: 0, queueT: 0, side: 1, firing: false };
}

/** Why a weapon can't fire right now, or null when it can. */
export function blocked(u: Unit, s: WeaponState): 'disabled' | 'overheated' | 'reloading' | 'empty' | 'energy' | null {
  if (u.disabled > 0) return 'disabled';
  if (u.hot) return 'overheated';
  if (s.reload > 0) return 'reloading';
  if (s.ammo <= 0) return 'empty';
  if (u.energy < (s.def.kind === 'beam' ? 1 : s.def.energy)) return 'energy';
  return null;
}
export function reload(w: World, u: Unit, s: WeaponState) {
  if (s.reload > 0 || s.ammo >= s.def.mag || s.reserve <= 0 || !s.def.reload) return;
  s.reload = s.def.reload; if (u === w.player) w.emit({ t: 'cue', name: 'reload' });
}

export function tickWeapon(w: World, u: Unit, s: WeaponState, trigger: boolean, aim: V3, dt: number) {
  s.cool = Math.max(0, s.cool - dt); s.firing = false;
  if (s.reload > 0 && u.disabled <= 0 && (s.reload -= dt) <= 0) {
    s.reload = 0; const take = Math.min(s.def.mag - s.ammo, s.reserve); s.ammo += take; s.reserve -= take;
  }
  while (s.queue > 0 && (s.queueT -= dt) <= 0) { s.queue--; s.queueT += s.def.stagger; launch(w, u, s, aim); }
  if (s.ammo <= 0 && s.queue <= 0) reload(w, u, s);
  const why = blocked(u, s);
  if (!trigger || why || s.cool > 0) {
    if (s.charge > 0) s.charge = Math.max(0, s.charge - dt * 3);
    if (trigger && why === 'empty' && u === w.player && s.reserve <= 0 && s.cool <= 0) { s.cool = .4; w.emit({ t: 'cue', name: 'empty' }); }
    return;
  }
  const d = s.def;
  if (d.kind === 'beam') return beam(w, u, s, aim, dt);
  if (d.charge) {
    if (s.charge === 0 && u === w.player) w.emit({ t: 'cue', name: 'charge' });
    if ((s.charge += dt) < d.charge) { s.firing = true; return; }
    s.charge = 0;
  }
  s.cool = 1 / d.rate; s.ammo--; spend(w, u, d.energy, d.heat); s.firing = true;
  if (u === w.player) w.stats.shots++;
  w.noise(u);
  if (d.kind === 'shock') shock(w, u, d);
  else if (d.kind === 'rail') rail(w, u, s, aim);
  else { launch(w, u, s, aim); s.queue = d.salvo - 1; s.queueT = d.stagger; }
}

function spend(w: World, u: Unit, energy: number, heat: number) {
  u.energy = Math.max(0, u.energy - energy); u.heat += heat;
  if (u.heat >= 100 && Number.isFinite(u.cooling)) { u.heat = 100; if (!u.hot && u === w.player) w.emit({ t: 'cue', name: 'overheat' }); u.hot = true; }
}

/** Barrel tips sit either side of the gun, and shots converge on what the gun points at. */
function muzzle(w: World, u: Unit, side: number): V3 {
  const c = w.centre(u);
  return toWorld(c, u.gunYaw, { x: side * u.radius * .5, y: u === w.player ? -.5 : u.radius * .15, z: -u.radius * .9 });
}
function converge(w: World, u: Unit, from: V3, aim: V3, range: number): V3 {
  const eye = w.eye(u), far = mad(eye, aim, range), t = w.terrain.raycast(eye, far);
  let d = (t ?? 1) * range;
  for (const o of w.units) if (!o.dead && o.team !== u.team) { const h = segSphere(eye, far, w.centre(o), o.radius); if (h !== null) d = Math.min(d, h * range); }
  return norm(sub(mad(eye, aim, Math.max(d, 12)), from));
}

function launch(w: World, u: Unit, s: WeaponState, aim: V3) {
  if (u.dead) return;
  const d = s.def, from = muzzle(w, u, s.side); s.side *= -1;
  // A barrel poking through a wall fires from the tank's middle instead.
  const start = w.terrain.clear(w.centre(u), from) ? from : w.centre(u);
  const dir = converge(w, u, start, aim, d.range), r = () => (w.rand.next() - .5) * 2 * d.spread;
  const out = norm(add(dir, { x: r(), y: d.kind === 'missile' && d.spread > .1 ? Math.abs(r()) + .25 : r() * .6, z: r() }));
  const target = d.kind !== 'missile' ? null : u === w.player ? (w.lock.full ? w.lock.target : null) : u.brain?.target ?? null;
  w.projectiles.push({ id: w.nextId(), team: u.team, owner: u, def: d, pos: start, vel: mul(out, d.speed), left: d.range * (d.kind === 'missile' ? 1.3 : 1), target, damage: d.damage, dead: false });
  w.emit({ t: 'shot', def: d, pos: start, dir: out, unit: u });
}

interface Struck { unit: Unit | null; part: Part | null; t: number }
/** The first thing on the other side that a segment touches. Boss parts count before the body. */
function strike(w: World, team: number, a: V3, b: V3, relative = 0): Struck | null {
  let best: Struck | null = null;
  const keep = (t: number | null, unit: Unit, part: Part | null) => { if (t !== null && (!best || t < best.t)) best = { unit, part, t }; };
  for (const u of w.units) {
    if (u.dead || u.team === team) continue;
    // Compared in the target's own frame, so fast crossings can't be skipped over.
    const back = mul(u.vel, relative), end = sub(b, back);
    for (const p of u.parts ?? []) if (p.left > 0) keep(segSphere(a, end, partPos(u, p), p.r), u, p);
    keep(segSphere(a, end, w.centre(u), u.radius * (u.team === 0 ? .85 : 1.08)), u, null);
  }
  return best;
}

function beam(w: World, u: Unit, s: WeaponState, aim: V3, dt: number) {
  const d = s.def, from = muzzle(w, u, 1), dir = converge(w, u, from, aim, d.range), end = mad(from, dir, d.range);
  spend(w, u, d.energy * dt, d.heat * dt); s.firing = true;
  const wall = w.terrain.raycast(from, end), hit = strike(w, u.team, from, end), t = Math.min(wall ?? 1, hit?.t ?? 1), to = mad(from, dir, d.range * t);
  if (u === w.player) w.stats.shots += dt * 5;
  w.emit({ t: 'beam', def: d, from, to, unit: u });
  if (hit && hit.t <= (wall ?? 1)) {
    if (u === w.player) w.stats.hits += dt * 5;
    damage(w, hit.unit!, d.damage * dt, { def: d, by: u, at: to, dir, part: hit.part, show: w.rand.chance(dt * 14) });
  } else if (wall !== null && w.rand.chance(dt * 12)) w.emit({ t: 'hit', def: d, pos: to, unit: null, shield: false, weak: false, soft: false, amount: 0, byPlayer: u === w.player });
  w.noise(u);
}

function rail(w: World, u: Unit, s: WeaponState, aim: V3) {
  const d = s.def, from = muzzle(w, u, 1), dir = converge(w, u, from, aim, d.range), full = mad(from, dir, d.range), wall = w.terrain.raycast(from, full), to = mad(from, dir, d.range * (wall ?? 1));
  w.emit({ t: 'shot', def: d, pos: from, dir, unit: u }); w.emit({ t: 'beam', def: d, from, to, unit: u });
  let any = false;
  for (const o of [...w.units]) {
    if (o.dead || o.team === u.team) continue;
    let best = segSphere(from, to, w.centre(o), o.radius * 1.08), part: Part | null = null;
    for (const p of o.parts ?? []) if (p.left > 0) { const t = segSphere(from, to, partPos(o, p), p.r); if (t !== null && (best === null || t <= best)) { best = t; part = p; } }
    if (best === null) continue;
    any = true; push(o, dir, d.push); damage(w, o, d.damage, { def: d, by: u, at: mad(from, sub(to, from), best), dir, part });
  }
  if (any && u === w.player) w.stats.hits++;
}

export function shock(w: World, u: Unit, d: WeaponDef) {
  const c = w.centre(u); let any = false;
  w.emit({ t: 'shot', def: d, pos: c, dir: aimDir(u.yaw, 0), unit: u }); w.emit({ t: 'ring', pos: u.pos, r: d.range, color: d.color });
  for (const p of w.projectiles) if (p.team !== u.team && dist(p.pos, c) < d.range) { p.dead = true; w.emit({ t: 'boom', pos: p.pos, size: 2, color: p.def.color }); }
  for (const o of [...w.units]) {
    if (o.dead || o.team === u.team) continue;
    const at = w.centre(o), gap = Math.max(0, dist(at, c) - o.radius);
    if (gap > d.range) continue;
    any = true; const dir = norm(sub(at, c)); push(o, dir, d.push * (1 - .5 * gap / d.range)); damage(w, o, d.damage * (1 - .5 * gap / d.range), { def: d, by: u, at, dir });
  }
  if (any && u === w.player) w.stats.hits++;
}

export function tickProjectiles(w: World, dt: number) {
  for (const p of w.projectiles) {
    if (p.dead) continue;
    if (p.target && !p.target.dead && p.def.turn) home(w, p, dt);
    const to = mad(p.pos, p.vel, dt), hit = strike(w, p.team, p.pos, to, dt), wall = w.terrain.raycast(p.pos, to);
    p.left -= p.def.speed * dt;
    if (hit && hit.t <= (wall ?? 1)) {
      const at = mad(p.pos, sub(to, p.pos), hit.t), dir = norm(p.vel);
      if (p.owner === w.player) w.stats.hits += 1 / p.def.salvo;
      push(hit.unit!, dir, p.def.push); damage(w, hit.unit!, p.damage, { def: p.def, by: p.owner, at, dir, part: hit.part });
      burst(w, p, at, hit.unit!);
    } else if (wall !== null) { const at = mad(p.pos, sub(to, p.pos), wall); if (!p.def.splash) w.emit({ t: 'hit', def: p.def, pos: at, unit: null, shield: false, weak: false, soft: false, amount: 0, byPlayer: p.owner === w.player }); burst(w, p, at); }
    else if (p.left <= 0) burst(w, p, to);
    else p.pos = to;
  }
}
function burst(w: World, p: Projectile, at: V3, skip?: Unit) {
  p.dead = true;
  if (!p.def.splash) return;
  w.emit(p.def.emp ? { t: 'ring', pos: at, r: p.def.splash, color: p.def.color } : { t: 'boom', pos: at, size: p.def.splash, color: p.def.color });
  if (p.def.emp) w.emit({ t: 'boom', pos: at, size: 5, color: p.def.color });
  splash(w, at, p.def.splash, p.damage * .75, p.team, { def: p.def, by: p.owner }, skip);
}
function home(w: World, p: Projectile, dt: number) {
  const at = w.centre(p.target!), to = sub(at, p.pos), dir = norm(p.vel), want = norm(to);
  // Once well past the target it flies on, so a sidestep at the right moment works.
  if (p.owner !== w.player && dot(dir, want) < -.1) { p.target = null; return; }
  const ang = Math.acos(clamp(dot(dir, want), -1, 1)), k = ang > 1e-4 ? Math.min(1, p.def.turn * dt / ang) : 1;
  p.vel = mul(norm(add(mul(dir, 1 - k), mul(want, k))), p.def.speed);
}

/** Where to aim so a shot meets a moving target, or null if it can't in range. */
export function leadPoint(w: World, u: Unit, target: Unit, d: WeaponDef): V3 | null {
  const c = w.centre(target), p = sub(c, w.eye(u));
  if (!d.speed) return len(p) < d.range ? c : null;
  const t = interceptTime(p, { ...target.vel, y: 0 }, d.speed);
  return t !== null && t * d.speed < d.range ? mad(c, { ...target.vel, y: 0 }, t) : null;
}
