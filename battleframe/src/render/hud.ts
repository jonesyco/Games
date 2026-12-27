// The heads-up layer over the glass: reticle, targets, objectives, compass, warnings and messages.
import * as THREE from 'three';
import { clamp, dist, flat, sub, wrap, yawOf, type V3 } from '../core/math.ts';
import { partPos } from '../sim/damage.ts';
import { leadPoint } from '../sim/weapons.ts';
import type { World } from '../sim/world.ts';

const CYAN = '#25f4ff', GREEN = '#4dff7a', ORANGE = '#ffb347', RED = '#ff5360', BLUE = '#6fb8ff', PURPLE = '#c79bff', PALE = '#e4fcff';
export class Hud {
  private readonly c: HTMLCanvasElement; private readonly x: CanvasRenderingContext2D; private w = 1; private h = 1; private k = 1; private cam!: THREE.PerspectiveCamera; private readonly v = new THREE.Vector3();
  private hitT = 0; private hitKind = ''; private readonly hurts: { from: V3; t: number }[] = []; private readonly says: { text: string; tone: string; t: number }[] = []; private t = 0; private readonly tags: { pos: V3; text: string; color: string; t: number }[] = [];
  constructor(c: HTMLCanvasElement) { this.c = c; this.x = c.getContext('2d')!; }
  resize() { const d = Math.min(2, devicePixelRatio || 1); this.w = innerWidth; this.h = innerHeight; this.c.width = this.w * d; this.c.height = this.h * d; this.x.setTransform(d, 0, 0, d, 0, 0); this.k = clamp(Math.min(this.h / 760, this.w / 1000), .62, 1.7); }
  clear() { this.x.clearRect(0, 0, this.w, this.h); }
  reset() { this.hurts.length = this.says.length = this.tags.length = 0; this.hitT = 0; }
  say(text: string, tone: string) { if (this.says[this.says.length - 1]?.text === text) { this.says[this.says.length - 1].t = 3; return; } this.says.push({ text, tone, t: 3.4 }); if (this.says.length > 3) this.says.shift(); }
  hit(kind: string) { this.hitT = .22; this.hitKind = kind; }
  hurt(from: V3) { const h = this.hurts.find(o => dist(o.from, from) < 12); if (h) h.t = 1.1; else this.hurts.push({ from: { ...from }, t: 1.1 }); if (this.hurts.length > 6) this.hurts.shift(); }
  tag(pos: V3, text: string, color: string) { const o = this.tags.find(g => g.text === text && dist(g.pos, pos) < 6); if (o) { o.t = .7; o.pos = pos; } else this.tags.push({ pos: { ...pos }, text, color, t: .7 }); if (this.tags.length > 5) this.tags.shift(); }

  private project(p: V3): { x: number; y: number; front: boolean } { const v = this.v.set(p.x, p.y, p.z).applyMatrix4(this.cam.matrixWorldInverse), front = v.z < -.1; v.applyMatrix4(this.cam.projectionMatrix); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, front }; }
  private text(s: string, px: number, py: number, color = PALE, size = 13, align: CanvasTextAlign = 'center') { const x = this.x; x.font = `bold ${Math.round(size * this.k)}px 'Courier New',monospace`; x.textAlign = align; x.lineWidth = 3 * this.k; x.strokeStyle = '#02060ecc'; x.lineJoin = 'round'; x.strokeText(s, px, py); x.fillStyle = color; x.fillText(s, px, py); }
  private line(...p: number[]) { const x = this.x; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); }
  private bar(px: number, py: number, w: number, h: number, f: number, color: string) { const x = this.x; x.fillStyle = '#02060eaa'; x.fillRect(px - 1, py - 1, w + 2, h + 2); x.fillStyle = color + '33'; x.fillRect(px, py, w, h); x.fillStyle = color; x.fillRect(px, py, w * clamp(f, 0, 1), h); }

  draw(w: World, cam: THREE.PerspectiveCamera, dt: number, keys: { reload: string }) {
    this.cam = cam; this.t += dt; const x = this.x, k = this.k, p = w.player, cx = this.w / 2, blink = this.t % .5 < .3; this.clear();
    if (p.disabled > 0) x.setTransform(x.getTransform().a, 0, 0, x.getTransform().d, (Math.random() - .5) * 14, (Math.random() - .5) * 5);
    this.markers(w); this.targets(w); this.compass(w, cx, 16 * k);
    // Mission, top left
    const s = w.mission; this.text(s.status, 22 * k, 62 * k, PALE, 15, 'left'); this.text(TITLE[s.spec.type], 22 * k, 40 * k, CYAN, 15, 'left'); this.text(`Destroyed ${w.stats.kills}`, this.w - 22 * k, 40 * k, PALE, 14, 'right'); this.text(`Salvage ${w.stats.salvage}`, this.w - 22 * k, 60 * k, GREEN, 14, 'right');
    if (s.spec.type === 'survive') this.text(s.status.replace('Hold for ', ''), cx, 92 * k, s.clock < 10 && blink ? ORANGE : PALE, 27);
    const boss = w.units.find(u => u.boss && !u.dead); if (boss) { const bw = Math.min(430 * k, this.w * .5); this.text(boss.name, cx, 68 * k, RED, 15); this.bar(cx - bw / 2, 76 * k, bw, 9 * k, boss.armor / boss.maxArmor, boss.boss!.vent > 0 ? GREEN : RED); this.bar(cx - bw / 2, 88 * k, bw, 4 * k, boss.shield / boss.maxShield, CYAN); }
    this.reticle(w, dt);
    // Which way the damage came from
    for (const h of this.hurts) { h.t -= dt; const a = wrap(yawOf(sub(h.from, p.pos)) - this.camYaw()) - Math.PI / 2, R = 128 * k; x.strokeStyle = `rgba(255,60,80,${clamp(h.t, 0, 1)})`; x.lineWidth = 7 * k; x.beginPath(); x.arc(cx, this.h / 2, R, a - .24, a + .24); x.stroke(); } while (this.hurts[0]?.t <= 0) this.hurts.shift();
    for (const g of this.tags) { g.t -= dt; const q = this.project(g.pos); if (q.front) this.text(g.text, q.x, q.y - (36 + (0.7 - g.t) * 40) * k, g.color, 14); } while (this.tags[0]?.t <= 0) this.tags.shift();
    // Warnings under the reticle
    let y = this.h * .5 + 92 * k; const warn = (t: string, c: string, steady = false) => { if (steady || blink) this.text(t, cx, y, c, 17); y += 22 * k; };
    const miss = w.incoming[0]; if (miss) { warn(`MISSILE ${Math.round(dist(miss.pos, p.pos))} m`, ORANGE); this.arrow(miss.pos, ORANGE, 'missile'); }
    if (p.disabled > 0) warn(`SYSTEMS DOWN ${p.disabled.toFixed(1)}`, PURPLE, true); if (p.hot) warn('OVERHEATED', RED); if (p.armor < p.maxArmor * .3 && !p.dead) warn('ARMOR CRITICAL', RED); else if (p.shield <= 0 && p.maxShield) warn('SHIELD DOWN', ORANGE);
    const hz = w.hazardAt(p.pos); if (hz && hz.kind !== 'slick' && (hz.live || hz.warn)) warn(hz.kind === 'drain' ? 'ENERGY DRAIN' : hz.live ? 'HAZARD: GET CLEAR' : 'HAZARD CHARGING', RED); if (w.strikes.some(o => flat(o.pos, p.pos) < o.r)) warn('INCOMING STRIKE: MOVE', RED);
    const g = w.weapon; if (g.ammo > 0 && g.ammo <= g.def.mag * .2 && g.reserve > 0 && !g.reload && g.def.mag > 3 && g.def.mag < 1e3) warn(`RELOAD: ${keys.reload}`, PALE, true);
    // Messages
    y = this.h * .235; for (const m of this.says) { m.t -= dt; x.globalAlpha = clamp(m.t * 2, 0, 1); this.text(m.text, cx, y, m.tone === 'good' ? GREEN : m.tone === 'bad' ? RED : PALE, 18); y += 25 * k; } x.globalAlpha = 1; while (this.says[0]?.t <= 0) this.says.shift();
    if (p.disabled > 0) { const d = Math.min(2, devicePixelRatio || 1); x.setTransform(d, 0, 0, d, 0, 0); }
  }

  private compass(w: World, cx: number, y: number) {
    const x = this.x, k = this.k, span = Math.min(230 * k, this.w * .23), yaw = this.camYaw(), at = (a: number) => cx + wrap(a - yaw) / 1.25 * span; x.strokeStyle = '#25f4ff77'; x.lineWidth = 1.5; this.line(cx - span, y + 14 * k, cx + span, y + 14 * k);
    for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, X = at(a); if (Math.abs(X - cx) > span) continue; const main = i % 6 === 0; this.line(X, y + 14 * k, X, y + (main ? 6 : 10) * k); if (i % 3 === 0) this.text(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i / 3], X, y + 4 * k, main ? CYAN : '#7fc9d6', main ? 13 : 10); }
    for (const m of w.mission.markers) if (!m.done) { const X = clamp(at(yawOf(sub(m.pos, w.player.pos))), cx - span, cx + span); x.fillStyle = m.kind === 'ally' ? BLUE : m.kind === 'boss' ? RED : GREEN; x.beginPath(); x.moveTo(X, y + 16 * k); x.lineTo(X + 5 * k, y + 24 * k); x.lineTo(X - 5 * k, y + 24 * k); x.fill(); }
    x.strokeStyle = PALE; x.lineWidth = 2; this.line(cx, y + 14 * k, cx, y + 21 * k);
  }

  private markers(w: World) {
    const k = this.k, x = this.x;
    for (const m of w.mission.markers) {
      if (m.done || m.kind === 'boss' || w.lock.target?.fixed && flat(m.pos, w.lock.target.pos) < 1) continue;
      const color = m.kind === 'ally' ? BLUE : GREEN, d = flat(m.pos, w.player.pos), q = this.project({ ...m.pos, y: m.pos.y + (m.kind === 'ally' || m.label.startsWith('GEN') ? 15 : 7) });
      if (m.r && d < m.r && m.kind !== 'ally') { if (m.progress !== undefined) this.bar(this.w / 2 - 80 * k, this.h * .5 - 92 * k, 160 * k, 7 * k, m.progress, color); continue; }
      if (!q.front || q.x < 40 || q.x > this.w - 40 || q.y < 60 * k || q.y > this.h * .74) { this.arrow(m.pos, color, m.label); continue; }
      x.strokeStyle = color; x.lineWidth = 2; const s = 7 * k; this.line(q.x, q.y - s, q.x + s, q.y, q.x, q.y + s, q.x - s, q.y, q.x, q.y - s); this.text(m.label, q.x, q.y - 14 * k, color, 12); this.text(`${Math.round(d)} m`, q.x, q.y + 21 * k, color, 11); if (m.progress !== undefined && (m.kind === 'ally' || m.progress > 0 && m.progress < 1)) this.bar(q.x - 26 * k, q.y + 27 * k, 52 * k, 4 * k, m.progress, color);
    }
    for (const u of w.pickups) { const d = flat(u.pos, w.player.pos), q = this.project({ ...u.pos, y: u.pos.y + 3 }); if (q.front && d < 100) this.text({ repair: '+ REPAIR', boost: '◆ SHIELD', ammo: '▲ AMMO', energy: '⚡ ENERGY' }[u.kind], q.x, q.y, GREEN, 11); }
  }
  /** Points towards something off screen, on a ring round the centre. */
  private arrow(pos: V3, color: string, label: string) {
    const x = this.x, k = this.k, e = this.cam.position, a = wrap(yawOf({ x: pos.x - e.x, z: pos.z - e.z }) - this.camYaw()), R = Math.min(this.w * .36, 250 * k), X = this.w / 2 + Math.sin(a) * R, Y = this.h / 2 - Math.cos(a) * R * .62;
    x.save(); x.translate(X, Y); x.rotate(a); x.fillStyle = color; x.beginPath(); x.moveTo(0, -10 * k); x.lineTo(7 * k, 6 * k); x.lineTo(-7 * k, 6 * k); x.fill(); x.restore(); if (label !== 'missile') this.text(label, X, Y + 21 * k, color, 10);
  }
  private camYaw() { const d = this.cam.getWorldDirection(this.v); return yawOf(d); }

  private targets(w: World) {
    const x = this.x, k = this.k, p = w.player;
    for (const u of w.units) {
      if (u.dead || u.team === 0) continue;
      const c = w.centre(u), d = dist(c, p.pos), main = u === w.lock.target, q = this.project(c); if (d > w.loadout.stats.radar * 1.7 && !u.boss && !main) continue;
      if (!q.front || q.x < 0 || q.x > this.w || q.y < 0 || q.y > this.h) { if (u.kind === 'enemy' && (d < 110 || u.boss)) this.arrow(u.pos, u.boss ? RED : '#ff5360aa', u.boss ? u.name : 'missile'); continue; }
      const f = this.cam.projectionMatrix.elements[5] * this.h / 2, r = clamp(u.radius * 1.35 * f / d, 9 * k, this.h * .34), color = u.disabled > 0 ? PURPLE : RED, a = main ? 1 : .55; x.globalAlpha = a; x.strokeStyle = color; x.lineWidth = main ? 2.4 : 1.4; const l = r * .38;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.line(q.x + sx * r, q.y + sy * (r - l), q.x + sx * r, q.y + sy * r, q.x + sx * (r - l), q.y + sy * r);
      if (main) {
        this.text(u.name.toUpperCase(), q.x, q.y - r - 17 * k, color, 13); const bw = Math.max(54 * k, r * 1.5); this.bar(q.x - bw / 2, q.y - r - 11 * k, bw, 4 * k, u.armor / u.maxArmor, u.armor < u.maxArmor * .3 ? ORANGE : RED); if (u.maxShield) this.bar(q.x - bw / 2, q.y - r - 5 * k, bw, 3 * k, (u.shield + u.over) / u.maxShield, CYAN); this.text(`${Math.round(d)} m${u.disabled > 0 ? '  DISABLED' : u.healed > 0 ? '  REPAIRING' : ''}`, q.x, q.y + r + 15 * k, color, 12);
        // The diamond is where to shoot so that the shot and the target meet.
        const g = w.weapon.def, lead = g.speed && !g.turn ? leadPoint(w, p, u, g) : null; if (lead && Math.hypot(u.vel.x, u.vel.z) > 2) { const z = this.project(lead), s = 6 * k; if (z.front) { x.globalAlpha = .55; x.strokeStyle = '#ffe680'; x.lineWidth = 1; this.line(q.x, q.y, z.x, z.y); x.globalAlpha = 1; x.lineWidth = 2.2; this.line(z.x, z.y - s, z.x + s, z.y, z.x, z.y + s, z.x - s, z.y, z.x, z.y - s); } }
        if (g.kind === 'missile') { const L = w.lock; x.strokeStyle = L.full ? GREEN : ORANGE; x.lineWidth = 3; const R = r + (1 - L.progress) * 45 * k + 8 * k; x.beginPath(); x.arc(q.x, q.y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * L.progress); x.stroke(); if (L.full) this.text('LOCK', q.x + R + 8 * k, q.y + 4, GREEN, 13, 'left'); }
      } else if (u.boss) this.text(`${Math.round(d)} m`, q.x, q.y + r + 15 * k, color, 12);
      x.globalAlpha = 1;
      for (const o of u.parts ?? []) if (o.left > 0 && (o.kind === 'emitter' || !u.parts!.some(e => e.kind === 'emitter' && e.left > 0))) { const pt = partPos(u, o), z = this.project(pt), s = clamp(o.r * f / d, 5 * k, 60 * k); if (!z.front) continue; x.strokeStyle = o.kind === 'core' ? GREEN : '#ffe680'; x.lineWidth = 2; x.beginPath(); x.arc(z.x, z.y, s, 0, 7); x.stroke(); if (o.kind === 'emitter') this.bar(z.x - s, z.y + s + 4, s * 2, 3 * k, o.left / (o.hp * (.75 + w.difficulty * .045)), '#ffe680'); else this.text('CORE', z.x, z.y - s - 5, GREEN, 12); }
    }
  }

  private reticle(w: World, dt: number) {
    const x = this.x, k = this.k, p = w.player, d = this.cam.position, far = 160, g = this.project({ x: d.x + Math.sin(p.gunYaw) * Math.cos(p.gunPitch) * far, y: d.y + Math.sin(p.gunPitch) * far, z: d.z - Math.cos(p.gunYaw) * Math.cos(p.gunPitch) * far }), cx = this.w / 2, cy = this.h / 2, on = w.lock.target, color = p.hot ? RED : on ? RED : '#' + w.weapon.def.color.toString(16).padStart(6, '0');
    if (!g.front) return;
    // Dot: where you are looking. Reticle: where the gun has got to.
    x.fillStyle = PALE; x.fillRect(cx - 1.5, cy - 1.5, 3, 3); x.strokeStyle = color; x.lineWidth = 2; const R = (on ? 15 : 20) * k + Math.min(12, p.heat * .1) * k * .4;
    x.beginPath(); x.arc(g.x, g.y, R, 0, 7); x.globalAlpha = .75; x.stroke(); x.globalAlpha = 1; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.line(g.x + a * R * .72, g.y + b * R * .72, g.x + a * R * 1.45, g.y + b * R * 1.45);
    // Heat on the left, energy on the right, so you needn't look down.
    x.lineWidth = 4 * k;
    x.strokeStyle = '#ffb34730'; x.beginPath(); x.arc(cx, cy, 58 * k, Math.PI * .8, Math.PI * 1.2); x.stroke(); if (p.heat > 1) { x.strokeStyle = p.heat > 75 || p.hot ? RED : ORANGE; x.beginPath(); x.arc(cx, cy, 58 * k, Math.PI * .8, Math.PI * (.8 + .4 * p.heat / 100)); x.stroke(); } x.strokeStyle = '#25f4ff30'; x.beginPath(); x.arc(cx, cy, 58 * k, -Math.PI * .2, Math.PI * .2); x.stroke(); x.strokeStyle = CYAN; x.beginPath(); x.arc(cx, cy, 58 * k, Math.PI * (.2 - .4 * p.energy / p.maxEnergy), Math.PI * .2); x.stroke();
    const c = w.weapon.charge; if (c > 0) { x.strokeStyle = PALE; x.lineWidth = 3; x.beginPath(); x.arc(g.x, g.y, R + 7 * k, -Math.PI / 2, -Math.PI / 2 + 6.283 * c / w.weapon.def.charge); x.stroke(); }
    if (w.weapon.reload > 0) { x.strokeStyle = ORANGE; x.lineWidth = 3; x.beginPath(); x.arc(g.x, g.y, R + 7 * k, -Math.PI / 2, -Math.PI / 2 + 6.283 * (1 - w.weapon.reload / w.weapon.def.reload)); x.stroke(); }
    if (this.hitT > 0) { this.hitT -= dt; x.strokeStyle = this.hitKind === 'weak' ? '#ffe680' : this.hitKind === 'kill' ? RED : this.hitKind === 'soft' ? '#8aa' : '#fff'; x.lineWidth = this.hitKind === 'kill' ? 4 : 2.5; const a = 9 * k, b = 18 * k; for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) this.line(g.x + sx * a, g.y + sy * a, g.x + sx * b, g.y + sy * b); }
  }
}
const TITLE: Record<string, string> = { eliminate: 'ELIMINATE ALL HOSTILES', defend: 'DEFEND THE RELAY', escort: 'ESCORT THE TRANSPORT', generators: 'DESTROY THE GENERATORS', survive: 'HOLD OUT', capture: 'CAPTURE THE UPLINKS', recover: 'RECOVER THE TECHNOLOGY', boss: 'DESTROY THE COMMAND VEHICLE' };
