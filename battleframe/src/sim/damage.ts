// DamageSystem: shields first, then armor. Angles, weak points, splash and EMP all pass through here.
import { aimDir, dist, dot, norm, sub, toWorld, type V3 } from '../core/math.ts';
import type { WeaponDef } from '../config/weapons.ts';
import { push } from './physics.ts';
import type { Part, Team, Unit } from './types.ts';
import type { World } from './world.ts';

export interface Hit { def: WeaponDef | null; by: Unit | null; at: V3; dir: V3; part?: Part | null; /** False for ticks of a beam, which would flood the screen with sparks. */ show?: boolean }

export function damage(w: World, u: Unit, amount: number, hit: Hit) {
  if (u.dead || amount <= 0 || w.mission.state !== 'active') return;
  const mine = hit.by === w.player, emp = hit.def?.emp ?? 0;
  let k = 1 - u.mitigation, weak = false, soft = false;
  if (u.parts) {
    const guarded = u.parts.some(p => p.kind === 'emitter' && p.left > 0);
    if (hit.part?.kind === 'core') { k *= 2; weak = true; }
    else if (hit.part) weak = true;
    else if (u.boss && u.boss.vent > 0) { k *= 1.5; weak = true; }
    else if (guarded) { k *= .4; soft = true; }
  } else if (u.rear > 1 && u.shield <= 0 && dot(aimDir(u.yaw, 0), norm({ ...hit.dir, y: 0 })) > .5) { k *= u.rear; weak = true; }
  let left = amount * k;
  const before = left;
  u.sinceHit = 0;
  if (hit.part?.kind === 'emitter' && hit.part.left > 0) {
    hit.part.left -= amount;
    if (hit.part.left <= 0) { const p = partPos(u, hit.part); w.emit({ t: 'part', pos: p, name: hit.part.id }); w.emit({ t: 'boom', pos: p, size: 9, color: 0x25f4ff }); left += 45; }
  }
  if (u.over > 0) { const s = Math.min(u.over, left); u.over -= s; left -= s; }
  const shielded = u.shield > 0;
  if (shielded) {
    // EMP is made for shields.
    const power = emp ? 5 : 1, s = Math.min(u.shield, left * power);
    u.shield -= s; left = Math.max(0, left - s / power);
    if (u.shield <= 0) { u.shieldUp = false; w.emit({ t: 'cue', name: 'shieldDown', pos: u.pos }); }
  }
  u.armor -= left;
  if (emp) {
    const secs = emp * (1 - u.empResist) * (u.boss ? .3 : 1);
    if (secs > .15 && !u.fixed) u.disabled = Math.max(u.disabled, secs);
  }
  if (u === w.player) {
    w.stats.taken += before;
    w.emit({ t: 'hurt', amount: before, shield: shielded, from: hit.by ? hit.by.pos : hit.at, emp: emp * (1 - u.empResist) });
  } else if (mine) w.stats.dealt += Math.min(before, u.armor + before);
  if (hit.show !== false) w.emit({ t: 'hit', def: hit.def, pos: hit.at, unit: u, shield: shielded, weak, soft, amount: before, byPlayer: mine });
  if (u.brain) u.brain.hurt(w, u, before, hit.by);
  if (u.armor <= 0) destroy(w, u, hit.by);
}

export function destroy(w: World, u: Unit, by: Unit | null) {
  if (u.dead) return;
  u.dead = true; u.armor = 0;
  if (u.brain) u.brain.state = 'destroyed';
  w.emit({ t: 'destroyed', unit: u });
  if (u.team === 1) {
    if (by === w.player && u.kind === 'enemy') w.stats.kills++;
    w.stats.salvage += u.def?.salvage ?? 8;
    if (u.kind === 'enemy') w.dropFrom(u);
  }
}

/** Everything on the other side within reach is hurt, less the further out it is. */
export function splash(w: World, at: V3, r: number, amount: number, team: Team | -1, hit: Omit<Hit, 'at' | 'dir'>, skip?: Unit) {
  for (const u of w.units) {
    if (u.dead || u.team === team || u === skip) continue;
    const c = w.centre(u), d = Math.max(0, dist(at, c) - u.radius);
    if (d > r) continue;
    // Walls stop a blast, but not when it goes off right beside you.
    if (d > 2 && !w.terrain.clear({ ...at, y: at.y + 1 }, { ...c, y: c.y + 1 })) continue;
    const dir = norm(sub(c, at));
    push(u, dir, (hit.def?.push ?? 6) * (1 - d / r));
    damage(w, u, amount * (1 - .7 * d / r), { ...hit, at: c, dir, show: false });
  }
}

export const partPos = (u: Unit, p: Part): V3 => toWorld(u.pos, u.yaw, p);
