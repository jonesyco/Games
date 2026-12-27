import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UPGRADES } from '../src/config/upgrades.ts';
import { PLAYER_WEAPONS } from '../src/config/weapons.ts';
import { available, buyMark, buyUpgrade, buyWeapon, finishMission, generateCampaign, loadoutFor, newCampaign, repair, statsFor, toggleWeapon, upgradeCost, COLUMNS, type Campaign } from '../src/sim/campaign.ts';
import { TANKS, TANK_IDS } from '../src/config/tanks.ts';
import { World } from '../src/sim/world.ts';
import { readCampaign } from '../src/game/save.ts';

const stats = { kills: 3, shots: 0, hits: 0, taken: 0, dealt: 0, time: 60, salvage: 12 };
test('every campaign branches, connects, gets harder and ends with the Leviathan', () => {
  for (let s = 1; s <= 200; s++) {
    const n = generateCampaign(s); assert.deepEqual(n, generateCampaign(s)); const reach = new Set([0]); for (const a of n) if (reach.has(a.id)) a.links.forEach(i => reach.add(i)); assert.equal(reach.size, n.length, 'every mission can be reached');
    const main = n.filter(a => !a.optional), last = main.find(a => a.boss === 'leviathan')!; assert.equal(last.col, COLUMNS - 1); for (const a of main) if (a !== last) assert(a.links.some(i => !n[i].optional), 'no dead ends');
    assert(main.some(a => a.links.filter(i => !n[i].optional).length > 1), 'choices'); assert.equal(n.filter(a => a.optional).length, 4); assert(new Set(n.map(a => a.type)).size >= 6); assert(new Set(n.map(a => `${a.col},${a.row}`)).size === n.length, 'no overlap');
    for (const a of n) for (const i of a.links) assert(n[i].difficulty >= a.difficulty);
  }
});
test('a run goes from start to finish, side trips do not block the road', () => {
  const c = newCampaign(5); let guard = 0; while (!c.won && guard++ < 30) { const a = available(c); assert(a.length); const n = a.find(x => x.optional) ?? a[0]; finishMission(c, n, stats, 80); } assert(c.won); assert.deepEqual(available(c), []);
});
test('every upgrade costs salvage, changes the tank in battle, has a price, and stops at its last tier', () => {
  for (const u of UPGRADES) {
    const c = newCampaign(1); c.salvage = 0; assert(!buyUpgrade(c, u.id)); c.salvage = 9999; const a = statsFor(c.levels, c.tank); let spent = 0; for (const k of u.costs) { assert.equal(upgradeCost(c, u.id), k); assert(buyUpgrade(c, u.id)); spent += k; } assert(!buyUpgrade(c, u.id)); assert.equal(c.salvage, 9999 - spent);
    const b = statsFor(c.levels, c.tank); for (const e of u.effects) assert.notEqual(a[e.stat], b[e.stat]); assert(u.effects.length > 1, 'a tradeoff');
    const w = new World(c.nodes[0], loadoutFor(c)); assert.equal(w.player.maxArmor, b.armor); assert.equal(w.player.maxShield, b.shield); assert.equal(w.player.speed, b.speed); assert.equal(w.player.maxEnergy, b.energy); assert.equal(w.player.cooling, b.cooling); assert.equal(w.player.mitigation, b.mitigation);
  }
});
test('weapons are bought, fitted into limited slots and improved', () => {
  const c = newCampaign(1); c.salvage = 9999; for (const id of PLAYER_WEAPONS) buyWeapon(c, id); assert.equal(c.owned.length, 8); assert.equal(c.equipped.length, 2); assert(!buyWeapon(c, 'rail')); buyUpgrade(c, 'slots'); assert(toggleWeapon(c, 'rail')); assert.equal(c.equipped.length, 3); toggleWeapon(c, 'emp'); assert.equal(c.equipped.length, 3); while (c.equipped.length > 1) toggleWeapon(c, c.equipped[0]); assert(!toggleWeapon(c, c.equipped[0]), 'never unarmed');
  c.equipped = ['pulse']; const d = () => new World(c.nodes[0], loadoutFor(c)).player.weapons[0].def.damage, before = d(); assert(buyMark(c, 'pulse')); assert(d() > before); assert(buyMark(c, 'pulse')); assert(!buyMark(c, 'pulse'));
});
test('each tank starts with its own guns and stats, and keeps them through a save', () => {
  for (const id of TANK_IDS) { const c = newCampaign(3, id), t = TANKS[id], w = new World(c.nodes[0], loadoutFor(c)); assert.deepEqual(w.player.weapons.map(s => s.def.id), t.weapons); assert.equal(w.player.maxArmor, t.stats.armor); assert.equal(w.player.speed, t.stats.speed); assert.equal(readCampaign(JSON.stringify(c))!.tank, id); buyUpgrade(c, 'plating'); assert.equal(statsFor(c.levels, id).armor, t.stats.armor + 30); }
  const old = newCampaign(3) as any; delete old.tank; assert.equal(readCampaign(JSON.stringify(old))!.tank, 'paladin', 'older saves still load'); old.tank = 'car'; assert.equal(readCampaign(JSON.stringify(old)), null);
});
test('armor carries over, can be repaired, and never strands you', () => { const c = newCampaign(1); finishMission(c, c.nodes[0], stats, 10); assert(c.armor < 30); assert(loadoutFor(c).armor >= 70); c.salvage = 500; assert(repair(c)); assert.equal(c.armor, statsFor(c.levels, c.tank).armor); assert(!repair(c)); });
test('a saved run comes back the same, and a damaged save is refused', () => {
  const c = newCampaign(9); c.salvage = 500; buyWeapon(c, 'laser'); buyUpgrade(c, 'plating'); finishMission(c, c.nodes[0], stats, 60); assert.deepEqual(readCampaign(JSON.stringify(c)), c);
  const bad = (f: (x: any) => void) => { const x = structuredClone(c) as Campaign; f(x); return readCampaign(JSON.stringify(x)); };
  for (const s of [null, '', '{', '[]', '{"version":2}']) assert.equal(readCampaign(s), null); assert.equal(bad(x => { x.at = 999; }), null); assert.equal(bad(x => { x.equipped = ['nope']; }), null); assert.equal(bad(x => { x.salvage = 'lots'; }), null); assert.equal(bad(x => { x.equipped = []; }), null); assert.equal(bad(x => { delete x.levels; }), null);
});
