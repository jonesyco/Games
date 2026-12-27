// ShieldSystem: recharge after a quiet spell, temporary boosts, and energy and heat housekeeping.
import type { Unit } from './types.ts';
import type { World } from './world.ts';

export function tickShield(w: World, u: Unit, dt: number) {
  u.sinceHit += dt; u.healed = Math.max(0, u.healed - dt);
  if (u.overT > 0 && (u.overT -= dt) <= 0) u.over = 0;
  // A boss can only recharge while an emitter still works.
  const powered = !u.parts || u.parts.some(p => p.kind === 'emitter' && p.left > 0);
  if (u.maxShield > 0 && u.shield < u.maxShield && powered && u.sinceHit > u.shieldDelay && u.disabled <= 0 && u.stalled <= 0) {
    if (!u.shieldUp && u === w.player) w.emit({ t: 'cue', name: 'shieldUp' });
    u.shieldUp = true; u.shield = Math.min(u.maxShield, u.shield + u.shieldRegen * dt);
  }
  u.stalled = Math.max(0, u.stalled - dt);
  u.disabled = Math.max(0, u.disabled - dt);
  u.heat = Math.max(0, u.heat - u.cooling * dt);
  if (u.hot && u.heat < 35) u.hot = false;
  u.energy = Math.min(u.maxEnergy, u.energy + u.energyRegen * (u.stalled > 0 ? 0 : 1) * dt);
}
export function boostShield(u: Unit, amount: number, secs: number) { u.over = Math.max(u.over, amount); u.overT = secs; }
