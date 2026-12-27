// Simulated pilots play whole campaigns, buying upgrades as they go. Shows how hard the game is and which missions stand out.
// Run: npm run balance [campaigns] [skill] [tank]. Without a skill, every skill and tank runs, side by side.
import { spawn } from 'node:child_process';
import { Rand } from '../src/core/math.ts';
import { TANK_IDS, type TankId } from '../src/config/tanks.ts';
import { UPGRADES } from '../src/config/upgrades.ts';
import { PLAYER_WEAPONS } from '../src/config/weapons.ts';
import { available, buyMark, buyUpgrade, buyWeapon, failMission, finishMission, loadoutFor, newCampaign, repair, repairCost, statsFor, toggleWeapon } from '../src/sim/campaign.ts';
import { play, SKILLS } from './pilot.ts';

const runs = +(process.argv[2] ?? 6), only = process.argv[3], tank = (process.argv[4] ?? 'paladin') as TankId;
export function shop(c: ReturnType<typeof newCampaign>, r: Rand) {
  if (repairCost(c) > 12) repair(c);
  for (let i = 0; i < 14; i++) {
    const k = r.next();
    if (k < .35) buyWeapon(c, r.pick(PLAYER_WEAPONS)); else if (k < .8) buyUpgrade(c, r.pick(UPGRADES).id); else buyMark(c, r.pick(c.equipped));
  }
  while (c.equipped.length < statsFor(c.levels, c.tank).slots) { const spare = c.owned.find(o => !c.equipped.includes(o)); if (!spare) break; toggleWeapon(c, spare); }
}
if (!only) for (const name of Object.keys(SKILLS)) for (const id of TANK_IDS) spawn(process.execPath, [import.meta.filename, String(runs), name, id], { stdio: 'inherit' });
for (const skill of Object.values(SKILLS).filter(s => s.name === only)) {
  const by: Record<string, { n: number; won: number; time: number; armor: number; why: Record<string, number> }> = {}; let finished = 0, tries = 0, clock = 0, salvage = 0;
  const cols = Array.from({ length: 9 }, () => ({ n: 0, won: 0 }));
  for (let s = 1; s <= runs; s++) {
    const c = newCampaign(s * 101, tank), r = new Rand(s);
    for (let fails = 0; !c.won && fails < 14;) {
      const node = r.pick(available(c)), o = play({ ...node, seed: node.seed + fails }, loadoutFor(c), skill), b = by[node.boss ?? node.type] ??= { n: 0, won: 0, time: 0, armor: 0, why: {} };
      b.n++; tries++; b.time += o.time; clock += o.time; cols[node.col].n++;
      if (o.won) { b.won++; cols[node.col].won++; b.armor += o.armor; salvage += finishMission(c, node, o.world.stats, o.world.player.armor); shop(c, r); } else { fails++; b.why[o.why] = (b.why[o.why] ?? 0) + 1; failMission(c, o.world.stats); if (repairCost(c) > 12) repair(c); }
    }
    finished += +c.won;
  }
  console.log(`\n${skill.name} in the ${tank}: finished ${finished}/${runs} campaigns, ${(tries / runs).toFixed(1)} missions and ${(clock / runs / 60).toFixed(0)} min each, ${Math.round(salvage / runs)} salvage`);
  console.log('  by column: ' + cols.map(c => c.n ? `${Math.round(c.won / c.n * 100)}%` : '-').join(' '));
  for (const [k, b] of Object.entries(by)) console.log(`  ${k.padEnd(11)} won ${String(Math.round(b.won / b.n * 100)).padStart(3)}% of ${String(b.n).padStart(3)}  ${(b.time / b.n).toFixed(0).padStart(4)} s  armor left ${Math.round(b.armor / (b.won || 1) * 100)}%  ${JSON.stringify(b.why)}`);
}
