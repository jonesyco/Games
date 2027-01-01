export type EnemyId = 'scout' | 'assault' | 'heavy' | 'missile' | 'drone' | 'warden' | 'leviathan';
export type MoveStyle = 'circle' | 'strafe' | 'advance' | 'kite' | 'support' | 'boss';
export type AbilityId = 'summon' | 'sweep' | 'slam' | 'barrage';

export interface BossPhase { /** Active while armor is at or below this fraction. */ below: number; weapons: number[]; abilities: AbilityId[]; every: number; speed: number; name: string }
export interface PartDef { id: string; kind: 'emitter' | 'core'; x: number; y: number; z: number; r: number; hp: number }

export interface EnemyDef {
  id: EnemyId; name: string; blurb: string;
  armor: number; shield: number; speed: number; accel: number; turn: number; aim: number;
  radius: number; hover: number; mass: number;
  weapons: string[];
  /** Distance it likes to fight at. */
  near: number; far: number;
  sight: number;
  style: MoveStyle;
  /** Chance that a skilled pilot sidesteps a shot. */
  dodge: number;
  /** Falls back below this fraction of armor. 0 never does. */
  retreat: number;
  /** Damage multiplier when hit from behind. */
  rear: number;
  /** Director: price in a wave, first difficulty it appears at, how common. */
  cost: number; from: number; weight: number;
  salvage: number; color: number;
  phases?: BossPhase[]; parts?: PartDef[];
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  scout: { id: 'scout', name: 'SCOUT', blurb: 'Fast and fragile. Circles you and never sits still.', armor: 34, shield: 0, speed: 26, accel: 26, turn: 2.6, aim: 3.2, radius: 2.4, hover: 1.3, mass: 1, weapons: ['e-scout'], near: 35, far: 75, sight: 170, style: 'circle', dodge: .75, retreat: .35, rear: 1.2, cost: 2, from: 1, weight: 5, salvage: 3, color: 0xffb02e },
  assault: { id: 'assault', name: 'ASSAULT', blurb: 'Balanced line tank. Strafes and works your flanks.', armor: 72, shield: 18, speed: 17, accel: 15, turn: 1.6, aim: 2.4, radius: 3.1, hover: 1.4, mass: 2.4, weapons: ['e-assault'], near: 55, far: 105, sight: 185, style: 'strafe', dodge: .4, retreat: .25, rear: 1.5, cost: 3, from: 1, weight: 5, salvage: 5, color: 0xff6a2a },
  heavy: { id: 'heavy', name: 'HEAVY', blurb: 'Thick front armor, big gun. Get behind it.', armor: 185, shield: 0, speed: 9.5, accel: 8, turn: .8, aim: 1.5, radius: 4.2, hover: 1.5, mass: 6, weapons: ['e-heavy'], near: 45, far: 120, sight: 190, style: 'advance', dodge: 0, retreat: 0, rear: 2.4, cost: 5, from: 4, weight: 3, salvage: 9, color: 0xff3355 },
  missile: { id: 'missile', name: 'MISSILE PLATFORM', blurb: 'Fires tracking missiles from far off. Close in fast.', armor: 58, shield: 12, speed: 13, accel: 11, turn: 1.3, aim: 2, radius: 3.2, hover: 1.5, mass: 2.6, weapons: ['e-missile', 'e-emp'], near: 120, far: 190, sight: 250, style: 'kite', dodge: .25, retreat: .3, rear: 1.5, cost: 4, from: 3, weight: 3, salvage: 7, color: 0xffd23c },
  drone: { id: 'drone', name: 'SUPPORT DRONE', blurb: 'Repairs and shields the others. Shoot it first.', armor: 30, shield: 14, speed: 21, accel: 22, turn: 2.6, aim: 3, radius: 2, hover: 7, mass: .8, weapons: ['e-drone'], near: 60, far: 130, sight: 190, style: 'support', dodge: .5, retreat: 0, rear: 1, cost: 3, from: 3, weight: 2, salvage: 6, color: 0xc56bff },
  warden: { id: 'warden', name: 'WARDEN', blurb: 'A walking gatehouse. Break its two shield emitters, then hit the core on its back.', armor: 2100, shield: 260, speed: 13, accel: 14, turn: .8, aim: 1.7, radius: 8, hover: 2.4, mass: 60, weapons: ['b-cannon', 'b-missile', 'b-beam', 'b-shock'], near: 50, far: 120, sight: 600, style: 'boss', dodge: 0, retreat: 0, rear: 1, cost: 0, from: 1, weight: 0, salvage: 60, color: 0xff3355,
    parts: [{ id: 'left emitter', kind: 'emitter', x: -7.6, y: 3.5, z: 0, r: 2.6, hp: 210 }, { id: 'right emitter', kind: 'emitter', x: 7.6, y: 3.5, z: 0, r: 2.6, hp: 210 }, { id: 'reactor core', kind: 'core', x: 0, y: 2, z: 7.6, r: 3, hp: Infinity }],
    phases: [{ below: 1, weapons: [0], abilities: ['slam'], every: 9, speed: 1, name: 'SHIELDED' }, { below: .66, weapons: [0, 1], abilities: ['barrage', 'summon'], every: 8, speed: 1.15, name: 'SWARM' }, { below: .33, weapons: [0, 1], abilities: ['sweep', 'slam', 'barrage'], every: 6.5, speed: 1.4, name: 'MELTDOWN' }] },
  leviathan: { id: 'leviathan', name: 'LEVIATHAN', blurb: 'The heart of the enemy network. Four emitters, every weapon, no mercy.', armor: 2900, shield: 420, speed: 15, accel: 16, turn: .9, aim: 1.9, radius: 9.5, hover: 2.8, mass: 90, weapons: ['b-cannon', 'b-missile', 'b-beam', 'b-shock', 'e-emp'], near: 50, far: 130, sight: 600, style: 'boss', dodge: 0, retreat: 0, rear: 1, cost: 0, from: 1, weight: 0, salvage: 120, color: 0xff2a7a,
    parts: [{ id: 'fore-left emitter', kind: 'emitter', x: -8.5, y: 4, z: -4, r: 2.6, hp: 210 }, { id: 'fore-right emitter', kind: 'emitter', x: 8.5, y: 4, z: -4, r: 2.6, hp: 210 }, { id: 'aft-left emitter', kind: 'emitter', x: -8.5, y: 4, z: 5, r: 2.6, hp: 210 }, { id: 'aft-right emitter', kind: 'emitter', x: 8.5, y: 4, z: 5, r: 2.6, hp: 210 }, { id: 'reactor core', kind: 'core', x: 0, y: 2.5, z: 9, r: 3.4, hp: Infinity }],
    phases: [{ below: 1, weapons: [0, 1], abilities: ['slam', 'barrage'], every: 8.5, speed: 1, name: 'SHIELDED' }, { below: .66, weapons: [0, 1, 4], abilities: ['summon', 'sweep', 'barrage'], every: 7.5, speed: 1.15, name: 'SWARM' }, { below: .33, weapons: [0, 1, 4], abilities: ['sweep', 'slam', 'barrage', 'summon'], every: 6, speed: 1.4, name: 'MELTDOWN' }] },
};
export const WAVE_ENEMIES = (Object.keys(ENEMIES) as EnemyId[]).filter(id => ENEMIES[id].cost > 0);
