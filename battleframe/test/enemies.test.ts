import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flat } from '../src/core/math.ts';
import { ENEMIES, type EnemyId } from '../src/config/enemies.ts';
import { TANKS } from '../src/config/tanks.ts';
import { World } from '../src/sim/world.ts';
import { damage } from '../src/sim/damage.ts';
import { instantLoadout } from '../src/sim/campaign.ts';
import { quiet, run } from './help.ts';

const at = (z: number, x = 0) => ({ x, y: 1.5, z }), hit = { def: null, by: null, at: at(0), dir: { x: 0, y: 0, z: -1 } };
const tough = (w: World) => { w.player.armor = w.player.maxArmor = 1e6; return w; };

for (const id of ['scout', 'assault', 'heavy', 'missile'] as EnemyId[]) test(`a ${id} finds you, keeps moving, fights at its own range and hits`, () => {
  const w = tough(quiet()), u = w.spawnEnemy(id, at(-170), true); let moved = 0, last = { ...u.pos }, gap = 0, n = 0;
  run(w, 25, { strafe: 0 }, g => { moved += flat(u.pos, last); last = { ...u.pos }; if (g.time > 15) { gap += flat(u.pos, g.player.pos); n++; } });
  const d = ENEMIES[id]; assert(moved > 60, `only moved ${moved}`); assert(w.stats.taken > 10, 'never hit'); gap /= n; assert(gap > d.near * .6 && gap < d.far * 1.4, `fought at ${gap}`);
});
test('heavier classes are slower, and no enemy is twitchier than a light tank', () => {
  const order = (['scout', 'assault', 'missile', 'heavy'] as EnemyId[]).map(id => ENEMIES[id]);
  for (const k of ['speed', 'accel', 'turn'] as const) { order.forEach((d, i) => assert(!i || d[k] < order[i - 1][k], `${d.id} ${k}`)); assert(order[0][k] <= (k === 'turn' ? TANKS.fighter.turn : TANKS.fighter.stats[k]), k); }
});
test('enemies drive round obstacles', () => {
  const w = new World({ type: 'survive', biome: 'industrial', difficulty: 5, seed: 11 }, instantLoadout()); tough(w); w.director.endless = 0; w.mission.clock = 1e9;
  for (const [x, z] of [[-200, -200], [200, -200], [0, -210]]) { const p = w.nav.nearest(x, z), u = w.spawnEnemy('assault', { ...p, y: p.y + 2 }, true); let close = false; run(w, 30, {}, () => { close ||= flat(u.pos, w.player.pos) < 125; }); assert(close, `stuck at ${u.pos.x | 0},${u.pos.z | 0}`); u.dead = true; }
});
test('guards patrol until they notice you, then attack; those behind walls lose you and search', () => {
  const w = tough(quiet()), u = w.spawnEnemy('assault', at(-200), false); u.yaw = u.gunYaw = 0; run(w, 2); assert.equal(u.brain!.state, 'patrol');
  w.player.pos.z = -100; w.noise(w.player); run(w, .2); assert(['investigate', 'attack', 'reposition'].includes(u.brain!.state), u.brain!.state);
  run(w, 5); assert(['attack', 'reposition', 'pursue'].includes(u.brain!.state), u.brain!.state);
  w.player.pos = at(230, 230); const seen = new Set<string>(); run(w, 45, {}, () => seen.add(u.brain!.state)); assert(seen.has('search'), [...seen].join()); assert(seen.has('patrol'), [...seen].join());
});
test('a badly hurt tank falls back, then returns', () => {
  const w = tough(quiet()), u = w.spawnEnemy('assault', at(-80), true); run(w, 3); u.shield = 0; damage(w, u, u.armor * .8, hit); const seen = new Set<string>(); const d0 = flat(u.pos, w.player.pos); let far = 0; run(w, 14, {}, () => { seen.add(u.brain!.state); far = Math.max(far, flat(u.pos, w.player.pos)); }); assert(seen.has('retreat')); assert(far > d0 + 10); assert(seen.has('attack') || seen.has('reposition') || seen.has('pursue'));
});
test('drones repair and shield the others', () => {
  const w = tough(quiet()), h = w.spawnEnemy('heavy', at(-120), true); h.armor = 60; w.spawnEnemy('drone', at(-135), true); let over = false; run(w, 12, {}, () => { over ||= h.over > 0; }); assert(h.armor > 85); assert(over);
});
test('scouts dodge some shots', () => { const w = tough(quiet({ difficulty: 10 })), u = w.spawnEnemy('scout', at(-90), true); u.armor = u.maxArmor = 1e5; let dodged = false; run(w, 15, { fire: true, slot: 1 }, () => { dodged ||= u.brain!.dodging > 0; }); assert(dodged); });
test('only a few press the attack at once', () => { const w = tough(quiet({ difficulty: 1 })); for (let i = 0; i < 6; i++) w.spawnEnemy('assault', at(-90, i * 16 - 40), true); run(w, 4); assert(w.units.filter(u => u.brain?.token).length <= 2); });
test('missiles can be outrun by sidestepping late', () => { const w = quiet(), u = w.spawnEnemy('missile', at(-150), true); assert(u.weapons[0].def.turn < 1.5); });
for (const id of ['warden', 'leviathan'] as const) test(`the ${id} goes through its phases, uses its specials, and is soft where it should be`, () => {
  const w = tough(quiet({ difficulty: 6 })), u = w.spawnEnemy(id, at(-90), true), specials = new Set<string>(), guns = new Set<string>(); u.shield = u.maxShield = 0;
  const loss = (part: any) => { const a = u.armor; damage(w, u, 10, { ...hit, part }); return a - u.armor; };
  const guarded = loss(null), core = loss(u.parts!.find(p => p.kind === 'core')); assert(core > guarded * 4);
  const watch = (g: World) => { for (const e of g.events) { if (e.t === 'telegraph') specials.add(e.what); if (e.t === 'shot' && e.unit === u) guns.add(e.def.id); } g.events.length = 0; };
  run(w, 35, {}, watch); for (const f of [.6, .3]) { for (const o of w.units) if (o.brain) o.dead = true; u.armor = u.maxArmor * f; run(w, 45, {}, watch); } assert.equal(u.boss!.phase, 2); assert(specials.size >= 3, [...specials].join()); assert(guns.size >= 2, [...guns].join());
  for (const p of u.parts!) if (p.kind === 'emitter') damage(w, u, 1e4, { ...hit, part: p }); assert(u.dead || u.parts!.filter(p => p.left > 0).length === 1);
});
