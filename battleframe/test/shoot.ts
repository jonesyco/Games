// Takes pictures of the game. Run: node test/shoot.ts [name...] and look in shots/.
import { chromium } from 'playwright-core';
const want = process.argv.slice(2), url = new URL('../../battleframe.html', import.meta.url).href;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const SCENES: Record<string, (p: any) => Promise<void>> = {
  menu: async p => { await p.waitForTimeout(700); },
  tanks: async p => { await p.click('[data-act=new]'); }, map: async p => { await p.click('[data-act=new]'); await p.click('[data-act=tank][data-v=goliath]'); },
  hangar: async p => { await p.click('[data-act=new]'); await p.click('[data-act=tank][data-v=goliath]'); await p.click('[data-act=hangar]'); },
  settings: async p => { await p.click('[data-act=settings]'); }, controls: async p => { await p.click('[data-act=controls]'); }, instant: async p => { await p.click('[data-act=instant]'); },
};
/** Puts enemies in front of you so there is something to see. */
const fight = (type: string, biome: string, boss?: string, slot = 0) => async (p: any) => {
  await p.evaluate(([type, biome, boss, slot]: any) => {
    const g = (window as any).battleframe; g.tank = type === 'recover' ? 'fighter' : boss ? 'goliath' : 'paladin'; g.launch({ type, biome, difficulty: 6, seed: 12, boss }, null); const w = g.world, u = w.player; u.armor = u.maxArmor = 5000; u.mitigation = .8;
    if (!boss) [['assault', -14, -45], ['heavy', 16, -60], ['scout', 2, -36], ['missile', 32, -85], ['drone', -22, -70]].forEach(([id, x, z]: any) => { const n = w.nav.nearest(u.pos.x + x, u.pos.z + z); w.spawnEnemy(id, { ...n, y: n.y + 2 }, true); }); else { const n = w.nav.nearest(u.pos.x, u.pos.z - 75); Object.assign(w.mission.units[0].pos, n); }
    g.input.read = () => { const t = w.lock.target ?? w.units.find((o: any) => o.team === 1 && !o.dead); if (t) { const c = w.centre(t), e = w.eye(u); g.input.yaw = Math.atan2(c.x - e.x, -(c.z - e.z)); g.input.pitch = Math.atan2(c.y - e.y, Math.hypot(c.x - e.x, c.z - e.z)); } return { forward: 0, strafe: Math.sin(w.time) * .4, steer: 0, yaw: g.input.yaw, pitch: g.input.pitch, fire: w.time > 1.2, boost: false, reload: false, slot }; };
  }, [type, biome, boss, slot]); await p.waitForTimeout(2600);
};
for (const [i, k] of ['desert', 'ice', 'volcano', 'moon', 'industrial', 'crystal'].entries()) SCENES[k] = fight(['eliminate', 'capture', 'generators', 'survive', 'defend', 'recover'][i], k, undefined, [0, 2, 4, 1, 6, 3][i]);
SCENES.wide = fight('escort', 'crystal', undefined, 3); SCENES.tall = fight('capture', 'ice', undefined, 1); const SIZE: Record<string, [number, number]> = { wide: [2560, 1080], tall: [800, 1100] };
SCENES.readme = async p => { await fight('defend', 'industrial', undefined, 0)(p); await p.evaluate(() => { const g = (window as any).battleframe, u = g.world.player; u.armor = u.maxArmor = 180; u.armor = 141; g.view.hud.says.length = 0; }); };
SCENES.warden = fight('boss', 'industrial', 'warden', 0); SCENES.leviathan = fight('boss', 'crystal', 'leviathan', 2);
await Promise.all((want.length ? want : Object.keys(SCENES)).map(async (n, i) => {
  await new Promise(r => setTimeout(r, i % 4 * 300)); const p = await b.newPage({ viewport: { width: SIZE[n]?.[0] ?? 1280, height: SIZE[n]?.[1] ?? 720 } }), errors: string[] = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); }); p.on('pageerror', e => errors.push(String(e.stack)));
  await p.goto(url); await p.waitForTimeout(500); try { await SCENES[n](p); await p.waitForTimeout(400); await p.screenshot({ path: `shots/${n}.png` }); } catch (e) { errors.push(String(e)); }
  const info = await p.evaluate(() => { const g = (window as any).battleframe, r = g?.view.renderer; return r && { calls: r.info.render.calls, tris: r.info.render.triangles, gpu: r.getContext().getParameter(r.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 7937) }; }); console.log(n, JSON.stringify(info), [...new Set(errors)].slice(0, 4).join('\n').slice(0, 900)); await p.close();
}));
await b.close();
