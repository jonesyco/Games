// The cockpit: a frame of dark metal, two gun barrels, three glowing displays and a row of warning lights.
// It has its own scene and camera, so it can never clip into the landscape or bend with the field of view.
import * as THREE from 'three';
import { clamp, lerp, wrap } from '../core/math.ts';
import { UPGRADES } from '../config/upgrades.ts';
import { blocked } from '../sim/weapons.ts';
import type { World } from '../sim/world.ts';
import { shape, slab } from './models.ts';

const CYAN = '#25f4ff', GREEN = '#4dff7a', ORANGE = '#ffa12e', PURPLE = '#b98aff', RED = '#ff3b4e', DIM = '#7cc3d6', PALE = '#d6fbff';
export const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

class Screen {
  readonly c = document.createElement('canvas'); readonly x: CanvasRenderingContext2D; readonly tex: THREE.CanvasTexture; readonly mesh: THREE.Mesh;
  constructor(w: number, h: number, pw: number, ph: number) {
    this.c.width = pw; this.c.height = ph; this.x = this.c.getContext('2d')!; this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, color: 0xc4c4c4 }));
  }
  begin() { const { x, c } = this; x.fillStyle = '#04101a'; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = '#25f4ff66'; x.lineWidth = 3; x.strokeRect(2, 2, c.width - 4, c.height - 4); }
  text(s: string, px: number, py: number, color = PALE, size = 26, align: CanvasTextAlign = 'left') { const x = this.x; x.font = `bold ${size}px 'Courier New',monospace`; x.textAlign = align; x.fillStyle = color; x.fillText(s, px, py); }
  bar(px: number, py: number, w: number, h: number, f: number, color: string) { const x = this.x; x.fillStyle = color + '2a'; x.fillRect(px, py, w, h); x.fillStyle = color; x.fillRect(px, py, w * clamp(f, 0, 1), h); }
}

export class Cockpit {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(64, 1, .05, 30);
  private readonly rig = new THREE.Group(); private readonly radar = new Screen(1.02, .72, 512, 360); private readonly main = new Screen(1.25, .72, 624, 360); private readonly hull = new Screen(1.02, .72, 512, 360);
  private readonly guns: THREE.Group[] = []; private readonly lamps: { mesh: THREE.Mesh; on: THREE.Color }[] = []; private readonly sides: THREE.Object3D[] = []; private readonly roof: THREE.Object3D[] = [];
  private readonly frame: THREE.LineBasicMaterial; private readonly gunGlow: THREE.MeshBasicMaterial; private readonly lamp: THREE.PointLight;
  private recoil = [0, 0]; private hurt = 0; private refresh = 0; private lastYaw = 0; private sway = 0; private bob = 0; private low = 0; private yaw = 0;

  constructor() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x10141f, metalness: .8, roughness: .42, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.frame = new THREE.LineBasicMaterial({ color: 0x1fb6c6 }); this.gunGlow = new THREE.MeshBasicMaterial({ color: 0x25f4ff });
    const put = (g: THREE.BufferGeometry[], to: THREE.Object3D = this.rig, angle = 20) => { const s = shape(g, angle); to.add(new THREE.Mesh(s.fill, metal), new THREE.LineSegments(s.edge, this.frame)); };
    // Dashboard: a wide desk with three angled housings.
    const dash = new THREE.Group(); this.rig.add(dash);
    put([slab([[-2.6, -.25], [-1.7, -.62], [1.7, -.62], [2.6, -.25], [2.6, .9], [-2.6, .9]], -1.8, -1.22, .97), new THREE.BoxGeometry(1.4, .8, .1).rotateX(-.42).translate(0, -.83, -.5)], dash);
    dash.position.z = -1.75;
    this.main.mesh.position.set(0, -.81, -2.19); this.main.mesh.rotation.x = -.42; this.rig.add(this.main.mesh);
    for (const [screen, s] of [[this.radar, -1], [this.hull, 1]] as const) {
      const g = new THREE.Group(); put([new THREE.BoxGeometry(1.14, .82, .1).translate(0, 0, -.06), new THREE.BoxGeometry(.1, .5, .1).translate(0, -.6, -.1)], g); g.add(screen.mesh); g.position.set(s * 1.36, -.73, -2.12); g.rotation.set(-.36, -s * .42, 0, 'YXZ'); this.rig.add(g); this.sides.push(g);
      // Struts run up from the dash and meet the roof.
      const p = new THREE.Group(); put([new THREE.BoxGeometry(.13, 3.2, .16).rotateZ(s * .3).translate(s * 2.02, .45, -2.1), new THREE.BoxGeometry(.2, .5, .24).rotateZ(s * .3).translate(s * 2.32, -.55, -2.08)], p); this.rig.add(p); this.sides.push(p);
      const gun = new THREE.Group(), tube = (r: number, l: number, z: number) => new THREE.CylinderGeometry(r, r * 1.12, l, 8).rotateX(-Math.PI / 2).translate(0, 0, z);
      put([tube(.085, 2.4, -1.2), tube(.13, .7, -.35), tube(.115, .3, -2.35)], gun, 30); gun.add(new THREE.Mesh(new THREE.CylinderGeometry(.121, .121, .05, 8).rotateX(Math.PI / 2).translate(0, 0, -2.05), this.gunGlow));
      gun.position.set(s * 1.12, -.78, -2.62); gun.rotation.set(.1, s * .16, 0); this.guns.push(gun); this.rig.add(gun);
    }
    put([slab([[-2.4, -.3], [2.4, -.3], [2.4, .5], [-2.4, .5]], 1.24, 1.5, 1.05), new THREE.BoxGeometry(.9, .14, .3).translate(0, 1.2, -.25)], this.rig); this.rig.children.slice(-2).forEach(o => { o.position.set(0, .3, -2); this.roof.push(o); });
    ['DAMAGE', 'MISSILE', 'HEAT', 'EMP'].forEach((_, i) => { const on = new THREE.Color([0xff3b4e, 0xffa12e, 0xff6a1f, 0xb35cff][i]).multiplyScalar(2), mesh = new THREE.Mesh(new THREE.BoxGeometry(.2, .035, .03), new THREE.MeshBasicMaterial({ color: 0x1a1a22 })); mesh.position.set((i - 1.5) * .27, -.402, -2.36); this.rig.add(mesh); this.lamps.push({ mesh, on }); });
    this.lamp = new THREE.PointLight(0x25f4ff, 3, 6); this.lamp.position.set(0, -.2, -1.4); this.scene.add(this.rig, new THREE.HemisphereLight(0x9fdcff, 0x201038, 1.3), this.lamp);
  }
  resize(aspect: number) { // Narrow windows see more from top to bottom instead of losing the side displays.
    const half = Math.tan(32 * Math.PI / 180) * Math.max(1, 1.62 / aspect); this.camera.fov = Math.atan(half) * 360 / Math.PI; this.low = (half - Math.tan(32 * Math.PI / 180)) * 2.1; this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); this.roof.forEach(o => { o.visible = this.low < .1; }); const k = clamp(aspect / 1.78, .91, 1.35); this.sides.forEach((g, i) => { if (g.userData.x === undefined) g.userData.x = g.position.x; const strut = i % 2 === 1; g.position.x = strut ? (i < 2 ? -1 : 1) * 2.05 * (k - 1) : g.userData.x * Math.max(k, .8); g.scale.setScalar(strut ? 1 : Math.min(1, k + .12)); }); }

  fire(side: number, kick: number) { this.recoil[side > 0 ? 1 : 0] = Math.min(1, this.recoil[side > 0 ? 1 : 0] + kick); }
  hit(k: number) { this.hurt = Math.min(1, this.hurt + k); }

  update(w: World, dt: number, shake: THREE.Vector3, look: number, yaw: number) {
    this.yaw = yaw; const p = w.player, turn = wrap(p.gunYaw - this.lastYaw) / Math.max(dt, .001); this.lastYaw = p.gunYaw;
    this.sway = lerp(this.sway, clamp(turn * .02, -.07, .07), Math.min(1, dt * 7)); this.bob += dt; this.hurt = Math.max(0, this.hurt - dt * 1.6);
    this.rig.position.set(-this.sway + shake.x * .16, -.13 - this.low + Math.sin(this.bob * 1.9) * .006 + clamp(-p.vel.y * .004, -.03, .03) + shake.y * .16, 0); this.rig.rotation.set(0, 0, this.sway * .35 + shake.z * .12);
    this.camera.rotation.set(0, -look, 0);
    const bore = { fighter: .72, paladin: 1, goliath: 1.5 }[w.tank.id]; this.guns.forEach((g, i) => { g.scale.set(bore, bore, 1); this.recoil[i] = Math.max(0, this.recoil[i] - dt * 6); g.position.z = -2.62 + this.recoil[i] * .2; });
    const c = w.weapon.def.color, warn = this.hurt > .05 ? this.hurt : 0; this.gunGlow.color.set(p.hot ? 0xff3b1e : c).multiplyScalar(.9);
    this.frame.color.set(w.tank.color).multiplyScalar(.7).lerp(new THREE.Color(0xc01828), warn); this.lamp.color.set(warn > .1 ? 0xff3b4e : w.tank.color); this.lamp.intensity = 3 + warn * 4;
    const blink = this.bob % .4 < .24, on = [p.sinceHit < 1 || p.armor < p.maxArmor * .3 && blink, w.incoming.length > 0 && blink, p.hot && blink || p.heat > 75, p.disabled > 0 && blink || p.stalled > 0];
    this.lamps.forEach((l, i) => { const m = l.mesh.material as THREE.MeshBasicMaterial; if (on[i]) m.color.copy(l.on); else m.color.set(0x1c1c28); });
    if ((this.refresh -= dt) <= 0) { this.refresh = .045; this.drawRadar(w); this.drawMain(w); this.drawHull(w); if (p.disabled > 0) for (const s of [this.radar, this.main, this.hull]) glitch(s); for (const s of [this.radar, this.main, this.hull]) s.tex.needsUpdate = true; }
  }

  private drawRadar(w: World) {
    const s = this.radar, x = s.x, p = w.player, range = w.loadout.stats.radar, cx = 256, cy = 186, R = 152, k = R / range; s.begin();
    x.strokeStyle = '#25f4ff55'; x.lineWidth = 2; for (const r of [1, .66, .33]) { x.beginPath(); x.arc(cx, cy, R * r, 0, 7); x.stroke(); }
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip(); x.translate(cx, cy); x.rotate(-this.yaw);
    x.fillStyle = '#25f4ff30'; for (const o of w.terrain.obstacles) { const a = (o.x - p.pos.x) * k, b = (o.z - p.pos.z) * k; if (a * a + b * b > R * R * 1.2) continue; if (o.shape === 'box') x.fillRect(a - o.hx * k, b - o.hz * k, o.hx * 2 * k, o.hz * 2 * k); else { x.beginPath(); x.arc(a, b, o.r * k, 0, 7); x.fill(); } }
    for (const h of w.terrain.hazards) { x.strokeStyle = h.live || h.warn ? '#ffa12ecc' : '#ffa12e55'; x.beginPath(); x.arc((h.x - p.pos.x) * k, (h.z - p.pos.z) * k, h.r * k, 0, 7); x.stroke(); }
    x.restore(); x.fillStyle = '#25f4ff18'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, -Math.PI / 2 - .6, -Math.PI / 2 + .6); x.fill();
    const c = Math.cos(this.yaw), q = Math.sin(this.yaw), at = (o: { x: number; z: number }, clampIt = false): [number, number, boolean] => { const dx = o.x - p.pos.x, dz = o.z - p.pos.z, d = Math.hypot(dx, dz), f = d > range ? range / d : 1; return [cx + (dx * c + dz * q) * k * (clampIt ? f : 1), cy + (-dx * q + dz * c) * k * (clampIt ? f : 1), d <= range]; };
    const dot = (o: { x: number; z: number }, color: string, size: number, edge = false, square = false) => { const [a, b, inside] = at(o, edge); if (!inside && !edge) return; x.fillStyle = color; if (square) x.fillRect(a - size, b - size, size * 2, size * 2); else { x.beginPath(); x.arc(a, b, size, 0, 7); x.fill(); } };
    for (const m of w.mission.markers) if (!m.done && m.kind !== 'boss') dot(m.pos, m.kind === 'ally' ? '#5aa9ff' : GREEN, 8, true, true);
    for (const u of w.pickups) dot(u.pos, PALE, 4); for (const u of w.units) if (u.team === 1 && !u.dead && u.kind === 'enemy') dot(u.pos, u.disabled > 0 ? PURPLE : RED, u.boss ? 13 : 5 + u.radius, !!u.boss); for (const m of w.incoming) dot(m.pos, ORANGE, 5);
    x.fillStyle = CYAN; x.beginPath(); x.moveTo(cx, cy - 11); x.lineTo(cx + 8, cy + 9); x.lineTo(cx - 8, cy + 9); x.fill();
    s.text('RADAR', 18, 34, DIM, 22); s.text(`${Math.round(range)} m`, 494, 34, DIM, 22, 'right');
    const foes = w.units.filter(u => u.team === 1 && u.kind === 'enemy' && !u.dead).length; s.text(`${foes}`, 494, 342, foes ? RED : DIM, 34, 'right'); s.text('HOSTILE', 494, 308, DIM, 18, 'right');
  }

  private drawMain(w: World) {
    const s = this.main, x = s.x, p = w.player, g = w.weapon, d = g.def, why = blocked(p, g), col = hex(d.color); s.begin();
    s.text(d.name.toUpperCase(), 22, 46, why === 'empty' || why === 'overheated' || why === 'disabled' ? RED : col, 34); const mk = w.loadout.marks[d.id] ?? 1; if (mk > 1) s.text(`Mk ${mk}`, 602, 46, DIM, 26, 'right');
    const energy = !Number.isFinite(d.mag); s.text(energy ? '∞' : `${g.ammo}`, 22, 116, g.ammo ? PALE : RED, 62); if (!energy) s.text(Number.isFinite(g.reserve) ? `/ ${g.reserve}` : '/ ∞', 30 + String(g.ammo).length * 38, 114, DIM, 32);
    const state = why === 'disabled' ? 'SYSTEMS DOWN' : why === 'overheated' ? 'OVERHEATED' : why === 'reloading' ? 'RELOADING' : why === 'empty' ? 'NO AMMUNITION' : why === 'energy' ? 'LOW ENERGY' : d.kind === 'missile' ? w.lock.full ? 'LOCKED' : w.lock.target ? 'LOCKING' : 'NO TARGET' : g.cool > .7 ? 'CHARGING' : 'READY';
    s.text(state, 602, 108, why ? RED : w.lock.full || state === 'READY' ? GREEN : ORANGE, 28, 'right');
    const f = g.reload > 0 ? 1 - g.reload / d.reload : d.charge && g.charge > 0 ? g.charge / d.charge : g.cool > .7 ? 1 - g.cool * d.rate : energy ? 1 : g.ammo / d.mag; s.bar(22, 132, 580, 10, f, g.reload > 0 ? ORANGE : col);
    const hot = p.hot || p.heat > 75; s.text('HEAT', 22, 188, hot ? RED : DIM, 24); s.bar(120, 170, 482, 20, p.heat / 100, p.hot ? RED : p.heat > 75 ? '#ff6a1f' : p.heat > 45 ? ORANGE : GREEN); s.text('ENERGY', 22, 226, p.stalled > 0 ? PURPLE : DIM, 24); s.bar(120, 208, 482, 20, p.energy / p.maxEnergy, p.stalled > 0 ? PURPLE : CYAN);
    const n = p.weapons.length, bw = 580 / Math.max(n, 4); p.weapons.forEach((o, i) => { const a = i === w.slot, X = 22 + i * bw, y = 250; x.strokeStyle = a ? hex(o.def.color) : '#25f4ff44'; x.lineWidth = a ? 4 : 2; x.strokeRect(X + 2, y, bw - 8, 90); if (a) { x.fillStyle = hex(o.def.color) + '2c'; x.fillRect(X + 2, y, bw - 8, 90); } s.text(`${i + 1}`, X + 10, y + 26, a ? PALE : DIM, 22); s.text(SHORT[o.def.id] ?? '', X + bw / 2 - 2, y + 56, o.ammo || o.reserve ? hex(o.def.color) : '#7a3a44', n > 5 ? 18 : 24, 'center'); s.text(Number.isFinite(o.def.reserve) ? `${(Number.isFinite(o.ammo) ? o.ammo : 0) + o.reserve}` : '∞', X + bw / 2 - 2, y + 82, o.reload > 0 ? ORANGE : DIM, 20, 'center'); });
  }

  private drawHull(w: World) {
    const s = this.hull, x = s.x, p = w.player, a = p.armor / p.maxArmor, sh = p.maxShield ? p.shield / p.maxShield : 0, flash = p.sinceHit < .6 && p.sinceHit % .2 < .1; s.begin();
    s.text('SHIELD', 18, 36, DIM, 22); s.text(`${Math.ceil(p.shield + p.over)}`, 300, 38, p.over > 0 ? GREEN : p.shield > 0 ? CYAN : RED, 32, 'right'); s.bar(18, 48, 282, 20, sh, CYAN); if (p.over > 0) s.bar(18, 48, 282, 20, p.over / 50, GREEN);
    const ac = a > .55 ? GREEN : a > .3 ? ORANGE : RED; s.text('ARMOR', 18, 112, DIM, 22); s.text(`${Math.ceil(p.armor)}`, 300, 114, ac, 32, 'right'); s.bar(18, 124, 282, 20, a, flash ? '#ffffff' : ac);
    const sp = Math.hypot(p.vel.x, p.vel.z); s.text('SPEED', 18, 190, DIM, 22); s.text(`${Math.round(sp * 3.6)}`, 240, 192, w.boosting ? ORANGE : PALE, 32, 'right'); s.text('km/h', 300, 190, DIM, 20, 'right'); s.bar(18, 202, 282, 10, sp / (p.speed * 1.8), w.boosting ? ORANGE : CYAN);
    // The tank from above, coloured by its state, with the shield drawn round it.
    const cx = 404, cy = 124; x.save(); x.translate(cx, cy); x.strokeStyle = p.over > 0 ? GREEN : CYAN; x.globalAlpha = .12 + .88 * Math.min(1, sh + (p.over > 0 ? 1 : 0)); x.lineWidth = 5; x.beginPath(); x.ellipse(0, 0, 78, 94, 0, 0, 7); x.stroke(); x.globalAlpha = 1; x.rotate(wrap(p.yaw - this.yaw)); x.strokeStyle = x.fillStyle = flash ? '#fff' : ac; x.lineWidth = 3; x.beginPath(); ([[-18, -62], [18, -62], [44, -40], [50, 40], [28, 58], [-28, 58], [-50, 40], [-44, -40]] as const).forEach(([a1, b1], i) => i ? x.lineTo(a1, b1) : x.moveTo(a1, b1)); x.closePath(); x.globalAlpha = .22; x.fill(); x.globalAlpha = 1; x.stroke(); x.restore(); x.save(); x.translate(cx, cy); x.rotate(wrap(p.gunYaw - this.yaw)); x.strokeStyle = PALE; x.lineWidth = 3; x.strokeRect(-16, -14, 32, 32); x.beginPath(); x.moveTo(-6, -14); x.lineTo(-6, -68); x.moveTo(6, -14); x.lineTo(6, -68); x.stroke(); x.restore();
    // What is fitted.
    s.text('SYSTEMS', 18, 252, DIM, 20); const lv = w.loadout.levels; UPGRADES.forEach((u, i) => { const n = lv[u.id] ?? 0, X = 20 + i % 6 * 81, y = 264 + Math.floor(i / 6) * 44; s.text(u.id.slice(0, 4).toUpperCase(), X, y + 16, n ? PALE : '#33505c', 17); for (let t = 0; t < u.costs.length; t++) { x.fillStyle = t < n ? GREEN : '#1d3843'; x.fillRect(X + t * 16, y + 23, 12, 7); } });
  }
  dispose() { this.scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); }
}
export const SHORT: Record<string, string> = { pulse: 'PULSE', plasma: 'PLASMA', laser: 'LASER', missile: 'MISSILE', rocket: 'ROCKET', emp: 'EMP', rail: 'RAIL', shock: 'SHOCK' };
function glitch(s: Screen) { const { x, c } = s; for (let i = 0; i < 9; i++) { const y = Math.random() * c.height, h = 6 + Math.random() * 34; x.drawImage(c, 0, y, c.width, h, (Math.random() - .5) * 120, y, c.width, h); } x.fillStyle = `rgba(179,92,255,${Math.random() * .3})`; x.fillRect(0, 0, c.width, c.height); }
