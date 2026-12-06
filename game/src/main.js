// WORD ORBIT v9 — game loop and wiring, written fresh for this entry.
import { startGame, driftTick, makeRng } from './engine.js';
import { draw, WIDTH, HEIGHT } from './render.js';
import { attachInput } from './input.js';
import { setupShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || '7');
const shot = params.get('shot') || '';

const canvas = document.getElementById('game');
canvas.width = WIDTH;
canvas.height = HEIGHT;
const ctx = canvas.getContext('2d');

const game = {
  rng: makeRng(seed),
  bestGame: 0,
  startedAt: 0,
};
window.__game = game;

startGame(game);

if (shot) {
  // Staged screenshot scene: deterministic, driven by the same engine.
  game.now = 1000;
  setupShot(game, shot, seed);
  draw(ctx, game);
  window.__ready = true;
} else {
  attachInput(game, canvas);
  let last = performance.now();
  game.now = 0;
  function frame(t) {
    const dt = Math.min(100, t - last);
    last = t;
    game.now = t;
    // Particles fade.
    for (const pt of game.particles) pt.life -= dt / 800;
    game.particles = game.particles.filter((pt) => pt.life > 0);
    if (game.phase === 'playing') {
      game.elapsed = (t - game.startedAt) / 1000;
      game.timeLeft = Math.max(0, 150 - game.elapsed);
      driftTick(game, game.now);
      if (game.timeLeft <= 0) {
        game.phase = 'over';
        const isBest = game.score > 0 && game.score >= game.bestGame;
        if (game.score > game.bestGame) game.bestGame = game.score;
        game.isNewBest = isBest && game.score > 0;
      }
    }
    draw(ctx, game);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__ready = true;
}
