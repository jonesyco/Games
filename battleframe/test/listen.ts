// Records what really leaves the game's mixer and prints how loud each gun is. Run: node test/listen.ts [other build.html]
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const files = [resolve(import.meta.dirname, '../../battleframe.html'), ...process.argv.slice(2).map(f => resolve(f))], b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(files.map(async f => {
  const p = await b.newPage(), errors: string[] = []; p.on('pageerror', e => errors.push(e.message));
  // Tap whatever is wired to the speakers.
  await p.addInitScript(() => { const old = AudioNode.prototype.connect as any; (AudioNode.prototype as any).connect = function (to: any, ...a: any[]) { if (to instanceof AudioDestinationNode) { const n = this.context.createAnalyser(); n.fftSize = 32768; old.call(this, n); (window as any).tap = n; } return old.call(this, to, ...a); }; });
  await p.goto(pathToFileURL(f).href); await p.waitForTimeout(2500); await p.click('[data-act=instant]'); await p.click('[data-act=go]'); await p.waitForTimeout(500);
  const rows = await p.evaluate(async () => {
    const g = (window as any).battleframe, tap = (window as any).tap as AnalyserNode, d = new Float32Array(tap.fftSize), wait = (ms: number) => new Promise(r => setTimeout(r, ms)), db = (v: number) => (20 * Math.log10(v + 1e-9)).toFixed(1).padStart(6), rows: string[] = [];
    g.world.director.endless = 0; g.world.director.update = () => {}; g.world.units.filter((u: any) => u.team === 1).forEach((u: any) => { u.dead = true; });
    const measure = () => { tap.getFloatTimeDomainData(d); let peak = 0, at = 0; d.forEach((v, i) => { if (Math.abs(v) > peak) { peak = Math.abs(v); at = i; } }); const rms = (a: number, n: number) => { let e = 0, m = 0; for (let i = Math.max(0, a); i < Math.min(d.length, a + n); i++) { e += d[i] ** 2; m++; } return Math.sqrt(e / Math.max(1, m)); }, sr = tap.context.sampleRate;
      let y = 0, e = 0; const k = 1 - Math.exp(-2 * Math.PI * 250 / sr); for (let i = Math.max(0, at - 200); i < Math.min(d.length, at + sr * .1); i++) { y += (d[i] - y) * k; e += (d[i] - y) ** 2; } return { peak, hit: rms(at - 200, sr * .1), tail: rms(at + sr * .3, sr * .15), small: Math.sqrt(e / (sr * .1)) }; };
    await wait(1200); const q = measure(); rows.push(`  engine and music    peak ${db(q.peak)}  level ${db(q.hit)}`);
    for (const k of ['pulse', 'plasma', 'missile', 'rocket', 'emp', 'rail', 'shock', 'boom', 'kill', 'armorHit']) { g.audio.play(k); await wait(560); const m = measure(); rows.push(`  ${k.padEnd(18)}  peak ${db(m.peak)}  first 0.1 s ${db(m.hit)}  on small speakers ${db(m.small)}  tail ${db(m.tail)}`); await wait(1300); }
    let top = 0; for (let i = 0; i < 24; i++) { g.audio.play('pulse'); if (i % 8 === 0) g.audio.play('kill', { x: g.world.player.pos.x + 30, y: 0, z: g.world.player.pos.z }); if (i % 6 === 0) g.audio.play('plasma'); await wait(125); top = Math.max(top, measure().peak); } rows.push(`  everything at once  peak ${db(top)}`); return rows;
  });
  console.log([`${f}  (decibels, 0 is the most a speaker can take)`, ...rows, ...errors].join('\n'));
}));
await b.close();
