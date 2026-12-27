// GameStateManager: which screen or battle is running, and what every button does.
import { Rand } from '../core/math.ts';
import { World } from '../sim/world.ts';
import { buyMark, buyUpgrade, buyWeapon, failMission, finishMission, instantLoadout, loadoutFor, newCampaign, repair, toggleWeapon, type Campaign, type CampaignNode } from '../sim/campaign.ts';
import type { MissionSpec } from '../sim/missions.ts';
import { BIOME_IDS } from '../config/biomes.ts';
import { TANKS, TANK_IDS, type TankId } from '../config/tanks.ts';
import { AudioManager } from '../audio/audio.ts';
import { Hud } from '../render/hud.ts';
import { View } from '../render/view.ts';
import { UIManager } from '../ui/ui.ts';
import { PlayerController } from './input.ts';
import { saves } from './save.ts';
import { bind, DEFAULTS, keyName, loadSettings, saveSettings, type Action, type Settings } from './settings.ts';

export type Mode = 'menu' | 'play' | 'ending' | 'paused';
const STEP = 1 / 60;

export class GameStateManager {
  mode: Mode = 'menu'; settings: Settings = loadSettings(); campaign: Campaign | null = saves.load(); world!: World;
  readonly view: View; readonly ui: UIManager; readonly input: PlayerController; readonly audio: AudioManager;
  private node: CampaignNode | null = null; private spec: MissionSpec = { type: 'eliminate', biome: 'desert', difficulty: 3, seed: 1 }; private choice: MissionSpec = { type: 'eliminate', biome: 'desert', difficulty: 3, seed: 1 };
  private backTo: () => void = () => this.menu(); private endT = 0; private tank: TankId = 'paladin'; private failures = 0; private backdrop!: World;

  constructor(canvas: HTMLCanvasElement, hud: HTMLCanvasElement, screens: HTMLElement) {
    this.audio = new AudioManager(this.settings); this.view = new View(canvas, new Hud(hud), this.settings); this.input = new PlayerController(canvas, () => this.settings);
    this.ui = new UIManager(screens, (a, v, el) => this.act(a, v, el), () => this.audio.play('hover')); this.input.onPause = () => this.pause();
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => this.audio.wake(), true);
    addEventListener('resize', () => this.view.apply(this.settings));
    // Escape or the browser can leave fullscreen without asking, so keep the setting honest.
    document.addEventListener('fullscreenchange', () => { this.settings.fullscreen = !!document.fullscreenElement; saveSettings(this.settings); if (this.ui.screen === 'settings') this.ui.settings(this.settings); });
    const shots = View.portrait(TANK_IDS.map(id => ({ id, color: TANKS[id].color }))); TANK_IDS.forEach((id, i) => { this.ui.pictures[id] = shots[i]; });
    this.settings.fullscreen = false; this.makeBackdrop(); this.menu();
  }
  /** A quiet landscape with a few patrols, to look at behind the menus. */
  private makeBackdrop() {
    const r = new Rand(Date.now()), w = new World({ type: 'survive', biome: r.pick(BIOME_IDS), difficulty: 3, seed: r.int(1, 1e6) }, instantLoadout()); w.director.endless = 0; w.mission.clock = Infinity; w.player.pos.x = 1e4;
    for (const [id, x, z] of [['assault', 30, 10], ['scout', -25, 30], ['heavy', 5, -35], ['drone', -10, 0]] as const) { const p = w.nav.nearest(x, z); w.spawnEnemy(id, { ...p, y: p.y + 2 }, false); } this.world = this.backdrop = w;
  }

  // ── Screens ──
  menu() { this.leave(); this.world = this.backdrop; this.backTo = () => this.menu(); this.ui.main(this.campaign); }
  private leave() { this.mode = 'menu'; this.audio.playing = false; this.input.stop(); this.node = null; }
  private map() { this.leave(); if (!this.campaign) return this.menu(); this.backTo = () => this.map(); if (this.campaign.won) this.ui.victory(this.campaign); else this.ui.map(this.campaign); }
  private save() { if (this.campaign) saves.save(this.campaign); }

  private launch(spec: MissionSpec, node: CampaignNode | null) {
    this.node = node; this.spec = spec; this.world = new World(spec, node ? loadoutFor(this.campaign!) : instantLoadout(spec.difficulty, this.tank)); this.view.load(this.world); this.view.warm(); this.ui.hide(); this.mode = 'play'; this.audio.playing = true; this.input.start(this.world); this.backTo = () => this.showPause();
    this.world.emit({ t: 'say', text: `${this.world.terrain.biome.hazardName}: ${this.world.terrain.biome.hazardText}`, tone: 'info' });
  }
  private start(id: number) { const n = this.campaign!.nodes[id]; this.failures = 0; this.launch(n, n); }
  pause() { if (this.mode !== 'play') return; this.mode = 'paused'; this.audio.playing = false; this.input.stop(); this.showPause(); }
  private showPause() { this.ui.pause(this.world.mission.status, !!this.node); }
  private resume() { this.ui.hide(); const { yaw, pitch } = this.input; this.mode = 'play'; this.audio.playing = true; this.input.start(this.world); this.input.yaw = yaw; this.input.pitch = pitch; }

  private finish() {
    const w = this.world, m = w.mission, n = this.node, c = this.campaign, won = m.state === 'won'; this.input.stop(); this.audio.playing = false; this.mode = 'menu'; this.backTo = () => (n ? this.map() : this.menu());
    if (!n || !c) { if (won) this.ui.complete(m.reason, w.stats, null); else this.ui.failed(m.reason, w.stats, false); return; }
    if (!won) { failMission(c, w.stats); this.save(); this.ui.failed(m.reason, w.stats, true); return; }
    const earned = finishMission(c, n, w.stats, w.player.armor); this.save(); if (c.won) this.ui.victory(c); else this.ui.complete(m.reason, w.stats, { earned, reward: n.reward, total: c.salvage });
  }

  // ── Buttons ──
  act(name: string, value: string, el: HTMLElement) {
    const c = this.campaign, buy = (ok: boolean) => { this.audio.play(ok ? 'buy' : 'deny'); this.save(); this.ui.hangar(c!); };
    if (!['set', 'upgrade', 'buygun', 'mark', 'repair'].includes(name)) this.audio.play('click');
    switch (name) {
      case 'continue': case 'map': return this.map();
      case 'new': if (c && !c.won && c.at >= 0) return this.ui.confirm('START AGAIN?', 'You have a campaign in progress. Starting a new one replaces it.', 'START NEW CAMPAIGN', 'new!', 'menu'); return this.ui.tanks();
      case 'new!': return this.ui.tanks();
      case 'tank': return this.begin(value as TankId);
      case 'menu': return this.menu();
      case 'pick': this.ui.selected = +value; return this.ui.map(c!);
      case 'launch': return this.start(+value);
      case 'hangar': this.leave(); this.backTo = () => this.ui.hangar(this.campaign!); return this.ui.hangar(c!);
      case 'upgrade': return buy(buyUpgrade(c!, value)); case 'buygun': return buy(buyWeapon(c!, value)); case 'mark': return buy(buyMark(c!, value)); case 'repair': return buy(repair(c!));
      case 'fit': toggleWeapon(c!, value); this.save(); return this.ui.hangar(c!);
      case 'instant': this.leave(); this.world = this.backdrop; this.backTo = () => this.ui.instant(this.choice, this.tank); return this.ui.instant(this.choice, this.tank);
      case 'choose': { const [k, v] = value.split(':'); if (k === 'type') { const boss = v === 'warden' || v === 'leviathan'; this.choice = { ...this.choice, type: boss ? 'boss' : v as MissionSpec['type'], boss: boss ? v : undefined }; } else if (k === 'tank') this.tank = v as TankId; else if (k === 'biome') this.choice.biome = v as MissionSpec['biome']; else this.choice.difficulty = +v; return this.ui.instant(this.choice, this.tank); }
      case 'go': return this.launch({ ...this.choice, seed: Math.floor(Math.random() * 1e9) }, null);
      case 'resume': return this.resume();
      // Trying again changes the map a little, so a hard draw isn't a dead end.
      case 'retry': return this.launch({ ...this.spec, seed: this.spec.seed + ++this.failures * 31 }, this.node ?? null);
      case 'restart': return this.launch(this.spec, this.node);
      case 'quit': return this.menu();
      case 'settings': return this.ui.settings(this.settings);
      case 'controls': return this.ui.controls(this.settings, null);
      case 'back': return this.backTo();
      case 'defaults': { const keys = this.settings.keys; this.settings = { ...structuredClone(DEFAULTS), keys, fullscreen: this.settings.fullscreen }; this.applySettings(); return this.ui.settings(this.settings); }
      case 'defaultkeys': this.settings.keys = { ...DEFAULTS.keys }; saveSettings(this.settings); return this.ui.controls(this.settings, null);
      case 'rebind': this.ui.controls(this.settings, value as Action); this.input.capture = code => { if (code) bind(this.settings, value as Action, code); saveSettings(this.settings); this.ui.controls(this.settings, null); }; return;
      case 'exit': this.leave(); this.save(); window.close(); return this.ui.off();
      case 'set': return this.change(el as HTMLInputElement, value);
    }
  }
  private begin(tank: TankId) { this.campaign = newCampaign(Math.floor(Math.random() * 2 ** 30), tank); this.ui.selected = -1; this.save(); this.map(); }
  private change(el: HTMLInputElement, value: string) {
    const k = el.dataset.set as keyof Settings, s = this.settings as any; s[k] = el.type === 'checkbox' ? value === 'true' : el.type === 'range' ? +value : value;
    const out = el.parentElement!.querySelector('output'); if (el.type === 'range' && out) out.textContent = k === 'fov' ? value + '°' : k === 'sensitivity' ? (+value).toFixed(2) : Math.round(+value * 100) + '%';
    if (k === 'fullscreen') { if (s.fullscreen) document.documentElement.requestFullscreen().catch(() => { s.fullscreen = false; el.checked = false; }); else if (document.fullscreenElement) void document.exitFullscreen(); }
    if (k === 'effects' || k === 'master') this.audio.play('pulse'); if (k === 'interface') this.audio.play('click'); this.applySettings();
  }
  private applySettings() { saveSettings(this.settings); this.audio.apply(this.settings); this.view.apply(this.settings); }

  // ── Every frame ──
  frame(dt: number) {
    const w = this.world, live = this.mode === 'play' || this.mode === 'ending', menu = w === this.backdrop;
    if (live) {
      const input = this.input.read(w, dt), n = Math.max(1, Math.ceil(dt / STEP - .01));
      // Each press counts once, however many steps this frame needs.
      for (let i = 0; i < n; i++) w.step(dt / n, i ? { ...input, reload: false, slot: -1 } : input);
      if (this.mode === 'play' && w.mission.state !== 'active') { this.mode = 'ending'; this.endT = w.mission.state === 'won' ? 2.6 : 3.2; }
    } else if (menu) w.step(Math.min(dt, STEP), { forward: 0, strafe: 0, steer: 0, yaw: 0, pitch: 0, fire: false, boost: false, reload: false, slot: -1 });
    this.view.draw(w, this.mode === 'paused' ? 0 : dt, { yaw: this.input.yaw, pitch: this.input.pitch, look: this.input.look, orbit: menu, hud: live, reload: keyName(this.settings.keys.reload) });
    const events = w.events; w.events = []; this.view.handle(w, events); if (live) this.audio.handle(w, events); this.audio.update(menu ? null : w, dt, this.input.look);
    if (this.mode === 'ending' && (this.endT -= dt) <= 0) this.finish();
  }
}
