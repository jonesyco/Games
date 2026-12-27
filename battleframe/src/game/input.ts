// PlayerController: keys, mouse and wheel turned into what the tank should do.
import { clamp, wrap } from '../core/math.ts';
import type { PlayerInput } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Action, Settings } from './settings.ts';

export class PlayerController {
  yaw = 0; pitch = 0; look = 0;
  private readonly held = new Set<string>(); private readonly tapped = new Set<string>(); private slot = -1; private dragging = false; private readonly canvas: HTMLCanvasElement; private readonly settings: () => Settings;
  active = false; onPause = () => {};
  /** While set, the next key or button goes here instead of to the game. */
  capture: ((code: string | null) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, settings: () => Settings) {
    this.canvas = canvas; this.settings = settings;
    addEventListener('keydown', e => {
      if (this.capture) { e.preventDefault(); e.stopPropagation(); this.take(e.code === 'Escape' ? null : e.code); return; }
      if (!this.active) return;
      if (e.code === 'Escape' || e.code === settings().keys.pause) { e.preventDefault(); if (!e.repeat) this.onPause(); return; }
      if (!e.metaKey) e.preventDefault(); if (!e.repeat) this.down(e.code);
    }, true);
    addEventListener('keyup', e => this.held.delete(e.code));
    addEventListener('mousedown', e => { if (this.capture) { e.preventDefault(); this.take('Mouse' + e.button); return; } if (!this.active) return; e.preventDefault(); if (!this.locked) { this.dragging = true; this.grab(); } this.down('Mouse' + e.button); }, true);
    addEventListener('mouseup', e => { this.held.delete('Mouse' + e.button); this.dragging = false; });
    addEventListener('contextmenu', e => { if (this.active || this.capture) e.preventDefault(); });
    addEventListener('wheel', e => { const code = e.deltaY > 0 ? 'WheelDown' : 'WheelUp'; if (this.capture) { this.take(code); return; } if (this.active) this.tapped.add(code); }, { passive: true });
    addEventListener('mousemove', e => { if (this.active && (this.locked || this.dragging)) this.turn(e.movementX, e.movementY); });
    addEventListener('blur', () => { this.release(); if (this.active) this.onPause(); });
    // Leaving the mouse capture, usually with Escape, pauses.
    document.addEventListener('pointerlockchange', () => { if (this.active && !this.locked && this.wasLocked) this.onPause(); this.wasLocked = this.locked; });
  }
  private wasLocked = false;
  get locked() { return document.pointerLockElement === this.canvas; }
  private take(code: string | null) { const f = this.capture; this.capture = null; f?.(code); }
  private down(code: string) { this.held.add(code); this.tapped.add(code); const n = /^(?:Digit|Numpad)([1-8])$/.exec(code); if (n) this.slot = +n[1] - 1; }
  private on(a: Action) { return this.held.has(this.settings().keys[a]); }
  private hit(a: Action) { return this.tapped.has(this.settings().keys[a]); }
  private turn(dx: number, dy: number) {
    const s = this.settings(), k = .0022 * s.sensitivity; dx = clamp(dx, -250, 250); dy = clamp(dy, -250, 250);
    if (this.on('look')) { this.look = clamp(this.look + dx * k, -1.5, 1.5); return; }
    this.yaw = wrap(this.yaw + dx * k); this.pitch = clamp(this.pitch - dy * k * (s.invert ? -1 : 1), -.75, .95);
  }
  /** Not every browser allows this, so dragging works too. */
  async grab() { try { await this.canvas.requestPointerLock(); } catch { /* drag to aim instead */ } }
  release() { this.held.clear(); this.tapped.clear(); this.slot = -1; this.dragging = false; }
  start(w: World) { this.release(); this.yaw = w.player.yaw; this.pitch = 0; this.look = 0; this.active = true; void this.grab(); }
  stop() { this.active = false; this.release(); this.wasLocked = false; if (this.locked) document.exitPointerLock(); }

  read(w: World, dt: number): PlayerInput {
    const s = this.settings(), n = w.player.weapons.length, turn = +this.on('turnRight') - +this.on('turnLeft'), arrows = (a: string, b: string) => +this.held.has(a) - +this.held.has(b); let slot = this.slot;
    if (this.hit('next')) slot = (w.slot + 1) % n; if (this.hit('prev')) slot = (w.slot + n - 1) % n; if (!this.on('look')) this.look *= Math.max(0, 1 - dt * 9);
    // Turning the hull carries the turret round with it.
    if (turn) this.yaw = wrap(this.yaw + turn * 1.7 * dt); this.yaw = wrap(this.yaw + arrows('ArrowRight', 'ArrowLeft') * 1.8 * dt); this.pitch = clamp(this.pitch + arrows('ArrowUp', 'ArrowDown') * 1.1 * dt, -.75, .95);
    const steer = s.hullFollows ? wrap(this.yaw - w.player.yaw) : turn * .5;
    const out: PlayerInput = { forward: +this.on('forward') - +this.on('back'), strafe: +this.on('right') - +this.on('left'), steer, yaw: this.yaw, pitch: this.pitch, fire: this.on('fire') || this.hit('fire') || this.held.has('Space'), boost: this.on('boost'), reload: this.hit('reload'), slot };
    this.tapped.clear(); this.slot = -1; return out;
  }
}
