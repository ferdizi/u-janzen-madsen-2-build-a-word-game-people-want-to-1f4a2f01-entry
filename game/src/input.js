// WORD ORBIT v9 — keyboard + mouse input, written fresh for this entry.
import { rotate, cycleHint, startGame, SPOKES } from './engine.js';
import { CX, CY, RADII, TILE } from './render.js';

// Which ring (if any) is under a canvas point, by distance from the center.
function ringAt(x, y) {
  const d = Math.hypot(x - CX, y - CY);
  let best = -1;
  let bestGap = Infinity;
  for (let r = 0; r < RADII.length; r++) {
    const gap = Math.abs(d - RADII[r]);
    if (gap < bestGap) { bestGap = gap; best = r; }
  }
  return bestGap <= TILE / 2 + 8 ? best : -1;
}

export function attachInput(game, canvas, onPhaseChange) {
  function startIfNeeded() {
    if (game.phase === 'title') {
      game.phase = 'playing';
      game.startedAt = game.now;
      onPhaseChange?.();
      return true;
    }
    if (game.phase === 'over') {
      const keepBest = game.bestGame;
      startGame(game);
      game.bestGame = Math.max(keepBest, game.bestGame);
      game.phase = 'playing';
      game.startedAt = game.now;
      onPhaseChange?.();
      return true;
    }
    return false;
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'Space') {
      e.preventDefault();
      startIfNeeded();
      return;
    }
    if (e.code === 'KeyP') {
      if (game.phase === 'playing' || game.phase === 'paused') {
        game.phase = game.phase === 'playing' ? 'paused' : 'playing';
        onPhaseChange?.();
      }
      return;
    }
    if (game.phase !== 'playing') return;
    if (e.code === 'KeyH') {
      cycleHint(game);
      return;
    }
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= 4) game.selected = n - 1;
      return;
    }
    if (e.code === 'ArrowLeft') {
      e.preventDefault();
      rotate(game, game.selected, -1);
    }
    if (e.code === 'ArrowRight') {
      e.preventDefault();
      rotate(game, game.selected, 1);
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    if (game.phase !== 'playing') {
      startIfNeeded();
      return;
    }
    // HUD rotate buttons (drawn at x 1080-1120 and 1128-1168, y ~454-480).
    if (y > 450 && y < 486) {
      if (x > 1080 && x < 1120) { rotate(game, game.selected, -1); return; }
      if (x > 1128 && x < 1168) { rotate(game, game.selected, 1); return; }
    }
    // HUD hint line: click it to cycle hints.
    if (y > 490 && y < 512 && x > 680) { cycleHint(game); return; }
    const ring = ringAt(x, y);
    if (ring >= 0) {
      game.selected = ring;
      // Clicking a ring also spins it: left half spins left, right half right.
      rotate(game, ring, x < CX ? -1 : 1);
    }
  });
}
