// Guns and explosions, worked out sample by sample. Each is built the way a real blast is: a pressure crack,
// a low thump that drops in pitch, burning gas that darkens as it fades, and the ring of the metal around it.
// All of it is then driven hard together, which is what makes it hit, and lets small speakers carry the low end.
import { Rand } from '../core/math.ts';

export const RATE = 44100;
/** A thump or a whine. Falls from f to `to`; `drop` and `fade` are in seconds. */
interface Tone { f: number; to: number; drop: number; fade: number; vol: number; saw?: boolean; at?: number }
/** Rushing gas: noise whose brightness falls from cut to `to`. */
interface Gas { cut: number; to: number; drop: number; fade: number; vol: number; rise?: number; at?: number; band?: boolean }
/** Struck metal: uneven partials above f. */
interface Metal { f: number; fade: number; vol: number; at?: number }
interface Blast {
  secs: number;
  /** The pressure wave: how strong, and how many seconds it lasts. Longer is bigger. */
  crack: number; wave: number;
  tones: Tone[]; gas: Gas[]; metal?: Metal[];
  /** How hard it is driven. */
  drive: number;
  /** Loudness in the mix. */
  level: number;
  /** How far everything else dips when it is yours, 0 to 1. */
  duck: number;
}
const debris = (n: number, from: number, to: number, vol: number): Gas[] => Array.from({ length: n }, (_, i) => ({ cut: 500 + (i * 797) % 1700, to: 250, drop: .05, fade: .035 + (i % 3) * .02, vol: vol * (1 - i / n * .6), at: from + (to - from) * ((i * .618) % 1), band: true }));

export const BLASTS: Record<string, Blast> = {
  // An autocannon: short and hard, so fast fire stays a string of separate punches.
  pulse: { secs: .5, crack: 1, wave: .0025, drive: 2.6, level: 0.34, duck: .3, tones: [{ f: 210, to: 62, drop: .022, fade: .07, vol: 1.1 }], gas: [{ cut: 7000, to: 350, drop: .03, fade: .05, vol: .8 }, { cut: 500, to: 120, drop: .1, fade: .11, vol: .5 }], metal: [{ f: 640, fade: .03, vol: .09, at: .035 }] },
  // The main gun.
  plasma: { secs: 1.7, crack: 1.3, wave: .006, drive: 3.4, level: 0.8, duck: .7, tones: [{ f: 165, to: 38, drop: .05, fade: .26, vol: 1.4 }, { f: 88, to: 44, drop: .1, fade: .16, vol: .6 }], gas: [{ cut: 9000, to: 420, drop: .09, fade: .17, vol: 1.5 }, { cut: 420, to: 70, drop: .4, fade: .42, vol: .9 }], metal: [{ f: 310, fade: .09, vol: .12, at: .16 }, { f: 470, fade: .06, vol: .09, at: .3 }] },
  missile: { secs: 1.5, crack: .7, wave: .004, drive: 2, level: 0.5, duck: .4, tones: [{ f: 140, to: 46, drop: .04, fade: .13, vol: 1.1 }], gas: [{ cut: 3000, to: 300, drop: .05, fade: .08, vol: .7 }, { cut: 2600, to: 420, drop: .5, fade: .42, vol: .6, rise: .07, at: .05 }, { cut: 260, to: 90, drop: .4, fade: .4, vol: .7, rise: .05, at: .04 }] },
  rocket: { secs: 1.1, crack: .9, wave: .0035, drive: 2.5, level: 0.45, duck: .4, tones: [{ f: 180, to: 52, drop: .03, fade: .11, vol: 1.2 }], gas: [{ cut: 5000, to: 300, drop: .04, fade: .07, vol: .8 }, { cut: 1900, to: 300, drop: .25, fade: .24, vol: .6, rise: .03, at: .03 }] },
  emp: { secs: 1.3, crack: .7, wave: .005, drive: 2.3, level: 0.58, duck: .5, tones: [{ f: 150, to: 34, drop: .07, fade: .25, vol: 1.3 }, { f: 1500, to: 70, drop: .12, fade: .16, vol: .22, saw: true, at: .01 }], gas: [{ cut: 5000, to: 600, drop: .1, fade: .15, vol: 1 }, { cut: 3200, to: 1800, drop: .3, fade: .18, vol: .16, band: true, at: .05 }] },
  // Faster than sound: the sharpest crack in the game, then a long roll.
  rail: { secs: 2.2, crack: 2, wave: .0018, drive: 4, level: 0.9, duck: .8, tones: [{ f: 260, to: 36, drop: .035, fade: .28, vol: 1.3 }, { f: 2400, to: 90, drop: .05, fade: .07, vol: .3, saw: true }], gas: [{ cut: 14000, to: 700, drop: .09, fade: .16, vol: 1.7 }, { cut: 520, to: 60, drop: .5, fade: .55, vol: .8 }], metal: [{ f: 520, fade: .22, vol: .1, at: .03 }] },
  shock: { secs: 2.4, crack: 1.2, wave: .011, drive: 3, level: 0.95, duck: .85, tones: [{ f: 120, to: 27, drop: .12, fade: .5, vol: 1.6 }, { f: 72, to: 40, drop: .2, fade: .3, vol: .7 }], gas: [{ cut: 6000, to: 380, drop: .15, fade: .28, vol: 1.5 }, { cut: 340, to: 55, drop: .6, fade: .6, vol: 1 }] },
  laserOn: { secs: .5, crack: .5, wave: .003, drive: 2, level: 0.35, duck: .25, tones: [{ f: 190, to: 60, drop: .04, fade: .09, vol: 1 }, { f: 1900, to: 190, drop: .04, fade: .06, vol: .25, saw: true }], gas: [{ cut: 5000, to: 600, drop: .05, fade: .06, vol: .5 }] },
  epulse: { secs: .45, crack: .9, wave: .002, drive: 2.2, level: 0.42, duck: 0, tones: [{ f: 270, to: 85, drop: .02, fade: .055, vol: 1 }], gas: [{ cut: 4500, to: 400, drop: .03, fade: .045, vol: .8 }, { cut: 450, to: 130, drop: .1, fade: .09, vol: .4 }] },
  eheavy: { secs: 1.6, crack: 1.2, wave: .006, drive: 3, level: 0.9, duck: 0, tones: [{ f: 140, to: 36, drop: .05, fade: .24, vol: 1.3 }], gas: [{ cut: 6000, to: 380, drop: .09, fade: .17, vol: 1.4 }, { cut: 380, to: 70, drop: .4, fade: .4, vol: .8 }] },
  boom: { secs: 1.3, crack: 1, wave: .006, drive: 2.8, level: 0.62, duck: 0, tones: [{ f: 130, to: 38, drop: .05, fade: .18, vol: 1.2 }], gas: [{ cut: 4800, to: 200, drop: .08, fade: .15, vol: 1 }, { cut: 400, to: 80, drop: .3, fade: .3, vol: .7 }, ...debris(5, .12, .6, .3)] },
  kill: { secs: 2.6, crack: 1.4, wave: .009, drive: 3.4, level: 1.05, duck: .35, tones: [{ f: 115, to: 29, drop: .09, fade: .42, vol: 1.5 }], gas: [{ cut: 7000, to: 260, drop: .13, fade: .28, vol: 1.3 }, { cut: 420, to: 55, drop: .6, fade: .65, vol: 1 }, { cut: 1400, to: 150, drop: .2, fade: .2, vol: .7, at: .17 }, ...debris(12, .3, 1.7, .4)], metal: [{ f: 230, fade: .3, vol: .14, at: .02 }] },
  bigKill: { secs: 4.6, crack: 1.6, wave: .014, drive: 3.8, level: 1.3, duck: .9, tones: [{ f: 95, to: 24, drop: .16, fade: .9, vol: 1.6 }, { f: 110, to: 30, drop: .1, fade: .5, vol: 1.1, at: .55 }], gas: [{ cut: 8000, to: 300, drop: .3, fade: .6, vol: 1.7 }, { cut: 360, to: 45, drop: 1, fade: 1.2, vol: 1 }, { cut: 3000, to: 150, drop: .2, fade: .4, vol: .9, at: .55 }, { cut: 2200, to: 120, drop: .2, fade: .4, vol: .8, at: 1.2 }, ...debris(20, .5, 3.4, .4)], metal: [{ f: 150, fade: .8, vol: .16, at: .03 }] },
  // Your own hull taking a round, heard from inside it.
  armorHit: { secs: 1, crack: 1, wave: .004, drive: 2.8, level: 0.6, duck: .5, tones: [{ f: 125, to: 48, drop: .03, fade: .12, vol: 1.3 }], gas: [{ cut: 2200, to: 180, drop: .05, fade: .08, vol: .9 }], metal: [{ f: 215, fade: .2, vol: .4 }, { f: 540, fade: .08, vol: .16 }] },
  hit: { secs: .35, crack: .7, wave: .0015, drive: 2, level: 0.3, duck: 0, tones: [{ f: 240, to: 110, drop: .015, fade: .03, vol: .8 }], gas: [{ cut: 4500, to: 700, drop: .02, fade: .025, vol: .7 }], metal: [{ f: 760, fade: .06, vol: .3 }] },
  weak: { secs: .5, crack: 1, wave: .002, drive: 2.4, level: 0.42, duck: 0, tones: [{ f: 260, to: 90, drop: .02, fade: .06, vol: 1 }], gas: [{ cut: 6500, to: 700, drop: .03, fade: .04, vol: .8 }], metal: [{ f: 1150, fade: .12, vol: .4 }] },
  bump: { secs: .6, crack: .3, wave: .006, drive: 1.8, level: 0.42, duck: .15, tones: [{ f: 95, to: 42, drop: .04, fade: .1, vol: 1.2 }], gas: [{ cut: 700, to: 150, drop: .06, fade: .07, vol: .7 }], metal: [{ f: 180, fade: .12, vol: .22 }] },
};

const PARTIALS = [1, 1.52, 2.13, 2.76, 3.89, 5.18];
/** One take of a sound. A different seed gives a slightly different one. */
export function render(kind: string, seed: number): Float32Array<ArrayBuffer> {
  const b = BLASTS[kind], n = Math.floor(b.secs * RATE), out = new Float32Array(n), r = new Rand(seed * 7919 + kind.length * 31 + kind.charCodeAt(0)), vary = (k: number) => 1 + (r.next() * 2 - 1) * k, TAU = Math.PI * 2;
  // Air is pushed, then sucked back.
  for (let i = 0, end = Math.min(n, b.wave * 9 * RATE); i < end; i++) { const t = i / RATE / b.wave; out[i] += b.crack * 1.5 * (1 - t) * Math.exp(-t) + (r.next() * 2 - 1) * b.crack * Math.exp(-t * 1.4); }
  for (const o of b.tones) {
    const from = Math.floor((o.at ?? 0) * RATE), f = o.f * vary(.05), to = o.to * vary(.04); let phase = .2;
    for (let i = from; i < n; i++) { const t = (i - from) / RATE, e = Math.exp(-t / o.fade); if (e < 1e-4) break; phase += (to + (f - to) * Math.exp(-t / o.drop)) / RATE; out[i] += o.vol * e * (o.saw ? (phase % 1) * 2 - 1 : Math.sin(phase * TAU)); }
  }
  for (const g of b.gas) {
    const from = Math.floor((g.at ?? 0) * vary(.12) * RATE), cut = g.cut * vary(.12), vol = g.vol * vary(.1); let a = 0, c = 0, k = 0, damp = g.band ? .5 : 1.3, m = 0;
    for (let i = from; i < n; i++) {
      const t = (i - from) / RATE, e = Math.exp(-t / g.fade) * (g.rise ? 1 - Math.exp(-t / g.rise) : 1); if (t > .01 && t > (g.rise ?? 0) * 3 && e < 1e-4) break;
      if ((i - from) % 16 === 0) { const now = g.to + (cut - g.to) * Math.exp(-t / g.drop); k = Math.tan(Math.PI * Math.min(now, 18000) / RATE); m = 1 / (1 + k * (k + damp)); }
      // Low-pitched noise carries less energy, so it is lifted to match.
      const x = r.next() * 2 - 1, hi = (x - c - (damp + k) * a) * m, mid = a + k * hi, low = c + k * mid; a = mid + k * hi; c = low + k * mid;
      out[i] += vol * e * (g.band ? mid : low) * Math.min(5, .75 / Math.sqrt(k + .004));
    }
  }
  for (const h of b.metal ?? []) {
    const from = Math.floor((h.at ?? 0) * RATE);
    PARTIALS.forEach((p, j) => { const w = TAU * h.f * p * vary(.03) / RATE, fade = h.fade / (1 + j * .35), v = h.vol / (1 + j * .3); for (let i = from; i < n; i++) { const t = (i - from) / RATE, e = Math.exp(-t / fade); if (e < 1e-4) break; out[i] += v * e * Math.sin(w * (i - from)); } });
  }
  // Drive it, lift everything above the thump so the crack cuts through, remove any standing offset, fade the very end, and bring every take to the same peak.
  let peak = 0, last = 0, y = 0, dull = 0; const above = 1 - Math.exp(-TAU * 650 / RATE); const fadeOut = .06 * RATE;
  for (let i = 0; i < n; i++) { const v = Math.tanh(out[i] * b.drive * .5); dull += (v - dull) * above; const x = Math.tanh((v + (v - dull) * 2.2) * .9); y = x - last + .9972 * y; last = x; out[i] = y * Math.min(1, (n - i) / fadeOut); peak = Math.max(peak, Math.abs(out[i])); }
  for (let i = 0; i < n; i++) out[i] /= peak; return out;
}
