// CampaignGenerator and the rules of a run: choosing missions, earning salvage and spending it.
import { Rand } from '../core/math.ts';
import { BIOME_IDS, type BiomeId } from '../config/biomes.ts';
import { MISSIONS, MISSION_TYPES, type MissionType } from '../config/missions.ts';
import { TANKS, type TankId } from '../config/tanks.ts';
import { PLAYER_WEAPONS, WEAPONS } from '../config/weapons.ts';
import { MARK, UPGRADES, type PlayerStats } from '../config/upgrades.ts';
import type { MissionSpec } from './missions.ts';
import type { Loadout, Stats } from './types.ts';
import type { EnemyId } from '../config/enemies.ts';

export interface CampaignNode extends MissionSpec { id: number; col: number; row: number; name: string; reward: number; links: number[]; optional: boolean }
export interface Campaign {
  version: 1; seed: number; tank: TankId; nodes: CampaignNode[];
  /** Last main mission finished, or -1 at the start. */
  at: number; done: number[]; won: boolean;
  salvage: number; levels: Record<string, number>; owned: string[]; marks: Record<string, number>; equipped: string[]; armor: number;
  totals: { kills: number; time: number; missions: number; failures: number };
}
export const COLUMNS = 9;
const A = ['Ashen', 'Broken', 'Hollow', 'Silent', 'Iron', 'Pale', 'Burning', 'Last', 'Buried', 'Glass', 'Northern', 'Fallen', 'Black', 'Signal', 'Lost', 'Violet'];
const B = ['Relay', 'Basin', 'Crossing', 'Array', 'Reach', 'Foundry', 'Shelf', 'Gate', 'Hollow', 'Causeway', 'Spire', 'Yard', 'Verge', 'Descent', 'Junction', 'Field'];

export function generateCampaign(seed: number): CampaignNode[] {
  const r = new Rand(seed), nodes: CampaignNode[] = [], cols: CampaignNode[][] = [], used = new Set<string>();
  const name = () => { let n: string; do n = `${r.pick(A)} ${r.pick(B)}`; while (used.has(n) || n === 'Hollow Hollow'); used.add(n); return n; };
  const make = (col: number, row: number, type: MissionType, optional = false, boss?: EnemyId): CampaignNode => {
    const difficulty = Math.min(10, Math.max(1, Math.round(1 + col * 8.2 / (COLUMNS - 1)) + (optional ? 1 : 0) + (boss === 'leviathan' ? 1 : 0)));
    // Harder and riskier work pays more.
    const reward = Math.round((62 + difficulty * 15) * MISSIONS[type].reward * (optional ? 1.35 : 1) / 5) * 5;
    const n: CampaignNode = { id: nodes.length, col, row, type, biome: r.pick(BIOME_IDS) as BiomeId, difficulty, seed: r.int(1, 2 ** 30), name: name(), reward, links: [], optional, boss };
    nodes.push(n); return n;
  };
  const kinds = MISSION_TYPES.filter(t => t !== 'boss');
  let bag: MissionType[] = [];
  const draw = (avoid: MissionType[]) => { let i = bag.findIndex(t => !avoid.includes(t)); if (i < 0) { bag = [...bag, ...r.shuffle(kinds)]; i = bag.findIndex(t => !avoid.includes(t)); } return bag.splice(i, 1)[0]; };
  for (let c = 0; c < COLUMNS; c++) {
    const single = c === 0 || c === 4 || c === COLUMNS - 1, count = single ? 1 : r.int(2, 3), here: CampaignNode[] = [];
    for (let i = 0; i < count; i++) {
      const row = count === 1 ? 2 : count === 2 ? 1 + i * 2 : i * 2;
      here.push(c === 0 ? make(c, row, 'eliminate') : c === 4 ? make(c, row, 'boss', false, 'warden') : c === COLUMNS - 1 ? make(c, row, 'boss', false, 'leviathan') : make(c, row, draw(here.map(n => n.type))));
    }
    // Neighbours connect; everyone has a way in and a way out.
    const prev = cols[c - 1];
    if (prev) {
      const join = (a: CampaignNode, b: CampaignNode) => { if (!a.links.includes(b.id)) a.links.push(b.id); };
      const near = (n: CampaignNode, list: CampaignNode[]) => [...list].sort((a, b) => Math.abs(a.row - n.row) - Math.abs(b.row - n.row));
      for (const p of prev) { const n = near(p, here); join(p, n[0]); if (n[1] && r.chance(.55)) join(p, n[1]); }
      for (const h of here) if (!prev.some(p => p.links.includes(h.id))) join(near(h, prev)[0], h);
    }
    cols.push(here);
  }
  // Side trips: extra pay for extra risk, hanging off the main route.
  for (const c of r.shuffle([1, 2, 3, 5, 6, 7]).slice(0, 4)) { const from = r.pick(cols[c]), free = [0, 1, 2, 3, 4].filter(y => Math.abs(y - from.row) === 1 && !cols[c].some(n => n.row === y)); from.links.push(make(c, r.pick(free), draw([from.type]), true).id); }
  return nodes;
}

export function newCampaign(seed: number, tank: TankId = 'paladin'): Campaign {
  return { version: 1, seed, tank, nodes: generateCampaign(seed), at: -1, done: [], won: false, salvage: 60, levels: {}, owned: [...TANKS[tank].weapons], marks: {}, equipped: [...TANKS[tank].weapons], armor: TANKS[tank].stats.armor, totals: { kills: 0, time: 0, missions: 0, failures: 0 } };
}
/** Missions you can choose now. */
export const available = (c: Campaign): CampaignNode[] => c.won ? [] : c.at < 0 ? [c.nodes[0]] : c.nodes[c.at].links.map(i => c.nodes[i]).filter(n => !c.done.includes(n.id));

// ── UpgradeManager ──
export function statsFor(levels: Record<string, number>, tank: TankId): PlayerStats {
  const s = { ...TANKS[tank].stats };
  for (const u of UPGRADES) for (let i = 0; i < Math.min(levels[u.id] ?? 0, u.costs.length); i++) for (const e of u.effects) s[e.stat] = (s[e.stat] + (e.add ?? 0)) * (e.mul ?? 1);
  s.empResist = Math.min(.9, s.empResist); return s;
}
export const upgradeCost = (c: Campaign, id: string): number | null => UPGRADES.find(u => u.id === id)!.costs[c.levels[id] ?? 0] ?? null;
export const markCost = (c: Campaign, id: string): number | null => { const m = c.marks[id] ?? 1; return m < MARK.max ? MARK.cost(id, m) : null; };
export const repairCost = (c: Campaign) => Math.ceil((statsFor(c.levels, c.tank).armor - c.armor) * .45);
const pay = (c: Campaign, cost: number | null) => { if (cost === null || cost > c.salvage) return false; c.salvage -= cost; return true; };

export function buyUpgrade(c: Campaign, id: string): boolean {
  if (!pay(c, upgradeCost(c, id))) return false;
  const before = statsFor(c.levels, c.tank).armor; c.levels[id] = (c.levels[id] ?? 0) + 1; c.armor += Math.max(0, statsFor(c.levels, c.tank).armor - before); return true;
}
export function buyWeapon(c: Campaign, id: string): boolean {
  if (c.owned.includes(id) || !PLAYER_WEAPONS.includes(id) || !pay(c, WEAPONS[id].cost)) return false;
  c.owned.push(id); if (c.equipped.length < statsFor(c.levels, c.tank).slots) c.equipped.push(id); return true;
}
export function buyMark(c: Campaign, id: string): boolean { if (!c.owned.includes(id) || !pay(c, markCost(c, id))) return false; c.marks[id] = (c.marks[id] ?? 1) + 1; return true; }
export function repair(c: Campaign): boolean { const k = repairCost(c); if (k <= 0 || !pay(c, k)) return false; c.armor = statsFor(c.levels, c.tank).armor; return true; }
/** Fits or removes a weapon. At least one always stays; a full tank swaps out its last one. */
export function toggleWeapon(c: Campaign, id: string): boolean {
  if (!c.owned.includes(id)) return false;
  if (c.equipped.includes(id)) { if (c.equipped.length === 1) return false; c.equipped = c.equipped.filter(x => x !== id); return true; }
  if (c.equipped.length >= statsFor(c.levels, c.tank).slots) c.equipped.pop();
  c.equipped.push(id); return true;
}

/** Field crews always get you to at least this much armor, so a bad run can still be turned round. */
export const MIN_ARMOR = .6;
export function loadoutFor(c: Campaign): Loadout { const stats = statsFor(c.levels, c.tank); return { tank: c.tank, stats, weapons: [...c.equipped], marks: { ...c.marks }, levels: { ...c.levels }, armor: Math.max(c.armor, stats.armor * MIN_ARMOR) }; }
export function finishMission(c: Campaign, node: CampaignNode, s: Stats, armor: number): number {
  const earned = node.reward + s.salvage;
  c.salvage += earned; c.done.push(node.id); if (!node.optional) c.at = node.id;
  c.armor = Math.min(statsFor(c.levels, c.tank).armor, Math.max(armor, 0) + statsFor(c.levels, c.tank).armor * .1);
  c.totals.kills += s.kills; c.totals.time += s.time; c.totals.missions++; c.won = node.boss === 'leviathan'; return earned;
}
export function failMission(c: Campaign, s: Stats) { c.totals.kills += s.kills; c.totals.time += s.time; c.totals.failures++; }

/** Instant Action hands you every weapon, and a tank about as good as a campaign would have given you by then. */
export function instantLoadout(difficulty = 5, tank: TankId = 'paladin'): Loadout {
  const tier = Math.min(3, Math.ceil(difficulty / 3)), side = tier - 1;
  const levels = { plating: tier, capacitor: tier, recharger: side, ablative: side, thrusters: side, cooling: tier, reactor: tier, racks: 1, hardening: side && 1 };
  return { tank, levels, stats: { ...statsFor(levels, tank), slots: 8 }, weapons: [...PLAYER_WEAPONS], marks: Object.fromEntries(PLAYER_WEAPONS.map(id => [id, tier])), armor: Infinity };
}
