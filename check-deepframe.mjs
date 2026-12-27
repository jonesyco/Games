// Tests DeepFrame's rules, then has simulated captains play full games to check the difficulty.
// Run: node check-deepframe.mjs
// Or one part: add rules or captains.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const only = process.argv[2];
assert(!only || ['rules', 'captains'].includes(only), 'unknown part: ' + only);
const html = readFileSync(new URL('./deepframe.html', import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const API = 'DEG TYPES FISH LURE PING SHALLOW DEEP add sub len flat wrap clamp norm newGame spawn step signal heard offBearing lockFor waveSpec'.split(' ');
const D = new Function(core + `; return { ${API.map(k => `${k}: typeof ${k} === 'undefined' ? undefined : ${k}`)} };`)();
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const DT = 1 / 60, idle = { yaw: 0, pitch: 0, dive: 0, ping: false, fire: false, decoy: false };
// A game with no waves, so each test controls what is out there.
const quiet = (depth = -90) => { const g = D.newGame(rng(1)); g.rest = 1e9; g.wave = 9; g.depth = depth; return g; };
const range = (g, c) => D.len(D.sub(c.pos, [0, g.depth, 0]));
const run = (g, secs, input = {}, each) => { for (let t = 0; t < secs; t += DT) { D.step(g, DT, { ...idle, ...input }); if (each?.() === false) break; } };
const names = g => g.events.splice(0).map(e => e.e);
const test = (name, fn) => { if (only && only !== 'rules') return; fn(); console.log('ok   ' + name); };

// ── Listening, pinging and depth ───────────────────────────────
test('shallow hears further than deep', () => {
  const loud = depth => { const g = quiet(depth); return D.signal(g, D.spawn(g, 'destroyer', [0, 0, -700])); };
  assert(loud(D.SHALLOW) > loud(D.DEEP));
});
test('aiming at a sound identifies it silently', () => {
  const g = quiet(), c = D.spawn(g, 'patrol', [0, 0, -700]);
  assert(!c.known); run(g, 30, {}, () => !c.known);
  assert(c.known && !c.alert); assert(names(g).includes('id'));
});
test('aiming away identifies nothing', () => {
  const g = quiet(), c = D.spawn(g, 'patrol', [0, 0, -700]);
  run(g, 10, { yaw: Math.PI / 2 }); assert.equal(c.scan, 0);
});
test('a hunter at 700 is silent until pinged', () => {
  const g = quiet(), c = D.spawn(g, 'hunter', [0, -90, -700]);
  assert(!D.heard(g, c));
  D.step(g, DT, { ...idle, ping: true }); assert(c.lit > 0);
  run(g, 4.1); assert.equal(c.lit, 0);
});
test('a ping alerts hostiles and turns them toward you', () => {
  const g = quiet(), c = D.spawn(g, 'patrol', [0, 0, -800]); c.vel = [0, 0, -c.speed];
  D.step(g, DT, { ...idle, ping: true }); assert(c.alert); assert(names(g).includes('alert'));
  const was = range(g, c); run(g, 10); assert(range(g, c) < was);
});
test('a ping never alerts friendlies', () => {
  const g = quiet(), all = ['whale', 'trawler', 'hospital'].map(t => D.spawn(g, t, [0, 0, -500]));
  D.step(g, DT, { ...idle, ping: true }); assert(all.every(c => c.lit > 0 && !c.alert));
});
test('a second ping inside the cooldown does nothing', () => {
  const g = quiet(); run(g, 5.5, { ping: true });
  assert.equal(names(g).filter(e => e === 'ping').length, 1);
});
test('hiding deep shakes them off', () => {
  const g = quiet(D.DEEP), c = D.spawn(g, 'patrol', [0, 0, -400]); c.alert = true;
  run(g, 9, {}, () => { c.pos = [0, 0, -400]; }); assert(!c.alert);
});
test('depth stays within limits', () => {
  const g = quiet(); run(g, 30, { dive: 1 }); assert.equal(g.depth, D.DEEP);
  run(g, 30, { dive: -1 }); assert.equal(g.depth, D.SHALLOW);
});
test('a contact directly overhead is safe', () => {
  for (const type of Object.keys(D.TYPES)) {
    const g = quiet(), c = D.spawn(g, type, [0, 0, 0]);
    run(g, 5, { ping: true }, () => { for (const n of [...c.pos, ...c.vel, c.scan, D.signal(g, c), D.offBearing(g, c, 0), g.depth]) assert(Number.isFinite(n), type); });
  }
});
