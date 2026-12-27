import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flat } from '../src/core/math.ts';
import { BIOME_IDS } from '../src/config/biomes.ts';
import { MISSION_TYPES } from '../src/config/missions.ts';
import { TANK_IDS } from '../src/config/tanks.ts';
import { World } from '../src/sim/world.ts';
import { layout } from '../src/sim/missions.ts';
import { instantLoadout, loadoutFor, newCampaign } from '../src/sim/campaign.ts';
import { play, SKILLS } from './pilot.ts';
import { run } from './help.ts';

for (const type of MISSION_TYPES) test(`${type}: every map keeps its places apart, clear and reachable`, () => {
  for (const [i, biome] of BIOME_IDS.entries()) for (let s = 1; s <= 4; s++) {
    const spec = { type, biome, difficulty: 1 + (s * 3 + i) % 10, seed: s * 977 + i }, w = new World(spec, instantLoadout()), [start, ...rest] = w.terrain.spots;
    assert(w.nav.isFree(start.x, start.z), `${biome} ${s}: start blocked`);
    for (const p of rest) assert(w.nav.isFree(p.x, p.z) && w.nav.connected(start, p) && w.nav.path(start, p).length, `${biome} ${s}: unreachable`);
    const want: Record<string, number> = { generators: 3 + +(spec.difficulty >= 5), capture: 3, recover: 3 + +(spec.difficulty >= 6), defend: 1, escort: 4, boss: 1 }; assert.equal(rest.length, want[type] ?? 0, 'missing places');
  }
});
for (const type of MISSION_TYPES) test(`${type}: can be won, by an expert, in any landscape`, () => {
  for (const [i, biome] of BIOME_IDS.entries()) {
    const spec = { type, biome, difficulty: 2 + i, boss: i % 2 ? 'leviathan' as const : 'warden' as const }; let won = false;
    for (let s = 1; s <= 4 && !won; s++) { const o = play({ ...spec, seed: s * 313 + i }, instantLoadout(spec.difficulty), SKILLS.expert, 420); won = o.won; }
    assert(won, `${biome} at ${spec.difficulty}`);
  }
});
for (const tank of TANK_IDS) test(`the first mission can be won by a beginner in the ${tank}`, () => {
  let won = 0; for (let s = 1; s <= 24; s++) { const c = newCampaign(s, tank); won += +play(c.nodes[0], loadoutFor(c), SKILLS.beginner).won; } assert(won >= 18, `won ${won} of 24`);
});
test('the same seed gives the same battle', () => {
  const spec = { type: 'capture' as const, biome: 'ice' as const, difficulty: 5, seed: 42 }, a = play(spec, instantLoadout(), SKILLS.decent), b = play(spec, instantLoadout(), SKILLS.decent); assert.equal(a.time, b.time); assert.equal(a.armor, b.armor); assert.deepEqual(layout(spec), layout(spec));
});
test('enemies never appear in plain sight or on top of you', () => {
  for (let s = 1; s <= 12; s++) { const w = new World({ type: 'survive', biome: BIOME_IDS[s % 6], difficulty: 6, seed: s }, instantLoadout()); w.player.armor = w.player.maxArmor = 1e6;
    run(w, 40, g => ({ yaw: g.time * .3 }), g => { for (const e of g.events) if (e.t === 'spawn') assert(flat(e.unit.pos, g.player.pos) > 70); g.events.length = 0; }); }
});
test('losing the transport or relay loses the mission', () => { for (const type of ['escort', 'defend'] as const) { const w = new World({ type, biome: 'ice', difficulty: 3, seed: 5 }, instantLoadout()); w.mission.asset!.dead = true; run(w, .1); assert.equal(w.mission.state, 'lost'); } });
test('the transport waits for you', () => { const w = new World({ type: 'escort', biome: 'ice', difficulty: 3, seed: 5 }, instantLoadout()); w.director.endless = 0; w.player.pos = { x: 200, y: 10, z: -200 }; const a = { ...w.mission.asset!.pos }; run(w, 4); assert(flat(a, w.mission.asset!.pos) < 3); });
test('each landscape has a hazard that works', () => {
  for (const biome of BIOME_IDS) { const w = new World({ type: 'survive', biome, difficulty: 3, seed: 9 }, instantLoadout()); w.director.endless = 0; const h = w.terrain.hazards[0], p = w.player; let slid = 0;
    if (h) p.pos = { x: h.x, y: w.terrain.height(h.x, h.z) + 1.5, z: h.z }; if (biome === 'ice') p.vel.x = 20;
    run(w, 9, { forward: 0 }, g => { if (h) { p.pos.x = h.x; p.pos.z = h.z; } slid = Math.max(slid, g.time > .5 ? Math.abs(p.vel.x) : 0); });
    if (biome === 'ice') assert(slid > 8); else if (biome === 'crystal') assert(p.energy < p.maxEnergy * .3); else if (biome === 'moon') { const m = new World({ type: 'survive', biome, difficulty: 3, seed: 9 }, instantLoadout()); m.director.endless = 0; let n = 0; run(m, 20, {}, g => { n = Math.max(n, g.strikes.length); }); assert(n > 0); } else assert(w.stats.taken > 10, biome); }
});
