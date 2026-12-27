import { GameStateManager } from './game/gameState.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
try {
  const game = new GameStateManager($<HTMLCanvasElement>('c'), $<HTMLCanvasElement>('hud'), $('ui')); let last = performance.now();
  // For the browser tests, and for the curious.
  Object.assign(window, { battleframe: game });
  const loop = (t: number) => { const dt = Math.min(.1, Math.max(0, (t - last) / 1000)); last = t; game.frame(dt); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
} catch (e) {
  console.error(e); $('ui').className = 'open'; $('ui').innerHTML = '<div class="card small"><h2>BattleFrame could not start</h2><p>It needs WebGL 2. Check that hardware acceleration is on, or try another browser.</p></div>';
}
