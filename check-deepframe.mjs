// Tests DeepFrame's rules, then has simulated captains play full games to check the difficulty.
// Run: node check-deepframe.mjs
// Or one part, so parts can run side by side: add rules, beginner, decent, expert, always, never, racing, surfaced, or balance:<refit>.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const only = process.argv[2];
assert(!only || ['rules', 'beginner', 'decent', 'expert', 'always', 'never', 'racing', 'surfaced'].includes(only) || only.startsWith('balance:'), 'unknown part: ' + only);
const html = readFileSync(new URL('./deepframe.html', import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const API = 'DEG TYPES FISH LURE PING MOVE SHALLOW DEEP add sub len flat wrap clamp norm newGame spawn step signal heard sensed surfaced offBearing lockFor waveSpec noise BOAT REFITS fit choose SIGNS beat shape'.split(' ');
const D = new Function(core + `; return { ${API.map(k => `${k}: typeof ${k} === 'undefined' ? undefined : ${k}`)} };`)();
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const DT = 1 / 60, idle = { yaw: 0, pitch: 0, dive: 0, ping: false, fire: false, decoy: false };
// A game with no waves, so each test controls what is out there.
const quiet = (depth = -90) => { const g = D.newGame(rng(1)); g.rest = 1e9; g.wave = 9; g.depth = depth; return g; };
const range = (g, c) => D.len(D.sub(c.pos, [0, g.depth, 0]));
const run = (g, secs, input = {}, each) => { for (let t = 0; t < secs; t += DT) { if (g.offer) D.choose(g); D.step(g, DT, { ...idle, ...input }); if (each?.() === false) break; } };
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
const VESSELS = Object.keys(D.TYPES).filter(t => !['torpedo', 'charge', 'shell'].includes(t)), ENEMIES = VESSELS.filter(t => D.TYPES[t].hostile);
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
// Lets a patrol boat drop one charge, then reacts a second later, or not at all.
const bombed = (depth, dive) => {
  const g = quiet(depth); D.spawn(g, 'patrol', [0, 0, -300]).alert = true; let since = null;
  for (let t = 0; t < 40; t += DT) {
    D.step(g, DT, { ...idle, dive: since > 1 ? dive : 0 });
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

test('an early depth change slips a torpedo, a late one does not', () => {
  // With room to run: down from the middle, up from the deep.
  const hull = (react, dir) => { const depth = dir > 0 ? -90 : -140, g = quiet(depth); D.spawn(g, 'torpedo', [0, depth, -400]); run(g, react); run(g, 20, { dive: dir }); return g.hull; };
  for (const dir of [1, -1]) { assert.equal(hull(1, dir), 5); assert.equal(hull(5, dir), 4); }
});
test('a torpedo fired from hunting range can be dodged from any depth', () => {
  for (const from of [350, 400, 470]) for (let depth = D.SHALLOW; depth >= D.DEEP; depth -= 10) {
    const g = quiet(depth); D.spawn(g, 'torpedo', [0, depth, -from]); run(g, 1); run(g, 20, { dive: depth < -110 ? -1 : 1 });
    assert.equal(g.hull, 5, `${from} away, ${depth} deep`);
  }
});
test('a ping draws fire from a hunter, even a distant one', () => {
  const first = ping => { const g = quiet(), c = D.spawn(g, 'hunter', [0, -90, -600]); c.alert = true; c.timer = 12; let t = 0;
    run(g, 15, { ping }, () => { t += DT; return !names(g).includes('launch'); }); return t; };
  assert(first(true) < 4 && first(false) > 10);
});

// ── Driving ────────────────────────────────────────────────────
// Everything is measured from your boat, so driving forward brings what is ahead closer.
const still = (g, type, at) => { const c = D.spawn(g, type, at); c.vel = [0, 0, 0]; return c; };
test('driving ahead closes on what is in front, and astern backs away', () => {
  for (const [throttle, sign] of [[1, 1], [-1, -1]]) {
    const g = quiet(), c = still(g, 'whale', [0, -90, -600]); run(g, 6, { throttle });
    assert(sign * (600 + c.pos[2]) > 20, String(throttle)); assert(Math.abs(c.pos[0]) < 1e-6);
  }
});
test('the boat builds up speed, holds its limit and coasts to a stop', () => {
  const g = quiet(); run(g, .5, { throttle: 1 }); assert(g.speed > 0 && g.speed < D.MOVE.ahead);
  run(g, 10, { throttle: 1 }); assert.equal(g.speed, D.MOVE.ahead); run(g, 10); assert.equal(g.speed, 0);
  run(g, 10, { throttle: -1 }); assert.equal(g.speed, -D.MOVE.astern);
});
test('the rudder changes which way you travel', () => {
  const g = quiet(); run(g, 3, { rudder: 1 }); assert(g.heading > .3);
  const c = still(g, 'whale', [400, -90, 0]); g.heading = Math.PI / 2; run(g, 8, { throttle: 1 }); assert(c.pos[0] < 300 && Math.abs(c.pos[2]) < 1);
});
test('speed drowns out faint sounds and carries further', () => {
  const g = quiet(), c = still(g, 'whale', [0, -90, -500]), quietly = D.signal(g, c); g.speed = D.MOVE.ahead; assert(D.signal(g, c) < quietly * .7);
  const noticed = speed => { const g = quiet(), c = still(g, 'patrol', [0, 0, -380]); g.speed = speed; D.step(g, DT, { ...idle, throttle: Math.sign(speed) }); return c.alert; };
  assert(!noticed(0) && noticed(D.MOVE.ahead));
});
test('driving out from under a depth charge works, but holding a steady course does not', () => {
  const hull = (before, after) => {
    const g = quiet(); run(g, 5, { throttle: before }); D.spawn(g, 'patrol', [0, 0, -30]).alert = true; g.contacts[0].timer = 0;
    run(g, 5, { throttle: before }, () => !names(g).includes('launch')); g.contacts = g.contacts.filter(c => c.type === 'charge');
    assert.equal(g.contacts.length, 1); run(g, 12, { throttle: after }); return g.hull;
  };
  assert.equal(hull(0, 1), 5); assert.equal(hull(1, 0), 5); assert.equal(hull(1, 1), 4); assert.equal(hull(0, 0), 4);
});
test('you cannot leave a fight behind for good', () => {
  for (const type of ENEMIES) {
    const g = quiet(), c = D.spawn(g, type, [0, 0, 1150]); let far = 0; run(g, 200, { throttle: 1 }, () => { far = Math.max(far, D.flat(c.pos)); });
    assert(far < 1250, type);
  }
});
test('torpedoes still hit when fired on the move', () => {
  const g = quiet(); run(g, 5, { throttle: 1 }); meet(g, 'patrol', [250, 0, -400]); const yaw = Math.atan2(250, 400);
  D.step(g, DT, { ...idle, yaw, throttle: 1 }); D.step(g, DT, { ...idle, yaw, throttle: 1, fire: true }); run(g, 9, { yaw, throttle: 1 }); assert.equal(g.stats.kills, 1);
});

// ── On the surface ─────────────────────────────────────────────
const afloat = () => { const g = quiet(D.SHALLOW); D.step(g, DT, { ...idle, surface: true }); run(g, 5); assert(D.surfaced(g)); names(g); return g; };
test('rising stops at the shallows until you choose to surface, and diving takes you back down', () => {
  const g = quiet(-60); run(g, 5, { dive: -1 }); assert.equal(g.depth, D.SHALLOW); assert(!D.surfaced(g));
  D.step(g, DT, { ...idle, surface: true }); run(g, 5); assert.equal(g.depth, 0);
  run(g, .1, { dive: 1 }); run(g, 5); assert.equal(g.depth, D.SHALLOW);
  const deep = quiet(-90); D.step(deep, DT, { ...idle, surface: true }); run(deep, 5); assert.equal(deep.depth, -90);
});
test('on the surface you see ships without a sound or a ping, but not submarines', () => {
  const g = afloat(), ship = still(g, 'patrol', [0, 0, -720]), sub = still(g, 'hunter', [40, -110, -720]);
  assert(!D.heard(g, ship) && D.sensed(g, ship) && !D.sensed(g, sub)); run(g, 3.5); assert(ship.known); assert.equal(g.seek, ship);
});
test('torpedoes reload twice as fast on the surface', () => {
  const g = afloat(); g.tubes = 0; g.reload = D.FISH.reload; run(g, D.FISH.reload / 2 + .1); assert.equal(g.tubes, 1);
});
test('every ship in sight spots a surfaced boat', () => {
  const g = afloat(), c = still(g, 'patrol', [0, 0, -800]); run(g, .1); assert(c.alert);
});
test('guns hit a boat that sits still, and miss one that dives or gets moving', () => {
  const hull = input => {
    const g = afloat(), c = D.spawn(g, 'patrol', [0, 0, -400]); let shots = 0;
    run(g, 20, {}, () => !(shots += names(g).filter(e => e === 'launch').length)); assert.equal(shots, 1);
    assert.equal(g.contacts.find(k => k !== c).type, 'shell'); g.contacts = g.contacts.filter(k => k !== c); run(g, 1); run(g, 8, input); return g.hull;
  };
  assert.equal(hull({}), 4); assert.equal(hull({ dive: 1 }), 5); assert.equal(hull({ throttle: 1 }), 5);
});
test('guns never fire at a boat below the surface', () => {
  const g = quiet(); D.spawn(g, 'destroyer', [0, 0, -400]).alert = true; run(g, 25, {}, () => { assert(!g.contacts.some(c => c.type === 'shell')); });
});
test('your torpedoes stay in the water', () => {
  for (const at of [[0, 0, -90], [60, 0, 0], [0, 0, -400]]) { const g = quiet(); meet(g, 'destroyer', at); const yaw = Math.atan2(at[0], -at[2]); D.step(g, DT, { ...idle, yaw }); D.step(g, DT, { ...idle, yaw, fire: true }); assert.equal(g.fish.length, 1); run(g, 9, { yaw }, () => { assert(g.fish.every(m => m.pos[1] <= 0)); }); }
});

// ── Waves ──────────────────────────────────────────────────────
test('waves contain exactly what was designed', () => {
  const want = [{ patrol: 3 }, { patrol: 4, trawler: 1 }, { mini: 3, patrol: 2, whale: 1 }, { hunter: 1, patrol: 3, whale: 1 }, { destroyer: 1, patrol: 2, mini: 2, hospital: 1 },
    { hunter: 3, mini: 2, trawler: 1 }, { mimic: 1, whale: 2, mini: 3, hunter: 1 }, { destroyer: 2, hunter: 2, mini: 2, patrol: 2, hospital: 1, whale: 1 }];
  want.forEach((units, i) => {
    const got = {}, spec = D.waveSpec(i + 1, rng(3)); for (const q of spec.queue) got[q.type] = (got[q.type] || 0) + 1;
    assert.deepEqual(got, units, `wave ${i + 1}`); assert(spec.brief);
  });
  for (let n = 9; n < 40; n++) assert(D.waveSpec(n, rng(n)).queue.every(q => q.type in D.TYPES && Number.isFinite(q.at)));
});
test('clearing a wave pays out, repairs the hull and adds a decoy', () => {
  const g = D.newGame(rng(1)); run(g, 2.1); assert.equal(g.wave, 1); assert(names(g).includes('wave'));
  g.queue = []; g.contacts = []; g.hull = 3; D.step(g, DT, idle);
  assert.equal(g.hull, 4); assert.equal(g.decoys, 3); assert.equal(g.score, 300); assert(g.resting); assert(names(g).includes('clear'));
});
test('an ignored wave still ends the game', () => {
  for (let s = 1; s <= 5; s++) { const g = D.newGame(rng(s)); run(g, 900, {}, () => !g.over); assert(g.over, 'seed ' + s); }
});
test('the last hostile always closes in', () => {
  for (const type of ENEMIES) for (let s = 1; s <= 10; s++) {
    const g = D.newGame(rng(s)); g.rest = 1e9; g.wave = 8; const c = D.spawn(g, type); let near = 1e9;
    run(g, 90, {}, () => (near = Math.min(near, range(g, c))) >= 500); assert(near < 500, type);
  }
});

test('sitting on the bottom does not stop a wave', () => {
  for (const type of ENEMIES) { const g = quiet(D.DEEP); D.spawn(g, type); run(g, 240, {}, () => g.hull === 5); assert(g.hull < 5, type); }
  for (let s = 1; s <= 3; s++) { const g = D.newGame(rng(s)); g.depth = D.DEEP; run(g, 900, {}, () => !g.over); assert(g.over, 'seed ' + s); }
});
test('incoming torpedoes and charges do not steal your listening focus', () => {
  const g = quiet(), c = still(g, 'patrol', [0, 0, -500]); c.pos = [30, 0, -500]; const t = D.spawn(g, 'torpedo', [0, -90, -400]);
  D.step(g, DT, idle); assert(D.offBearing(g, t, 0) < D.offBearing(g, c, 0)); assert.equal(g.focus, c);
});

// ── Flooding a tube ────────────────────────────────────────────
// Steps for a while and notes when each event happened.
const diary = (g, secs, input = {}) => { const log = []; for (let t = 0; t < secs && !g.over; t += DT) { g.hull = 5; D.step(g, DT, { ...idle, ...input }); for (const e of g.events.splice(0)) log.push({ t, ...e }); } return log; };
test('every torpedo is preceded by a flood', () => {
  for (const type of ['hunter', 'mimic']) {
    const g = quiet(); D.spawn(g, type, [0, -90, -380]); const log = diary(g, 120), shots = log.filter(e => e.e === 'launch'); assert(shots.length > 2, type);
    for (const s of shots) { const f = log.findLast(e => e.e === 'flood' && e.t < s.t); assert(f && Math.abs(s.t - f.t - 1.5) < .05, `${type} at ${s.t}`); assert(f.pos); }
  }
});
test('a ping is answered in about two seconds', () => {
  const g = quiet(); D.spawn(g, 'hunter', [0, -90, -600]); run(g, .1); names(g); D.step(g, DT, { ...idle, ping: true });
  const shot = diary(g, 5).find(e => e.e === 'launch'); assert(shot && shot.t > 1.8 && shot.t < 2.2, String(shot?.t));
});
test('a hunter sunk or shaken off while flooding does not fire', () => {
  for (const spoil of [(g, c) => { g.fish.push({ pos: D.add(c.pos, [0, 0, 30]), vel: [0, 0, -110], speed: 110, target: c, life: 5 }); }, (g, c) => { c.alert = false; c.pos = [0, -90, -900]; }, (g, c) => { c.pos = [0, -90, -1300]; }]) {
    const g = quiet(), c = D.spawn(g, 'hunter', [0, -90, -380]); run(g, 30, {}, () => !(c.flood > .5)); assert(c.flood > .5); names(g);
    spoil(g, c); const log = diary(g, 3); assert(log.some(e => e.e === 'kill') === !g.contacts.includes(c)); assert(!log.some(e => e.e === 'launch')); assert.equal(g.contacts.includes(c) ? c.flood : 0, 0);
  }
});
test('an unidentified mimic does not give itself away', () => {
  for (const known of [false, true]) { const g = quiet(), c = D.spawn(g, 'mimic', [0, -90, -300]); c.known = known; D.step(g, DT, { ...idle, yaw: 3 }); assert(c.alert); assert.equal(names(g).includes('alert'), known); }
});

// ── The sound of each vessel ───────────────────────────────────
const gap = (f, h, secs) => { let d = 0, n = 0; for (let t = 0; t < secs; t += .005) { d += Math.abs(f(t) - h(t)); n++; } return d / n; };
const pairs = VESSELS.flatMap((a, i) => VESSELS.slice(i + 1).map(b => [a, b])).filter(p => p.join() !== 'mimic,whale');   // those two differ only over time, tested below
test('every vessel has its own rhythm', () => { for (const [a, b] of pairs) { const d = gap(t => D.beat(a, t), t => D.beat(b, t), 5); assert(d > .1, `${a} and ${b}: ${d.toFixed(3)}`); } });
test('drawn sounds differ too', () => { for (const [a, b] of pairs) { const d = gap(t => D.shape(a, t), t => D.shape(b, t), 1.6); assert(d > .1, `${a} and ${b}: ${d.toFixed(3)}`); } });
test('strengths and heights stay in bounds', () => { for (const k of [...VESSELS, 'torpedo']) for (let t = 0; t < 30; t += .01) { const b = D.beat(k, t), s = D.shape(k, t); assert(b >= 0 && b <= 1 && s >= -1 && s <= 1, `${k} at ${t}: ${b}, ${s}`); } });
test('a mimic repeats itself and a whale does not', () => {
  const shift = (type, by) => gap(t => D.shape(type, t), t => D.shape(type, t + by), 4);
  assert(shift('mimic', 4) < 1e-9); assert(gap(t => D.shape('mimic', t), t => D.shape('whale', t), 3.9) < 1e-9);
  for (let by = 2; by <= 20; by += .05) assert(shift('whale', by) > .1, 'whale repeats after ' + by);
});
test('sounds join up where they repeat', () => {
  for (const k of ['hospital', 'mini', 'hunter', 'torpedo', 'whale', 'mimic']) { const l = D.SIGNS[k].loop; assert(Math.abs(D.shape(k, l - 1e-4) - D.shape(k, l)) < .05, k); assert(Math.abs(D.beat(k, l - 1e-4) - D.beat(k, l)) < .05, k); }
});

// ── Refits ─────────────────────────────────────────────────────
const refitted = (...ids) => { const g = quiet(); for (const id of ids) D.fit(g, id); return g; };
const cleared = (g = D.newGame(rng(1))) => { g.offer = null; g.resting = false; g.queue = []; g.contacts = []; D.step(g, DT, idle); return g; };
test("an unmodified boat has today's figures", () => {
  const g = D.newGame(rng(1)), want = { ahead: 30, noise: 1, turn: .5, hear: 1, scan: 1, cone: 8 * D.DEG, tubes: 4, reload: 7, fish: 110, reach: 1, hull: 5, dive: 14, answer: 650, light: 4, lures: 3, cool: 6 };
  assert.deepEqual(g.boat, want); assert.deepEqual(D.BOAT, want); assert.notEqual(g.boat, D.BOAT); assert.deepEqual(g.fitted, []); assert.equal(g.offer, null);
});
test('each refit gives what it says and costs what it says', () => {
  const want = {
    quiet: { noise: .6, ahead: 24 }, racing: { ahead: 40, noise: 1.3 }, array: { hear: 1.25, turn: .35 }, ear: { scan: 1 / .7, cone: 6 * D.DEG }, tube: { tubes: 5, reload: 8.5 }, loaders: { reload: 5.5, tubes: 3 },
    hot: { fish: 140, reach: .8 }, seekers: { reach: 1.25, fish: 90 }, hull: { hull: 6, ahead: 25.5 }, tanks: { dive: 18, noise: 1.2 }, soft: { answer: 450, light: 3 }, rack: { lures: 5, cool: 9 },
  };
  assert.deepEqual(Object.keys(D.REFITS).sort(), Object.keys(want).sort());
  for (const id in want) {
    const g = refitted(id), full = { ...D.BOAT, ...want[id] }; assert.deepEqual(g.fitted, [id]);
    for (const k in full) assert(Math.abs(g.boat[k] - full[k]) < 1e-9, `${id}.${k} is ${g.boat[k]}`);
    for (const k of ['name', 'gain', 'cost']) assert(D.REFITS[id][k], id + ' ' + k);
  }
  assert.equal(refitted('hull').hull, 6); assert.equal(refitted('tube').tubes, 5); assert.equal(refitted('loaders').tubes, 3); assert.equal(refitted('rack').decoys, 4);
});
test('refits change play, not just numbers', () => {
  const idTime = g => { const c = still(g, 'patrol', [0, 0, -300]); let t = 0; while (!c.known && t < 20) { D.step(g, DT, idle); c.vel = [0, 0, 0]; c.pos = [0, 0, -300]; t += DT; } return t; };
  assert(Math.abs(idTime(refitted('ear')) / idTime(quiet()) - .7) < .02);
  const loud = g => { const c = still(g, 'whale', [0, -90, -400]); return D.signal(g, c); }; assert(loud(refitted('array')) > loud(quiet()) * 1.2);
  const noticed = (g, d) => { g.speed = g.boat.ahead; const c = still(g, 'patrol', [d, 0, 0]); D.step(g, DT, { ...idle, throttle: 1 }); return c.alert; };
  const from = make => { let d = 700; while (d > 0 && !noticed(make(), d)) d -= 5; return d; }; assert(from(() => refitted('quiet')) < from(quiet) - 40); assert(from(() => refitted('racing')) > from(quiet) + 40);
  let g = refitted('racing'); run(g, 12, { throttle: 1 }); assert(Math.abs(g.speed - 40) < 1e-9);
  g = refitted('tanks'); run(g, 2, { dive: 1 }); assert(Math.abs(g.depth + 126) < 1);
  g = refitted('tube'); g.tubes = 0; run(g, 60); assert.equal(g.tubes, 5); g = refitted('loaders'); g.tubes = 0; run(g, 60); assert.equal(g.tubes, 3);
  g = refitted('rack'); for (let i = 0; i < 4; i++) cleared(g); assert.equal(g.decoys, 5);
  g = refitted('hull'); g.hull = 5; cleared(g); assert.equal(g.hull, 6);
  g = refitted('hot'); meet(g, 'patrol', [0, 0, -400]); D.step(g, DT, idle); D.step(g, DT, { ...idle, fire: true }); assert(Math.abs(D.len(g.fish[0].vel) - 140) < 1e-6);
  g = refitted('soft'); let c = still(g, 'whale', [0, -60, -400]); D.step(g, DT, { ...idle, ping: true }); assert(Math.abs(c.lit - 3) < .05);
  g = refitted('rack'); D.step(g, DT, { ...idle, ping: true }); assert.equal(g.pingCool, 9);
  const locks = (g, d) => { const c = meet(g, 'patrol', [0, 0, -d]); return D.lockFor(g, 0) === c; };
  assert(locks(quiet(), 600) && !locks(refitted('hot'), 600)); assert(!locks(quiet(), 700) && locks(refitted('seekers'), 700));
  const answered = g => { const c = still(g, 'hunter', [0, -90, -620]); D.step(g, DT, { ...idle, ping: true }); run(g, 3.5); return names(g).includes('launch'); };
  assert(answered(quiet()) && !answered(refitted('soft')));
});
test('a refit changes the reload already under way', () => {
  for (const [id, secs] of [['tube', 8.5], ['loaders', 5.5]]) { const g = refitted(id); g.tubes--; let t = 0; while (g.tubes < g.boat.tubes) { D.step(g, DT, idle); t += DT; } assert(Math.abs(t - secs) < .05, id + ' ' + t); }
});
test('sounds use a sample rate every browser accepts', () => { const m = html.match(/RATE = S\.notes \? (\d+) : (\d+)/); assert(m && +m[1] >= 8000 && +m[2] >= 8000); });   // Firefox refuses less than 8000
test('the loudest boat can still hear', () => {
  for (const ids of [['racing'], ['racing', 'tanks']]) for (const depth of [D.SHALLOW, -90, D.DEEP]) for (const type of ['patrol', 'torpedo']) {
    const g = refitted(...ids); g.depth = depth; g.speed = 40; assert(D.heard(g, still(g, type, [250, depth, 0])), `${ids} ${depth} ${type}`);
    const stock = quiet(depth); stock.speed = 30; assert(D.signal(g, g.contacts[0]) < D.signal(stock, still(stock, type, [250, depth, 0])));   // but it still costs you
  }
});
test('clearing a wave offers three different refits and the sea waits', () => {
  const g = cleared(); assert.equal(new Set(g.offer).size, 3); assert(g.offer.every(id => id in D.REFITS));
  still(g, 'patrol', [0, 0, -500]).vel = [0, 0, 40]; const look = () => JSON.stringify([g.clock, g.rest, g.depth, g.contacts[0].pos]), was = look();
  for (let i = 0; i < 300; i++) D.step(g, DT, { ...idle, dive: 1, fire: true }); assert.equal(look(), was);
});
test('choosing fits one, skipping fits none, and a fitted refit is not offered again', () => {
  const g = cleared(), pick = g.offer[1]; D.choose(g, 1); assert.deepEqual(g.fitted, [pick]); assert.equal(g.offer, null); D.choose(g, 0); assert.equal(g.fitted.length, 1);
  cleared(g); D.choose(g); assert.equal(g.fitted.length, 1); assert.equal(g.offer, null);
  while (g.fitted.length < 12) { cleared(g); assert.equal(g.offer.length, Math.min(3, 12 - g.fitted.length)); assert(!g.offer.some(id => g.fitted.includes(id))); D.choose(g, 0); }
  cleared(g); assert.equal(g.offer, null); const w = g.wave; run(g, 5.5); assert.equal(g.wave, w + 1);
});
test('the same seed gives the same offers', () => { assert.deepEqual(cleared(D.newGame(rng(7))).offer, cleared(D.newGame(rng(7))).offer); });

// ── Simulated captains ─────────────────────────────────────────
// They react late, turn at a set speed, never aim perfectly, and only know about what they can hear or see.
// refits: 'random' picks a card after every wave, 'none' skips them all, and a refit's id starts with that one and skips the rest.
function play(seed, skill, pinging = 'smart', refits = 'random') {
  const R = rng(seed), pick = rng(seed + 9999), g = D.newGame(R); if (refits in D.REFITS) D.fit(g, refits);
  let t = 0, yaw = 0, target = null, wait = 0, noise = 0, nT = 0, hush = 0, shots = 0;
  const seen = new Map(), late = c => { if (!seen.has(c)) seen.set(c, t); return t - seen.get(c) > skill.react; };
  while (!g.over && t < 2400 && g.wave <= 20) {
    if (g.offer) D.choose(g, refits === 'random' ? Math.floor(pick() * g.offer.length) : undefined);
    if ((nT -= DT) < 0) { nT = .4; noise = (R() - .5) * skill.noise; }
    const sensed = g.contacts.filter(c => D.sensed(g, c)), arms = c => ['torpedo', 'charge', 'shell'].includes(c.type);
    const prey = sensed.filter(c => !arms(c) && (!c.known || c.T.hostile));
    const busy = c => g.fish.filter(m => m.target === c).length >= c.hp;
    const danger = c => range(g, c) / c.speed + (busy(c) ? 100 : 0);
    const best = prey.sort((a, b) => danger(a) - danger(b))[0];
    if (!prey.includes(target) || busy(target)) target = null;
    if (best && best !== target && (!target || danger(best) < danger(target) - 4)) { target = best; wait = skill.react; }
    let fire = false;
    if ((wait -= DT) < 0 && target) {
      const m = skill.turn * DT;
      yaw = D.wrap(yaw + D.clamp(D.wrap(Math.atan2(target.pos[0], -target.pos[2]) + noise - yaw), -m, m));
      fire = target.known && g.seek === target && !busy(target) && g.tubes > 0 && t - shots > skill.react;
      if (fire) shots = t;
    }
    // Ping when there is nothing to hear, or when a torpedo arrives from something that can't be heard.
    const ghost = sensed.some(c => c.type === 'torpedo') && !prey.some(c => ['hunter', 'mimic'].includes(c.type));
    hush = g.contacts.length && (!prey.length || ghost) ? hush + DT : 0;
    const ping = pinging === 'always' || (['smart', 'racing', 'surfaced'].includes(pinging) && hush > 4 + skill.react);
    const charge = sensed.find(c => c.type === 'charge' && late(c)), fish = sensed.find(c => c.type === 'torpedo' && !c.fooled && late(c));
    const decoy = !!fish && range(g, fish) < 250 && g.decoys > 0 && !g.lures.length;
    const shell = sensed.find(c => c.type === 'shell' && late(c));
    // The surfaced captain stays up whatever happens, weaving to throw off the gunners, and dives only for torpedoes.
    const dive = pinging === 'surfaced' ? (fish ? 1 : -1) : charge ? (charge.set < -115 ? -1 : 1) : fish ? (fish.dodge ??= g.depth < -110 ? -1 : 1) : Math.abs(g.depth + 90) > 2 ? Math.sign(g.depth + 90) : 0;
    D.step(g, DT, { yaw, pitch: 0, dive, ping, fire, decoy, throttle: pinging === 'racing' || shell ? 1 : 0, surface: pinging === 'surfaced', rudder: pinging === 'racing' ? Math.sin(t * .2) : 0 }); g.events.length = 0; t += DT;
    for (const c of g.contacts) assert(c.pos.every(Number.isFinite) && (c.pos[1] <= 0 || c.type === 'shell') && c.pos[1] > -230, `${c.type} left the world`);
  }
  return { wave: g.wave, t, stuck: !g.over && g.wave <= 20, over: g.over };
}
const SKILL = { beginner: { react: 1.5, turn: .8, noise: .16 }, decent: { react: .8, turn: 1.6, noise: .08 }, expert: { react: .35, turn: 3, noise: .03 } };
function crew(name, pinging, refits, n = 120) {
  const runs = Array.from({ length: n }, (_, i) => play(100 + i, SKILL[name], pinging, refits)), w = runs.map(r => r.wave).sort((a, b) => a - b);
  return { mid: w[n / 2], mean: w.reduce((a, b) => a + b) / n, lo: w[0], hi: w.at(-1), stuck: runs.filter(r => r.stuck).length, strikes: runs.filter(r => /friendlies/.test(r.over)).length, mins: runs.map(r => r.t / 60).sort((a, b) => a - b)[n / 2].toFixed(1) };
}
const report = (ok, line) => { console.log((ok ? 'ok   ' : 'FAIL ') + line); if (!ok) process.exitCode = 1; };
const show = r => `wave ${r.mid} (range ${r.lo} to ${r.hi}, mean ${r.mean.toFixed(1)}), median game ${r.mins} min, ${r.strikes} lost to strikes, ${r.stuck} stuck`;
let decent;
const baseline = () => decent ??= crew('decent', 'smart');
for (const [name, lo, hi] of [['beginner', 3, 9], ['decent', 5, 16], ['expert', 9, 99]]) {
  if (only && only !== name) continue;
  const r = name === 'decent' ? baseline() : crew(name, 'smart'); report(r.mid >= lo && r.mid <= hi && !r.stuck, `${name} captain reaches ${show(r)}`);
}
// Neither pinging all the time nor never pinging should beat pinging only when there is nothing to hear.
// Nor should driving flat out, or staying on the surface, the whole time.
for (const extreme of ['always', 'never', 'racing', 'surfaced']) {
  if (only && only !== extreme) continue;
  const r = crew('decent', extreme); report(baseline().mid >= r.mid, `${extreme === 'racing' ? 'never stopping' : extreme === 'surfaced' ? 'living on the surface' : 'pinging ' + extreme} is no better than wave ${baseline().mid}: ${show(r)}`);
}
// No single refit should be a must, or a mistake. These captains hardly drive, so this says little about speed, noise and steering.
let plain;
for (const id of Object.keys(D.REFITS)) {
  if (only && only !== 'balance:' + id) continue;
  plain ??= crew('decent', 'smart', 'none', 60); const r = crew('decent', 'smart', id, 60), d = r.mean - plain.mean;
  report(Math.abs(d) <= 1.5 && !r.stuck, `${D.REFITS[id].name} is worth ${d >= 0 ? '+' : ''}${d.toFixed(2)} waves: ${show(r)}`);
}
