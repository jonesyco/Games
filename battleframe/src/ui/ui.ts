// UIManager: every screen outside the cockpit. Screens are plain HTML; each button names an action that GameStateManager carries out.
import { BIOMES, BIOME_IDS } from '../config/biomes.ts';
import { ENEMIES } from '../config/enemies.ts';
import { MISSIONS, MISSION_TYPES } from '../config/missions.ts';
import { TANKS, TANK_IDS, type TankId } from '../config/tanks.ts';
import { MARK, UPGRADES, type PlayerStats } from '../config/upgrades.ts';
import { PLAYER_WEAPONS, WEAPONS } from '../config/weapons.ts';
import { available, COLUMNS, markCost, repairCost, statsFor, upgradeCost, type Campaign, type CampaignNode } from '../sim/campaign.ts';
import type { MissionSpec } from '../sim/missions.ts';
import type { Stats } from '../sim/types.ts';
import { ACTIONS, keyName, type Action, type Settings } from '../game/settings.ts';

export type Act = (name: string, value: string, el: HTMLElement) => void;
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');
const btn = (act: string, label: string, o: { v?: string; cls?: string; off?: boolean; title?: string } = {}) => `<button data-act="${act}" data-v="${o.v ?? ''}" class="${o.cls ?? ''}" ${o.off ? 'disabled' : ''} ${o.title ? `title="${o.title}"` : ''}>${label}</button>`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pips = (n: number, of: number) => `<span class="pips" aria-label="${n} of ${of}">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const danger = (d: number) => `<span class="danger" aria-label="Difficulty ${d} of 10">${Array.from({ length: 10 }, (_, i) => `<i class="${i < d ? d > 7 ? 'hi' : d > 4 ? 'mid' : 'lo' : ''}"></i>`).join('')}</span>`;

export class UIManager {
  private readonly root: HTMLElement; selected = -1; screen = '';
  constructor(root: HTMLElement, act: Act, hover: () => void) {
    this.root = root;
    root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (b && !(b as HTMLButtonElement).disabled) act(b.dataset.act!, b.dataset.v ?? '', b); });
    root.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.dataset.set) act('set', i.type === 'checkbox' ? String(i.checked) : i.value, i); });
    root.addEventListener('mouseover', e => { const b = (e.target as HTMLElement).closest('button'); if (b && !b.contains(e.relatedTarget as Node) && !b.disabled) hover(); });
  }
  private show(screen: string, html: string, cls = '') {
    const same = this.screen === screen, scroll = this.root.querySelector('.scroll')?.scrollTop ?? 0, el = document.activeElement as HTMLElement | null, key = same && el?.dataset?.act ? `[data-act="${el.dataset.act}"][data-v="${el.dataset.v ?? ''}"]` : '';
    this.screen = screen; this.root.className = 'open ' + cls; this.root.innerHTML = html; if (same) { const s = this.root.querySelector('.scroll'); if (s) s.scrollTop = scroll; }
    const to = (key && this.root.querySelector<HTMLElement>(key + ':not(:disabled)')) || this.root.querySelector<HTMLElement>('[data-first]') || this.root.querySelector<HTMLElement>('button:not(:disabled)'); to?.focus({ preventScroll: same });
  }
  hide() { this.screen = ''; this.root.className = ''; this.root.innerHTML = ''; }

  main(save: Campaign | null) {
    const c = save && !save.won ? save : null;
    this.show('main', `<div class="home"><h1>Battle<b>Frame</b></h1><p class="tag">One hover tank. One way through.</p><nav>
      ${btn('continue', c ? `CONTINUE CAMPAIGN<small>${c.totals.missions} missions done, ${c.salvage} salvage</small>` : 'CONTINUE CAMPAIGN<small>No campaign in progress</small>', { off: !c, cls: c ? 'big' : '' })}
      ${btn('new', 'START CAMPAIGN', { cls: c ? '' : 'big' })}${btn('instant', 'INSTANT ACTION')}${btn('settings', 'SETTINGS')}${btn('controls', 'CONTROLS')}${btn('exit', 'EXIT')}</nav></div>`, 'side');
    if (c) this.root.querySelector<HTMLElement>('[data-act="continue"]')?.focus(); else this.root.querySelector<HTMLElement>('[data-act="new"]')?.focus();
  }
  confirm(title: string, text: string, yes: string, act: string, back: string) { this.show('confirm', `<div class="card small"><h2>${title}</h2><p>${text}</p><div class="row">${btn(act, yes, { cls: 'warn' })}${btn(back, 'GO BACK')}</div></div>`); }

  /** Pictures of the tanks, by id. */
  pictures: Record<string, string> = {};
  tanks() {
    const all = TANK_IDS.map(id => TANKS[id]), best = (f: (t: typeof all[number]) => number) => Math.max(...all.map(f)), bars: [string, (t: typeof all[number]) => number][] = [['Armor', t => t.stats.armor], ['Shield', t => t.stats.shield * t.stats.shieldRegen], ['Speed', t => t.stats.speed], ['Acceleration', t => t.stats.accel], ['Turret', t => t.turret]];
    this.show('tanks', `<div class="card tanks"><h2>CHOOSE YOUR TANK</h2><p>You keep it for the whole campaign. Any tank can buy any weapon or upgrade.</p><div class="trio">${all.map(t => `<section style="--c:${css(t.color)}"><img src="${this.pictures[t.id] ?? ''}" alt=""><h3>${t.name}</h3><p class="role">${t.role}</p><p>${t.blurb}</p><dl>${bars.map(([n, f]) => `<dt>${n}</dt><dd><i style="width:${Math.round(f(t) / best(f) * 100)}%"></i></dd>`).join('')}</dl><p class="dim">Starts with ${t.weapons.map(w => WEAPONS[w].name).join(' and ')}</p>${btn('tank', `TAKE THE ${t.name.toUpperCase()}`, { v: t.id, cls: 'big' })}</section>`).join('')}</div><div class="row">${btn('menu', 'MAIN MENU')}</div></div>`);
    this.root.querySelector<HTMLElement>('[data-v="paladin"]')?.focus({ preventScroll: true });
  }

  map(c: Campaign) {
    const open = available(c), ids = new Set(open.map(n => n.id)); if (!ids.has(this.selected)) this.selected = open[0]?.id ?? -1; const at = (n: CampaignNode) => ({ x: (n.col + .5) / COLUMNS * 100, y: 10 + n.row * 19 + (n.col % 2 ? 4 : 0) });
    const taken = new Set<string>(); { let prev = -1; for (const id of c.done) { const from = c.nodes[id].optional ? c.nodes.find(n => n.links.includes(id))!.id : prev; if (from >= 0) taken.add(`${from}-${id}`); if (!c.nodes[id].optional) prev = id; } }
    const lines = c.nodes.flatMap(n => n.links.map(i => { const a = at(n), b = at(c.nodes[i]), cls = taken.has(`${n.id}-${i}`) ? 'done' : n.id === c.at && ids.has(i) ? 'open' : ''; return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${cls} ${c.nodes[i].optional ? 'opt' : ''}" vector-effect="non-scaling-stroke"/>`; })).join('');
    const nodes = c.nodes.map(n => { const p = at(n), state = c.done.includes(n.id) ? 'done' : ids.has(n.id) ? 'open' : 'shut', m = MISSIONS[n.type]; return `<button data-act="pick" data-v="${n.id}" class="hex ${state} ${n.type === 'boss' ? 'boss' : ''} ${n.optional ? 'opt' : ''} ${n.id === this.selected ? 'sel' : ''}" style="left:${p.x}%;top:${p.y}%;--c:${css(BIOMES[n.biome].line)}" aria-label="${n.name}, ${m.name}, difficulty ${n.difficulty}, ${{ done: 'completed', open: 'available', shut: 'not reachable yet' }[state]}"><span>${state === 'done' ? '✓' : m.icon}</span></button>`; }).join('');
    const n = c.nodes[this.selected], s = statsFor(c.levels, c.tank);
    this.show('map', `<div class="page"><header><h2>CAMPAIGN MAP</h2><div class="money">${c.salvage} <small>salvage</small></div></header>
      <div class="maprow"><div class="mapwrap"><div class="map"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div></div>${n ? this.brief(c, n, ids.has(n.id)) : ''}</div>
      <footer><span class="hull">${TANKS[c.tank].name}: armor ${Math.round(c.armor)} / ${Math.round(s.armor)}</span><span class="legend">Dashed hexes are side missions: harder, better paid, and they don't use up your move.</span>${btn('hangar', 'UPGRADES')}${btn('settings', 'SETTINGS')}${btn('menu', 'MAIN MENU')}</footer></div>`);
  }
  private brief(c: Campaign, n: CampaignNode, open: boolean) {
    const m = MISSIONS[n.type], b = BIOMES[n.biome], done = c.done.includes(n.id);
    return `<aside style="--c:${css(b.line)}"><h3>${n.name}</h3><p class="kind">${m.icon} ${n.boss ? ENEMIES[n.boss].name : m.name}${n.optional ? ' (side mission)' : ''}</p><p>${n.boss ? ENEMIES[n.boss].blurb : m.brief}</p>
      <dl><dt>Difficulty</dt><dd>${danger(n.difficulty)}</dd><dt>Reward</dt><dd class="good">${n.reward} salvage</dd><dt>Terrain</dt><dd>${b.name}</dd><dt>Hazard</dt><dd>${b.hazardName}. <small>${b.hazardText}</small></dd></dl>
      ${done ? '<p class="good">Completed</p>' : btn('launch', 'LAUNCH', { off: !open, cls: 'big', v: String(n.id) }) + (open ? '' : '<p class="dim">Not reachable from where you are.</p>')}</aside>`;
  }

  hangar(c: Campaign) {
    const s = statsFor(c.levels, c.tank), fix = repairCost(c), can = (k: number | null) => k !== null && k <= c.salvage;
    const guns = PLAYER_WEAPONS.map(id => { const w = WEAPONS[id], own = c.owned.includes(id), on = c.equipped.includes(id), mk = c.marks[id] ?? 1, k = markCost(c, id), dmg = w.damage * (1 + MARK.damage * (mk - 1)) * w.salvo;
      return `<div class="item ${on ? 'on' : ''} ${own ? '' : 'shut'}" style="--c:${css(w.color)}"><h4>${w.name}${own ? pips(mk, MARK.max) : ''}</h4><p>${w.blurb}</p><p class="nums">${Math.round(dmg)}${w.kind === 'beam' ? '/s' : ''} damage · ${w.range} m${Number.isFinite(w.reserve) ? ` · ${Math.round(w.reserve * s.ammo) + w.mag} shots` : ''}</p><div class="row">
        ${own ? btn('fit', on ? 'REMOVE' : 'FIT', { v: id, off: on && c.equipped.length === 1 }) + (k === null ? '<span class="dim">Fully improved</span>' : btn('mark', `IMPROVE ${k}`, { v: id, off: !can(k), title: `+${Math.round(MARK.damage * 100)}% damage, +${Math.round(MARK.draw * 100)}% energy and heat` })) : btn('buygun', `BUY ${w.cost}`, { v: id, off: !can(w.cost) })}</div></div>`; }).join('');
    const ups = (['Hull', 'Shields', 'Drive', 'Systems'] as const).map(g => `<h3>${g}</h3><div class="grid">${UPGRADES.filter(u => u.group === g).map(u => { const l = c.levels[u.id] ?? 0, k = upgradeCost(c, u.id); return `<div class="item ${l ? 'on' : ''}"><h4>${u.name}${pips(l, u.costs.length)}</h4><p class="good">${u.gains}</p><p class="bad">${u.price}</p><div class="row">${k === null ? '<span class="dim">Fully upgraded</span>' : btn('upgrade', `BUY ${k}`, { v: u.id, off: !can(k) })}</div></div>`; }).join('')}</div>`).join('');
    const row = (n: string, k: keyof PlayerStats, f = (x: number) => String(Math.round(x))) => `<dt>${n}</dt><dd>${f(s[k])}</dd>`, pc = (x: number) => Math.round(x * 100) + '%';
    this.show('hangar', `<div class="page"><header><h2>UPGRADES</h2><div class="money">${c.salvage} <small>salvage</small></div></header><div class="scroll hangar"><section><h3>Weapons <small>${c.equipped.length} of ${s.slots} slots used. Fitting one more swaps out the last.</small></h3><div class="grid">${guns}</div>${ups}</section>
      <aside><h3>Your ${TANKS[c.tank].name}</h3><dl><dt>Armor</dt><dd>${Math.round(c.armor)} / ${Math.round(s.armor)}</dd>${row('Shield', 'shield')}${row('Recharge', 'shieldRegen', x => x.toFixed(1) + '/s')}${row('Speed', 'speed', x => Math.round(x * 3.6) + ' km/h')}${row('Energy', 'energy')}${row('Cooling', 'cooling', x => x.toFixed(1) + '/s')}${row('Missile lock', 'lockTime', x => x.toFixed(2) + ' s')}${row('Radar', 'radar', x => Math.round(x) + ' m')}${row('Ammunition', 'ammo', pc)}${row('Damage reduction', 'mitigation', pc)}${row('EMP resistance', 'empResist', pc)}</dl>
      ${fix > 0 ? btn('repair', `REPAIR ARMOR ${fix}`, { off: !can(fix), cls: 'big' }) : '<p class="good">Armor is intact</p>'}<h3>Fitted</h3><ol>${c.equipped.map(id => `<li style="color:${css(WEAPONS[id].color)}">${WEAPONS[id].name}</li>`).join('')}</ol></aside></div><footer>${btn('map', 'CAMPAIGN MAP', { cls: 'big' })}${btn('menu', 'MAIN MENU')}</footer></div>`);
  }

  instant(s: MissionSpec, tank: TankId) {
    const pick = (key: string, list: readonly [string, string][], now: string) => `<div class="choices" role="group">${list.map(([v, l]) => `<button data-act="choose" data-v="${key}:${v}" class="${v === now ? 'on' : ''}" aria-pressed="${v === now}">${l}</button>`).join('')}</div>`;
    this.show('instant', `<div class="card wide"><h2>INSTANT ACTION</h2><p>One battle with all eight weapons and a tank to match the difficulty.</p><h3>Tank</h3>${pick('tank', TANK_IDS.map(t => [t, `${TANKS[t].name} (${['light', 'medium', 'heavy'][TANK_IDS.indexOf(t)]})`]), tank)}<h3>Mission</h3>${pick('type', [...MISSION_TYPES.filter(t => t !== 'boss').map(t => [t, MISSIONS[t].name] as [string, string]), ['warden', 'Boss: Warden'], ['leviathan', 'Boss: Leviathan']], s.type === 'boss' ? s.boss! : s.type)}<p class="dim">${s.type === 'boss' ? ENEMIES[s.boss!].blurb : MISSIONS[s.type].brief}</p>
      <h3>Terrain</h3>${pick('biome', BIOME_IDS.map(b => [b, BIOMES[b].name]), s.biome)}<p class="dim">${BIOMES[s.biome].hazardName}. ${BIOMES[s.biome].hazardText}</p><h3>Difficulty</h3>${pick('difficulty', Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)]), String(s.difficulty))}<div class="row">${btn('go', 'LAUNCH', { cls: 'big' })}${btn('menu', 'MAIN MENU')}</div></div>`);
  }

  settings(s: Settings) {
    const slide = (k: keyof Settings, label: string, lo: number, hi: number, step: number, f: (x: number) => string) => `<label><span>${label}</span><input type="range" data-set="${k}" min="${lo}" max="${hi}" step="${step}" value="${s[k]}"><output>${f(s[k] as number)}</output></label>`, pc = (x: number) => Math.round(x * 100) + '%';
    const list = (k: keyof Settings, label: string, o: [string, string][]) => `<label><span>${label}</span><select data-set="${k}">${o.map(([v, l]) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select><output></output></label>`, tick = (k: keyof Settings, label: string) => `<label><span>${label}</span><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><output></output></label>`;
    this.show('settings', `<div class="card wide"><h2>SETTINGS</h2><div class="scroll form"><h3>Picture</h3>${list('resolution', 'Resolution', [['native', 'Native'], ['1440', '1440p'], ['1080', '1080p'], ['900', '900p'], ['720', '720p'], ['540', '540p']])}${tick('fullscreen', 'Fullscreen')}${list('quality', 'Graphics quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}${slide('fov', 'Field of view', 60, 110, 1, x => x + '°')}${slide('shake', 'Camera shake', 0, 1.5, .05, pc)}
      <h3>Controls</h3>${slide('sensitivity', 'Mouse sensitivity', .2, 3, .05, x => x.toFixed(2))}${tick('invert', 'Invert up and down')}${tick('hullFollows', 'Hull turns to follow your aim')}<h3>Sound</h3>${slide('master', 'Master', 0, 1, .01, pc)}${slide('music', 'Music', 0, 1, .01, pc)}${slide('effects', 'Effects', 0, 1, .01, pc)}${slide('interface', 'Interface', 0, 1, .01, pc)}</div><div class="row">${btn('back', 'DONE', { cls: 'big' })}${btn('controls', 'KEY BINDINGS')}${btn('defaults', 'RESET TO DEFAULTS')}</div></div>`);
  }
  controls(s: Settings, waiting: Action | null) {
    this.show('controls', `<div class="card wide"><h2>CONTROLS</h2><p>${waiting ? `<b>Press a key, button or wheel for "${ACTIONS[waiting]}".</b> Escape cancels.` : 'The mouse turns the turret. Choose an action to change its key.'}</p><div class="scroll form">${(Object.keys(ACTIONS) as Action[]).map(a => `<label class="key"><span>${ACTIONS[a]}</span><button data-act="rebind" data-v="${a}" class="${waiting === a ? 'on' : ''}">${waiting === a ? 'press…' : keyName(s.keys[a])}</button></label>`).join('')}<label class="key"><span>Weapons 1 to 8</span><kbd>1 – 8</kbd></label><label class="key"><span>Aim without a mouse</span><kbd>Arrow keys</kbd></label><label class="key"><span>Fire without a mouse</span><kbd>Space</kbd></label><label class="key"><span>Pause</span><kbd>Esc</kbd></label></div><div class="row">${btn('back', 'DONE', { cls: 'big' })}${btn('defaultkeys', 'RESET KEYS')}</div></div>`);
  }
  pause(status: string, campaign: boolean) { this.show('pause', `<div class="card small"><h2>PAUSED</h2><p>${status}</p><nav>${btn('resume', 'RESUME', { cls: 'big' })}${btn('settings', 'SETTINGS')}${btn('restart', 'RESTART MISSION')}${btn('quit', 'RETURN TO MAIN MENU')}</nav>${campaign ? '<p class="dim">Leaving gives up this mission. Your campaign is saved.</p>' : ''}</div>`); }
  private table(s: Stats) { return `<dl class="stats"><dt>Time</dt><dd>${clock(s.time)}</dd><dt>Vehicles destroyed</dt><dd>${s.kills}</dd><dt>Accuracy</dt><dd>${s.shots ? Math.min(100, Math.round(s.hits / s.shots * 100)) : 0}%</dd><dt>Damage dealt</dt><dd>${Math.round(s.dealt)}</dd><dt>Damage taken</dt><dd>${Math.round(s.taken)}</dd></dl>`; }
  complete(reason: string, s: Stats, o: { earned: number; reward: number; total: number } | null) { this.show('complete', `<div class="card small"><h2 class="good">MISSION COMPLETE</h2><p>${reason}.</p>${this.table(s)}${o ? `<dl class="stats"><dt>Mission reward</dt><dd>${o.reward}</dd><dt>Salvaged in battle</dt><dd>${o.earned - o.reward}</dd><dt><b>Salvage now</b></dt><dd class="good"><b>${o.total}</b></dd></dl><nav>${btn('hangar', 'UPGRADES', { cls: 'big' })}${btn('map', 'CAMPAIGN MAP')}</nav>` : `<nav>${btn('retry', 'PLAY AGAIN', { cls: 'big' })}${btn('instant', 'INSTANT ACTION')}${btn('menu', 'MAIN MENU')}</nav>`}</div>`); }
  failed(reason: string, s: Stats, campaign: boolean) { this.show('failed', `<div class="card small"><h2 class="bad">MISSION FAILED</h2><p>${reason}.</p>${this.table(s)}<nav>${btn('retry', 'RETRY', { cls: 'big' })}${campaign ? btn('map', 'RETURN TO CAMPAIGN') : btn('instant', 'INSTANT ACTION') + btn('menu', 'MAIN MENU')}</nav></div>`); }
  victory(c: Campaign) { this.show('victory', `<div class="card small"><h2 class="good">THE NETWORK IS DOWN</h2><p>The Leviathan is scrap, and the way through is open. Campaign complete.</p><dl class="stats"><dt>Missions won</dt><dd>${c.totals.missions}</dd><dt>Missions lost</dt><dd>${c.totals.failures}</dd><dt>Vehicles destroyed</dt><dd>${c.totals.kills}</dd><dt>Time in battle</dt><dd>${clock(c.totals.time)}</dd></dl><nav>${btn('new!', 'NEW CAMPAIGN', { cls: 'big' })}${btn('menu', 'MAIN MENU')}</nav></div>`); }
  off() { this.show('off', `<div class="card small"><h2>POWERED DOWN</h2><p>Your progress is saved. You can close this tab.</p><nav>${btn('menu', 'POWER UP')}</nav></div>`, 'black'); }
}
