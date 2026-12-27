// Particles, debris, beams, rings and flashes. Everything is pooled, so a busy fight costs the same as a quiet one.
import * as THREE from 'three';
import type { V3 } from '../core/math.ts';

export class Effects {
  readonly group = new THREE.Group();
  /** Where the camera is. */
  eye: V3 = { x: 0, y: 0, z: 0 };
  private readonly max: number; private readonly scale: number;
  private head = 0; private live = 0;
  private readonly pos: Float32Array; private readonly col: Float32Array; private readonly size: Float32Array;
  private readonly vel: Float32Array; private readonly life: Float32Array; private readonly span: Float32Array; private readonly drag: Float32Array; private readonly fall: Float32Array; private readonly big: Float32Array; private readonly base: Float32Array;
  private readonly geo = new THREE.BufferGeometry(); readonly mat: THREE.ShaderMaterial;
  private readonly shards: THREE.InstancedMesh; private readonly bits: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; t: number; s: number; floor: number }[] = []; private bit = 0;
  private readonly beams: { mesh: THREE.Mesh; t: number; span: number; width: number }[] = []; private readonly rings: { mesh: THREE.Mesh; t: number; span: number; r: number }[] = [];
  private readonly lights: { l: THREE.PointLight; t: number; span: number; k: number }[] = [];
  private readonly c = new THREE.Color(); private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly s = new THREE.Vector3();

  constructor(quality: number) {
    this.max = [900, 2200, 4000][quality]; this.scale = [.45, .8, 1][quality]; const n = this.max, f = (k = 1) => new Float32Array(n * k);
    this.pos = f(3); this.col = f(3); this.size = f(); this.vel = f(3); this.life = f(); this.span = f().fill(1); this.drag = f(); this.fall = f(); this.big = f(); this.base = f(3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 700 } },
      vertexShader: 'attribute vec3 color;attribute float size;uniform float k;varying vec3 c;void main(){c=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(k*.2,size*k/max(.1,-p.z))*smoothstep(.8,7.,-p.z);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,0.,d);gl_FragColor=vec4(c*(a+a*a*a),a);}' });
    const pts = new THREE.Points(this.geo, this.mat); pts.frustumCulled = false; this.group.add(pts);
    this.shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(.6), new THREE.MeshBasicMaterial({ wireframe: true }), 160); this.shards.frustumCulled = false; this.shards.count = 160; this.group.add(this.shards);
    for (let i = 0; i < 160; i++) { this.bits.push({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), t: 0, s: 0, floor: 0 }); this.shards.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.shards.setColorAt(i, this.c.set(0)); }
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5), ring = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, .5, 0);
    // Rings are bright at the foot and fade out upwards.
    ring.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: ring.attributes.position.count }, (_, i) => { const k = ring.attributes.position.getY(i) > .5 ? 0 : 1; return [k, k, k]; }).flat(), 3));
    for (let i = 0; i < 14; i++) { const mesh = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); mesh.visible = false; mesh.frustumCulled = false; this.beams.push({ mesh, t: 0, span: 1, width: 1 }); this.group.add(mesh); }
    for (let i = 0; i < 12; i++) { const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true })); mesh.visible = false; this.rings.push({ mesh, t: 0, span: 1, r: 1 }); this.group.add(mesh); }
    for (let i = 0; i < [0, 3, 5][quality]; i++) { const l = new THREE.PointLight(0xffffff, 0, 70, 1.6); this.lights.push({ l, t: 0, span: 1, k: 0 }); this.group.add(l); }
  }

  puff(p: V3, color: number | THREE.Color, size: number, life: number, vel: V3 = { x: 0, y: 0, z: 0 }, o: { drag?: number; fall?: number; grow?: number } = {}) {
    const i = this.head; this.head = (i + 1) % this.max; this.live = Math.max(this.live, i + 1); const k = i * 3;
    this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z; this.vel[k] = vel.x; this.vel[k + 1] = vel.y; this.vel[k + 2] = vel.z;
    this.c.set(color as number); this.base[k] = this.c.r; this.base[k + 1] = this.c.g; this.base[k + 2] = this.c.b;
    this.life[i] = this.span[i] = life; this.big[i] = size; this.drag[i] = o.drag ?? 1.5; this.fall[i] = o.fall ?? 0;
  }
  spray(p: V3, color: number, n: number, speed: number, size: number, life: number, o: { drag?: number; fall?: number; up?: number; dir?: V3; cone?: number } = {}) {
    for (let i = 0; i < n * this.scale; i++) {
      const a = Math.random() * 6.283, y = Math.random() * 2 - 1, r = Math.sqrt(1 - y * y), s = speed * (.25 + Math.random() * .75), c = o.dir ? o.cone ?? .5 : 1;
      this.puff(p, color, size * (.5 + Math.random() * .8), life * (.5 + Math.random() * .7), { x: Math.cos(a) * r * s * c + (o.dir?.x ?? 0) * s, y: y * s * c + (o.dir?.y ?? 0) * s + (o.up ?? 0), z: Math.sin(a) * r * s * c + (o.dir?.z ?? 0) * s }, o);
    }
  }
  boom(p: V3, size: number, color: number) {
    this.puff(p, 0xffffff, size * 1.5, .13); this.puff(p, color, size * 2, .28);
    this.spray(p, color, 8 + size * 3.2, size * 4.5, size * .11, .7, { drag: 2.4, fall: 7, up: 3 }); this.spray(p, 0xffe2a8, 4 + size * 1.4, size * 7, size * .07, .55, { drag: 1.2, fall: 14 });
    this.spray(p, 0x3a2a4a, 3 + size * .5, size * 1.3, size * .5, 1.5, { drag: 1, up: 2 });
    // Not round your own head, where it would hide everything.
    if (size > 5 && Math.hypot(p.x - this.eye.x, p.z - this.eye.z) > size * 1.7) this.ring(p, size * 1.5, color, .4); this.flash(p, color, size * 20, .3);
  }
  wreck(p: V3, size: number, color: number, floor: number) {
    this.boom(p, size, color); this.ring(p, size * 2.4, 0xffffff, .5); this.spray(p, 0xffa53c, 18, size * 3, size * .32, 1.2, { drag: 1.8, up: 5 });
    for (let i = 0; i < Math.min(26, 8 + size * 1.6); i++) { const n = this.bit = (this.bit + 1) % 160, b = this.bits[n], s = size * 3.2; b.p.set(p.x, p.y, p.z); b.v.set((Math.random() - .5) * s, Math.random() * s * .9 + 5, (Math.random() - .5) * s); b.w.set(Math.random() * 9, Math.random() * 9, 0); b.t = 1.4 + Math.random() * 1.4; b.s = size * (.06 + Math.random() * .09); b.floor = floor; this.shards.setColorAt(n, this.c.set(color).multiplyScalar(1.4)); }
    this.shards.instanceColor!.needsUpdate = true;
  }
  ring(p: V3, r: number, color: number, span = .55) { const k = this.rings.reduce((a, b) => b.t < a.t ? b : a); k.t = k.span = span; k.r = r; k.mesh.position.set(p.x, p.y + .4, p.z); (k.mesh.material as THREE.MeshBasicMaterial).color.set(color); k.mesh.visible = true; }
  beam(a: V3, b: V3, color: number, width: number, span: number) {
    const k = this.beams.reduce((x, y) => y.t < x.t ? y : x), l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); k.t = k.span = span; k.width = width; k.mesh.position.set(a.x, a.y, a.z); k.mesh.lookAt(b.x, b.y, b.z); k.mesh.scale.set(width, width, l); (k.mesh.material as THREE.MeshBasicMaterial).color.set(color).multiplyScalar(1.5); k.mesh.visible = true;
  }
  flash(p: V3, color: number, k: number, span: number) { if (!this.lights.length) return; const f = this.lights.reduce((a, b) => b.t < a.t ? b : a); f.l.position.set(p.x, p.y + 5, p.z); f.l.color.set(color); f.t = f.span = span; f.k = k; }

  update(dt: number) {
    let top = 0;
    for (let i = 0; i < this.live; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt; top = i + 1; const k = i * 3, f = Math.max(0, this.life[i] / this.span[i]), d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d - this.fall[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.col[k] = this.base[k] * f; this.col[k + 1] = this.base[k + 1] * f; this.col[k + 2] = this.base[k + 2] * f; this.size[i] = this.big[i] * (.45 + .55 * f);
    }
    this.live = this.head > top ? this.head : top; this.geo.setDrawRange(0, this.live);
    for (const a of ['position', 'color', 'size']) this.geo.attributes[a].needsUpdate = true;
    let moved = false;
    this.bits.forEach((b, i) => { if (b.t <= 0) return; moved = true; b.t -= dt; b.v.y -= 24 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < b.floor + .3) { b.p.y = b.floor + .3; b.v.set(b.v.x * .6, Math.abs(b.v.y) * .4, b.v.z * .6); } b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; const k = b.s * Math.min(1, Math.max(0, b.t) * 2); this.shards.setMatrixAt(i, this.m.compose(b.p, this.q.setFromEuler(b.r), this.s.set(k, k, k))); });
    if (moved) this.shards.instanceMatrix.needsUpdate = true;
    for (const b of this.beams) if (b.mesh.visible) { b.t -= dt; const f = Math.max(0, b.t / b.span); b.mesh.visible = f > 0; (b.mesh.material as THREE.MeshBasicMaterial).opacity = f; b.mesh.scale.x = b.mesh.scale.y = b.width * (.4 + .6 * f); }
    for (const r of this.rings) if (r.mesh.visible) { r.t -= dt; const f = Math.max(0, r.t / r.span), e = 1 - f * f; r.mesh.visible = f > 0; r.mesh.scale.set(r.r * e + .1, 1 + r.r * .09 * f, r.r * e + .1); (r.mesh.material as THREE.MeshBasicMaterial).opacity = f * .75; }
    for (const l of this.lights) { l.t = Math.max(0, l.t - dt); l.l.intensity = l.k * l.t / l.span; }
  }
  dispose() { this.group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); }); this.shards.dispose(); }
}
