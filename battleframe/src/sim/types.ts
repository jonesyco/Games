import type { V3 } from '../core/math.ts';
import type { WeaponDef } from '../config/weapons.ts';
import type { EnemyDef, PartDef } from '../config/enemies.ts';
import type { TankId } from '../config/tanks.ts';
import type { PlayerStats } from '../config/upgrades.ts';
import type { Brain } from './enemyAI.ts';
import type { BossMind } from './boss.ts';

export type Team = 0 | 1;
export interface WeaponState {
  def: WeaponDef; ammo: number; reserve: number;
  cool: number; reload: number; charge: number;
  /** Shots of a salvo still to leave, and when the next one does. */
  queue: number; queueT: number;
  side: number; firing: boolean;
}
export interface Part extends PartDef { left: number }

/** Anything that can be shot: tanks, drones, buildings, transports. */
export interface Unit {
  id: number; team: Team; kind: 'player' | 'enemy' | 'station' | 'generator' | 'transport'; name: string;
  pos: V3; vel: V3; yaw: number; gunYaw: number; gunPitch: number;
  /** Lean, for drawing only. */
  roll: number; pitch: number;
  radius: number; hover: number; mass: number; fixed: boolean;
  speed: number; accel: number; turn: number; aim: number;
  armor: number; maxArmor: number; shield: number; maxShield: number; shieldRegen: number; shieldDelay: number; shieldUp: boolean;
  /** Temporary shield on top of the normal one. */
  over: number; overT: number;
  sinceHit: number; mitigation: number; empResist: number; rear: number;
  disabled: number; stalled: number;
  energy: number; maxEnergy: number; energyRegen: number; heat: number; cooling: number; hot: boolean;
  weapons: WeaponState[];
  dead: boolean;
  def?: EnemyDef; brain?: Brain; boss?: BossMind; parts?: Part[];
  /** Being repaired by a drone, for drawing. */
  healed: number;
}
export interface Projectile { id: number; team: Team; owner: Unit; def: WeaponDef; pos: V3; vel: V3; left: number; target: Unit | null; damage: number; dead: boolean }
export interface Pickup { id: number; kind: PickupKind; pos: V3; life: number; dead: boolean }
export type PickupKind = 'repair' | 'boost' | 'ammo' | 'energy';
/** Something about to land on a marked circle. */
export interface Strike { pos: V3; r: number; t: number; total: number; damage: number; team: Team | -1; dead: boolean }
export interface Hazard { x: number; z: number; r: number; kind: string; phase: number; live: boolean; warn: boolean }
export interface Marker { pos: V3; label: string; kind: 'goal' | 'zone' | 'item' | 'ally' | 'boss'; r?: number; progress?: number; done?: boolean }

export type GameEvent =
  | { t: 'shot'; def: WeaponDef; pos: V3; dir: V3; unit: Unit }
  | { t: 'beam'; def: WeaponDef; from: V3; to: V3; unit: Unit }
  | { t: 'hit'; def: WeaponDef | null; pos: V3; unit: Unit | null; shield: boolean; weak: boolean; soft: boolean; amount: number; byPlayer: boolean }
  | { t: 'boom'; pos: V3; size: number; color: number }
  | { t: 'destroyed'; unit: Unit }
  | { t: 'hurt'; amount: number; shield: boolean; from: V3; emp: number }
  | { t: 'ring'; pos: V3; r: number; color: number }
  | { t: 'spawn'; unit: Unit }
  | { t: 'pickup'; kind: PickupKind; pos: V3 }
  | { t: 'telegraph'; pos: V3; what: string }
  | { t: 'part'; pos: V3; name: string }
  | { t: 'phase'; name: string; n: number }
  | { t: 'say'; text: string; tone: 'info' | 'good' | 'bad' }
  | { t: 'cue'; name: 'shieldDown' | 'shieldUp' | 'overheat' | 'reload' | 'empty' | 'detected' | 'bump' | 'switch' | 'charge' | 'locked' | 'objective' | 'win' | 'lose'; pos?: V3; force?: number };

export interface PlayerInput {
  /** -1 to 1, relative to the hull. */
  forward: number; strafe: number; steer: number;
  yaw: number; pitch: number;
  fire: boolean; boost: boolean; reload: boolean;
  /** Weapon slot to switch to, or -1. */
  slot: number;
}
export interface Loadout { tank: TankId; stats: PlayerStats; weapons: string[]; marks: Record<string, number>; armor: number; /** Upgrade tiers, for display. */ levels: Record<string, number> }
export interface Stats { kills: number; shots: number; hits: number; taken: number; dealt: number; time: number; salvage: number }
