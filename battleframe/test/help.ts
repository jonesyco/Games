import { World } from '../src/sim/world.ts';
import { instantLoadout } from '../src/sim/campaign.ts';
import { BASE_STATS } from '../src/config/upgrades.ts';
import type { MissionSpec } from '../src/sim/missions.ts';
import type { Loadout, PlayerInput } from '../src/sim/types.ts';
import { IDLE } from '../src/sim/world.ts';
export const DT = 1 / 60;
/** Every weapon on an unimproved tank. */
export const plain = (): Loadout => ({ ...instantLoadout(), tank: 'paladin', stats: { ...BASE_STATS, slots: 8 }, marks: {} });
/** A battle with no enemies and no obstacles, so a test controls exactly what is there. */
export function quiet(over: Partial<MissionSpec> = {}, load: Loadout = plain()) {
  const w = new World({ type: 'survive', biome: 'industrial', difficulty: 5, seed: 7, ...over }, load);
  w.director.endless = 0; w.director.waves = []; w.mission.clock = 1e9; w.pickups = []; w.events = [];
  w.terrain.obstacles.length = 0; w.terrain.hazards.length = 0; w.terrain.heights.fill(0); w.nav.free.fill(1);
  w.player.pos = { x: 0, y: 1.5, z: 0 };
  return w;
}
export function run(w: World, secs: number, input: Partial<PlayerInput> | ((w: World) => Partial<PlayerInput>) = {}, each?: (w: World) => void) {
  for (let t = 0; t < secs; t += DT) { w.step(DT, { ...IDLE, ...(typeof input === 'function' ? input(w) : input) }); each?.(w); }
  return w;
}
