// VehiclePhysics: hover, momentum, slopes and collisions, the same for every vehicle.
import { clamp, flat, lerp, turnTo, type V3 } from '../core/math.ts';
import { HALF } from './terrain.ts';
import type { Unit } from './types.ts';
import type { World } from './world.ts';

export interface Drive { /** Wanted direction over the ground; length 0 to 1 is throttle. */ x: number; z: number; /** Hull heading to turn to. */ yaw: number; boost?: number }

export function moveVehicle(w: World, u: Unit, d: Drive, dt: number) {
  const t = w.terrain, slick = w.hazardAt(u.pos, 'slick') && u.hover < 4, k = Math.hypot(d.x, d.z), scale = k > 1 ? 1 / k : 1, top = u.speed * (d.boost ?? 1);
  const wantX = d.x * scale * top, wantZ = d.z * scale * top;
  // Momentum: velocity moves towards what is asked for at a limited rate. Being thrown fades the same way.
  const dx = wantX - u.vel.x, dz = wantZ - u.vel.z, gap = Math.hypot(dx, dz), grip = u.accel * (d.boost ? 1.4 : 1) * (slick ? .22 : 1) * dt;
  const f = gap > 1e-6 ? Math.min(1, grip / gap) : 0;
  u.vel.x += dx * f; u.vel.z += dz * f;
  const s = t.slope(u.pos.x, u.pos.z);
  if (u.hover < 4) { u.vel.x -= s.x * 11 * dt; u.vel.z -= s.z * 11 * dt; }
  u.yaw = turnTo(u.yaw, d.yaw, u.turn * dt);

  u.pos.x += u.vel.x * dt; u.pos.z += u.vel.z * dt;
  const n = t.resolve(u.pos, u.radius);
  if (n) {
    const into = u.vel.x * n.x + u.vel.z * n.z;
    if (into < 0) { u.vel.x -= n.x * into * 1.15; u.vel.z -= n.z * into * 1.15; if (u === w.player && into < -12) w.emit({ t: 'cue', name: 'bump', force: Math.min(1, -into / 50) }); }
  }
  hover(w, u, dt);
  // Lean with the ground and with acceleration.
  const c = Math.cos(u.yaw), q = Math.sin(u.yaw), fwd = s.x * q - s.z * c, side = s.x * c + s.z * q, pushF = (dx * q - dz * c) / 60, pushS = (dx * c + dz * q) / 60, e = Math.min(1, dt * 6);
  u.pitch = lerp(u.pitch, Math.atan(fwd) - clamp(pushF, -.18, .18), e);
  u.roll = lerp(u.roll, -Math.atan(side) - clamp(pushS, -.2, .2), e);
}

function hover(w: World, u: Unit, dt: number) {
  const t = w.terrain, r = u.radius * .8, p = u.pos;
  const ground = Math.max(t.height(p.x, p.z), ...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => t.height(p.x + a, p.z + b) - .3));
  const off = p.y - (ground + u.hover);
  // A cushion of force near the ground; above it, you fall.
  if (off < 1.2) u.vel.y += (-off * 70 - u.vel.y * 13) * dt; else u.vel.y -= 26 * w.terrain.biome.gravity * dt;
  p.y += u.vel.y * dt;
  if (p.y < ground + u.hover * .45) { p.y = ground + u.hover * .45; u.vel.y = Math.max(0, u.vel.y); }
}

/** Keeps vehicles out of each other. Heavier ones give less ground. */
export function separate(w: World) {
  const all = w.units;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], need = a.radius + b.radius, d = flat(a.pos, b.pos);
    if (a.dead || b.dead || d >= need || Math.abs(a.pos.y - b.pos.y) > need) continue;
    const nx = d > 1e-6 ? (a.pos.x - b.pos.x) / d : 1, nz = d > 1e-6 ? (a.pos.z - b.pos.z) / d : 0, ma = a.fixed ? 1e6 : a.mass, mb = b.fixed ? 1e6 : b.mass, ka = mb / (ma + mb), over = need - d;
    const along = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
    if (!a.fixed) { a.pos.x += nx * over * ka; a.pos.z += nz * over * ka; if (along < 0) { a.vel.x -= nx * along * 1.2 * ka; a.vel.z -= nz * along * 1.2 * ka; } }
    if (!b.fixed) { b.pos.x -= nx * over * (1 - ka); b.pos.z -= nz * over * (1 - ka); if (along < 0) { b.vel.x += nx * along * 1.2 * (1 - ka); b.vel.z += nz * along * 1.2 * (1 - ka); } }
    for (const u of [a, b]) if (!u.fixed) w.terrain.resolve(u.pos, u.radius);
    if ((a === w.player || b === w.player) && along < -10) w.emit({ t: 'cue', name: 'bump', force: Math.min(1, -along / 50) });
  }
}

export const push = (u: Unit, dir: V3, force: number) => { if (u.fixed) return; const k = force * 4 / (u.mass + 3); u.vel.x += dir.x * k; u.vel.z += dir.z * k; };
export const inArena = (p: { x: number; z: number }, m = 8) => Math.abs(p.x) < HALF - m && Math.abs(p.z) < HALF - m;
