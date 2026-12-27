import type { PlayerStats } from './upgrades.ts';
import { BASE_STATS } from './upgrades.ts';

export type TankId = 'fighter' | 'paladin' | 'goliath';
/** The tank you choose at the start. Its stats are what upgrades build on; its handling never changes. */
export interface TankDef {
  id: TankId; name: string; role: string; blurb: string; color: number; weapons: string[]; stats: PlayerStats;
  /** Hull and turret turning, radians a second. */
  turn: number; turret: number;
  /** Speed sideways and backwards, as a share of forwards. */
  strafe: number; reverse: number;
  boost: number; radius: number; mass: number; eye: number;
}
export const TANKS: Record<TankId, TankDef> = {
  fighter: { id: 'fighter', name: 'Fighter', role: 'Light tank', blurb: 'Quick on its feet and quick to aim. Shields recover fast, but there is little behind them. Keep moving.', color: 0x4dff7a, weapons: ['pulse', 'missile'],
    stats: { ...BASE_STATS, armor: 105, shield: 80, shieldRegen: 17, shieldDelay: 3, speed: 34, accel: 38, boostCost: 24, energy: 110, radar: 200, lockTime: .9 }, turn: 2.6, turret: 4.6, strafe: .9, reverse: .8, boost: 1.75, radius: 2.5, mass: 2, eye: 1.5 },
  paladin: { id: 'paladin', name: 'Paladin', role: 'Medium attack tank', blurb: 'Balanced in armor, speed and firepower. It takes a moment to get going and to stop, so plan your turns.', color: 0x25f4ff, weapons: ['pulse', 'plasma'],
    stats: BASE_STATS, turn: 1.7, turret: 2.9, strafe: .7, reverse: .65, boost: 1.6, radius: 2.9, mass: 4, eye: 1.7 },
  goliath: { id: 'goliath', name: 'Goliath', role: 'Heavy armored assault tank', blurb: 'Slow to move, slow to turn and very hard to stop. Pick your ground, face the enemy and outlast them.', color: 0xffa12e, weapons: ['plasma', 'rocket'],
    stats: { ...BASE_STATS, armor: 240, shield: 85, shieldRegen: 11, shieldDelay: 4.4, speed: 19, accel: 13, boostCost: 32, cooling: 24, mitigation: .12, radar: 160 }, turn: 1, turret: 1.75, strafe: .5, reverse: .55, boost: 1.55, radius: 3.6, mass: 9, eye: 2.2 },
};
export const TANK_IDS = Object.keys(TANKS) as TankId[];
