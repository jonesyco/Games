// Proves every level is solvable, and that its pulse limit is exactly the minimum.
// Run: node check-levels.mjs
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./phaseframe.html', import.meta.url), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const { LEVELS, TARGET, MIN_DIST, MAX_DIST, CAM_START, posOf, anchorOf, alignedFrom, flood } =
  new Function(core + '; return { LEVELS, TARGET, MIN_DIST, MAX_DIST, CAM_START, posOf, anchorOf, alignedFrom, flood };')();

// Evenly spread camera positions over every direction and zoom distance.
const cams = [], DIRS = 6000, DISTS = 20;
for (let i = 0; i < DIRS; i++) {
  const y = 1 - 2 * (i + .5) / DIRS, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  for (let j = 0; j < DISTS; j++) {
    const d = MIN_DIST + (MAX_DIST - MIN_DIST) * j / (DISTS - 1);
    cams.push([r * Math.cos(th) * d + TARGET[0], y * d + TARGET[1], r * Math.sin(th) * d + TARGET[2]]);
  }
}

// Fewest pulses to win from a set of charged nodes, or Infinity if it can't be done.
function fewest(level, views, start) {
  let frontier = [new Set(start)];
  const seen = new Set();
  for (let n = 1; frontier.length; n++) {
    const next = [];
    for (const charged of frontier) for (const view of views.keys()) {
      const res = flood(level, charged, new Set(view));
      if (res.won) return n;
      const more = new Set([...charged, ...res.gained]), key = [...more].sort().join();
      if (!seen.has(key)) { seen.add(key); next.push(more); }
    }
    frontier = next;
  }
  return Infinity;
}
const gains = (level, charged, view) => flood(level, new Set(charged), new Set(view)).gained.join();
const dist = c => Math.hypot(...c.map((v, i) => v - TARGET[i]));

// The idea behind each later level, as a list of [claim, holds].
const IDEAS = {
  'Afterimage': (l, views) => [
    ['the second relay cannot be charged first', [...views.keys()].every(v => !gains(l, ['S'], v).includes('R2'))],
    ['the first view is needed again at the end', flood(l, new Set(['S', 'R1', 'R2']), new Set('A')).won && !flood(l, new Set(['S', 'R1', 'R2']), new Set('B')).won],
  ],
  'Blind Spot': (l, views) => [
    ['only an empty view wins', [...views.keys()].every(v => flood(l, new Set(['S', 'R1', 'R2']), new Set(v)).won === (v === ''))],
  ],
  'Crossfire': (l, views, all) => {
    const ds = all.filter(c => alignedFrom(l, c).size === 3).map(dist);
    return [['all three pairs align, but only at middle distances', ds.length > 0 && Math.min(...ds) > MIN_DIST && Math.max(...ds) < MAX_DIST]];
  },
  'Detour': (l, views) => [
    ['the obvious relay can be charged first', gains(l, ['S'], 'A') === 'R1'],
    ['doing so leaves you a pulse short', fewest(l, views, ['S', 'R1']) === l.pulses],
  ],
  'Last Light': (l, views) => [
    ['four pairs, three relays, four pulses', Object.keys(l.phases).length === 4 && Object.values(l.nodes).filter(n => n[0] === 'relay').length === 3 && l.pulses === 4],
    ['every relay is needed', ['R1', 'R2', 'R3'].every(r => fewest({ ...l, links: l.links.filter(k => !k.slice(0, 2).includes(r)) }, views, ['S']) === Infinity)],
  ],
};
for (const name of Object.keys(IDEAS)) if (!LEVELS.some(l => l.name === name)) { console.log('FAIL missing level: ' + name); process.exitCode = 1; }

let failed = process.exitCode ?? 0, smallest = Infinity;
LEVELS.forEach((level, n) => {
  const views = new Map();
  for (const c of cams) {
    const key = [...alignedFrom(level, c)].sort().join('');
    const v = views.get(key) ?? { count: 0, cam: c };
    v.count++; views.set(key, v);
  }
  // Breadth-first over sets of charged relays: the first win uses the fewest pulses.
  // Among those, keep the route whose tightest view is easiest to find.
  let frontier = new Map([['S', { width: Infinity, route: [] }]]), best = null, count = 0;
  while (frontier.size && !best && count < 8) {
    count++;
    const next = new Map();
    for (const [key, st] of frontier) for (const [view, v] of views) {
      const charged = new Set(key.split(','));
      const res = flood(level, charged, new Set(view));
      const cand = { width: Math.min(st.width, v.count), route: [...st.route, { view: view || 'none', cam: v.cam }] };
      if (res.won) { if (!best || cand.width > best.width) best = cand; }
      else if (res.gained.length) {
        const k = [...charged, ...res.gained].sort().join();
        if (!next.has(k) || next.get(k).width < cand.width) next.set(k, cand);
      }
    }
    frontier = next;
  }

  const errors = [];
  // Later levels may not hide their views better than the first ten do.
  if (n < 10) smallest = Math.min(smallest, best?.width ?? Infinity);
  else {
    if (best && best.width < smallest) errors.push('solution view is smaller than in levels 1-10');
    for (const [claim, holds] of IDEAS[level.name]?.(level, views, cams) ?? []) if (!holds) errors.push('not true: ' + claim);
    for (const [a, b] of level.links) for (const id of Object.keys(level.nodes)) {
      if (id === a || id === b) continue;
      const p = posOf(level, a), d = posOf(level, b).map((v, i) => v - p[i]), q = posOf(level, id).map((v, i) => v - p[i]);
      const t = Math.max(0, Math.min(1, d.reduce((s, v, i) => s + v * q[i], 0) / d.reduce((s, v) => s + v * v, 0)));
      if (Math.hypot(...q.map((v, i) => v - t * d[i])) < .8) errors.push(`link ${a}-${b} runs through ${id}`);
    }
  }
  if (!best) errors.push('unsolvable');
  else if (count !== level.pulses) errors.push(`needs ${count} pulses but allows ${level.pulses}`);
  if (best && best.width < 15) errors.push('solution view is too small to find');
  if ([1, 1.25, 1.5].some(k => alignedFrom(level, CAM_START.map((v, i) => TARGET[i] + (v - TARGET[i]) * k)).size)) errors.push('something is already aligned at the start');
  const solids = [...Object.keys(level.nodes).map(id => [id, posOf(level, id)]),
                  ...Object.keys(level.phases).map(id => [id + ' anchor', anchorOf(level, id)])];
  solids.forEach(([a, p], i) => solids.slice(i + 1).forEach(([b, q]) => {
    if (Math.hypot(...p.map((v, k) => v - q[k])) < 1.2) errors.push(`${a} overlaps ${b}`);
  }));
  for (const [a, b, ...cs] of level.links)
    for (const id of [a, b, ...cs.map(c => c.replace('!', ''))]) if (!level.nodes[id]) errors.push(`unknown node ${id}`);

  failed += errors.length;
  const pct = best ? (100 * best.width / cams.length).toFixed(3) : '-';
  console.log(`${errors.length ? 'FAIL' : 'ok  '} ${n + 1}. ${level.name}: ${count} pulse(s), views ${best?.route.map(r => r.view).join(' > ')}, tightest view ${pct}%${errors.length ? ' | ' + errors.join('; ') : ''}`);
  if (process.argv.includes('--solutions')) console.log('   ' + JSON.stringify(best?.route.map(r => r.cam.map(v => +v.toFixed(2)))));
});
process.exit(failed ? 1 : 0);
