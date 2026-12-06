// WORD ORBIT v9 — staged screenshot scenes, written fresh for this entry.
//
// Every scene is built with the same engine the live game uses: history
// entries are scored with wordPoints, so the score always equals the sum of
// the words found, and the beacon always points at a real one-rotation move.
// Shots freeze ONLY the banner (lastClear is null, particles are cleared);
// the renderer clamps the sweep, so no sweep line can appear in a still.
// Order matters: the board is cleaned BEFORE the flashed spokes are staged,
// so cleaning can never erase the staged words.
import {
  RINGS, SPOKES, allWords, findWordOnSpoke, findHintMoves,
  updateNear, computeHint, wordPoints,
} from './engine.js';
import { WILD } from './words.js';

function randomLetter(game) {
  const bag = 'AAAAAAAAABBCCDDDEEEEEEEEFFGGHHIIIIIIJKLLLLMMNNNNNNOOOOOOPPQRRRRRRSSSSTTTTTTUUVVWWXYYZ';
  return bag[Math.floor(game.rng() * bag.length)];
}

// Remove any word standing on the board (a fresh board has none).
function cleanBoard(game) {
  for (let guard = 0; guard < 100; guard++) {
    const found = allWords(game);
    if (found.length === 0) return;
    const f = found[0];
    for (let r = 0; r < f.len; r++) game.tiles[r][f.spoke] = randomLetter(game);
  }
}

// Put letters on a spoke (rings 0..letters.length-1).
function setSpoke(game, spoke, letters) {
  for (let r = 0; r < RINGS; r++) {
    game.tiles[r][spoke] = r < letters.length ? letters[r] : randomLetter(game);
  }
}

// Plant a one-rotation move: after rotating `ring` by `dir`, `word` appears
// on `spoke`. The slot the rotation changes holds a wrong letter chosen so
// the spoke spells nothing as staged. Returns the move the engine finds.
function plantNear(game, spoke, word, ring, dir) {
  for (let k = 0; k < word.length; k++) {
    if (k === ring) continue;
    game.tiles[k][spoke] = word[k];
  }
  const away = (spoke - dir + SPOKES) % SPOKES;
  game.tiles[ring][away] = word[ring];
  // Choose the wrong letter by rejection: the staged spoke must spell nothing.
  for (let tries = 0; tries < 80; tries++) {
    game.tiles[ring][spoke] = randomLetter(game);
    if (game.tiles[ring][spoke] === word[ring]) continue;
    const inner = findWordOnSpoke(game, spoke);
    if (!inner) break;
    if (inner.len === 3) continue; // wrong letter completes a word; retry it
    // A 4-letter word: change the 4th ring and re-check.
    game.tiles[3][spoke] = randomLetter(game);
    if (findWordOnSpoke(game, spoke)) continue;
    break;
  }
  const moves = findHintMoves(game);
  return moves.find((m) => m.spoke === spoke && m.word === word && m.ring === ring && m.dir === dir) || null;
}

// Add one word to the history, scored by the engine. `isTarget` adds +100
// and counts a target done.
function pushWord(game, word, chain = 1, isTarget = false) {
  let points = wordPoints(word, chain);
  if (isTarget) points += 100;
  game.words.push({ word, points, chain, target: isTarget });
  game.score += points;
  if (points > game.best) { game.best = points; game.bestWord = word; }
  if (isTarget) game.targetsDone++;
  game.maxChain = Math.max(game.maxChain, chain);
  return points;
}

// Point the beacon at a staged move (a real, legal move the engine found).
function pointBeaconAt(game, move) {
  if (!move) return;
  const idx = game.hintMoves.findIndex((m) => m.ring === move.ring && m.dir === move.dir && m.spoke === move.spoke && m.word === move.word);
  if (idx >= 0) { game.hintIndex = idx; game.hint = game.hintMoves[idx]; }
}

function finishStaging(game) {
  updateNear(game);
  computeHint(game);
  game.particles = [];
  game.lastClear = null;
}

export function setupShot(game, shot, seed) {
  game.phase = shot === 'start' ? 'title' : shot === 'end' ? 'over' : 'playing';
  if (shot === 'start') {
    game.target = 'STAR';
    game.timeLeft = 150;
    game.elapsed = 0;
    cleanBoard(game);
    finishStaging(game);
    return;
  }

  if (shot === 'play') {
    // Cover: the dramatic target moment. STAR just cleared on the north
    // spoke (green flash), the banner shows TARGET + CHAIN, drift is frozen
    // for 9 more seconds, and the gold beacon points at CAT one spin away.
    game.elapsed = 48;
    game.timeLeft = 102;
    game.target = 'MOON';
    game.freezeUntil = game.now + 9000;
    game.selected = 1;
    const starPts = pushWord(game, 'STAR', 3, true);
    pushWord(game, 'FISH', 1);
    pushWord(game, 'MOON', 1);
    pushWord(game, 'CAT', 2);
    pushWord(game, 'DOG', 2);
    pushWord(game, 'KEEN', 1);
    pushWord(game, 'LION', 1);
    pushWord(game, 'BIRD', 1);
    pushWord(game, 'RAIN', 1);
    pushWord(game, 'BOOK', 1);
    pushWord(game, 'LAMP', 1);
    pushWord(game, 'FIRE', 1);
    pushWord(game, 'SAND', 1);
    pushWord(game, 'GOLD', 1);
    pushWord(game, 'HILL', 1);
    pushWord(game, 'ROAD', 1);
    pushWord(game, 'CAKE', 1);
    pushWord(game, 'WOLF', 1);
    pushWord(game, 'BOTH', 1);
    pushWord(game, 'WIND', 1);
    pushWord(game, 'YARD', 1);
    pushWord(game, 'KING', 1);
    pushWord(game, 'JUMP', 1);
    game.level = 1 + Math.floor(game.score / 400);
    game.bestStreak = 4;
    game.streak = 2;
    game.wildsUsed = 2;
    game.maxChain = 3;
    cleanBoard(game);
    // North spoke (0) shows the cleared STAR, flashing green.
    setSpoke(game, 0, ['S', 'T', 'A', 'R']);
    game.flashTiles = [0, 1, 2, 3].map((r) => ({ ring: r, slot: 0, color: '#7dffa8' }));
    // Beacon: CAT one spin away on spoke 2 (ring 2, spin right). The away
    // slot is 1, so it never touches the STAR on spoke 0.
    const move = plantNear(game, 2, 'CAT', 2, 1);
    finishStaging(game);
    pointBeaconAt(game, move);
    game.banner = { line1: 'TARGET!', line2: `STAR +${starPts} · CHAIN ×3`, until: game.now + 30000 };
    return;
  }

  if (shot === 'chain') {
    // Chain moment: DOG just cleared at x2, the beacon points at FISH, and
    // ring 2 is about to drift (gold chevrons + NEXT in the legend).
    game.elapsed = 120;
    game.timeLeft = 30;
    game.target = 'LION';
    game.selected = 1;
    pushWord(game, 'CAT', 1);
    const dogPts = pushWord(game, 'DOG', 2);
    pushWord(game, 'STAR', 1, true);
    pushWord(game, 'FISH', 1);
    pushWord(game, 'MOON', 1);
    pushWord(game, 'KEEN', 1);
    pushWord(game, 'BIRD', 1);
    pushWord(game, 'RAIN', 1);
    pushWord(game, 'BOOK', 1);
    pushWord(game, 'LAMP', 1);
    pushWord(game, 'FIRE', 1);
    pushWord(game, 'SAND', 1);
    pushWord(game, 'GOLD', 1);
    pushWord(game, 'HILL', 1);
    pushWord(game, 'ROAD', 1);
    pushWord(game, 'CAKE', 1);
    pushWord(game, 'WOLF', 1);
    pushWord(game, 'DUCK', 1);
    pushWord(game, 'BEAR', 1);
    pushWord(game, 'FROG', 1);
    pushWord(game, 'BOTH', 1);
    pushWord(game, 'WIND', 1);
    pushWord(game, 'YARD', 1);
    pushWord(game, 'KING', 1);
    pushWord(game, 'JUMP', 1);
    game.level = 1 + Math.floor(game.score / 400);
    game.bestStreak = 3;
    game.streak = 2;
    game.wildsUsed = 1;
    game.maxChain = 2;
    cleanBoard(game);
    // Spoke 3 shows the cleared DOG, flashing green.
    setSpoke(game, 3, ['D', 'O', 'G', 'Z']);
    game.flashTiles = [0, 1, 2].map((r) => ({ ring: r, slot: 3, color: '#7dffa8' }));
    // Beacon: FISH one spin away on spoke 5 (ring 1, spin left). Away slot
    // is 6, so it never touches the DOG on spoke 3.
    const move = plantNear(game, 5, 'FISH', 1, -1);
    finishStaging(game);
    pointBeaconAt(game, move);
    // Drift telegraph: ring 2 about to turn (chevrons + NEXT tag).
    game.drift.telegraphRing = 2;
    game.drift.telegraphDir = 1;
    game.drift.telegraphUntil = game.now + 30000;
    game.banner = { line1: 'CHAIN ×2!', line2: `DOG +${dogPts}`, until: game.now + 30000 };
    return;
  }

  if (shot === 'end') {
    // Game over: a full round, 15 words, score = their sum, STAR the best
    // word (target), best score = final score, NEW BEST.
    game.elapsed = 150;
    game.timeLeft = 0;
    game.target = 'DUCK';
    pushWord(game, 'STAR', 1, true);
    pushWord(game, 'FISH', 1);
    pushWord(game, 'MOON', 1);
    pushWord(game, 'CAT', 2);
    pushWord(game, 'DOG', 2);
    pushWord(game, 'KEEN', 1);
    pushWord(game, 'LION', 1);
    pushWord(game, 'BIRD', 1);
    pushWord(game, 'RAIN', 1);
    pushWord(game, 'BOOK', 1);
    pushWord(game, 'LAMP', 1);
    pushWord(game, 'FIRE', 1);
    pushWord(game, 'SAND', 1);
    pushWord(game, 'GOLD', 1);
    pushWord(game, 'HILL', 1);
    game.level = 1 + Math.floor(game.score / 400);
    game.bestStreak = 4;
    game.streak = 0;
    game.wildsUsed = 3;
    game.maxChain = 3;
    game.bestGame = game.score;
    game.isNewBest = true;
    cleanBoard(game);
    finishStaging(game);
    return;
  }
}
