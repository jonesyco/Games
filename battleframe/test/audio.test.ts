// Nobody can hear a test, but it can check what makes a blast feel heavy: a hard front, real low end, and a clean end.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLASTS, RATE, render } from '../src/audio/blasts.ts';
import { WEAPONS } from '../src/config/weapons.ts';

/** Share of the energy between two pitches, over the first third of a second. */
export function band(d: Float32Array, lo: number, hi: number, rate = RATE): number {
  const N = 16384, re = new Float64Array(N), im = new Float64Array(N); for (let i = 0, j = 0; i < N; i++) { re[j] = d[i] ?? 0; let m = N >> 1; while (m && j & m) { j ^= m; m >>= 1; } j |= m; }
  for (let len = 2; len <= N; len *= 2) for (let k = 0; k < len / 2; k++) { const c = Math.cos(2 * Math.PI * k / len), q = -Math.sin(2 * Math.PI * k / len); for (let a = k; a < N; a += len) { const b = a + len / 2, x = re[b] * c - im[b] * q, y = re[b] * q + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  let all = 0, part = 0; for (let k = 1; k < N / 2; k++) { const f = k * rate / N, e = re[k] ** 2 + im[k] ** 2; if (f < 20 || f > 12000) continue; all += e; if (f >= lo && f < hi) part += e; } return part / all;
}
test('every weapon has a sound', () => { for (const w of Object.values(WEAPONS)) assert(w.sound === 'laser' || BLASTS[w.sound], w.id); });
test('blasts hit at once, stay in range and fade out', () => {
  for (const k of Object.keys(BLASTS)) { const d = render(k, 1); let peak = 0, at = 0; d.forEach((v, i) => { assert(Number.isFinite(v), k); if (Math.abs(v) > peak) { peak = Math.abs(v); at = i; } }); const early = d.subarray(0, RATE * .012).reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert(Math.abs(peak - 1) < 1e-3, k); assert(early > .7, `${k} starts soft: ${early.toFixed(2)}, peak at ${(at / RATE * 1000).toFixed()} ms`); assert(Math.abs(d[d.length - 1]) < .01, k); }
});
test('guns have weight, and enough above the bass for small speakers', () => {
  for (const k of ['pulse', 'plasma', 'missile', 'rocket', 'emp', 'rail', 'shock', 'eheavy', 'boom', 'kill']) { const d = render(k, 1), low = band(d, 20, 400), mid = band(d, 400, 12000); assert(low > .5, `${k} low ${low.toFixed(2)}`); assert(mid > .1, `${k} mid ${mid.toFixed(2)}`); }
});
test('takes differ', () => { const a = render('plasma', 1), b = render('plasma', 2); assert(a.some((v, i) => Math.abs(v - b[i]) > .1)); });
