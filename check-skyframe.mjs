// Tests SkyFrame's rules, then has simulated gunners play full games to check the difficulty.
// Run: node check-skyframe.mjs
// StarFrame shares these rules: add starframe.html to check that instead.
// Or one part, so parts can run side by side: add rules, beginner, decent or expert.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('./' + (process.argv.slice(2).find(a => a.endsWith('.html')) ?? 'skyframe.html'), import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const S = new Function(core + `; return { DEG, EYE, TYPES, GUNS, SEEKER, MAX_STRIKES, PITCH_MIN, PITCH_MAX, add, sub, len, wrap, clamp, flat,
  aimDir, aimAngles, intercept, segDist, newGame, spawn, step, leadFor, onTarget };`)();
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const idle = { yaw: 0, pitch: 0, zoom: 1, fire: false, seeker: false }, DT = 1 / 60;
// A game with no waves, so a test controls exactly what is in the sky.
const quiet = () => { const g = S.newGame(rng(1)); g.rest = 1e9; return g; };
const only = process.argv.slice(2).find(a => !a.endsWith('.html'));
assert(!only || ['rules', 'beginner', 'decent', 'expert'].includes(only), 'unknown part: ' + only);
const test = (name, fn) => { if (only && only !== 'rules') return; fn(); console.log('ok   ' + name); };

test('aim angles round-trip', () => {
  for (const [y, p] of [[0, 0], [1, .5], [-2.5, 1.2], [3, -.1]]) { const a = S.aimAngles(S.aimDir(y, p)); assert(Math.abs(a.yaw - y) < 1e-9 && Math.abs(a.pitch - p) < 1e-9); }
});
test('a shot at the lead point meets the target', () => {
  const p = [300, 200, -500], v = [-90, 10, 40], r = S.intercept(p, v, 520);
  assert(Math.abs(S.len(r.point) - 520 * r.t) < 1e-6);
  assert.equal(S.intercept([0, 0, -100], [0, 0, -600], 520), null);
});
test('firing while aligned destroys every hostile type; misaligned fire misses', () => {
  // Misses aim short of the target, so the turret never sweeps across it on the way.
  for (const type of Object.keys(S.TYPES).filter(t => S.TYPES[t].hostile && t !== 'bomb' && t !== 'saucer')) for (const off of [0, .2]) {
    const g = quiet(), c = S.spawn(g, type, [350, 250, -450]); let t = 0;
    while (!c.gone && t < (off ? 2.5 : 15) && g.contacts.includes(c)) {
      const a = S.aimAngles((S.leadFor(c) ?? { point: S.sub(c.pos, S.EYE) }).point);
      S.step(g, DT, { ...idle, yaw: a.yaw - off, pitch: a.pitch, fire: S.onTarget(g, c) || off > 0 }); t += DT;
    }
    assert.equal(g.stats.kills > 0, off === 0, `${type}, off by ${off}`);
  }
});
test('contacts are unknown until scanned, and zoom scans faster', () => {
  const time = zoom => { const g = quiet(), c = S.spawn(g, 'airliner', [0, 250, -600]); let t = 0; assert(!c.known); while (!c.known && t < 9) { S.step(g, DT, { ...idle, ...S.aimAngles(S.sub(c.pos, S.EYE)), zoom }); t += DT; } return t; };
  assert(time(1) < 2 && time(3) < time(1) / 2);
});
test('every gun hits when aligned, using its own lead', () => {
  for (const gun of Object.keys(S.GUNS)) {
    const g = quiet(), c = S.spawn(g, 'bomber', [300, 280, -420]); g.wave = 9;
    for (let t = 0; t < 12 && !c.gone; t += DT) {
      const lead = S.leadFor(c, gun), a = S.aimAngles(lead ? lead.point : S.sub(c.pos, S.EYE));
      S.step(g, DT, { ...idle, ...a, gun, fire: g.gun === gun && S.onTarget(g, c) });
    }
    assert(g.stats.kills >= 1, gun);   // flak can take a falling bomb with it
  }
});
test('guns stay locked until their wave', () => {
  const g = quiet(); g.wave = 4; S.step(g, DT, { ...idle, gun: 'rail' }); assert.equal(g.gun, 'cannon');
  g.wave = 5; S.step(g, DT, { ...idle, gun: 'rail' }); assert.equal(g.gun, 'rail');
});
test('flak hurts everything in its blast; the railgun passes through', () => {
  for (const gun of ['flak', 'rail']) {
    const g = quiet(); g.wave = 9; g.pitch = 0;
    const cs = [-300, -330].map(z => { const c = S.spawn(g, 'bomber', [0, 24, z]); c.vel = [0, 0, 0]; return c; });
    S.step(g, DT, { ...idle, gun }); for (let i = 0; i < 20; i++) S.step(g, DT, idle);
    S.step(g, DT, { ...idle, fire: true }); for (let i = 0; i < 90; i++) S.step(g, DT, idle);
    assert(cs.every(c => c.hp < c.T.hp), gun);
  }
});
test('heat-seekers launch without a lock, hunt hostiles, and never chase friendlies', () => {
  for (const [type, hits] of [['bomber', true], ['airliner', false]]) {
    const g = quiet(), c = S.spawn(g, type, [80, 300, -600]); c.known = true;
    S.step(g, DT, { ...idle, pitch: .4, seeker: true });
    assert.equal(g.seekers.length, 1);
    for (let i = 0; i < 400; i++) S.step(g, DT, idle);
    assert.equal(c.hp < c.T.hp, hits, type);
  }
  const g = quiet(); S.step(g, DT, { ...idle, seeker: true });
  assert.equal(g.seekers.length, 1, 'launches even with an empty sky');
});
test('seeker tubes run out, then reload by themselves up to the limit', () => {
  const g = quiet(); for (let i = 0; i < 5; i++) S.step(g, DT, { ...idle, seeker: true });
  assert.equal(g.tubes, 0); assert.equal(g.seekers.length, 2);
  for (let t = 0; t < S.SEEKER.reload * 6; t += DT) S.step(g, DT, idle);
  assert.equal(g.tubes, S.SEEKER.max);
});
test('three friendly losses end the game', () => {
  const g = quiet();
  for (let k = 1; k <= 3; k++) {
    const c = S.spawn(g, 'medevac', [0, 200, -300]);
    for (let i = 0; i < 400 && !c.gone; i++) S.step(g, DT, { ...idle, ...S.aimAngles(S.leadFor(c).point), fire: true });
    assert.equal(g.strikes, k); g.heat = 0; g.jammed = false;
  }
  assert(g.over);
});
test('an undefended city falls', () => {
  const g = S.newGame(rng(5)); let t = 0;
  while (!g.over && t < 900) { S.step(g, DT, idle); t += DT; g.events.length = 0; }
  assert(g.over, 'still standing');
});

// A gunner with limits: reacts late, turns at a set speed and never aims perfectly.
function play(seed, skill) {
  const R = rng(seed), g = S.newGame(R), v = { yaw: 0, pitch: .2 };
  let t = 0, target = null, wait = 0, noise = [0, 0], nT = 0;
  while (!g.over && t < 1500 && g.wave <= 20) {
    if ((nT -= DT) < 0) { nT = .35; noise = [(R() - .5) * skill.noise, (R() - .5) * skill.noise]; }
    if (!g.contacts.includes(target) || (target.known && !target.T.hostile)) { target = null; }
    const danger = c => S.len(S.sub(c.target.pos, c.pos)) / S.len(c.vel) - (c.type === 'missile' || c.type === 'bomb' ? 6 : 0);
    const best = g.contacts.filter(c => !c.known || c.T.hostile).sort((a, b) => danger(a) - danger(b))[0];
    if (best && best !== target && (!target || danger(best) < danger(target) - 3)) { target = best; wait = skill.react; }
    let fire = false, seeker = false;
    const gun = target?.T.hp > 5 && g.wave >= 5 ? 'rail' : 'cannon';
    if ((wait -= DT) < 0 && target) {
      const lead = target.known && S.leadFor(target, g.gun), a = S.aimAngles(lead ? lead.point : S.sub(target.pos, S.EYE));
      const m = skill.turn * DT;
      v.yaw = S.wrap(v.yaw + S.clamp(S.wrap(a.yaw + noise[0] - v.yaw), -m, m));
      v.pitch = S.clamp(v.pitch + S.clamp(a.pitch + noise[1] - v.pitch, -m, m), S.PITCH_MIN, S.PITCH_MAX);
      const d = S.aimDir(g.yaw, g.pitch), p = lead && lead.point;
      fire = !!p && Math.acos(S.clamp((d[0] * p[0] + d[1] * p[1] + d[2] * p[2]) / S.len(p), -1, 1)) < (g.gun === 'rail' ? .03 : .06);
      seeker = g.tubes > 0 && target.T.hp > 3 && g.seek === target && !g.seekers.length;
    }
    S.step(g, DT, { ...v, zoom: 1.5, fire, seeker, gun }); g.events.length = 0; t += DT;
    for (const c of g.contacts) assert(c.pos.every(Number.isFinite) && c.pos[1] > -5, `${c.type} left the world`);
  }
  return { wave: g.wave, score: g.score, t, stuck: t >= 1500 && g.wave < 12 };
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
