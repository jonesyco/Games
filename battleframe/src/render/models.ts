// Every vehicle and building, built from code: dark faces with bright edges. The nose points along -z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TankId } from '../config/tanks.ts';
import type { EnemyId } from '../config/enemies.ts';

type P2 = [number, number];
/** A convex hull shape: an outline [x, z] raised from y0 to y1, with the top drawn in. */
export function slab(outline: P2[], y0: number, y1: number, inset = .8, shift = 0): THREE.BufferGeometry {
  const n = outline.length, pos: number[] = [], b = outline.map(([x, z]) => [x, y0, z]), t = outline.map(([x, z]) => [x * inset, y1, z * inset + shift]);
  const tri = (...p: number[][]) => p.forEach(q => pos.push(...q));
  let area = 0; for (let i = 0; i < n; i++) { const a = outline[i], c = outline[(i + 1) % n]; area += a[0] * c[1] - c[0] * a[1]; }
  const flip = area > 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (flip) { tri(b[i], t[i], b[j]); tri(b[j], t[i], t[j]); } else { tri(b[i], b[j], t[i]); tri(b[j], t[j], t[i]); } if (i > 0 && i < n - 1) { if (flip) { tri(t[0], t[i + 1], t[i]); tri(b[0], b[i], b[i + 1]); } else { tri(t[0], t[i], t[i + 1]); tri(b[0], b[i + 1], b[i]); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
const sym = (half: P2[]): P2[] => [...half, ...[...half].reverse().filter(([x]) => x !== 0).map(([x, z]): P2 => [-x, z])];
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** A barrel lying along z, muzzle at -z. */
const tube = (r: number, l: number, x = 0, y = 0, z = 0, sides = 6, r2 = r) => new THREE.CylinderGeometry(r2, r, l, sides).rotateX(-Math.PI / 2).translate(x, y, z - l / 2);

export interface Shape { fill: THREE.BufferGeometry; edge: THREE.BufferGeometry }
export function shape(parts: THREE.BufferGeometry[], angle = 20): Shape {
  const flat = parts.map(p => { const g = p.index ? p.toNonIndexed() : p; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; });
  return { fill: mergeGeometries(flat), edge: mergeGeometries(flat.map(g => new THREE.EdgesGeometry(g, angle))) };
}
interface Blueprint { hull: THREE.BufferGeometry[]; turret?: THREE.BufferGeometry[]; turretAt?: [number, number, number]; glow?: THREE.BufferGeometry[]; jets?: [number, number, number, number][]; spin?: THREE.BufferGeometry[] }

const BOSS_RING = (n: number): THREE.BufferGeometry[] => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return box(1.1, 1.6, 2.2, 0, 0, 0).rotateY(-a).translate(Math.sin(a) * 6.4, .6, Math.cos(a) * 6.4); });
const PRINTS: Record<EnemyId | 'station' | 'generator' | 'transport' | TankId, () => Blueprint> = {
  fighter: () => ({
    hull: [slab(sym([[0, -4], [.9, -2], [1.5, 1.4], [.9, 2.7]]), -.35, .6, .6, .3), slab([[1.2, -1], [2.9, 1.2], [2.9, 2.4], [1.2, 1.8]], -.3, .15, .92), slab([[-1.2, -1], [-2.9, 1.2], [-2.9, 2.4], [-1.2, 1.8]], -.3, .15, .92), box(.12, 1, 1.2, 2.8, .6, 1.8), box(.12, 1, 1.2, -2.8, .6, 1.8)],
    turret: [slab(sym([[.2, -1.1], [.8, -.1], [.6, 1]]), 0, .65, .6, .1), tube(.11, 2.3, .4, .32, -.6), tube(.11, 2.3, -.4, .32, -.6)], turretAt: [0, .6, .5], glow: [box(1.2, .3, .1, 0, .1, 2.6)],
  }),
  paladin: () => ({
    hull: [slab(sym([[.9, -3.7], [2, -2.5], [2.2, 2], [1.5, 3.1]]), -.5, .8, .78, .25), slab([[2.1, -2.7], [3.2, -1.7], [3.2, 2.2], [2.1, 2.8]], -.75, .45, .88), slab([[-2.1, -2.7], [-3.2, -1.7], [-3.2, 2.2], [-2.1, 2.8]], -.75, .45, .88)],
    turret: [slab(sym([[.8, -1.9], [1.5, -.7], [1.3, 1.6]]), 0, 1, .72, .15), tube(.2, 3.3, .6, .5, -1.3), tube(.2, 3.3, -.6, .5, -1.3), box(.6, .4, 1.1, 0, 1.15, .5)], turretAt: [0, .8, .4], glow: [box(1.8, .3, .1, 0, .1, 3), box(.1, .2, 2.4, 3.2, -.1, .2), box(.1, .2, 2.4, -3.2, -.1, .2)],
  }),
  goliath: () => ({
    hull: [slab(sym([[1.8, -4.6], [2.8, -3.4], [2.9, 3.4], [2, 4.3]]), -.7, 1.3, .84, .2), slab([[2.6, -4.3], [4.4, -3.2], [4.4, 3.6], [2.6, 4]], -1.1, 1, .9), slab([[-2.6, -4.3], [-4.4, -3.2], [-4.4, 3.6], [-2.6, 4]], -1.1, 1, .9), box(3.8, 1.1, .5, 0, .3, -4.5)],
    turret: [slab(sym([[1.3, -2.5], [2.3, -1.1], [2.2, 2], [1.4, 2.7]]), 0, 1.6, .76, .2), tube(.34, 4.2, .85, .8, -1.9, 8), tube(.34, 4.2, -.85, .8, -1.9, 8), box(1, .9, 2, 2.3, 1.5, .5), box(1, .9, 2, -2.3, 1.5, .5)], turretAt: [0, 1.3, .4], glow: [box(3, .4, .1, 0, .5, 4.2), box(.1, .3, 4, 4.4, 0, .2), box(.1, .3, 4, -4.4, 0, .2)],
  }),
  scout: () => ({
    hull: [slab(sym([[0, -3.4], [1, -1.2], [2.3, 1.6], [1.3, 2.4]]), -.35, .55, .55, .2), box(.14, 1.5, 1.4, 1.5, .8, 1.6), box(.14, 1.5, 1.4, -1.5, .8, 1.6), box(1.6, .15, .5, 2, 0, -.2), box(1.6, .15, .5, -2, 0, -.2)],
    turret: [slab(sym([[0, -.9], [.6, -.3], [.6, .7]]), 0, .6, .6), tube(.12, 1.9, .28, .3, -.4), tube(.12, 1.9, -.28, .3, -.4)], turretAt: [0, .55, .3], glow: [box(1.2, .3, .1, 0, .1, 2.35)], jets: [[0, -.1, 2.4, 1.3]],
  }),
  assault: () => ({
    hull: [slab(sym([[.9, -3.4], [2, -2.4], [2.2, 1.6], [1.4, 2.9]]), -.5, .7, .74, .25), slab([[2.1, -2.2], [3.1, -1.3], [3.1, 1.9], [2.1, 2.5]], -.7, .35, .9), slab([[-2.1, -2.2], [-3.1, -1.3], [-3.1, 1.9], [-2.1, 2.5]], -.7, .35, .9)],
    turret: [slab(sym([[.6, -1.7], [1.3, -.5], [1.1, 1.3]]), 0, .9, .68, .15), tube(.17, 2.9, .5, .45, -1.1), tube(.17, 2.9, -.5, .45, -1.1), box(.12, 1.3, .12, .7, 1.4, .8)], turretAt: [0, .7, .3], glow: [box(1.6, .3, .1, 0, .05, 2.75)], jets: [[2.6, -.4, 2.4, 1.1], [-2.6, -.4, 2.4, 1.1]],
  }),
  heavy: () => ({
    hull: [slab(sym([[1.6, -4.4], [2.9, -3.2], [3, 3.2], [2, 4]]), -.7, 1.2, .8, .3), slab([[2.7, -3.9], [4.2, -2.9], [4.2, 3.3], [2.7, 3.7]], -1, .9, .88), slab([[-2.7, -3.9], [-4.2, -2.9], [-4.2, 3.3], [-2.7, 3.7]], -1, .9, .88), box(3.4, 1, .5, 0, .6, -4)],
    turret: [slab(sym([[1.1, -2.4], [2.1, -.9], [1.9, 1.9], [1.1, 2.4]]), 0, 1.5, .72, .2), tube(.42, 4.4, 0, .75, -1.8, 8, .34), tube(.6, .8, 0, .75, -5.6, 8), box(.7, .5, 1.5, 1.5, 1.4, .4), box(.7, .5, 1.5, -1.5, 1.4, .4)], turretAt: [0, 1.2, .4], glow: [box(3, .9, .2, 0, .4, 4), box(.25, .3, 2.4, 4.25, .1, 0), box(.25, .3, 2.4, -4.25, .1, 0)], jets: [[3.4, -.6, 3.6, 1.5], [-3.4, -.6, 3.6, 1.5]],
  }),
  missile: () => ({
    hull: [slab(sym([[1.2, -3.1], [2.6, -1.7], [2.8, 2], [1.7, 3.1]]), -.5, .6, .82), box(1.2, .5, 4.6, 3, -.2, 0), box(1.2, .5, 4.6, -3, -.2, 0)],
    turret: [box(1.2, .6, 1.6, 0, .3, .4), box(1.5, 1.5, 3, 1.6, 1.15, 0).rotateX(.16), box(1.5, 1.5, 3, -1.6, 1.15, 0).rotateX(.16)], turretAt: [0, .6, .4], glow: [...[1.25, 1.95, -1.25, -1.95].flatMap(x => [.8, 1.5].map(y => box(.42, .42, .1, x, y, -1.52).rotateX(.16)))], jets: [[3, -.4, 2.4, 1.1], [-3, -.4, 2.4, 1.1]],
  }),
  drone: () => ({ hull: [new THREE.OctahedronGeometry(1.35).scale(1, .7, 1), box(.15, 1.4, .15, 0, -1.2, 0)], glow: [new THREE.OctahedronGeometry(.42).translate(0, -2, 0)], spin: [new THREE.TorusGeometry(2.1, .13, 4, 10).rotateX(Math.PI / 2), ...[0, 1, 2].map(i => box(.8, .2, .5, 2.1, 0, 0).rotateY(i * 2.094))], jets: [[0, -.8, 0, 1.2]] }),
  warden: () => ({
    hull: [slab(sym([[3, -8], [6, -5], [6.6, 4], [4.2, 7.4]]), -1.6, 2.6, .78, .4), slab([[5.6, -6.2], [8.6, -4], [8.6, 5], [5.6, 6.4]], -2, 1.2, .85), slab([[-5.6, -6.2], [-8.6, -4], [-8.6, 5], [-5.6, 6.4]], -2, 1.2, .85), box(6, 1.6, 1, 0, .2, -7.6), ...[7.6, -7.6].map(x => new THREE.CylinderGeometry(.7, 1.3, 2.2, 6).translate(x, 2, 0))],
    turret: [slab(sym([[2.4, -4.4], [4, -1.8], [3.6, 3], [2, 4.2]]), 0, 2.6, .7, .3), tube(.62, 6, 1.5, 1.3, -3.2, 8, .5), tube(.62, 6, -1.5, 1.3, -3.2, 8, .5), box(1.6, 1.4, 3, 3.4, 2.6, .8), box(1.6, 1.4, 3, -3.4, 2.6, .8), tube(.35, 2.2, 0, 2.6, -2.2)], turretAt: [0, 2.6, .4], glow: [box(6, .5, .2, 0, 1.4, -7.7), box(.2, .5, 7, 8.6, -.5, 0), box(.2, .5, 7, -8.6, -.5, 0)], jets: [[6, -1.4, 6, 3], [-6, -1.4, 6, 3]],
  }),
  leviathan: () => ({
    hull: [slab(sym([[2, -11.5], [5.4, -7.5], [7.6, 3], [5, 8.6]]), -1.8, 3, .74, .8), slab([[6, -7.4], [10, -3.8], [10, 6], [6, 7.8]], -2.4, 1.4, .82), slab([[-6, -7.4], [-10, -3.8], [-10, 6], [-6, 7.8]], -2.4, 1.4, .82), ...[-4, 5].flatMap(z => [8.5, -8.5].map(x => new THREE.CylinderGeometry(.7, 1.4, 2.6, 6).translate(x, 2.4, z))), ...[2, 4.4, 6.8].map((z, i) => slab(sym([[0, -1], [.5, 0], [.3, 1.4]]), 2.6, 7 - i, .2, 1.4).translate(0, 0, z))],
    turret: [slab(sym([[2, -5.4], [4.4, -2], [4, 3], [2.2, 4]]), 0, 2.8, .68, .4), tube(.7, 7, 1.7, 1.4, -3.4, 8, .55), tube(.7, 7, -1.7, 1.4, -3.4, 8, .55), tube(.45, 4.6, 0, 2.9, -2, 8), box(1.9, 1.7, 3.4, 3.8, 2.8, .8), box(1.9, 1.7, 3.4, -3.8, 2.8, .8)], turretAt: [0, 3, -.6], glow: [box(5, .5, .2, 0, 1.2, -10.2), box(.2, .6, 8, 10, -.6, 0), box(.2, .6, 8, -10, -.6, 0)], jets: [[7.6, -1.6, 7.4, 3.6], [-7.6, -1.6, 7.4, 3.6]], spin: BOSS_RING(8).map(g => g.translate(0, -2.4, 0)),
  }),
  station: () => ({
    hull: [new THREE.CylinderGeometry(7.5, 9.5, 3, 8).translate(0, 1, 0), new THREE.CylinderGeometry(3, 5.4, 9, 8).translate(0, 7, 0), new THREE.CylinderGeometry(5, 3, 2, 8).translate(0, 12.5, 0), ...[0, 1, 2, 3].map(i => box(1.6, 6, 3, 8, 2, 0).rotateY(i * Math.PI / 2 + .4)), new THREE.CylinderGeometry(.3, .5, 10, 5).translate(0, 18, 0)],
    glow: [new THREE.CylinderGeometry(5.1, 5.1, .5, 8).translate(0, 12.5, 0), new THREE.OctahedronGeometry(1.1).translate(0, 23.6, 0)], spin: [new THREE.TorusGeometry(7, .25, 4, 16).rotateX(Math.PI / 2).translate(0, 16, 0), new THREE.TorusGeometry(4.6, .2, 4, 14).rotateX(Math.PI / 2).translate(0, 19, 0)],
  }),
  generator: () => ({
    hull: [new THREE.CylinderGeometry(4.6, 5.6, 2, 6).translate(0, .6, 0), new THREE.CylinderGeometry(4, 3, 1.6, 6).translate(0, 9, 0), ...[0, 1, 2].map(i => box(.8, 7, .8, 3.6, 5, 0).rotateY(i * 2.094))],
    glow: [new THREE.IcosahedronGeometry(2.1).translate(0, 5, 0)], spin: [new THREE.TorusGeometry(4.6, .28, 4, 9).rotateX(Math.PI / 2).translate(0, 5, 0)],
  }),
  transport: () => ({
    hull: [slab(sym([[1.4, -6], [2.6, -4.4], [2.6, 5.6]]), -.8, .5, .95), box(3.6, 2.6, 2.6, 0, 1.6, -3.4), box(4.4, 2.6, 3.4, 0, 1.8, .2), box(4.4, 2.6, 3.4, 0, 1.8, 3.9), box(1, .8, 9, 3, -.5, 0), box(1, .8, 9, -3, -.5, 0)],
    glow: [box(2.6, .7, .1, 0, 2, -4.75), box(.1, .3, 7, 2.25, 1.8, 2), box(.1, .3, 7, -2.25, 1.8, 2)], jets: [[2.6, -.5, 5, 1.4], [-2.6, -.5, 5, 1.4]],
  }),
};
interface Built { hull: Shape; turret?: Shape; glow?: THREE.BufferGeometry; spin?: Shape; print: Blueprint }
const cache = new Map<string, Built>();
function built(id: string): Built {
  let b = cache.get(id);
  if (!b) { const p = PRINTS[id as EnemyId](); cache.set(id, b = { print: p, hull: shape(p.hull), turret: p.turret && shape(p.turret), glow: p.glow && shape(p.glow).fill, spin: p.spin && shape(p.spin) }); }
  return b;
}

export interface Model { root: THREE.Group; turret: THREE.Object3D | null; spin: THREE.Object3D | null; jets: [number, number, number, number][]; fill: THREE.MeshStandardMaterial; edge: THREE.LineBasicMaterial; glow: THREE.MeshBasicMaterial; color: THREE.Color; dispose(): void }
export function makeModel(id: string, color: number): Model {
  const b = built(id), c = new THREE.Color(color), root = new THREE.Group();
  const fill = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(.1).add(new THREE.Color(0x0b0d18)), metalness: .55, roughness: .45, flatShading: true, emissive: c, emissiveIntensity: .035, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const edge = new THREE.LineBasicMaterial({ color: c.clone().multiplyScalar(1.15) }), glow = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.7) });
  const put = (s: Shape, to: THREE.Object3D) => to.add(new THREE.Mesh(s.fill, fill), new THREE.LineSegments(s.edge, edge));
  put(b.hull, root); if (b.glow) root.add(new THREE.Mesh(b.glow, glow));
  let turret: THREE.Group | null = null, spin: THREE.Group | null = null;
  if (b.turret) { turret = new THREE.Group(); turret.position.set(...b.print.turretAt!); put(b.turret, turret); if (id === 'missile') turret.add(root.children.pop()!); root.add(turret); }
  if (b.spin) { spin = new THREE.Group(); put(b.spin, spin); root.add(spin); }
  return { root, turret, spin, jets: b.print.jets ?? [], fill, edge, glow, color: c, dispose() { fill.dispose(); edge.dispose(); glow.dispose(); } };
}
