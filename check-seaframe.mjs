// Tests SeaFrame's rules, then has simulated gunners play full games to check the difficulty.
// Run: node check-seaframe.mjs
// Or one part, so parts can run side by side: add rules, beginner, decent or expert.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const only = process.argv[2];
assert(!only || ['rules', 'beginner', 'decent', 'expert'].includes(only), 'unknown part: ' + only);
const html = readFileSync(new URL('./seaframe.html', import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const S = new Function(core + `; return { DEG, EYE, DEEP, GUNS, FISH, TYPES, PITCH_MIN, PITCH_MAX, add, sub, len, flat, wrap, clamp, angle,
  aimDir, aimAngles, solve, sway, newGame, spawn, step, leadFor, onTarget };`)();
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const idle = { yaw: 0, pitch: 0, zoom: 1, fire: false, fish: false }, DT = 1 / 60;
const quiet = (wave = 9) => { const g = S.newGame(rng(1)); g.rest = 1e9; g.wave = wave; return g; };
// Point the view so that, after the deck's sway, the line of sight goes where we want.
const aimAt = (g, d) => { const a = S.aimAngles(d); return { yaw: a.yaw, pitch: a.pitch - S.sway(g, a.yaw) }; };
const test = (name, fn) => { if (only && only !== 'rules') return; fn(); console.log('ok   ' + name); };

test('the firing solution matches how shells really fly', () => {
  for (const id of Object.keys(S.GUNS)) {
    const G = S.GUNS[id], p = [260, -20, -380], v = [-30, 0, 12], r = S.solve(p, v, G.speed, G.drop);
    let pos = [0, 0, 0], vel = S.aimDir(...Object.values(S.aimAngles(r.point))).map(x => x * G.speed);
    for (let t = 0; t < r.t - 1e-9;) { const h = Math.min(DT, r.t - t); pos = S.add(S.add(pos, vel, h), [0, -.5 * G.drop * h * h, 0]); vel = S.add(vel, [0, -G.drop * h, 0]); t += h; }
    assert(S.len(S.sub(pos, S.add(p, v, r.t))) < .5, id);
    assert(r.point[1] > p[1], 'aims above the target');
  }
});
test('every gun hits air and sea targets when aligned, in rough seas', () => {
  for (const gun of Object.keys(S.GUNS)) for (const type of ['boat', 'torpplane', 'divebomber', 'destroyer', 'rogue']) {
    const g = quiet(), c = S.spawn(g, type, [280, S.TYPES[type].sea ? 0 : 120, -420]);
    for (let t = 0; t < 25 && !c.gone && g.contacts.length; t += DT) {
      const lead = S.leadFor(c, gun);
      S.step(g, DT, { ...idle, ...aimAt(g, lead ? lead.point : S.sub(c.pos, S.EYE)), gun, fire: g.gun === gun && S.onTarget(g, c) });
    }
    assert(g.stats.kills >= 1, `${gun} against ${type}`);
  }
});
test('a dived submarine shrugs off guns, but not homing torpedoes', () => {
  const g = quiet(), c = S.spawn(g, 'sub', [0, 0, -300]); c.known = true; c.timer = 1e9;
  assert.equal(S.leadFor(c), null);
  for (let i = 0; i < 120; i++) S.step(g, DT, { ...idle, ...aimAt(g, S.sub([c.pos[0], 0, c.pos[2]], S.EYE)), gun: 'main', fire: true });
  assert.equal(c.hp, c.T.hp);
  S.step(g, DT, { ...idle, fish: true }); assert.equal(g.fish.length, 1);
  for (let i = 0; i < 400; i++) S.step(g, DT, idle);
  assert(c.hp < c.T.hp);
});
test('submarines surface, fire and dive again', () => {
  const g = quiet(), c = S.spawn(g, 'sub', [0, 0, -500]); let up = 0, fired = 0;
  for (let t = 0; t < 30; t += DT) { const was = c.deep; S.step(g, DT, idle); if (was && !c.deep) up++; fired += g.events.splice(0).filter(e => e.e === 'launch').length; }
  assert(up >= 2 && fired >= 1);
});
test('homing torpedoes ignore friendlies and aircraft, and always launch', () => {
  for (const type of ['hospital', 'whale', 'torpplane']) {
    const g = quiet(), c = S.spawn(g, type, [0, S.TYPES[type].sea ? 0 : 60, -400]); c.known = true;
    S.step(g, DT, { ...idle, fish: true }); assert.equal(g.fish.length, 1);
    for (let i = 0; i < 500; i++) S.step(g, DT, idle);
    assert.equal(c.hp, c.T.hp, type);
  }
});
test('tubes run out, then reload up to the limit', () => {
  const g = quiet(); for (let i = 0; i < 5; i++) S.step(g, DT, { ...idle, fish: true });
  assert.equal(g.tubes, 0); assert.equal(g.fish.length, 2);
  for (let t = 0; t < S.FISH.reload * 6; t += DT) S.step(g, DT, idle);
  assert.equal(g.tubes, S.FISH.max);
});
test('a rogue whale cannot be told from a friendly one until it is scanned', () => {
  const g = quiet(); for (const type of ['whale', 'rogue']) assert(!S.spawn(g, type, [0, 0, -600]).known);
});
test('every kind of attack can breach the hull', () => {
  for (const type of ['boat', 'torpplane', 'divebomber', 'destroyer', 'sub', 'rogue']) {
    const g = quiet(); S.spawn(g, type);
    for (let t = 0; t < 90 && g.blocks.every(b => b.alive); t += DT) S.step(g, DT, idle);
    assert(g.blocks.some(b => !b.alive), type);
  }
});
test('a destroyer withdraws when its shells run out', () => {
  const g = quiet(), c = S.spawn(g, 'destroyer', [0, 0, -600]);
  g.blocks.forEach(b => Object.defineProperty(b, 'alive', { get: () => true, set() {} }));
  for (let t = 0; t < 150 && !c.gone; t += DT) S.step(g, DT, idle);
  assert(c.gone && c.ammo === 0);
});
test('three friendly losses end the game', () => {
  const g = quiet();
  for (let k = 1; k <= 3; k++) {
    const c = S.spawn(g, 'fishing', [0, 0, -300]);
    for (let i = 0; i < 600 && !c.gone; i++) S.step(g, DT, { ...idle, ...aimAt(g, S.leadFor(c).point), fire: true });
    assert.equal(g.strikes, k); g.heat = 0; g.jammed = false;
  }
  assert(g.over);
});
test('an undefended ship sinks', () => {
  const g = S.newGame(rng(5)); let t = 0;
  while (!g.over && t < 900) { S.step(g, DT, idle); t += DT; g.events.length = 0; }
  assert(g.over, 'still afloat');
});

// A gunner with limits: reacts late, turns at a set speed and never aims perfectly.
function play(seed, skill) {
  const R = rng(seed), g = S.newGame(R), v = { yaw: 0, pitch: .1 };
  let t = 0, target = null, wait = 0, noise = [0, 0], nT = 0;
  const useless = c => c.type === 'sub' && c.deep && c.known && !g.tubes && !g.fish.length;
  while (!g.over && t < 1500 && g.wave <= 20) {
    if ((nT -= DT) < 0) { nT = .35; noise = [(R() - .5) * skill.noise, (R() - .5) * skill.noise]; }
    if (!g.contacts.includes(target) || (target.known && !target.T.hostile) || useless(target)) target = null;
    const danger = c => S.flat(S.sub(c.target.pos, c.pos)) / (S.len(c.vel) || 1) - (['torpedo', 'shell', 'bomb'].includes(c.type) ? 6 : 0);
    const best = g.contacts.filter(c => (!c.known || c.T.hostile) && !useless(c)).sort((a, b) => danger(a) - danger(b))[0];
    if (best && best !== target && (!target || danger(best) < danger(target) - 3)) { target = best; wait = skill.react; }
    const gun = !target ? null : !target.T.sea && g.wave >= 3 ? 'flak' : target.T.hp > 6 && g.wave >= 5 ? 'main' : 'deck';
    let fire = false, fish = false;
    if ((wait -= DT) < 0 && target) {
      const lead = target.known && S.leadFor(target, g.gun), a = aimAt(g, lead ? lead.point : S.sub(target.pos, S.EYE)), m = skill.turn * DT;
      v.yaw = S.wrap(v.yaw + S.clamp(S.wrap(a.yaw + noise[0] - v.yaw), -m, m));
      v.pitch = S.clamp(v.pitch + S.clamp(a.pitch + noise[1] - v.pitch, -m, m), S.PITCH_MIN, S.PITCH_MAX);
      fire = !!lead && S.angle(S.aimDir(g.yaw, g.pitch), lead.point) < (g.gun === 'main' ? .035 : .05);
      fish = g.tubes > 0 && g.seek === target && !g.fish.length && (target.type === 'sub' || target.T.hp > 6);
    }
    S.step(g, DT, { ...v, zoom: 1.5, fire, fish, gun }); g.events.length = 0; t += DT;
    for (const c of g.contacts) assert(c.pos.every(Number.isFinite) && c.pos[1] >= S.DEEP - 6, `${c.type} left the world`);
  }
  return { wave: g.wave, t, stuck: t >= 1500 && g.wave < 12 };
}
for (const [name, skill, lo, hi] of [
  ['beginner', { react: .9, turn: 1.0, noise: .05 }, 3, 9],
  ['decent  ', { react: .5, turn: 1.8, noise: .03 }, 5, 16],
  ['expert  ', { react: .25, turn: 3, noise: .012 }, 9, 99],
]) {
  if (only && only !== name.trim()) continue;
  const runs = Array.from({ length: 30 }, (_, i) => play(100 + i, skill)), w = runs.map(r => r.wave).sort((a, b) => a - b);
  const mid = w[15], ok = mid >= lo && mid <= hi && !runs.some(r => r.stuck);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} gunner reaches wave ${mid} (range ${w[0]} to ${w.at(-1)}), median game ${Math.round(runs.map(r => r.t).sort((a, b) => a - b)[15] / 60)} min`);
  if (!ok) process.exitCode = 1;
}
