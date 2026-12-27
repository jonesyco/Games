import { WEAPONS } from './weapons.ts';

/** Everything about your tank that an upgrade can change. */
export interface PlayerStats {
  armor: number; shield: number; shieldRegen: number; shieldDelay: number;
  speed: number; accel: number; boostCost: number;
  energy: number; energyRegen: number; cooling: number;
  lockTime: number; lockRange: number; radar: number;
  ammo: number; empResist: number; mitigation: number; slots: number;
}
export const BASE_STATS: PlayerStats = {
  armor: 120, shield: 70, shieldRegen: 13, shieldDelay: 3.8,
  speed: 27, accel: 23, boostCost: 27,
  energy: 100, energyRegen: 15, cooling: 21,
  lockTime: 1.1, lockRange: 200, radar: 170,
  ammo: 1, empResist: 0, mitigation: 0, slots: 2,
};
export interface Effect { stat: keyof PlayerStats; add?: number; mul?: number }
export interface UpgradeDef { id: string; name: string; group: 'Hull' | 'Shields' | 'Drive' | 'Systems'; costs: number[]; gains: string; price: string; effects: Effect[] }

// Effects apply once per tier. Almost every gain costs something elsewhere.
export const UPGRADES: UpgradeDef[] = [
  { id: 'plating', name: 'Composite Plating', group: 'Hull', costs: [60, 110, 170], gains: '+30 armor', price: '-4% speed', effects: [{ stat: 'armor', add: 30 }, { stat: 'speed', mul: .96 }] },
  { id: 'ablative', name: 'Ablative Mesh', group: 'Hull', costs: [90, 150, 220], gains: '8% less damage taken', price: '-6% shield recharge', effects: [{ stat: 'mitigation', add: .08 }, { stat: 'shieldRegen', mul: .94 }] },
  { id: 'slots', name: 'Hardpoint', group: 'Hull', costs: [120, 220], gains: '+1 weapon slot', price: '-3% acceleration', effects: [{ stat: 'slots', add: 1 }, { stat: 'accel', mul: .97 }] },
  { id: 'capacitor', name: 'Shield Capacitor', group: 'Shields', costs: [60, 110, 170], gains: '+22 shield', price: '+0.3 s before recharge', effects: [{ stat: 'shield', add: 22 }, { stat: 'shieldDelay', add: .3 }] },
  { id: 'recharger', name: 'Fast Recharger', group: 'Shields', costs: [60, 110, 170], gains: '+30% recharge, 0.4 s sooner', price: '-6 energy', effects: [{ stat: 'shieldRegen', mul: 1.3 }, { stat: 'shieldDelay', add: -.4 }, { stat: 'energy', add: -6 }] },
  { id: 'hardening', name: 'EMP Hardening', group: 'Shields', costs: [50, 100], gains: '+35% EMP resistance', price: '-4% cooling', effects: [{ stat: 'empResist', add: .35 }, { stat: 'cooling', mul: .96 }] },
  { id: 'thrusters', name: 'Vector Thrusters', group: 'Drive', costs: [60, 110, 170], gains: '+9% speed, +12% acceleration', price: '+8% boost cost', effects: [{ stat: 'speed', mul: 1.09 }, { stat: 'accel', mul: 1.12 }, { stat: 'boostCost', mul: 1.08 }] },
  { id: 'reactor', name: 'Hot Reactor', group: 'Drive', costs: [70, 120, 180], gains: '+18 energy, +18% recharge', price: '-5% cooling', effects: [{ stat: 'energy', add: 18 }, { stat: 'energyRegen', mul: 1.18 }, { stat: 'cooling', mul: .95 }] },
  { id: 'cooling', name: 'Cryo Loop', group: 'Systems', costs: [60, 110, 170], gains: '+22% cooling', price: '-4% energy recharge', effects: [{ stat: 'cooling', mul: 1.22 }, { stat: 'energyRegen', mul: .96 }] },
  { id: 'targeting', name: 'Targeting Suite', group: 'Systems', costs: [50, 90, 140], gains: '25% faster lock, +20% lock and radar range', price: '-3 energy', effects: [{ stat: 'lockTime', mul: .75 }, { stat: 'lockRange', mul: 1.2 }, { stat: 'radar', mul: 1.2 }, { stat: 'energy', add: -3 }] },
  { id: 'racks', name: 'Ammo Racks', group: 'Systems', costs: [50, 90, 140], gains: '+35% ammunition', price: '-2% speed', effects: [{ stat: 'ammo', add: .35 }, { stat: 'speed', mul: .98 }] },
];

/** Weapons improve separately: each mark adds damage, and draws more energy and heat. */
export const MARK = { max: 3, damage: .18, draw: .07, cost: (id: string, mark: number) => Math.round((35 + WEAPONS[id].cost * .3) * mark / 5) * 5 };
