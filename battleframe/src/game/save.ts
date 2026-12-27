// SaveSystem: campaign progress and settings, kept in the browser.
import { UPGRADES } from '../config/upgrades.ts';
import { TANKS } from '../config/tanks.ts';
import { WEAPONS } from '../config/weapons.ts';
import { generateCampaign, type Campaign } from '../sim/campaign.ts';

const memory = new Map<string, string>();
/** Falls back to memory when the browser won't store anything, so the game still runs. */
export const store = {
  get(k: string): string | null { try { return localStorage.getItem('battleframe.' + k); } catch { return memory.get(k) ?? null; } },
  set(k: string, v: string) { try { localStorage.setItem('battleframe.' + k, v); } catch { memory.set(k, v); } },
  drop(k: string) { memory.delete(k); try { localStorage.removeItem('battleframe.' + k); } catch { /* nothing stored */ } },
};

/** Reads a saved run. Anything damaged or from another version gives null rather than a broken game. */
export function readCampaign(text: string | null): Campaign | null {
  try {
    const c = JSON.parse(text ?? '') as Campaign, num = (x: unknown) => typeof x === 'number' && Number.isFinite(x), ids = (a: unknown): a is string[] => Array.isArray(a) && a.every(x => x in WEAPONS);
    if (c.version !== 1 || ![c.seed, c.at, c.salvage, c.armor, c.totals.kills, c.totals.time, c.totals.missions, c.totals.failures].every(num) || typeof c.won !== 'boolean') return null;
    if (!ids(c.owned) || !ids(c.equipped) || !c.equipped.length || !c.equipped.every(x => c.owned.includes(x))) return null;
    // Runs saved before there was a choice were all in the medium tank.
    c.tank ??= 'paladin'; if (!(c.tank in TANKS)) return null;
    // The map always comes from the seed, so it can't be damaged.
    c.nodes = generateCampaign(c.seed);
    if (!Array.isArray(c.done) || ![...c.done, ...(c.at < 0 ? [] : [c.at])].every(i => !!c.nodes[i])) return null;
    if (!Object.entries(c.levels).every(([k, n]) => UPGRADES.some(u => u.id === k) && num(n)) || !Object.entries(c.marks).every(([k, n]) => k in WEAPONS && num(n))) return null;
    return c;
  } catch { return null; }
}
export const saves = {
  load: () => readCampaign(store.get('campaign')),
  save: (c: Campaign) => store.set('campaign', JSON.stringify({ ...c, nodes: [] })),
  clear: () => store.drop('campaign'),
};
