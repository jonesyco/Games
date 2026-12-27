// The renderer: turns a World into pictures. It only ever reads the world.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { clamp, type V3 } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { GameEvent, Marker, Projectile, Strike, Unit } from '../sim/types.ts';
import type { Settings } from '../game/settings.ts';
import { Cockpit } from './cockpit.ts';
import { Effects } from './effects.ts';
import { areaMaterial, drape, glowTexture, Landscape } from './landscape.ts';
import { makeModel, type Model } from './models.ts';
import type { Hud } from './hud.ts';

const QUALITY = { low: 0, medium: 1, high: 2 }, PICKUP = { repair: 0x4dff7a, boost: 0x25f4ff, ammo: 0xffa12e, energy: 0xffe680 };
interface Body { model: Model; shield: THREE.Mesh; jets: THREE.Sprite[]; flash: number; hit: number; parts: THREE.Mesh[]; smoke: number; born: number }

export class View {
  readonly renderer: THREE.WebGLRenderer; readonly camera = new THREE.PerspectiveCamera(75, 1, .3, 1200);
  private scene = new THREE.Scene(); private readonly composer: EffectComposer; private readonly world: RenderPass; private readonly inside: RenderPass; private readonly bloom: UnrealBloomPass; private readonly lens: ShaderPass;
  private readonly cockpit = new Cockpit(); private readonly hud: Hud; private settings: Settings;
  private land: Landscape | null = null; private fx: Effects | null = null; private bodies = new Map<number, Body>(); private items = new Map<number, THREE.Group>(); private areas = new Map<Strike | Marker, THREE.Group>();
  private bolts!: THREE.InstancedMesh; private built: World | null = null; private samples = -1;
  private trauma = 0; private shake = new THREE.Vector3(); private kick = 0; private t = 0; private glitch = 0; private side = 1;
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private readonly c = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, hud: Hud, settings: Settings) {
    this.hud = hud; this.settings = settings; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15; this.renderer.info.autoReset = false;
    this.composer = new EffectComposer(this.renderer); this.world = new RenderPass(this.scene, this.camera); this.inside = new RenderPass(this.cockpit.scene, this.cockpit.camera); this.inside.clear = false; this.inside.clearDepth = true; this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .34, .5, .42);
    this.lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, emp: { value: 0 }, hurt: { value: 0 }, boost: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform float t,emp,hurt,boost;float h(float n){return fract(sin(n)*43758.5453);}
void main(){vec2 p=u,d=u-.5;float r=dot(d,d);if(emp>.01){float b=floor(u.y*36.);p.x+=(h(b+floor(t*24.))-.5)*.09*emp*step(.6,h(b*1.7+floor(t*13.)));p.y+=sin(u.x*30.+t*40.)*.003*emp;}
float k=.006*boost*r*4.+.014*emp+.004*hurt;vec3 c=vec3(texture2D(tDiffuse,p+d*k).r,texture2D(tDiffuse,p).g,texture2D(tDiffuse,p-d*k).b);c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.8,.55,1.2),emp*.45);c*=1.-r*.55;c+=vec3(.42,.015,.04)*hurt*smoothstep(.12,.5,r);gl_FragColor=vec4(c,1.);}` });
    for (const p of [this.world, this.inside, this.bloom, this.lens, new OutputPass()]) this.composer.addPass(p);
    this.apply(settings);
  }
  get quality() { return QUALITY[this.settings.quality]; }

  apply(s: Settings) {
    this.settings = s; const w = innerWidth, h = innerHeight, rows = s.resolution === 'native' ? h * Math.min(devicePixelRatio || 1, s.quality === 'high' ? 2 : 1.5) : Math.min(+s.resolution, h * 2), ratio = rows / h;
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); const n = [0, 2, 4][this.quality]; if (n !== this.samples) { this.samples = n; for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = n; t.dispose(); } }
    this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); this.bloom.enabled = this.quality > 0; this.camera.aspect = w / h; this.camera.fov = s.fov; this.camera.updateProjectionMatrix(); this.cockpit.resize(w / h); this.hud.resize();
    if (this.fx) this.fx.mat.uniforms.k.value = rows / 2 / Math.tan(s.fov * Math.PI / 360);
  }

  /** Builds everything for a new battle and throws away the last one. */
  load(w: World) {
    this.unload(); this.built = w; const b = w.terrain.biome; this.scene = new THREE.Scene(); this.world.scene = this.scene; this.scene.fog = new THREE.Fog(b.fog, b.fogNear, b.fogFar); this.scene.background = new THREE.Color(b.fog);
    this.land = new Landscape(w.terrain, w.mission.spec.seed, this.quality); this.fx = new Effects(this.quality); this.scene.add(this.land.group, this.fx.group);
    this.bolts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ fog: false }), 220); this.bolts.frustumCulled = false; this.bolts.count = 0; this.bolts.setColorAt(0, this.c.set(0)); this.scene.add(this.bolts);
    this.trauma = this.glitch = this.kick = 0; this.hud.reset(); this.apply(this.settings);
  }
  private unload() { this.land?.dispose(); this.fx?.dispose(); this.bodies.forEach(b => this.drop(b)); this.bodies.clear(); this.items.forEach(g => g.traverse(clean)); this.items.clear(); this.areas.forEach(g => g.traverse(clean)); this.areas.clear(); if (this.bolts) { this.bolts.dispose(); this.bolts.geometry.dispose(); (this.bolts.material as THREE.Material).dispose(); } }
  private drop(b: Body) { this.scene.remove(b.model.root); b.model.dispose(); (b.shield.material as THREE.Material).dispose(); b.jets.forEach(j => j.material.dispose()); b.parts.forEach(p => (p.material as THREE.Material).dispose()); }

  private body(u: Unit): Body {
    const color = u.kind === 'enemy' ? u.def!.color : u.team ? 0xff4d3c : 0x4da3ff, model = makeModel(u.def?.id ?? u.kind, color);
    const shield = new THREE.Mesh(BUBBLE, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(0x3fdcff) }, k: { value: 0 } }, vertexShader: 'varying vec3 n,v;varying vec3 q;void main(){q=position;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec3 n,v,q;uniform vec3 c;uniform float k;void main(){float f=pow(clamp(1.-abs(dot(n,v)),0.,1.),2.);vec3 g=abs(fract(q*4.)-.5);float l=smoothstep(.43,.5,max(g.x,max(g.y,g.z)));gl_FragColor=vec4(c,(f*.9+l*.35+.06)*k);}' }));
    shield.scale.setScalar(u.radius * 1.35); shield.visible = false; if (u.fixed) shield.position.y = u.radius * .5; model.root.add(shield);
    const jets = model.jets.map(([x, y, z, s]) => { const j = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); j.position.set(x, y, z); j.scale.setScalar(s); model.root.add(j); return j; });
    const parts = (u.parts ?? []).map(p => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r * (p.kind === 'core' ? .62 : .55), 0), new THREE.MeshBasicMaterial({ color: p.kind === 'core' ? 0x4dff7a : 0x25f4ff })); m.position.set(p.x, p.y, p.z); model.root.add(m); return m; });
    this.scene.add(model.root); const b = { model, shield, jets, flash: 0, hit: 0, parts, smoke: 0, born: this.t }; this.bodies.set(u.id, b); return b;
  }

  private units(w: World, dt: number) {
    const seen = new Set<number>(), fx = this.fx!;
    for (const u of w.units) {
      if (u === w.player || u.dead) continue; seen.add(u.id); const b = this.bodies.get(u.id) ?? this.body(u), { root, turret, spin } = b.model;
      root.position.set(u.pos.x, u.pos.y, u.pos.z); root.rotation.set(u.pitch * .8, -u.yaw, u.roll * .8, 'YXZ'); if (turret) { turret.rotation.set(0, -(u.gunYaw - u.yaw), 0); }
      if (spin) spin.rotation.y += dt * (u.kind === 'enemy' ? 3 : 1.1) * (u.disabled > 0 ? .1 : 1);
      // New arrivals flicker into being.
      const age = this.t - b.born; root.scale.setScalar(age < .5 && u.kind === 'enemy' ? .3 + age * 1.4 : 1);
      b.flash = Math.max(0, b.flash - dt * 7); b.hit = Math.max(0, b.hit - dt * 2.4); const off = u.disabled > 0, f = off ? .25 + .5 * +(Math.random() > .7) : 1;
      b.model.edge.color.copy(b.model.color).multiplyScalar(1.15 * f).lerp(WHITE, b.flash * .5); b.model.glow.color.copy(b.model.color).multiplyScalar(1.5 * f + b.flash * .4); b.model.fill.emissiveIntensity = .035 + b.flash * .16;
      const s = b.shield.material as THREE.ShaderMaterial, k = Math.max(u.shield > 0 ? b.hit * .6 : 0, u.over > 0 ? .5 : 0, u.healed > 0 ? .4 : 0, u.fixed && u.shield > 0 ? .22 : 0); b.shield.visible = k > .01; s.uniforms.k.value = k; s.uniforms.c.value.set(u.healed > 0 || u.over > 0 ? 0xc56bff : 0x3fdcff);
      const go = Math.hypot(u.vel.x, u.vel.z) / (u.speed || 1); b.jets.forEach((j, i) => { j.material.opacity = off ? 0 : .35 + go * .6 + Math.random() * .1; j.scale.setScalar(b.model.jets[i][3] * (1.2 + go * 1.1)); });
      (u.parts ?? []).forEach((p, i) => { const m = b.parts[i]; m.visible = p.left > 0; m.rotation.y += dt * 3; const vent = u.boss!.vent > 0; if (p.kind === 'core') (m.material as THREE.MeshBasicMaterial).color.setHex(0x4dff7a).multiplyScalar(vent ? 2 + Math.sin(this.t * 20) : 1.2); });
      if ((b.smoke -= dt) <= 0) {
        b.smoke = .07; const h = u.armor / u.maxArmor;
        if (h < .45) fx.puff({ x: u.pos.x, y: u.pos.y + 1.5, z: u.pos.z }, h < .22 ? 0x6b2a18 : 0x30283a, 2.2 * (1 + u.radius * .2), 1.1, { x: Math.random() - .5, y: 5, z: Math.random() - .5 }, { drag: .6 });
        if (off) fx.spray(w.centre(u), 0xb98aff, 3, 12, .5, .25); if (u.boss && u.boss.vent > 0) fx.spray({ x: u.pos.x, y: u.pos.y + 4, z: u.pos.z }, 0x4dff7a, 6, 16, 1.4, .6, { up: 9 });
        if (go > .5 && u.hover < 4) fx.puff({ x: u.pos.x, y: w.terrain.height(u.pos.x, u.pos.z) + .5, z: u.pos.z }, this.c.set(w.terrain.biome.line).multiplyScalar(.25), 1.8, .7, { x: 0, y: 1.5, z: 0 });
      }
    }
    for (const [id, b] of this.bodies) if (!seen.has(id)) { this.drop(b); this.bodies.delete(id); }
  }

  private shots(w: World, dt: number) {
    const list = w.projectiles, fx = this.fx!; let n = 0;
    for (const p of list) {
      if (n >= 220) break; const d = p.def, l = d.kind === 'missile' ? 1.5 : d.speed / 62; this.a.set(p.vel.x, p.vel.y, p.vel.z).normalize(); this.q.setFromUnitVectors(FORWARD, this.a); const s = .17 * d.size, round = d.size > 2;
      this.m.compose(this.b.set(p.pos.x, p.pos.y, p.pos.z), this.q, this.a.set(s * (round ? 1.5 : 1), s * (round ? 1.5 : 1), round ? s * 2.4 : l)); this.bolts.setMatrixAt(n, this.m); this.bolts.setColorAt(n, this.c.set(d.color).multiplyScalar(2.1)); n++;
      this.trail(p, fx, dt);
    }
    this.bolts.count = n; this.bolts.instanceMatrix.needsUpdate = true; if (this.bolts.instanceColor) this.bolts.instanceColor.needsUpdate = true;
  }
  private trail(p: Projectile, fx: Effects, dt: number) {
    const d = p.def; if (d.size < 1.35 || Math.random() > dt * 75) return; const back = { x: p.pos.x - p.vel.x * dt * Math.random(), y: p.pos.y - p.vel.y * dt * Math.random(), z: p.pos.z - p.vel.z * dt * Math.random() };
    if (d.kind === 'missile' || d.id === 'rocket') { fx.puff(back, d.color, 1.5, .4); fx.puff(back, 0x3a3044, 1.7, .9, { x: 0, y: .6, z: 0 }); } else fx.puff(back, d.color, d.size * .75, .3, { x: Math.random() * 3 - 1.5, y: Math.random() * 3 - 1.5, z: Math.random() * 3 - 1.5 });
  }

  private things(w: World) {
    const seen = new Set<number>();
    for (const p of w.pickups) { seen.add(p.id); let g = this.items.get(p.id); if (!g) { const c = PICKUP[p.kind]; g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.OctahedronGeometry(1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), wireframe: true })), new THREE.Mesh(new THREE.OctahedronGeometry(.55), new THREE.MeshBasicMaterial({ color: c })), column(c, 1.1, 12, .3)); this.items.set(p.id, g); this.scene.add(g); } g.position.set(p.pos.x, p.pos.y + Math.sin(this.t * 2 + p.id) * .4, p.pos.z); g.rotation.y = this.t * 1.6; g.visible = p.life > 6 || this.t % .3 < .18; }
    for (const [id, g] of this.items) if (!seen.has(id)) { this.scene.remove(g); g.traverse(clean); this.items.delete(id); }
    const keep = new Set<Strike | Marker>();
    const area = (o: Strike | Marker, pos: V3, r: number, color: number, look: number, tall: number, fill: number) => { keep.add(o); let g = this.areas.get(o); if (!g) { g = new THREE.Group(); g.add(new THREE.Mesh(drape(w.terrain, pos.x, pos.z, r), areaMaterial(color, look, this.land!.time))); if (tall) { const k = column(color, r, tall, .2); k.position.set(pos.x, w.terrain.height(pos.x, pos.z), pos.z); g.add(k); } this.areas.set(o, g); this.scene.add(g); } ((g.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.fill.value = fill; };
    for (const s of w.strikes) { area(s, s.pos, s.r, 0xff3048, 4, 0, 1 - s.t / s.total); if (w.terrain.biome.hazard === 'meteor' && s.team === -1) { const h = s.t * 90; this.fx!.puff({ x: s.pos.x + h * .5, y: s.pos.y + h, z: s.pos.z - h * .3 }, 0xffa04a, 5, .35); } }
    for (const m of w.mission.markers) if (!m.done && m.kind !== 'ally' && m.kind !== 'boss') area(m, m.pos, m.r ?? 8, m.kind === 'item' ? 0xffe680 : 0x4dff7a, 0, m.kind === 'item' ? 60 : 26, m.progress ?? 0);
    for (const [k, g] of this.areas) if (!keep.has(k)) { this.scene.remove(g); g.traverse(clean); this.areas.delete(k); }
  }

  /** Shows what just happened. */
  handle(w: World, events: GameEvent[]) {
    const fx = this.fx!, p = w.player;
    for (const e of events) switch (e.t) {
      case 'shot': {
        if (e.unit === p) { this.cockpit.fire(this.side, e.def.recoil); this.side *= -1; this.kick = Math.min(1.6, this.kick + e.def.recoil * .5); this.trauma = Math.min(1, this.trauma + e.def.recoil * .09); if (e.def.kind !== 'shock') fx.spray(e.pos, e.def.color, 3 + e.def.size * 2, 14, .4 * e.def.size, .16, { dir: e.dir, cone: .4 }); fx.flash(e.pos, e.def.color, 22 * e.def.size, .08); }
        else { fx.puff(e.pos, e.def.color, 2.4 * e.def.size, .13); fx.spray(e.pos, e.def.color, 3, 12, .5, .18, { dir: e.dir, cone: .4 }); }
        break;
      }
      case 'beam': { const rail = e.def.kind === 'rail'; fx.beam(e.from, e.to, e.def.color, (rail ? .3 : .12) * e.def.size, rail ? .55 : .05); if (rail) { for (let i = 0; i < 40; i++) { const k = i / 40; fx.puff({ x: e.from.x + (e.to.x - e.from.x) * k, y: e.from.y + (e.to.y - e.from.y) * k, z: e.from.z + (e.to.z - e.from.z) * k }, 0x8fd0ff, .8, .7, { x: Math.random() * 3 - 1.5, y: Math.random() * 3 - 1.5, z: Math.random() * 3 - 1.5 }); } } else if (Math.random() < .5) fx.spray(e.to, e.def.color, 2, 9, .5, .2); break; }
      case 'hit': {
        const color = e.def?.color ?? 0xffa12e; fx.spray(e.pos, e.shield ? 0x6fe6ff : color, e.unit ? 7 : 5, 15, .45, .32, { fall: 12 }); if (e.weak) fx.spray(e.pos, 0xffe680, 7, 20, .5, .4, { fall: 12 });
        const b = e.unit && this.bodies.get(e.unit.id); if (b) { b.flash = 1; b.hit = 1; }
        if (e.byPlayer && e.unit) { this.hud.hit(e.weak ? 'weak' : e.soft ? 'soft' : 'hit'); if (e.weak && e.amount > 4) this.hud.tag(e.pos, 'WEAK POINT', '#ffe680'); if (e.soft) this.hud.tag(e.pos, 'DEFLECTED', '#9ab'); }
        break;
      }
      case 'boom': fx.boom(e.pos, e.size, e.color); this.rumble(p.pos, e.pos, e.size * .035); break;
      case 'part': fx.wreck(e.pos, 7, 0x25f4ff, w.terrain.height(e.pos.x, e.pos.z)); this.hud.say(`${e.name} destroyed`, 'good'); break;
      case 'destroyed': { const u = e.unit; if (u === p) { this.trauma = 1; fx.wreck({ ...p.pos }, 9, 0x25f4ff, w.terrain.height(p.pos.x, p.pos.z)); } else { fx.wreck(w.centre(u), u.radius * (u.boss ? 2.2 : 2), u.def?.color ?? 0xff5a3c, w.terrain.height(u.pos.x, u.pos.z)); this.rumble(p.pos, u.pos, .1 + u.radius * .06); if (u.boss) for (let i = 0; i < 9; i++) fx.boom({ x: u.pos.x + Math.random() * 20 - 10, y: u.pos.y + Math.random() * 9, z: u.pos.z + Math.random() * 20 - 10 }, 7, 0xffa12e); if (u.team) this.hud.hit('kill'); } break; }
      case 'hurt': { const k = clamp(e.amount / 34, .02, .6); this.trauma = Math.min(1, this.trauma + k); this.cockpit.hit(e.amount < 1.5 ? .12 : .3 + k); this.hud.hurt(e.from); if (e.emp > .3) this.glitch = 1; break; }
      case 'ring': fx.ring(e.pos, e.r, e.color, .5); break;
      case 'spawn': fx.ring(e.unit.pos, e.unit.radius * 3, e.unit.def!.color, .6); fx.spray(e.unit.pos, e.unit.def!.color, 14, 16, .8, .6, { up: 6 }); break;
      case 'pickup': fx.ring(e.pos, 7, PICKUP[e.kind], .5); fx.spray(e.pos, PICKUP[e.kind], 16, 12, .6, .6, { up: 5 }); break;
      case 'phase': fx.ring(w.mission.units[0]?.pos ?? p.pos, 40, 0xff3355, .9); this.trauma = Math.min(1, this.trauma + .4); break;
      case 'say': this.hud.say(e.text, e.tone); break;
      case 'cue': if (e.name === 'bump') this.trauma = Math.min(1, this.trauma + (e.force ?? .2) * .5); if (e.name === 'shieldUp') this.hud.say('Shield recharging', 'info'); break;
    }
  }
  private rumble(a: V3, b: V3, k: number) { this.trauma = Math.min(1, this.trauma + k * clamp(1 - Math.hypot(a.x - b.x, a.z - b.z) / 90, 0, 1)); }

  /** look: how far the pilot's head is turned from the gun. orbit: circle the arena instead, for the menu. */
  draw(w: World, dt: number, o: { yaw: number; pitch: number; look: number; orbit: boolean; hud: boolean; reload: string }) {
    if (this.built !== w) this.load(w);
    this.t += dt; const p = w.player, fx = this.fx!, land = this.land!, cam = this.camera;
    this.trauma = Math.max(0, this.trauma - dt * 1.5); this.kick = Math.max(0, this.kick - dt * 7); this.glitch = Math.max(p.disabled > 0 ? .55 : 0, this.glitch - dt * 1.3);
    const j = this.trauma ** 2 * this.settings.shake, n = (k: number) => Math.sin(this.t * 47 + k * 9) * .6 + Math.sin(this.t * 83 + k * 5) * .4; this.shake.set(n(1) * j, n(2) * j, n(3) * j * .6);
    if (o.orbit) { const a = this.t * .05, R = 105, x = Math.sin(a) * R, z = Math.cos(a) * R; cam.position.set(x, w.terrain.height(x, z) + 24, z); cam.lookAt(0, 8, 0); }
    else {
      const speed = Math.hypot(p.vel.x, p.vel.z), hum = (.004 + speed * .00022) * this.settings.shake, e = w.eye(p), y = Math.max(e.y, w.terrain.height(e.x, e.z) + 1);
      cam.position.set(e.x + this.shake.x * .5 + Math.sin(this.t * 71) * hum, y + this.shake.y * .5 + Math.sin(this.t * 1.9) * .05 + Math.sin(this.t * 63) * hum, e.z + this.shake.z * .4);
      cam.rotation.set(o.pitch + this.shake.y * .05 + this.kick * .008 * this.settings.shake, -(o.yaw + o.look) + this.shake.x * .04, this.shake.z * .07 + p.roll * .16, 'YXZ');
      if (p.dead) cam.position.y += 5; const fov = this.settings.fov + (w.boosting ? 7 : 0); if (Math.abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix(); }
      if (w.boosting) for (const s of [-1, 1]) fx.puff({ x: p.pos.x + Math.cos(p.yaw) * s * 4 + Math.sin(p.yaw) * 9, y: p.pos.y - .6, z: p.pos.z + Math.sin(p.yaw) * s * 4 - Math.cos(p.yaw) * 9 }, 0x25f4ff, .5, .25, { x: -p.vel.x * .3, y: 0, z: -p.vel.z * .3 });
      if (p.armor < p.maxArmor * .3 && !p.dead && Math.random() < dt * 14) fx.puff({ x: e.x + Math.sin(p.gunYaw) * 3.5 + (Math.random() - .5) * 5, y: e.y - 1.7, z: e.z - Math.cos(p.gunYaw) * 3.5 }, 0x3a2230, 1.6, .8, { x: 0, y: 2.5, z: 0 });
      this.cockpit.update(w, dt, this.shake, o.look, o.yaw);
    }
    cam.updateMatrixWorld(); fx.eye = cam.position; this.units(w, dt); this.shots(w, dt); this.things(w); land.update(dt, cam.position); fx.update(dt); this.inside.enabled = !o.orbit && !p.dead;
    const L = this.lens.uniforms; L.t.value = this.t; L.emp.value = this.glitch * (.35 + .65 * this.settings.shake); L.hurt.value = clamp(this.trauma * (p.sinceHit < .7 ? .4 : 0) + (p.armor < p.maxArmor * .3 && !o.orbit ? .12 + .08 * Math.sin(this.t * 6) : 0), 0, 1); L.boost.value += ((w.boosting ? 1 : 0) - L.boost.value) * Math.min(1, dt * 6);
    this.renderer.info.reset(); this.composer.render(dt); if (o.hud && !o.orbit) this.hud.draw(w, cam, dt, { reload: o.reload }); else this.hud.clear();
  }
  /** A still picture of a vehicle, for the menus. */
  static portrait(ids: { id: string; color: number }[], w = 420, h = 165): string[] {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), s = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, w / h, .1, 100), sun = new THREE.DirectionalLight(0xffffff, 3); r.setSize(w, h); c.position.set(-9, 6.5, -14); c.lookAt(0, .5, 0); sun.position.set(-3, 6, -2); s.add(sun, new THREE.HemisphereLight(0xffffff, 0x334466, 1.5));
    const out = ids.map(({ id, color }) => { const m = makeModel(id, color); s.add(m.root); r.render(s, c); s.remove(m.root); m.dispose(); return r.domElement.toDataURL(); }); r.dispose(); r.forceContextLoss(); return out;
  }
  /** Compiles shaders up front, so the first shot doesn't stutter. */
  warm() { this.renderer.compile(this.scene, this.camera); this.renderer.compile(this.cockpit.scene, this.cockpit.camera); }
}
const FORWARD = new THREE.Vector3(0, 0, 1), WHITE = new THREE.Color(1.6, 1.6, 1.6), BUBBLE = new THREE.IcosahedronGeometry(1, 3);
const clean = (o: THREE.Object3D) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); };
/** A shaft of light. */
function column(color: number, r: number, h: number, k: number) {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true).translate(0, h / 2, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) } }, vertexShader: 'varying float y;void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying float y;uniform vec3 c;void main(){gl_FragColor=vec4(c,pow(clamp(1.-y,0.,1.),1.8)*${k.toFixed(2)});}` }));
}
