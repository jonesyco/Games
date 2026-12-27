// AudioManager: guns and explosions come from blasts.ts, everything else from oscillators and noise. Four mixer channels,
// positional effects, a mix that makes room for your own guns, a hover engine that follows your speed, and music that builds with the fight.
import type { V3 } from '../core/math.ts';
import { clamp, flat } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { GameEvent } from '../sim/types.ts';
import { BLASTS, RATE, render } from './blasts.ts';
import type { Settings } from '../game/settings.ts';

interface Layer { wave?: OscillatorType; f?: number; to?: number; filter?: BiquadFilterType; cut?: number; cutTo?: number; q?: number; vol?: number; dur?: number; attack?: number; at?: number }
const j = () => .93 + Math.random() * .14;
const chime = (notes: number[], gap: number, vol = .14, wave: OscillatorType = 'triangle', dur = .3): Layer[] => notes.map((f, i) => ({ wave, f, vol, dur, at: i * gap }));
const SOUNDS: Record<string, () => Layer[]> = {
  soft: () => [{ wave: 'sine', f: 420 * j(), to: 300, vol: .16, dur: .09 }],
  shieldHit: () => [{ wave: 'sine', f: 980 * j(), to: 420, vol: .2, dur: .16 }, { filter: 'bandpass', cut: 1500, cutTo: 500, q: 5, vol: .24, dur: .16 }],
  spawn: () => [{ wave: 'sine', f: 180, to: 720, vol: .14, dur: .5, attack: .1 }, { filter: 'bandpass', cut: 500, cutTo: 2600, q: 4, vol: .14, dur: .45, attack: .1 }],
  charge: () => [{ wave: 'sawtooth', f: 180, to: 1500, filter: 'lowpass', cut: 1000, cutTo: 4500, vol: .12, dur: .44, attack: .03 }],
  shieldDown: () => [{ wave: 'sawtooth', f: 760, to: 90, filter: 'lowpass', cut: 2600, cutTo: 300, vol: .26, dur: .6 }, ...chime([620, 460], .14, .12, 'square', .1)],
  shieldUp: () => [{ wave: 'sine', f: 280, to: 900, vol: .16, dur: .6, attack: .08 }, { wave: 'triangle', f: 560, to: 1350, vol: .07, dur: .6, attack: .1 }],
  overheat: () => [{ filter: 'highpass', cut: 3200, cutTo: 1200, vol: .26, dur: 1.1 }, ...[0, .16, .32].map(at => ({ wave: 'square' as const, f: 330, filter: 'lowpass' as const, cut: 1500, vol: .1, dur: .1, at }))],
  reload: () => [{ filter: 'bandpass', cut: 1300, q: 5, vol: .3, dur: .05 }, { filter: 'bandpass', cut: 700, q: 4, vol: .5, dur: .07, at: .16 }, { wave: 'sine', f: 130, to: 55, vol: .4, dur: .12, at: .16 }],
  empty: () => [{ filter: 'bandpass', cut: 1700, q: 5, vol: .4, dur: .035 }, { filter: 'bandpass', cut: 1200, q: 5, vol: .3, dur: .035, at: .08 }],
  switch: () => [{ filter: 'bandpass', cut: 2100, q: 6, vol: .3, dur: .04 }, { wave: 'triangle', f: 520, to: 780, vol: .1, dur: .07, at: .03 }],
  detected: () => chime([880, 660, 880], .09, .1, 'square', .07), locked: () => chime([1320, 1320], .08, .12, 'square', .06), missileWarn: () => chime([1180, 940], .09, .1, 'square', .07), alarm: () => chime([420, 420], .16, .1, 'square', .1),
  telegraph: () => [{ wave: 'sawtooth', f: 90, to: 260, filter: 'lowpass', cut: 900, vol: .34, dur: 1.1, attack: .3 }, ...chime([310, 250, 310], .22, .14, 'square', .16)],
  repair: () => chime([440, 660, 880], .07, .14), boost: () => chime([520, 780, 1040, 1560], .06, .12, 'sine'), ammo: () => [...SOUNDS.reload(), ...chime([600, 750], .08, .1)], energy: () => chime([700, 1050], .07, .13, 'sine'),
  objective: () => chime([392, 587, 784], .1, .15, 'triangle', .4), win: () => chime([392, 494, 587, 784, 988], .13, .18, 'triangle', .8), lose: () => chime([330, 277, 220, 165], .22, .2, 'sawtooth', .7).map(l => ({ ...l, filter: 'lowpass' as const, cut: 1100 })),
  click: () => [{ wave: 'triangle', f: 760, to: 980, vol: .16, dur: .06 }], hover: () => [{ wave: 'sine', f: 620, vol: .05, dur: .035 }], buy: () => chime([523, 659, 988], .06, .15), deny: () => [{ wave: 'square', f: 170, to: 130, filter: 'lowpass', cut: 900, vol: .18, dur: .18 }],
};
const UI = new Set(['click', 'hover', 'buy', 'deny', 'win', 'lose', 'objective']);
/** Takes of each blast, so repeated fire never sounds stamped out. */
const TAKES = 3, takes = new Map<string, Float32Array<ArrayBuffer>>();
const take = (kind: string, i: number) => { const id = kind + i; let d = takes.get(id); if (!d) takes.set(id, d = render(kind, i + 1)); return d; };
/** Shortest time between two of the same, so big fights don't turn to mush. */
const SPACE: Record<string, number> = { hit: .04, soft: .06, shieldHit: .05, boom: .05, armorHit: .06, epulse: .03 };
type Bus = 'music' | 'effects' | 'interface';

export class AudioManager {
  private ctx: AudioContext | null = null; private master!: GainNode; private bus!: Record<Bus, GainNode>; private room!: ConvolverNode; private noise!: AudioBuffer; private settings: Settings;
  private engine!: { osc: OscillatorNode; sub: OscillatorNode; air: BiquadFilterNode; gain: GainNode; hiss: GainNode }; private laser!: { gain: GainNode; osc: OscillatorNode; pan: PannerNode }; private last: Record<string, number> = {}; private buffers = new Map<string, AudioBuffer>();
  /** Everything but blasts goes through these two, so it can dip under your guns. */
  private rest!: GainNode; private under!: GainNode; private rumble!: GainNode; private whine!: { a: OscillatorNode; b: OscillatorNode; gain: GainNode }; private firing = false; private tone = 1;
  /** The end of the chain, for measuring. */
  out!: AudioNode;
  private voices = 0;
  private step = 0; private nextNote = 0; private heat = 0; private warnT = 0; private laserT = 0; private laserAt: V3 | null = null; playing = false;
  constructor(s: Settings) {
    this.settings = s;
    // Work the blasts out a few milliseconds at a time while the menu is up.
    const jobs = Object.keys(BLASTS).flatMap(k => Array.from({ length: TAKES }, (_, i) => () => take(k, i))), next = () => { jobs.shift()?.(); if (jobs.length) setTimeout(next, 12); }; setTimeout(next, 300);
  }
  /** Browsers only allow sound after a click or key press. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    if (!navigator.userActivation?.hasBeenActive) return;
    let c: AudioContext; try { c = this.ctx = new AudioContext(); } catch { return; }
    const squash = c.createDynamicsCompressor(); // Slow enough to let the front of a blast through, then it holds the rest down.
    squash.threshold.value = -14; squash.knee.value = 8; squash.ratio.value = 3.5; squash.attack.value = .018; squash.release.value = .22; this.master = c.createGain();
    // Peaks round off here instead of clipping.
    const half = c.createGain(), soft = c.createWaveShaper(); half.gain.value = .5; soft.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 2)); soft.oversample = '2x'; this.master.connect(squash).connect(half).connect(soft).connect(c.destination); this.out = soft;
    const make = () => { const g = c.createGain(); g.connect(this.master); return g; }; this.bus = { music: make(), effects: make(), interface: make() }; this.rest = c.createGain(); this.rest.connect(this.bus.effects); this.under = c.createGain(); this.bus.music.disconnect(); this.bus.music.connect(this.under).connect(this.master);
    const buf = (secs: number, ch: number, f: (t: number) => number) => { const b = c.createBuffer(ch, c.sampleRate * secs, c.sampleRate); for (let k = 0; k < ch; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = f(i / d.length); } return b; }, rnd = () => Math.random() * 2 - 1; this.noise = buf(2, 1, rnd);
    this.room = c.createConvolver(); // Open ground: a few hard echoes off distant walls, then a dark roll.
    const roll = c.createBuffer(2, c.sampleRate * 3, c.sampleRate); for (let k = 0; k < 2; k++) { const d = roll.getChannelData(k); let low = 0; for (let i = 0; i < d.length; i++) { const t = i / c.sampleRate, a = .5 * Math.exp(-t * 3) + .035; low += (rnd() - low) * a; d[i] = low * Math.exp(-t * 2.1) * Math.min(1, t / .03) * .9; } for (const [at, v] of [[.09, .8], [.17, .6], [.29, .5], [.46, .32]]) { const s0 = Math.floor((at + k * .013) * c.sampleRate); for (let i = 0; i < 500; i++) d[s0 + i] += rnd() * v * Math.exp(-i / 130); } }
    this.room.buffer = roll; const wet = c.createGain(); wet.gain.value = .5; this.room.connect(wet).connect(this.bus.effects);
    const osc = c.createOscillator(), sub = c.createOscillator(), low = c.createBiquadFilter(), gain = c.createGain(), hiss = c.createGain(), src = c.createBufferSource(), air = c.createBiquadFilter(); osc.type = 'sawtooth'; sub.type = 'triangle'; low.type = 'lowpass'; low.frequency.value = 260; gain.gain.value = hiss.gain.value = 0; osc.connect(low); sub.connect(low); low.connect(gain).connect(this.rest); src.buffer = this.noise; src.loop = true; air.type = 'bandpass'; air.Q.value = .8; src.connect(air).connect(hiss).connect(this.rest);
    const deep = c.createBiquadFilter(), a = c.createOscillator(), b = c.createOscillator(), wg = c.createGain(); this.rumble = c.createGain(); this.rumble.gain.value = wg.gain.value = 0; deep.type = 'lowpass'; deep.frequency.value = 110; src.connect(deep).connect(this.rumble).connect(this.rest); a.type = b.type = 'triangle'; a.connect(wg); b.connect(wg); wg.connect(this.rest); a.start(); b.start(); this.whine = { a, b, gain: wg };
    osc.start(); sub.start(); src.start(); this.engine = { osc, sub, air, gain, hiss };
    const lo = c.createOscillator(), lf = c.createBiquadFilter(), lg = c.createGain(), lp = this.panner(); lo.type = 'sawtooth'; lo.frequency.value = 190; lf.type = 'bandpass'; lf.frequency.value = 1500; lf.Q.value = 1.6; lg.gain.value = 0; const hum = c.createOscillator(), hl = c.createBiquadFilter(), hg = c.createGain(); hum.type = 'sawtooth'; hum.frequency.value = 58; hl.type = 'lowpass'; hl.frequency.value = 320; hg.gain.value = 1.3; hum.connect(hl).connect(hg).connect(lg); hum.start(); lo.connect(lf).connect(lg).connect(lp).connect(this.rest); lo.start(); this.laser = { gain: lg, osc: lo, pan: lp };
    this.apply(this.settings);
  }
  apply(s: Settings) { this.settings = s; if (!this.ctx) return; const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v * v, this.ctx!.currentTime, .03); set(this.master, s.master * 1.15); set(this.bus.music, s.music * .8); set(this.bus.effects, s.effects); set(this.bus.interface, s.interface); }
  private panner() { const p = this.ctx!.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 26; p.rolloffFactor = 1; return p; }
  private place(p: PannerNode, at: V3) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; }

  /** Plays a blast. Without a place it is your own: full, close and everything else dips. */
  private blast(kind: string, at?: V3) {
    const c = this.ctx!, b = BLASTS[kind], i = Math.floor(Math.random() * TAKES), id = kind + i, t = c.currentTime; let buf = this.buffers.get(id); if (!buf) { const d = take(kind, i); buf = c.createBuffer(1, d.length, RATE); buf.copyToChannel(d, 0); this.buffers.set(id, buf); }
    const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; src.playbackRate.value = (.96 + Math.random() * .08) * (at ? 1 : this.tone); g.gain.value = b.level; src.connect(g); let wait = 0;
    if (at) {
      // Far guns arrive late and dull, with more echo than crack.
      const l = c.listener, d = l.positionX ? Math.hypot(at.x - l.positionX.value, at.z - l.positionZ.value) : 40, p = this.panner(), air = c.createBiquadFilter(), send = c.createGain(); air.type = 'lowpass'; air.Q.value = .3; air.frequency.value = 500 + 17000 * Math.exp(-d / 55); this.place(p, at); g.connect(air).connect(p).connect(this.bus.effects); send.gain.value = .5 + Math.min(1, d / 120); p.connect(send).connect(this.room); wait = Math.min(.4, d / 340);
    } else {
      g.connect(this.bus.effects); g.connect(this.room);
      if (b.duck) for (const [n, k] of [[this.rest, b.duck * .75], [this.under, b.duck * .7]] as const) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(1 - k, t, .006); n.gain.setTargetAtTime(1, t + .05 + b.duck * .12, .1 + b.duck * .2); }
    }
    this.voices++; src.onended = () => { this.voices--; g.disconnect(); }; src.start(t + wait);
  }

  play(kind: string, at?: V3) {
    const c = this.ctx; if (!c || c.state !== 'running' || !SOUNDS[kind] && !BLASTS[kind] || this.voices > 90) return;
    if (c.currentTime - (this.last[kind] ?? -9) < (SPACE[kind] ?? .015)) return; this.last[kind] = c.currentTime; if (BLASTS[kind]) return this.blast(kind, at);
    const out = c.createGain(); if (at) { const p = this.panner(); this.place(p, at); out.connect(p); p.connect(this.rest); p.connect(this.room); } else out.connect(UI.has(kind) ? this.bus.interface : this.rest);
    for (const l of SOUNDS[kind]()) this.layer(out, l);
  }
  private layer(out: AudioNode, { wave, f = 200, to = f, filter, cut = 8000, cutTo = cut, q = .7, vol = .2, dur = .2, attack = .002, at = 0 }: Layer, when = this.ctx!.currentTime) {
    const c = this.ctx!, t = when + at, env = c.createGain(), end = t + attack + dur; env.gain.setValueAtTime(.0001, t); env.gain.exponentialRampToValueAtTime(vol, t + attack); env.gain.exponentialRampToValueAtTime(.0001, end); let src: AudioScheduledSourceNode, node: AudioNode;
    if (wave) { const o = c.createOscillator(); o.type = wave; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, end); src = o; } else { const b = c.createBufferSource(); b.buffer = this.noise; b.loop = true; src = b; } node = src;
    if (filter || !wave) { const b = c.createBiquadFilter(); b.type = filter ?? 'lowpass'; b.Q.value = q; b.frequency.setValueAtTime(cut, t); b.frequency.exponentialRampToValueAtTime(cutTo, end); node = node.connect(b); }
    node.connect(env).connect(out); this.voices++; src.onended = () => { this.voices--; env.disconnect(); }; src.start(t); src.stop(end + .02);
  }

  handle(w: World, events: GameEvent[]) {
    const p = w.player;
    for (const e of events) switch (e.t) {
      case 'shot': this.play(e.def.sound, e.unit === p ? undefined : e.pos); break;
      case 'beam': if (e.def.kind === 'beam' && e.def.size !== .3) { this.laserT = .08; this.laserAt = e.unit === p ? null : e.from; } break;
      case 'hit': if (e.unit && e.unit !== p) this.play(e.soft ? 'soft' : e.weak ? 'weak' : e.shield ? 'shieldHit' : 'hit', e.pos); break;
      case 'hurt': if (e.amount > 1.5) this.play(e.shield ? 'shieldHit' : 'armorHit'); break;
      case 'boom': this.play('boom', e.pos); break; case 'part': this.play('kill', e.pos); break; case 'destroyed': this.play(e.unit.boss || e.unit === p ? 'bigKill' : 'kill', e.unit === p ? undefined : e.unit.pos); break;
      case 'spawn': this.play('spawn', e.unit.pos); break; case 'pickup': this.play(e.kind); break; case 'telegraph': this.play('telegraph'); break; case 'phase': this.play('alarm'); break;
      case 'cue': if (e.name !== 'shieldDown' || !e.pos || flat(e.pos, p.pos) < .1) this.play(e.name); break;
    }
  }
  /** Once a frame: engine, listener, warnings and music. */
  update(w: World | null, dt: number, look: number) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, on = this.playing && w && !w.player.dead, set = (a: AudioParam, v: number, k = .08) => a.setTargetAtTime(v, t, k);
    if (w && on) {
      const p = w.player, v = Math.hypot(p.vel.x, p.vel.z) / p.speed, l = c.listener, down = (p.disabled > 0 ? .5 : 1) * { fighter: 1.3, paladin: 1, goliath: .72 }[w.tank.id]; set(this.engine.osc.frequency, (46 + v * 34 + (w.boosting ? 26 : 0)) * down); set(this.engine.sub.frequency, (69 + v * 50) * down); set(this.engine.air.frequency, 380 + v * 900); this.tone = { fighter: 1.1, paladin: 1, goliath: .86 }[w.tank.id];
      set(this.engine.gain.gain, .1 + v * .05); set(this.engine.hiss.gain, .015 + v * .05 + (w.boosting ? .13 : 0)); set(this.rumble.gain, .18 + v * .24 + (w.boosting ? .35 : 0)); const spin = (430 + v * 330 + (w.boosting ? 260 : 0)) * down; set(this.whine.a.frequency, spin, .3); set(this.whine.b.frequency, spin * 1.507, .3); set(this.whine.gain.gain, .008 + v * .01);
      if (l.positionX) { l.positionX.value = p.pos.x; l.positionY.value = p.pos.y; l.positionZ.value = p.pos.z; l.forwardX.value = Math.sin(p.gunYaw + look); l.forwardY.value = 0; l.forwardZ.value = -Math.cos(p.gunYaw + look); } else l.setPosition(p.pos.x, p.pos.y, p.pos.z);
      if ((this.warnT -= dt) <= 0) { const m = w.incoming[0]; if (m) { this.play('missileWarn'); this.warnT = clamp(flat(m.pos, p.pos) / 160, .2, .7); } else if (p.armor < p.maxArmor * .3) { this.play('alarm'); this.warnT = 1.5; } else this.warnT = .1; }
    } else { set(this.engine.gain.gain, 0); set(this.engine.hiss.gain, 0); set(this.rumble.gain, 0); set(this.whine.gain.gain, 0); }
    this.laserT -= dt; const beam = this.playing && this.laserT > 0; if (beam && !this.firing) this.play('laserOn', this.laserAt ?? undefined); this.firing = beam; set(this.laser.gain.gain, beam ? .3 : 0, .02); this.laser.osc.frequency.value = 190 + Math.random() * 14; if (w) this.place(this.laser.pan, this.laserAt ?? w.player.pos);
    // Danger decides how full the music is.
    const foes = w && this.playing ? w.units.filter(u => u.team === 1 && !u.dead && (u.boss || u.brain?.sees)).length : 0, want = !this.playing ? .15 : clamp(.3 + foes * .17 + (w?.units.some(u => u.boss) ? .4 : 0), 0, 1); this.heat += (want - this.heat) * Math.min(1, dt * .6); this.music();
  }
  private music() {
    const c = this.ctx!, len = 60 / 112 / 4; if (this.nextNote < c.currentTime - .3) this.nextNote = c.currentTime + .05; if (this.settings.music <= 0) return;
    while (this.nextNote < c.currentTime + .14) {
      const s = this.step++, t = this.nextNote, bar = Math.floor(s / 16) % 8, i = s % 16, root = [45, 45, 41, 43, 45, 48, 41, 40][bar], hz = (n: number) => 440 * 2 ** ((n - 69) / 12), out = this.bus.music, h = this.heat, add = (l: Layer) => this.layer(out, l, t); this.nextNote += len;
      if (i === 0) for (const n of [12, 19, bar % 2 ? 24 : 27]) add({ wave: 'sawtooth', f: hz(root + n), filter: 'lowpass', cut: 380, cutTo: 900, vol: .05, dur: 2, attack: .35 });
      if (h > .22 && [0, 3, 6, 8, 11, 14].includes(i)) add({ wave: 'sawtooth', f: hz(root - 12 + (i === 14 ? 12 : 0)), filter: 'lowpass', cut: 420 + h * 900, cutTo: 150, q: 4, vol: .2, dur: .17 });
      if (h > .4) { if (i % 8 === 0 || h > .75 && i === 10) add({ wave: 'sine', f: 130, to: 42, vol: .42, dur: .16 }); if (i % 8 === 4) add({ filter: 'bandpass', cut: 1900, q: .8, vol: .17, dur: .12 }); }
      if (h > .55 && i % 2 === 0) add({ filter: 'highpass', cut: 7500, vol: .045, dur: .03 }); if (h > .3 || !this.playing) { const a = [0, 7, 12, 15, 19, 15, 12, 7][(s + bar) % 8]; if (this.playing ? i % 2 === 0 || h > .8 : i % 4 === 0) add({ wave: 'square', f: hz(root + 12 + a), filter: 'lowpass', cut: 700 + h * 1900, vol: .035, dur: .13 }); }
    }
  }
}
