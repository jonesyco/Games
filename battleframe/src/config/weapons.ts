// Every weapon in the game, for both sides. Behaviour is chosen by `kind`; everything else is data.
export type WeaponKind = 'bolt' | 'beam' | 'missile' | 'rail' | 'shock';

export interface WeaponDef {
  id: string; name: string; blurb: string; kind: WeaponKind;
  /** Per hit. For beams, per second. */
  damage: number;
  /** Units per second. 0 means it lands at once. */
  speed: number;
  /** Trigger pulls per second. */
  rate: number;
  /** Shots before reloading. Infinity means it never reloads. */
  mag: number;
  /** Spare shots carried into a mission. Infinity for energy weapons. */
  reserve: number;
  reload: number;
  /** Energy and heat per shot. For beams, per second. */
  energy: number; heat: number;
  range: number;
  /** Projectiles per trigger pull, and the seconds between them. */
  salvo: number; stagger: number;
  spread: number;
  splash: number;
  /** Steering in radians a second, for missiles. */
  turn: number;
  /** Seconds that systems stay disabled. */
  emp: number;
  /** Seconds the trigger must be held first. */
  charge: number;
  push: number;
  recoil: number;
  color: number; size: number;
  sound: string;
  /** Salvage price, unless your tank came with it. */
  cost: number;
}

const base = { speed: 0, mag: Infinity, reserve: Infinity, reload: 0, energy: 0, heat: 0, salvo: 1, stagger: 0, spread: 0, splash: 0, turn: 0, emp: 0, charge: 0, push: 0, recoil: .2, size: 1, cost: 0, blurb: '' };
const define = (d: Partial<WeaponDef> & Pick<WeaponDef, 'id' | 'name' | 'kind' | 'damage' | 'rate' | 'range' | 'color' | 'sound'>): WeaponDef => ({ ...base, ...d });

const list = [
  // ── Yours ──
  define({ id: 'pulse', name: 'Pulse Cannon', kind: 'bolt', damage: 9, speed: 250, rate: 8, mag: 40, reload: 1.3, energy: .8, heat: 3.3, range: 230, spread: .006, color: 0x25f4ff, sound: 'pulse', cost: 80, blurb: 'Rapid energy bolts. Reliable at any range.' }),
  define({ id: 'plasma', name: 'Heavy Plasma', kind: 'bolt', damage: 62, speed: 135, rate: 1, mag: 6, reload: 2.2, energy: 9, heat: 15, range: 260, splash: 8, push: 7, recoil: 1, size: 2.6, color: 0x4dff7a, sound: 'plasma', cost: 110, blurb: 'Slow, powerful orbs that burst. Lead your target.' }),
  define({ id: 'laser', name: 'Laser Beam', kind: 'beam', damage: 62, rate: 60, energy: 21, heat: 40, range: 190, recoil: 0, color: 0xff4d6d, sound: 'laser', cost: 130, blurb: 'A continuous, exact beam. Drains energy and runs hot.' }),
  define({ id: 'missile', name: 'Guided Missiles', kind: 'missile', damage: 58, speed: 105, rate: 1.6, mag: 4, reserve: 16, reload: 2.8, energy: 2, heat: 6, range: 340, splash: 8, turn: 2.6, push: 6, recoil: .6, size: 1.6, color: 0xffa12e, sound: 'missile', cost: 120, blurb: 'Hold a target in the reticle to lock, then fire and forget.' }),
  define({ id: 'rocket', name: 'Rocket Barrage', kind: 'bolt', damage: 27, speed: 125, rate: .8, mag: 3, reserve: 15, reload: 2.6, energy: 2, heat: 14, range: 210, salvo: 6, stagger: .07, spread: .035, splash: 9, push: 4, recoil: .5, size: 1.4, color: 0xff6a1f, sound: 'rocket', cost: 120, blurb: 'Six unguided rockets at once. Ruins groups.' }),
  define({ id: 'emp', name: 'EMP Launcher', kind: 'bolt', damage: 14, speed: 120, rate: .7, mag: 1, reserve: 9, reload: 2.4, energy: 14, heat: 8, range: 220, splash: 18, emp: 4.5, recoil: .7, size: 2.4, color: 0xb35cff, sound: 'emp', cost: 100, blurb: 'Strips shields and shuts vehicles down for a few seconds.' }),
  define({ id: 'rail', name: 'Railgun', kind: 'rail', damage: 135, rate: .6, mag: 1, reserve: 20, reload: 2, energy: 22, heat: 26, range: 420, charge: .45, push: 9, recoil: 2, color: 0xe8f6ff, sound: 'rail', cost: 180, blurb: 'Hold to charge. An instant shot through everything in line.' }),
  define({ id: 'shock', name: 'Area Shockwave', kind: 'shock', damage: 55, rate: .16, energy: 34, heat: 18, range: 36, push: 34, recoil: 1.2, color: 0x8f7bff, sound: 'shock', cost: 110, blurb: 'A ring of force. Throws tanks back and wipes out incoming shots.' }),
  // ── Theirs ──
  define({ id: 'e-scout', name: 'Stinger', kind: 'bolt', damage: 3.5, speed: 150, rate: 5, mag: 5, reload: 1.5, range: 130, spread: .02, color: 0xff5a3c, sound: 'epulse' }),
  define({ id: 'e-assault', name: 'Repeater', kind: 'bolt', damage: 6.2, speed: 140, rate: 2.8, mag: 4, reload: 1.9, range: 165, spread: .014, size: 1.4, color: 0xff7a2a, sound: 'epulse' }),
  define({ id: 'e-heavy', name: 'Siege Cannon', kind: 'bolt', damage: 20, speed: 105, rate: .4, range: 190, splash: 7, push: 9, size: 3, color: 0xff3355, sound: 'eheavy' }),
  define({ id: 'e-missile', name: 'Harrier Missile', kind: 'missile', damage: 13, speed: 62, rate: .9, mag: 2, reload: 5.2, range: 260, splash: 6, turn: 1.15, push: 5, size: 1.6, color: 0xffc02e, sound: 'missile' }),
  define({ id: 'e-emp', name: 'Null Lance', kind: 'bolt', damage: 6, speed: 85, rate: .1, range: 200, splash: 10, emp: 2.6, size: 2.6, color: 0xb35cff, sound: 'emp' }),
  define({ id: 'e-drone', name: 'Arc Welder', kind: 'bolt', damage: 3, speed: 130, rate: 1.4, range: 90, color: 0xd07bff, sound: 'epulse' }),
  define({ id: 'b-cannon', name: 'Twin Cannon', kind: 'bolt', damage: 11.5, speed: 135, rate: 2, mag: 6, reload: 2.2, range: 260, splash: 5, push: 5, size: 2.4, spread: .02, color: 0xff3355, sound: 'eheavy' }),
  define({ id: 'b-missile', name: 'Swarm Rack', kind: 'missile', damage: 9.5, speed: 60, rate: .16, range: 320, salvo: 4, stagger: .18, spread: .5, splash: 6, turn: 1.1, size: 1.5, color: 0xffc02e, sound: 'missile' }),
  define({ id: 'b-beam', name: 'Sweep Laser', kind: 'beam', damage: 27, rate: 60, range: 230, size: 2.5, color: 0xff2a4a, sound: 'laser' }),
  define({ id: 'b-shock', name: 'Ground Slam', kind: 'shock', damage: 28, rate: 1, range: 48, push: 40, color: 0xff3355, sound: 'shock' }),
];
export const WEAPONS: Record<string, WeaponDef> = Object.fromEntries(list.map(w => [w.id, w]));
export const PLAYER_WEAPONS = list.filter(w => w.blurb).map(w => w.id);
