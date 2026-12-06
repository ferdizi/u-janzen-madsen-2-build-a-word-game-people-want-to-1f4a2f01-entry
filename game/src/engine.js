// WORD ORBIT v9 — game rules, written fresh for this entry.
//
// 4 concentric rings x 8 slots = 8 radial spokes. Rotating a ring slides one
// letter on every spoke. A spoke clears when its inner 3 letters, or all 4,
// spell a word. Clears chain (x2, x3) while new words keep forming on refills.
// One target word per round pays +100 and freezes the rings' drift for 10 s.
// From level 2 the rings drift on their own — but a drift step is simulated
// first and REJECTED when it would complete a word, so drift never scores.
// A HINT beacon always points at the best one-rotation move: it shows the
// player where the next word is, and never clears anything itself.
import { WORDS3_SET, WORDS4_SET, TARGETS, WILD, LETTER_VALUES } from './words.js';

export const RINGS = 4;
export const SPOKES = 8;
export const ROUND_SECONDS = 150;
export const DRIFT_START_LEVEL = 2;
export const DRIFT_FREEZE_MS = 10000;
export const MAX_CHAIN = 3;

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Deterministic RNG (mulberry32) so staged screenshots reproduce exactly.
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function startGame(game) {
  game.phase = 'title';
  game.score = 0;
  game.words = []; // {word, points, chain, target}
  game.best = 0; // best single word's points
  game.bestWord = null;
  game.bestGame = game.bestGame || 0; // best GAME score across games on this page
  game.isNewBest = false;
  game.level = 1;
  game.targetsDone = 0;
  game.targetIndex = 0;
  game.target = TARGETS[0];
  game.timeLeft = ROUND_SECONDS;
  game.elapsed = 0;
  game.selected = 0;
  game.streak = 0;
  game.bestStreak = 0;
  game.maxChain = 1;
  game.wildsUsed = 0;
  game.banner = null; // {line1, line2, until}
  game.lastClear = null; // {spoke, until} — drives the spoke sweep in the renderer
  game.particles = [];
  game.flashTiles = []; // {ring, slot, color} — staged just-cleared glow (screenshots)
  game.freezeUntil = 0;
  game.drift = { nextAt: 0, telegraphRing: -1, telegraphUntil: 0, telegraphDir: 1, lastRing: -1, lastDir: 0 };
  game.driftSteps = 0;
  game.driftVetoes = 0;
  game.near = new Array(SPOKES).fill(false);
  game.hintMoves = [];
  game.hintIndex = 0;
  game.hint = null; // {ring, dir, spoke, word, ghostLetter}
  game.now = 0;
  fillBoard(game);
  updateNear(game);
  computeHint(game);
}

function randomTile(game) {
  // Weighted letters: common letters often, rare letters sometimes, wild rarely.
  const r = game.rng();
  if (r < 0.03) return WILD;
  const bag = 'AAAAAAAAABBCCDDDEEEEEEEEFFGGHHIIIIIIJKLLLLMMNNNNNNOOOOOOPPQRRRRRRSSSSTTTTTTUUVVWWXYYZ';
  return bag[Math.floor(game.rng() * bag.length)];
}

export function spokeLetters(game, s) {
  const letters = [];
  for (let r = 0; r < RINGS; r++) letters.push(game.tiles[r][s]);
  return letters;
}

// The word on spoke s, if any: 4-letter first, else the inner 3 letters.
// A wild tile counts as any letter the word needs.
function matchWord(letters, len, set) {
  const word = letters.slice(0, len);
  if (word.includes(null) || word.includes(undefined)) return null;
  // Try every replacement for wild tiles (at most 2 wilds on a spoke in practice).
  const wildAt = [];
  word.forEach((ch, i) => { if (ch === WILD) wildAt.push(i); });
  if (wildAt.length === 0) {
    const w = word.join('');
    return set.has(w) ? w : null;
  }
  if (wildAt.length > 2) return null;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const tryFill = (idx, cur) => {
    if (idx === wildAt.length) {
      const w = cur.join('');
      return set.has(w) ? w : null;
    }
    for (const ch of alphabet) {
      cur[wildAt[idx]] = ch;
      const found = tryFill(idx + 1, cur);
      if (found) return found;
    }
    return null;
  };
  return tryFill(0, word.slice());
}

export function findWordOnSpoke(game, s) {
  const letters = spokeLetters(game, s);
  const w4 = matchWord(letters, 4, WORDS4_SET);
  if (w4) return { word: w4, len: 4, spoke: s };
  const w3 = matchWord(letters, 3, WORDS3_SET);
  if (w3) return { word: w3, len: 3, spoke: s };
  return null;
}

export function allWords(game) {
  const found = [];
  for (let s = 0; s < SPOKES; s++) {
    const f = findWordOnSpoke(game, s);
    if (f) found.push(f);
  }
  return found;
}

export function wordPoints(word, chain = 1) {
  let base = 0;
  for (const ch of word) base += LETTER_VALUES[ch] ?? 1;
  if (word.length === 4) base += 5;
  return base * chain;
}

function scoreWord(game, found, chain, now) {
  const isTarget = found.word === game.target;
  let points = wordPoints(found.word, chain);
  if (isTarget) points += 100;
  return { word: found.word, points, chain, target: isTarget };
}

// All one-rotation moves that would complete a word, best first. A move is
// {ring, dir, spoke, word, points, ghostLetter}: rotating `ring` by `dir`
// (one slot) makes `word` appear on `spoke`, and `ghostLetter` is the letter
// that lands on the spoke's slot of that ring.
export function findHintMoves(game) {
  const moves = [];
  for (let r = 0; r < RINGS; r++) {
    for (const dir of [-1, 1]) {
      // Simulate the rotation on a copy of the ring.
      const saved = game.tiles[r].slice();
      for (let s = 0; s < SPOKES; s++) {
        game.tiles[r][(s + dir + SPOKES) % SPOKES] = saved[s];
      }
      for (let s = 0; s < SPOKES; s++) {
        const f = findWordOnSpoke(game, s);
        if (!f) continue;
        const ghostLetter = saved[(s - dir + SPOKES) % SPOKES];
        const isTarget = f.word === game.target;
        let points = wordPoints(f.word, 1);
        if (isTarget) points += 100;
        moves.push({ ring: r, dir, spoke: s, word: f.word, points, ghostLetter });
      }
      game.tiles[r] = saved;
    }
  }
  moves.sort((a, b) => b.points - a.points || a.ring - b.ring || a.dir - b.dir);
  return moves;
}

export function computeHint(game) {
  game.hintMoves = findHintMoves(game);
  if (game.hintIndex >= game.hintMoves.length) game.hintIndex = 0;
  game.hint = game.hintMoves[game.hintIndex] || null;
}

export function cycleHint(game) {
  if (game.hintMoves.length === 0) return;
  game.hintIndex = (game.hintIndex + 1) % game.hintMoves.length;
  game.hint = game.hintMoves[game.hintIndex];
}

// Fill the board with random letters, then clean it: no spoke may spell a
// word at the start, and some rotation must complete one (ensureMove).
function fillBoard(game) {
  game.tiles = [];
  for (let r = 0; r < RINGS; r++) {
    const row = [];
    for (let s = 0; s < SPOKES; s++) row.push(randomTile(game));
    game.tiles.push(row);
  }
  for (let guard = 0; guard < 100 && allWords(game).length; guard++) {
    const f = allWords(game)[0];
    for (let r = 0; r < f.len; r++) game.tiles[r][f.spoke] = randomTile(game);
  }
  ensureMove(game);
}

// Guarantee: no spoke spells a word AND some rotation completes one.
function ensureMove(game) {
  if (findHintMoves(game).length > 0) return;
  // Constructive fallback: plant a near-word on one spoke. Pick a word,
  // a spoke and a ring; set the spoke's other letters to the word and put
  // the word's letter for that ring one slot away, so one rotation finishes it.
  for (let tries = 0; tries < 40; tries++) {
    const pool = WORDS3_SET;
    const list = [...pool];
    const w = list[Math.floor(game.rng() * list.length)];
    const s = Math.floor(game.rng() * SPOKES);
    const r = Math.floor(game.rng() * RINGS);
    const dir = game.rng() < 0.5 ? -1 : 1;
    if (findWordOnSpoke(game, s)) continue;
    const saved = [];
    for (let k = 0; k < w.length; k++) {
      if (k === r) continue;
      saved.push(game.tiles[k][s]);
      game.tiles[k][s] = w[k];
    }
    const away = (s - dir + SPOKES) % SPOKES;
    const savedIn = game.tiles[r][away];
    game.tiles[r][away] = w[r];
    if (findWordOnSpoke(game, s)) {
      // The plant accidentally finished a word on the spoke: undo it fully.
      let j = 0;
      for (let k = 0; k < w.length; k++) {
        if (k === r) continue;
        game.tiles[k][s] = saved[j++];
      }
      game.tiles[r][away] = savedIn;
      continue;
    }
    if (findHintMoves(game).length > 0) return;
    // Undo and try again.
    let i = 0;
    for (let k = 0; k < w.length; k++) {
      if (k === r) continue;
      game.tiles[k][s] = saved[i++];
    }
    game.tiles[r][away] = savedIn;
  }
}

function clearSpoke(game, found, chain, now) {
  const { word, len, spoke } = found;
  const entry = scoreWord(game, found, chain, now);
  const isTarget = entry.target;
  game.words.push(entry);
  game.score += entry.points;
  if (entry.points > game.best) { game.best = entry.points; game.bestWord = word; }
  if (isTarget) {
    game.targetsDone++;
    game.targetIndex++;
    game.target = TARGETS[game.targetIndex % TARGETS.length];
    game.freezeUntil = now + DRIFT_FREEZE_MS;
  }
  game.maxChain = Math.max(game.maxChain, chain);
  for (let r = 0; r < len; r++) {
    const ch = game.tiles[r][spoke];
    if (ch === WILD) game.wildsUsed++;
    game.particles.push({ ring: r, slot: spoke, life: 1, color: isTarget ? '#ffd34d' : '#7dffa8' });
  }
  game.lastClear = { spoke, until: now + 1200 };
  for (let r = 0; r < len; r++) game.tiles[r][spoke] = null;
  // Refill from the outside in: letters slide toward the center.
  for (let r = 0; r < RINGS; r++) {
    if (game.tiles[r][spoke] === null) game.tiles[r][spoke] = randomTile(game);
  }
  return entry;
}

// Resolve every word on the board, in chains: each cascade level pays more,
// up to MAX_CHAIN. Returns the entries cleared, in order.
export function resolveClears(game, now) {
  const cleared = [];
  let chain = 1;
  for (;;) {
    const found = allWords(game);
    if (found.length === 0) break;
    for (const f of found) cleared.push(clearSpoke(game, f, chain, now));
    if (chain < MAX_CHAIN) chain++;
    // A refill can only create a word by luck; loop again while one exists.
    if (allWords(game).length === 0) break;
  }
  if (cleared.length > 0) {
    game.streak++;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    const top = cleared[0];
    const maxChain = Math.max(...cleared.map((e) => e.chain));
    const last = cleared[cleared.length - 1];
    if (top.target) {
      game.banner = { line1: 'TARGET!', line2: `${top.word} +${top.points}`, until: now + 1800 };
    } else if (maxChain > 1) {
      game.banner = { line1: `CHAIN ×${maxChain}!`, line2: `${last.word} +${last.points}`, until: now + 1800 };
    } else {
      game.banner = { line1: 'WORD!', line2: `${top.word} +${top.points}`, until: now + 1800 };
    }
  }
  updateNear(game);
  computeHint(game);
  // Guarantee the board always has a move: after any clear, refill or drift,
  // if no rotation completes a word, plant a near-word.
  if (game.hintMoves.length === 0) {
    ensureMove(game);
    updateNear(game);
    computeHint(game);
  }
  return cleared;
}

// Rotate one ring one step. Clears resolve after the move; a rotation that
// clears nothing breaks the streak.
export function rotate(game, ring, dir) {
  if (game.phase !== 'playing') return [];
  const saved = game.tiles[ring].slice();
  for (let s = 0; s < SPOKES; s++) {
    game.tiles[ring][(s + dir + SPOKES) % SPOKES] = saved[s];
  }
  const cleared = resolveClears(game, game.now);
  if (cleared.length === 0) game.streak = 0;
  game.level = 1 + Math.floor(game.score / 400);
  return cleared;
}

export function driftInterval(game) {
  // Faster as levels rise: 9s at level 2, down to 4s at level 7+.
  return Math.max(4000, 9000 - (game.level - 2) * 1000);
}

// One drift step: pick a ring and direction, telegraph it for a second, then
// move it — unless the move would complete a word, in which case veto it.
export function driftTick(game, now) {
  if (game.phase !== 'playing') return;
  if (game.level < DRIFT_START_LEVEL) return;
  if (game.freezeUntil && now < game.freezeUntil) return;
  if (game.drift.telegraphRing < 0) {
    if (now < game.drift.nextAt) return;
    game.drift.telegraphRing = Math.floor(game.rng() * RINGS);
    game.drift.telegraphUntil = now + 1000;
    game.drift.telegraphDir = game.rng() < 0.5 ? -1 : 1;
    return;
  }
  if (now < game.drift.telegraphUntil) return;
  const r = game.drift.telegraphRing;
  const dir = game.drift.telegraphDir || 1;
  game.drift.telegraphRing = -1;
  game.drift.nextAt = now + driftInterval(game);
  // Veto: simulate the step; if it would complete a word, do not move.
  const saved = game.tiles[r].slice();
  for (let s = 0; s < SPOKES; s++) {
    game.tiles[r][(s + dir + SPOKES) % SPOKES] = saved[s];
  }
  const wouldClear = allWords(game).length > 0;
  game.tiles[r] = saved;
  if (wouldClear) {
    game.driftVetoes++;
    return;
  }
  for (let s = 0; s < SPOKES; s++) {
    game.tiles[r][(s + dir + SPOKES) % SPOKES] = saved[s];
  }
  game.driftSteps++;
  game.drift.lastRing = r;
  game.drift.lastDir = dir;
  updateNear(game);
  computeHint(game);
  if (game.hintMoves.length === 0) {
    ensureMove(game);
    updateNear(game);
    computeHint(game);
  }
}

// A spoke is "near" when one rotation would complete a word on it.
export function updateNear(game) {
  const near = new Array(SPOKES).fill(false);
  for (const m of findHintMoves(game)) near[m.spoke] = true;
  game.near = near;
}

export function wordsPerMinute(game) {
  if (game.elapsed <= 0) return 0;
  return game.words.length / (game.elapsed / 60);
}
