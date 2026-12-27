import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flat, pitchOf, sub, yawOf } from '../src/core/math.ts';
import { PLAYER_WEAPONS, WEAPONS } from '../src/config/weapons.ts';
import { damage } from '../src/sim/damage.ts';
import { leadPoint } from '../src/sim/weapons.ts';
import { TANKS, TANK_IDS } from '../src/config/tanks.ts';
import { instantLoadout } from '../src/sim/campaign.ts';
import type { World } from '../src/sim/world.ts';
import { DT, quiet, run } from './help.ts';

const at = (z: number, x = 0) => ({ x, y: 1.5, z });
const ahead = { x: 0, y: 0, z: -1 }, slotOf = (id: string) => PLAYER_WEAPONS.indexOf(id);
/** An enemy that can't move or shoot. */
function dummy(w: ReturnType<typeof quiet>, z = -50, id: 'assault' | 'heavy' | 'scout' = 'heavy', x = 0) { const u = w.spawnEnemy(id, at(z, x), true); u.brain = undefined; u.yaw = Math.PI; return u; }

test('the tank drives, strafes, boosts and coasts to a stop', () => {
  const w = quiet(); run(w, 3, { forward: 1 });
  assert(w.player.pos.z < -40); assert(Math.abs(-w.player.vel.z - w.player.speed) < 1);
  const z = w.player.pos.z; run(w, .15); assert(w.player.vel.z < -5, 'momentum carries it on'); run(w, 2); assert(Math.abs(w.player.vel.z) < .5); assert(w.player.pos.z < z);
  run(w, 1.5, { strafe: 1 }); assert(w.player.pos.x > 12);
  const e = w.player.energy; run(w, 1.5, { forward: 1, boost: true }); assert(-w.player.vel.z > w.player.speed * 1.35); assert(w.player.energy < e);
  run(w, 1, { yaw: 1.2 }); assert(Math.abs(w.player.gunYaw - 1.2) < .05); assert(Math.abs(w.player.yaw) < .01, 'the turret turns without the hull');
});
test('heavier tanks are slower to start, stop, turn and aim, and harder to kill', () => {
  const feel = TANK_IDS.map(id => { const run1 = (secs: number, i: object, f: (w: World) => boolean) => { const w = quiet({}, { ...instantLoadout(1, id), stats: { ...TANKS[id].stats, slots: 8 }, marks: {} }); let t = 0; while (t < secs && !f(w)) { run(w, DT, i); t += DT; } return t; };
    return { start: run1(9, { forward: 1 }, w => -w.player.vel.z > w.player.speed * .95), turn: run1(9, { steer: 1 }, w => Math.abs(w.player.yaw) > 1.5), aim: run1(9, { yaw: 1.5 }, w => w.player.gunYaw > 1.4), side: TANKS[id].strafe * TANKS[id].stats.speed, armor: TANKS[id].stats.armor }; });
  for (let i = 1; i < 3; i++) { const a = feel[i - 1], b = feel[i]; assert(b.start > a.start && b.turn > a.turn && b.aim > a.aim && b.side < a.side && b.armor > a.armor, JSON.stringify([a, b])); }
  assert(feel[1].start > 1, 'the medium tank has weight');
});
test('the tank follows the ground and never sinks or leaves', () => {
  for (const biome of ['desert', 'volcano', 'moon', 'crystal'] as const) {
    const w = quiet({ biome }), t = new (w.terrain.constructor as any)(biome, 3, [{ x: 0, z: 0, r: 5 }]); w.terrain.heights.set(t.heights);
    run(w, 14, g => ({ forward: 1, boost: true, steer: Math.sin(g.time / 2) * .4 }), g => { const p = g.player.pos; assert(p.y > g.terrain.height(p.x, p.z) + .4); assert(Math.abs(p.x) <= 240 && Math.abs(p.z) <= 240); });
  }
});
test('obstacles stop tanks and shots', () => {
  const w = quiet(); w.terrain.obstacles.push({ x: 0, z: -30, look: 'rock', shape: 'round', r: 6, hx: 0, hz: 0, base: -1, top: 12, seed: 1 });
  const u = dummy(w, -50); run(w, 3, { fire: true }); assert.equal(u.armor, u.maxArmor);
  run(w, 3, { forward: 1 }, g => assert(flat(g.player.pos, { x: 0, z: -30 }) >= 8.8));
});
for (const id of PLAYER_WEAPONS) test(`${WEAPONS[id].name} hurts what it hits and nothing it misses`, () => {
  const d = WEAPONS[id], z = d.kind === 'shock' ? -22 : -60;
  const w = quiet(), u = dummy(w, z, 'assault'), e = w.player.energy; let low = e; run(w, 4, { fire: true, slot: slotOf(id) }, g => { low = Math.min(low, g.player.energy); });
  assert(u.dead || u.armor + u.shield < u.maxArmor + u.maxShield, 'no damage'); assert(low < e || d.energy < 5);
  const m = quiet(), far = dummy(m, d.kind === 'shock' ? -80 : 60, 'assault'); run(m, 2, { fire: true, slot: slotOf(id) }); assert.equal(far.armor, far.maxArmor);
});
test('ammunition runs out, reloads from the reserve, and energy weapons never run dry', () => {
  const w = quiet(), s = () => w.player.weapons[slotOf('rocket')]; run(w, 60, { fire: true, slot: slotOf('rocket') });
  assert.equal(s().ammo, 0); assert.equal(s().reserve, 0); assert.equal(w.stats.shots, 18);
  run(w, 20, { fire: true, slot: slotOf('pulse') }); assert(w.player.weapons[0].reserve === Infinity && w.stats.shots > 60);
});
test('holding the laser overheats it, and it recovers', () => {
  const w = quiet(); w.player.maxEnergy = w.player.energy = 1e6; let hot = false; run(w, 20, { fire: true, slot: slotOf('laser') }, g => { hot ||= g.player.hot; }); assert(hot); run(w, 5); assert(!w.player.hot && w.player.heat === 0);
});
test('missiles need a lock and then follow a moving target', () => {
  const w = quiet(), u = dummy(w, -110, 'scout'); u.vel.x = 0; let locked = -1, fired = false;
  run(w, 6, g => { u.pos.x += 18 / 60; const to = sub(g.centre(u), g.eye(g.player)); if (g.lock.full && locked < 0) locked = g.time; const fire = g.lock.full && !fired; fired ||= fire; return { slot: slotOf('missile'), yaw: yawOf(to), pitch: pitchOf(to), fire }; });
  assert(locked > .5, 'locking takes time'); assert(u.dead, 'the missile found it');
});
test('EMP shuts systems down for a while and tears shields off', () => {
  const w = quiet(), u = w.spawnEnemy('assault', at(-60), true); damage(w, u, 14, { def: WEAPONS.emp, by: w.player, at: u.pos, dir: ahead });
  assert.equal(u.shield, 0); assert(u.disabled > 4); run(w, .1); assert.equal(u.brain!.state, 'disabled'); run(w, 5); assert.notEqual(u.brain!.state, 'disabled');
  const p = quiet(); p.player.empResist = .7; damage(p, p.player, 6, { def: WEAPONS['e-emp'], by: null, at: at(5), dir: ahead }); assert(p.player.disabled < 1, 'hardening shortens it');
});
test('shields take damage first, wait, then recharge; armor does not', () => {
  const w = quiet(), p = w.player, hit = { def: null, by: null, at: at(5), dir: ahead }; damage(w, p, p.maxShield + 20, hit);
  assert.equal(p.shield, 0); assert(Math.abs(p.armor - (p.maxArmor - 20)) < .01); run(w, p.shieldDelay - .3); assert.equal(p.shield, 0); run(w, 12); assert.equal(p.shield, p.maxShield); assert(p.armor < p.maxArmor - 19);
  p.mitigation = .25; const a = p.shield; damage(w, p, 40, hit); assert.equal(p.shield, a - 30);
});
test('a shield boost is used first and wears off', () => {
  const w = quiet(), p = w.player; w.drop('boost', 0, 0); run(w, .1); assert.equal(p.over, 50); damage(w, p, 30, { def: null, by: null, at: at(5), dir: ahead }); assert.equal(p.over, 20); assert.equal(p.shield, p.maxShield); run(w, 16); assert.equal(p.over, 0);
});
test('repairs, ammunition and energy can be picked up', () => {
  const w = quiet(), p = w.player; p.armor = 20; p.energy = 0; p.heat = 90; p.hot = true; const n = p.weapons[3].reserve; for (const k of ['repair', 'ammo', 'energy'] as const) w.drop(k, 0, 0); run(w, .05); assert(p.armor > 40); assert(p.weapons[3].reserve > n); assert(!p.hot && p.energy > 90);
});
test('hitting a heavy tank from behind does far more', () => {
  const dmg = (yaw: number) => { const w = quiet(), u = dummy(w); u.yaw = yaw; const a = u.armor; damage(w, u, 10, { def: null, by: null, at: u.pos, dir: ahead }); return a - u.armor; };
  assert(dmg(0) > dmg(Math.PI) * 2);
});
test('the shockwave clears incoming shots', () => {
  const w = quiet(), u = dummy(w, -150); w.projectiles.push({ id: 1, team: 1, owner: u, def: WEAPONS['e-heavy'], pos: at(-20), vel: { x: 0, y: 0, z: 5 }, left: 200, target: null, damage: 27, dead: false }); run(w, .1, { fire: true, slot: slotOf('shock') }); assert.equal(w.projectiles.length, 0);
});
test('the lead point meets a crossing target', () => {
  const w = quiet(), u = dummy(w, -90); u.vel.x = 20; const p = leadPoint(w, w.player, u, WEAPONS.plasma)!; assert(p.x > 10); const t = Math.hypot(p.x, p.z) / WEAPONS.plasma.speed; assert(Math.abs(20 * t - p.x) < .6);
});
test('when armor runs out the mission is lost', () => { const w = quiet(); damage(w, w.player, 9999, { def: null, by: null, at: at(5), dir: ahead }); run(w, .1); assert.equal(w.mission.state, 'lost'); assert.match(w.mission.reason, /destroyed/); });
