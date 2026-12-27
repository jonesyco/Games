// The battlefield: patterned ground, obstacles, sky, distant scenery, weather and marked areas.
import * as THREE from 'three';
import { Rand } from '../core/math.ts';
import { EDGE, HALF, CELL, N, type Obstacle, type Terrain } from '../sim/terrain.ts';
import type { BiomeDef, Look } from '../config/biomes.ts';
import { shape, slab } from './models.ts';

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;

export class Landscape {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private readonly weather: THREE.Points | null; private readonly sky: THREE.Mesh; private readonly far: THREE.Group; private readonly wall: THREE.Mesh;
  private readonly spots: { mesh: THREE.Mesh; i: number }[] = []; private readonly terrain: Terrain;

  constructor(t: Terrain, seed: number, quality: number) {
    this.terrain = t; const b = t.biome;
    this.group.add(this.ground(t, b), ...this.obstacles(t.obstacles, b), this.sky = this.makeSky(b), this.far = this.distance(b, seed), this.wall = this.edge(b));
    this.weather = this.makeWeather(b, quality); if (this.weather) this.group.add(this.weather);
    if (quality > 0) this.group.add(this.mist(b, seed));
    t.hazards.forEach((h, i) => { const mesh = new THREE.Mesh(drape(t, h.x, h.z, h.r), areaMaterial(HAZARD_COLOR[h.kind], h.kind === 'slick' ? 2 : h.kind === 'lava' ? 3 : 1, this.time)); this.spots.push({ mesh, i }); this.group.add(mesh); });
    const sun = new THREE.DirectionalLight(b.light, 1.5); sun.position.set(-.5, .8, -.6); this.group.add(sun, new THREE.HemisphereLight(b.light, b.ground, .7));
  }

  private ground(t: Terrain, b: BiomeDef) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(N * N * 3), idx = new Uint32Array((N - 1) * (N - 1) * 6);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; pos.set([i * CELL - EDGE, t.heights[k], j * CELL - EDGE], k * 3); }
    let n = 0; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; idx.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], n); n += 6; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: b.ground, roughness: .75, metalness: .35 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uLine: { value: new THREE.Color(b.line) }, uAccent: { value: new THREE.Color(b.accent) }, uTime: this.time });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform vec3 uLine,uAccent; uniform float uTime;${NOISE}
float line(float x,float w){float d=fwidth(x);return (1.-smoothstep(w,w+1.4,abs(fract(x-.5)-.5)/max(d,1e-5)))*clamp(1.3-d*3.,0.,1.);}
vec3 pattern(){vec2 p=vW.xz;float a=0.,c=0.;
${[
    'a=max(line(p.x/10.,.2),line(p.y/10.,.2));c=max(line(p.x/50.,.8),line(p.y/50.,.8));',
    'a=line(vW.y/1.3,.3)*.85;c=line(vW.y/6.5,.9)*.7;a+=.16*max(line(p.x/20.,.1),line(p.y/20.,.1));',
    'float n=noise(p*.045)+.45*noise(p*.12);a=1.-smoothstep(.0,.035,abs(n-.72));a*=.55+.45*sin(uTime*.9+n*30.);c=1.-smoothstep(0.,.012,abs(n-.72));a+=.13*max(line(p.x/20.,.1),line(p.y/20.,.1));',
    'float r=floor(p.y/12.);a=max(line(p.y/12.,.3),line(p.x/24.+.5*mod(r,2.),.3))*.8;float k=hash(vec2(floor(p.x/24.+.5*mod(r,2.)),r));c=step(.93,k)*(.25+.25*sin(uTime*2.+k*90.));',
    'a=max(line(p.y/12.,.2),max(line((p.x*.866+p.y*.5)/12.,.2),line((p.x*.866-p.y*.5)/12.,.2)))*.55;c=line(vW.y/4.,.6)*.35;'][b.pattern]}
return uLine*a*.62+uAccent*c*.55;}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=pattern();');
    };
    return new THREE.Mesh(g, m);
  }

  private obstacles(list: Obstacle[], b: BiomeDef): THREE.Object3D[] {
    if (!list.length) return [];
    const plain: THREE.BufferGeometry[] = [], bright: THREE.BufferGeometry[] = [];
    for (const o of list) { const h = o.top - o.base, r = new Rand(o.seed), at = (g: THREE.BufferGeometry) => g.translate(o.x, o.base, o.z); const p = LOOKS[o.look](o, h, r); plain.push(...p.body.map(at)); bright.push(...p.glow.map(at)); }
    const s = shape(plain, 12), out: THREE.Object3D[] = [
      new THREE.Mesh(s.fill, new THREE.MeshStandardMaterial({ color: new THREE.Color(b.ground).lerp(new THREE.Color(b.line), .1), roughness: .55, metalness: .45, flatShading: true, emissive: b.line, emissiveIntensity: .02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })),
      new THREE.LineSegments(s.edge, new THREE.LineBasicMaterial({ color: new THREE.Color(b.line).multiplyScalar(.85) }))];
    if (bright.length) out.push(new THREE.Mesh(shape(bright).fill, new THREE.MeshBasicMaterial({ color: new THREE.Color(b.accent).multiplyScalar(1.3) })));
    return out;
  }

  private makeSky(b: BiomeDef) {
    const mode = { mesas: 0, peaks: 1, volcano: 2, craters: 3, city: 4, shards: 5 }[b.far];
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { top: { value: new THREE.Color(b.skyTop) }, low: { value: new THREE.Color(b.skyLow) }, line: { value: new THREE.Color(b.line) }, accent: { value: new THREE.Color(b.accent) }, t: this.time },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);}',
      fragmentShader: `varying vec3 d;uniform vec3 top,low,line,accent;uniform float t;${NOISE}
void main(){vec3 n=normalize(d);float y=n.y;vec2 h2=n.xz/max(length(n.xz),.001);vec3 c=mix(low*.62,top,smoothstep(-.02,.42,y));vec2 s=n.xz/(abs(n.y)+.35)*60.;float h=hash(floor(s));
c+=vec3(step(.982,h)*smoothstep(.22,.05,length(fract(s)-.5))*(.5+.5*sin(t*1.5+h*400.))*smoothstep(.04,.3,y));
${mode === 0 ? 'vec2 q=vec2(n.x,y-.16);float r=length(q);if(n.z<0.&&r<.17){float cut=step(.5,fract((y-.02)*38.))+step(.17,y);c=mix(c,mix(line,vec3(1.,.75,.25),smoothstep(0.,.32,y))*.72,clamp(cut,0.,1.));}c+=line*.2*exp(-r*7.)*step(n.z,0.);' : ''}
${mode === 1 || mode === 5 ? 'float a=atan(n.x,n.z);float w=noise(h2*2.6+t*.03)*.25+.28;float band=exp(-abs(y-w)*(y>w?7.:26.));c+=mix(line,accent,.5+.5*sin(a*4.+t*.1))*band*.38*(.5+.5*noise(h2*16.+t*.1));' : ''}
${mode === 2 ? 'float a=atan(n.x,n.z);c+=line*.4*exp(-y*9.)*(.5+.5*noise(h2*4.+vec2(0.,y*8.-t*.12)));' : ''}
${mode === 3 || mode === 5 ? 'vec3 pd=normalize(vec3(.45,.36,-1.));float k=dot(n,pd);if(k>.972){vec3 e=(n-pd*k)/.236;float z=sqrt(max(0.,1.-dot(e,e)));float lit=clamp(dot(vec3(e.xy,z),normalize(vec3(-.6,.5,.5))),0.,1.);float ln=step(.86,fract((e.y+.12*e.x)*7.));c=mix(vec3(.015,.02,.05),line,lit*.5)+line*ln*.4*lit;}else c+=line*.3*smoothstep(.93,.972,k)*.5;' : ''}
${mode === 4 ? 'float a=atan(n.x,n.z);c+=low*.7*exp(-y*6.)*(.6+.4*noise(h2*5.+vec2(t*.02,y*4.)));' : ''}
gl_FragColor=vec4(c,1.);}` });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), m); sky.frustumCulled = false; sky.renderOrder = -10; return sky;
  }

  /** Silhouettes on the horizon, always out of reach. */
  private distance(b: BiomeDef, seed: number) {
    const r = new Rand(seed ^ 77), parts: THREE.BufferGeometry[] = [], n = { mesas: 26, peaks: 38, volcano: 24, craters: 26, city: 74, shards: 44 }[b.far];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + r.range(-.05, .05), d = r.range(430, 500); let g: THREE.BufferGeometry;
      if (b.far === 'mesas') g = new THREE.CylinderGeometry(r.range(20, 36), r.range(34, 52), r.range(28, 82), 7);
      else if (b.far === 'peaks') g = new THREE.ConeGeometry(r.range(30, 60), r.range(60, 170), 5);
      else if (b.far === 'volcano') g = i % 8 ? new THREE.ConeGeometry(r.range(30, 60), r.range(40, 90), 6) : new THREE.CylinderGeometry(18, 95, 175, 9);
      else if (b.far === 'craters') g = new THREE.ConeGeometry(r.range(50, 85), r.range(26, 60), 7);
      else if (b.far === 'city') g = new THREE.BoxGeometry(r.range(14, 30), r.range(36, 180), r.range(14, 30));
      else g = new THREE.OctahedronGeometry(1).scale(r.range(9, 20), r.range(50, 135), r.range(9, 20)).rotateZ(r.range(-.35, .35));
      g.computeBoundingBox(); parts.push(g.rotateY(r.range(0, 3)).translate(Math.sin(a) * d, 8 - g.boundingBox!.min.y * .8, Math.cos(a) * d));
    }
    const s = shape(parts, 10), g = new THREE.Group(), low = new THREE.Color(b.skyLow), fill = new THREE.Color(b.skyTop).lerp(low, .24);
    g.add(new THREE.Mesh(s.fill, new THREE.MeshBasicMaterial({ color: fill, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })), new THREE.LineSegments(s.edge, new THREE.LineBasicMaterial({ color: new THREE.Color(b.line).lerp(low, .5).multiplyScalar(.6), fog: false })));
    return g;
  }

  /** The arena's edge: an energy fence that shows as you come close. */
  private edge(b: BiomeDef) {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(b.accent) }, t: this.time, p: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: 'varying vec3 w;uniform vec3 c,p;uniform float t;void main(){float n=1.-smoothstep(12.,75.,distance(w,p));vec2 g=abs(fract(vec2(w.x+w.z,w.y-t*3.)/5.)-.5);float l=smoothstep(.44,.5,max(g.x,g.y));gl_FragColor=vec4(c,(l*.75+.07)*n);}' });
    const w = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 90, HALF * 2), m); w.position.y = 25; w.frustumCulled = false; return w;
  }

  private makeWeather(b: BiomeDef, quality: number) {
    if (b.particle === 'none') return null;
    const n = [250, 700, 1400][quality], pos = new Float32Array(n * 3), size = 90, r = new Rand(3); for (let i = 0; i < n * 3; i++) pos[i] = r.range(0, size);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const v = { dust: [9, -.3, 3], snow: [2.5, -6, 1.5], ember: [1.5, 5, 1], spark: [.5, 1.6, .5], mote: [.7, .9, .4] }[b.particle], c = { dust: b.line, snow: 0xeaf8ff, ember: 0xff8a3c, spark: b.accent, mote: b.accent }[b.particle];
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: this.time, c: { value: new THREE.Color(c) }, v: { value: new THREE.Vector3(...v) }, k: { value: { dust: 60, snow: 130, ember: 110, spark: 70, mote: 100 }[b.particle] } },
      vertexShader: `uniform float t,k;uniform vec3 v;varying float a;void main(){vec3 p=position+v*t+.8*sin(t*.7+position.yzx);p=mod(p-cameraPosition,${size}.)-${size / 2}.;float d=length(p);a=smoothstep(${size / 2}.,12.,d)*smoothstep(1.5,6.,d);vec4 q=viewMatrix*vec4(p+cameraPosition,1.);gl_PointSize=min(7.,k/-q.z);gl_Position=projectionMatrix*q;}`,
      fragmentShader: 'uniform vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c,a*.75*smoothstep(.5,.1,d));}' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
  }

  /** Low banks of glowing haze. */
  private mist(b: BiomeDef, seed: number) {
    const r = new Rand(seed ^ 5), g = new THREE.Group(), map = glowTexture();
    for (let i = 0; i < 16; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: new THREE.Color(b.skyLow).lerp(new THREE.Color(b.line), .3), transparent: true, opacity: .085, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); const x = r.range(-HALF, HALF), z = r.range(-HALF, HALF), s = r.range(80, 150); m.position.set(x, this.terrain.height(x, z) + s * .1, z); m.scale.set(s, s * .4, 1); g.add(m); }
    return g;
  }

  update(dt: number, cam: THREE.Vector3) {
    this.time.value += dt; this.sky.position.copy(cam); this.far.position.set(cam.x * .55, 0, cam.z * .55);
    (this.wall.material as THREE.ShaderMaterial).uniforms.p.value.copy(cam);
    for (const s of this.spots) { const h = this.terrain.hazards[s.i], u = (s.mesh.material as THREE.ShaderMaterial).uniforms, want = h.kind === 'slick' ? .5 : h.live ? 1 : h.warn ? .55 : .16; u.power.value += (want - u.power.value) * Math.min(1, dt * 10); }
  }
  dispose() { this.group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) ([] as THREE.Material[]).concat(m.material).forEach(x => x.dispose()); }); }
}
export const HAZARD_COLOR: Record<string, number> = { geyser: 0x25f4ff, slick: 0xbfeaff, lava: 0xff5a1f, arc: 0xffd23c, drain: 0xc56bff };

const LOOKS: Record<Look, (o: Obstacle, h: number, r: Rand) => { body: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[] }> = {
  rock: (o, h, r) => ({ body: [rough(new THREE.CylinderGeometry(o.r * .6, o.r, h, 7, 2).translate(0, h / 2, 0), r, o.r * .09)], glow: [] }),
  boulder: (o, h, r) => ({ body: [rough(new THREE.IcosahedronGeometry(1, 1).scale(o.r, h * .62, o.r).translate(0, h * .38, 0), r, o.r * .07)], glow: [] }),
  mesa: (o, h) => ({ body: [new THREE.CylinderGeometry(o.r * .82, o.r, h * .62, 8).translate(0, h * .31, 0), new THREE.CylinderGeometry(o.r * .6, o.r * .7, h * .4, 8).translate(0, h * .8, 0)], glow: [new THREE.CylinderGeometry(o.r * .71, o.r * .71, .3, 8).translate(0, h * .62, 0)] }),
  ice: (o, h, r) => ({ body: [0, 1, 2, 3].map(i => { const a = i * 1.7, k = i ? r.range(.4, .6) : .72; return new THREE.ConeGeometry(o.r * k, h * (i ? r.range(.45, .8) : 1), 5).rotateZ(i ? r.range(-.2, .2) : 0).translate(i ? Math.sin(a) * o.r * .42 : 0, h * .42, i ? Math.cos(a) * o.r * .42 : 0); }), glow: [] }),
  basalt: (o, h, r) => ({ body: Array.from({ length: 7 }, (_, i) => { const a = i * 1.047, d = i < 6 ? o.r * .62 : 0, k = h * (i < 6 ? r.range(.4, .92) : 1); return new THREE.CylinderGeometry(o.r * .35, o.r * .37, k, 6).translate(Math.sin(a) * d, k / 2, Math.cos(a) * d); }), glow: [] }),
  tower: (o, h) => ({ body: [box(o.hx * 2, h * .7, o.hz * 2, h * .35), box(o.hx * 1.4, h * .3, o.hz * 1.4, h * .85)], glow: [box(o.hx * 2.02, .35, o.hz * 2.02, h * .32), box(o.hx * 2.02, .35, o.hz * 2.02, h * .55), box(o.hx * 1.42, .35, o.hz * 1.42, h * .9)] }),
  container: (o, h) => ({ body: [box(o.hx * 2, h * .55, o.hz * 2, h * .275), box(o.hx * 1.7, h * .45, o.hz * 1.8, h * .775)], glow: [box(o.hx * 2.02, .22, o.hz * 2.02, h * .55)] }),
  crystal: (o, h, r) => ({ body: [0, 1, 2, 3, 4].map(i => { const a = i * 1.4, k = i ? r.range(.22, .36) : .42, l = h * (i ? r.range(.4, .75) : 1); return slab(Array.from({ length: 5 }, (_, j): P2 => [Math.sin(j * 1.257) * o.r * k, Math.cos(j * 1.257) * o.r * k]), 0, l, .3).rotateZ(i ? -Math.sin(a) * .3 : 0).rotateX(i ? Math.cos(a) * .3 : 0).translate(i ? Math.sin(a) * o.r * .45 : 0, 0, i ? Math.cos(a) * o.r * .45 : 0); }), glow: [] }),
  pylon: (o, h) => ({ body: [new THREE.CylinderGeometry(o.r * .35, o.r, h, 6).translate(0, h / 2, 0)], glow: [new THREE.OctahedronGeometry(o.r * .75).translate(0, h + .6, 0), new THREE.CylinderGeometry(o.r * .85, o.r * .85, .4, 6).translate(0, h * .4, 0)] }),
};
type P2 = [number, number];
const box = (w: number, h: number, d: number, y: number) => new THREE.BoxGeometry(w, h, d).translate(0, y, 0);
/** Nudges corners about, keeping shared corners together. */
function rough(g: THREE.BufferGeometry, r: Rand, k: number) {
  const p = g.attributes.position, seen = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(), d = seen.get(key) ?? [r.range(-k, k), r.range(-k, k), r.range(-k, k)]; seen.set(key, d); p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]); }
  g.computeVertexNormals(); return g;
}

/** A disc laid over the ground. */
export function drape(t: Terrain, x: number, z: number, r: number, lift = .22) {
  const rings = Math.max(3, Math.ceil(r / 3)), seg = 40, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) { const a = j / seg * 6.2832, k = i / rings, px = x + Math.sin(a) * r * k, pz = z + Math.cos(a) * r * k; pos.push(px, t.height(px, pz) + lift, pz); uv.push(Math.sin(a) * k, Math.cos(a) * k); if (i < rings && j < seg) { const q = i * (seg + 1) + j; idx.push(q, q + seg + 1, q + 1, q + 1, q + seg + 1, q + seg + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** Looks for marked areas: 0 zone, 1 pulsing field, 2 ice, 3 lava, 4 incoming strike. */
export function areaMaterial(color: number, look: number, time: { value: number }) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { c: { value: new THREE.Color(color) }, power: { value: look ? .2 : 1 }, fill: { value: 0 }, t: time },
    vertexShader: 'varying vec2 u;varying vec3 w;void main(){u=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;varying vec3 w;uniform vec3 c;uniform float power,fill,t;${NOISE}
void main(){float r=length(u),rim=smoothstep(.9,.97,r)*(1.-smoothstep(.985,1.,r)),a=atan(u.x,u.y);float v=0.;
${['v=rim*(.5+.5*step(.5,fract(a*3.82+t*.25)))+.07+.32*step(fract(a/6.2832+.5),fill)*smoothstep(.7,.9,r);',
    'v=rim*.8+power*(.25+.5*step(.72,noise(w.xz*.55+t*3.))+.2*sin(r*22.-t*9.))*(1.-r*.5);',
    'v=rim*.35+.16+.2*step(.62,noise(w.xz*.35));',
    'float n=noise(w.xz*.22+vec2(t*.25,0.))+.5*noise(w.xz*.6-t*.3);v=(.35+.8*smoothstep(.5,1.1,n))*smoothstep(1.,.86,r);',
    'v=rim+.16+.45*step(r,fill)+.3*smoothstep(.05,0.,abs(r-fill));'][look]}
gl_FragColor=vec4(c*(.6+power*.7),clamp(v*(.4+power*.6),0.,1.));}` });
}

let glow: THREE.Texture | null = null;
export function glowTexture() {
  if (glow) return glow;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffffff66'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return glow = new THREE.CanvasTexture(c);
}
