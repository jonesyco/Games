import { store } from './save.ts';
export const ACTIONS = { forward: 'Drive forward', back: 'Drive back', left: 'Strafe left', right: 'Strafe right', turnLeft: 'Turn hull left', turnRight: 'Turn hull right', boost: 'Boost', fire: 'Fire', reload: 'Reload', next: 'Next weapon', prev: 'Previous weapon', look: 'Look around (hold)', pause: 'Pause' } as const;
export type Action = keyof typeof ACTIONS;
export interface Settings {
  resolution: 'native' | '1440' | '1080' | '900' | '720' | '540'; fullscreen: boolean; quality: 'low' | 'medium' | 'high';
  sensitivity: number; invert: boolean; fov: number; shake: number; hullFollows: boolean;
  master: number; music: number; effects: number; interface: number; keys: Record<Action, string>;
}
export const DEFAULTS: Settings = {
  resolution: 'native', fullscreen: false, quality: 'high', sensitivity: 1, invert: false, fov: 75, shake: 1, hullFollows: true, master: .8, music: .5, effects: .9, interface: .7,
  keys: { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', turnLeft: 'KeyQ', turnRight: 'KeyE', boost: 'ShiftLeft', fire: 'Mouse0', reload: 'KeyR', next: 'WheelDown', prev: 'WheelUp', look: 'KeyC', pause: 'KeyP' },
};
const LIMITS = { sensitivity: [.2, 3], fov: [60, 110], shake: [0, 1.5], master: [0, 1], music: [0, 1], effects: [0, 1], interface: [0, 1] } as const;
/** Anything missing or out of range falls back to its default. */
export function readSettings(text: string | null): Settings {
  const s = structuredClone(DEFAULTS); let o: any; try { o = JSON.parse(text ?? '{}'); } catch { return s; } if (!o || typeof o !== 'object') return s;
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (typeof o[k] === 'number' && Number.isFinite(o[k])) (s as any)[k] = Math.max(lo, Math.min(hi, o[k]));
  for (const k of ['fullscreen', 'invert', 'hullFollows'] as const) if (typeof o[k] === 'boolean') s[k] = o[k];
  if (['native', '1440', '1080', '900', '720', '540'].includes(o.resolution)) s.resolution = o.resolution; if (['low', 'medium', 'high'].includes(o.quality)) s.quality = o.quality;
  for (const k of Object.keys(ACTIONS) as Action[]) if (typeof o.keys?.[k] === 'string') s.keys[k] = o.keys[k];
  return s;
}
export const loadSettings = () => readSettings(store.get('settings')); export const saveSettings = (s: Settings) => store.set('settings', JSON.stringify(s));
export function keyName(code: string) { return ({ Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', WheelUp: 'Wheel up', WheelDown: 'Wheel down', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt' } as Record<string, string>)[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Arrow/, 'Arrow '); }
/** Gives a key to an action. If another action had it, the two swap. */
export function bind(s: Settings, action: Action, code: string) { const other = (Object.keys(s.keys) as Action[]).find(a => a !== action && s.keys[a] === code); if (other) s.keys[other] = s.keys[action]; s.keys[action] = code; }
