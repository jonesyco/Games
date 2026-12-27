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

// ── Weapons and attacks ────────────────────────────────────────
const VESSELS = Object.keys(D.TYPES).filter(t => !['torpedo', 'charge'].includes(t)), ENEMIES = VESSELS.filter(t => D.TYPES[t].hostile);
const meet = (g, type, at, known = true) => { const c = D.spawn(g, type, at); c.known = known; return c; };
test('a locked torpedo sinks a patrol boat', () => {
  const g = quiet(); meet(g, 'patrol', [0, 0, -500]);
  D.step(g, DT, idle); D.step(g, DT, { ...idle, fire: true });
  assert.equal(g.tubes, D.FISH.max - 1); run(g, 10); assert.equal(g.stats.kills, 1); assert(g.score > 0);
});
test('no lock on friendlies or unidentified contacts', () => {
  for (const [type, known] of [['whale', true], ['trawler', true], ['hospital', true], ['patrol', false]]) {
    const g = quiet(); meet(g, type, [0, 0, -300], known); D.step(g, DT, idle); assert.equal(g.seek, null, type);
  }
});
test('locks reach further from the shallows', () => {
  const lock = depth => { const g = quiet(depth); meet(g, 'destroyer', [0, 0, -600]); D.step(g, DT, idle); return !!g.seek; };
  assert(lock(D.SHALLOW) && !lock(D.DEEP));
});
test('firing without a lock keeps the torpedo', () => {
  const g = quiet(); D.step(g, DT, { ...idle, fire: true });
  assert.equal(g.tubes, D.FISH.max); assert.equal(g.fish.length, 0); assert(names(g).includes('nolock'));
});
test('empty tubes and no decoys say so', () => {
  const g = quiet(); g.tubes = g.decoys = 0; meet(g, 'patrol', [0, 0, -400]); D.step(g, DT, idle); names(g);
  D.step(g, DT, { ...idle, fire: true, decoy: true }); const e = names(g);
  assert(e.includes('empty') && e.includes('nodecoy')); assert.equal(g.tubes, 0); assert.equal(g.decoys, 0);
});
test('tubes reload to four and stop', () => {
  const g = quiet(); g.tubes = 0; run(g, D.FISH.reload * 6); assert.equal(g.tubes, 4);
});
test('a decoy draws a torpedo away', () => {
  const hull = decoy => { const g = quiet(); D.spawn(g, 'torpedo', [0, -90, -450]); D.step(g, DT, { ...idle, decoy }); run(g, 20); return g.hull; };
  assert.equal(hull(false), 4); assert.equal(hull(true), 5);
});
// Lets a patrol boat drop one charge, then reacts half a second later, or not at all.
const bombed = (depth, dive) => {
  const g = quiet(depth); D.spawn(g, 'patrol', [0, 0, -300]).alert = true; let since = null;
  for (let t = 0; t < 40; t += DT) {
    D.step(g, DT, { ...idle, dive: since > .5 ? dive : 0 });
    const e = names(g); if (e.includes('launch')) since ??= 0; if (since !== null) since += DT;
    if (e.includes('impact')) return g.hull;
  }
  assert.fail('no charge went off');
};
test('changing depth dodges a depth charge', () => { assert.equal(bombed(-90, 0), 4); assert.equal(bombed(-90, 1), 5); });
test('a charge can be dodged even from the shallowest depth', () => { assert.equal(bombed(D.SHALLOW, 0), 4); assert.equal(bombed(D.SHALLOW, 1), 5); });
test('every hostile type can damage the hull', () => {
  for (const type of ENEMIES) { const g = quiet(); D.spawn(g, type).alert = true; run(g, 90, {}, () => g.hull === 5); assert(g.hull < 5, type); }
});
test('a destroyer finds you by sonar unless you are deep', () => {
  for (const [depth, found] of [[-90, true], [-150, false]]) {
    const g = quiet(depth), c = D.spawn(g, 'mini', [0, -80, 890]); D.spawn(g, 'destroyer', [0, 0, -890]);
    run(g, 6, {}, () => !c.alert); assert.equal(c.alert, found, String(depth));
  }
});
test('a friendly in the way is a strike, and three end the game', () => {
  const g = quiet();
  for (let k = 1; k <= 3; k++) {
    g.contacts = []; const w = meet(g, 'whale', [0, -80, -120]); w.vel = [0, 0, .001]; meet(g, 'patrol', [0, 0, -600]);
    D.step(g, DT, idle); D.step(g, DT, { ...idle, fire: true }); run(g, 3); assert.equal(g.strikes, k);
  }
  assert(g.over);
});
test('losing the whole hull ends the game', () => {
  const g = quiet(); g.hull = 1; D.spawn(g, 'torpedo', [0, -90, -200]); run(g, 10); assert(g.over); assert.equal(g.hull, 0);
});
