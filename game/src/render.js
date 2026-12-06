// WORD ORBIT v9 — canvas renderer, written fresh for this entry.
//
// Layout (1280x800): orbit board on the left (center 320,430), HUD on the
// right. The celebration banner lives in a slim bar in the TOP STRIP above
// the orbit — it never covers a tile. Tiles are big, spoke guide lines are
// always drawn, the selected ring is bright while the others are dimmed, and
// a gold dot marks any spoke one rotation away from a word (NEAR). The HINT
// beacon marks the best one-rotation move: a pulsing gold outline around that
// spoke's tiles, the ghost letter the rotation would bring in, and an arrow
// showing which way to spin. The cleared-spoke sweep is clamped to k in
// [0,1] so it can never flip or over-extend in a still.
import { RINGS, SPOKES, formatTime, DRIFT_START_LEVEL } from './engine.js';
import { WILD, LETTER_VALUES, WORDS3, WORDS4 } from './words.js';

const WORDS_COUNT = WORDS3.length + WORDS4.length;

export const WIDTH = 1280;
export const HEIGHT = 800;
export const CX = 320;
export const CY = 430;
export const RADII = [80, 140, 200, 260];
export const TILE = 58;

const RING_COLORS = ['#2dd4bf', '#60a5fa', '#c084fc', '#f472b6'];
const RING_NAMES = ['RING 1', 'RING 2', 'RING 3', 'RING 4'];
const RING_SUBS = ['INNER', 'MIDDLE', 'OUTER', 'EDGE'];

// Static starfield, seeded once so it never shimmers between frames.
const STARS = [];
{
  let s = 1234567;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let i = 0; i < 90; i++) {
    STARS.push({ x: rnd() * WIDTH, y: rnd() * HEIGHT, r: 0.6 + rnd() * 1.6, a: 0.15 + rnd() * 0.5 });
  }
}

function slotAngle(slot) {
  return (slot * Math.PI) / 4 - Math.PI / 2; // slot 0 points up
}

export function tilePos(ring, slot) {
  const a = slotAngle(slot);
  return { x: CX + RADII[ring] * Math.cos(a), y: CY + RADII[ring] * Math.sin(a) };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  g.addColorStop(0, '#0b1026');
  g.addColorStop(1, '#05070f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const st of STARS) {
    ctx.globalAlpha = st.a;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Faint giant letters in the background, like a watermark.
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 420px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('W', 1000, 300);
  ctx.fillText('O', 200, 720);
  ctx.globalAlpha = 1;
}

function drawSpokeGuides(ctx) {
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  for (let s = 0; s < SPOKES; s++) {
    const a = slotAngle(s);
    ctx.beginPath();
    ctx.moveTo(CX + 44 * Math.cos(a), CY + 44 * Math.sin(a));
    ctx.lineTo(CX + 288 * Math.cos(a), CY + 288 * Math.sin(a));
    ctx.stroke();
  }
}

function drawTile(ctx, x, y, letter, ring, selected, dimmed) {
  const half = TILE / 2;
  ctx.save();
  ctx.globalAlpha = dimmed ? 0.62 : 1;
  // Tile body.
  ctx.fillStyle = letter === WILD ? '#f5c542' : '#1b2340';
  ctx.strokeStyle = RING_COLORS[ring];
  ctx.lineWidth = selected ? 3.5 : 2;
  roundRect(ctx, x - half, y - half, TILE, TILE, 12);
  ctx.fill();
  ctx.stroke();
  // Letter.
  ctx.fillStyle = letter === WILD ? '#201500' : '#ffffff';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter === WILD ? '★' : letter, x, y + 1);
  // Small value in the corner (not on wild).
  if (letter !== WILD) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(LETTER_VALUES[letter] ?? 1), x + half - 5, y + half - 4);
  }
  ctx.restore();
}

// The HINT beacon: a pulsing gold outline around the hint spoke's tiles, the
// ghost letter the suggested rotation would bring onto the spoke, and a curved
// arrow on the hint ring showing which way to spin. Display only — it never
// clears anything, and it is drawn under the tiles it frames.
function drawBeacon(ctx, game) {
  const h = game.hint;
  if (!h || game.phase !== 'playing') return;
  const pulse = 0.5 + 0.5 * Math.sin(game.now / 180);
  const alpha = 0.7 + 0.3 * pulse;
  const half = TILE / 2 + 5;
  ctx.save();
  ctx.strokeStyle = `rgba(255,211,77,${alpha})`;
  ctx.lineWidth = 4;
  for (let r = 0; r < RINGS; r++) {
    const p = tilePos(r, h.spoke);
    roundRect(ctx, p.x - half, p.y - half, half * 2, half * 2, 14);
    ctx.stroke();
  }
  // Curved arrow on the hint ring, pointing in the rotation direction.
  const a0 = slotAngle(h.spoke);
  const rad = RADII[h.ring];
  const span = 0.42;
  const aStart = h.dir > 0 ? a0 - span : a0 + span;
  const aEnd = h.dir > 0 ? a0 + span : a0 - span;
  ctx.beginPath();
  ctx.arc(CX, CY, rad, aStart, aEnd, h.dir < 0);
  ctx.stroke();
  // Arrowhead at the end of the arc.
  const ex = CX + rad * Math.cos(aEnd);
  const ey = CY + rad * Math.sin(aEnd);
  const tang = aEnd + (h.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(ex + 12 * Math.cos(tang), ey + 12 * Math.sin(tang));
  ctx.lineTo(ex + 10 * Math.cos(tang + 2.5), ey + 10 * Math.sin(tang + 2.5));
  ctx.lineTo(ex + 10 * Math.cos(tang - 2.5), ey + 10 * Math.sin(tang - 2.5));
  ctx.closePath();
  ctx.fillStyle = `rgba(255,211,77,${alpha})`;
  ctx.fill();
  ctx.restore();
  // Ghost letter: the letter the suggested rotation brings onto the spoke,
  // drawn as a gold chip over the tile it will change — "this tile becomes T".
  const gp = tilePos(h.ring, h.spoke);
  ctx.save();
  ctx.fillStyle = '#ffd34d';
  ctx.strokeStyle = '#201500';
  ctx.lineWidth = 2;
  roundRect(ctx, gp.x - 18, gp.y - 18, 36, 36, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#201500';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(h.ghostLetter === WILD ? '★' : h.ghostLetter, gp.x, gp.y + 1);
  ctx.restore();
}

function drawOrbit(ctx, game) {
  drawSpokeGuides(ctx);
  // Ring circles.
  for (let r = 0; r < RINGS; r++) {
    ctx.beginPath();
    ctx.arc(CX, CY, RADII[r], 0, Math.PI * 2);
    ctx.strokeStyle = RING_COLORS[r];
    ctx.globalAlpha = r === game.selected ? 0.85 : 0.28;
    ctx.lineWidth = r === game.selected ? 4 : 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Drift telegraph: the ring about to move pulses, with gold chevrons
  // showing which way it will turn.
  if (game.drift.telegraphRing >= 0) {
    const r = game.drift.telegraphRing;
    const pulse = 0.5 + 0.5 * Math.sin(game.now / 90);
    ctx.beginPath();
    ctx.arc(CX, CY, RADII[r], 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,211,77,${0.4 + 0.6 * pulse})`;
    ctx.lineWidth = 7;
    ctx.stroke();
    const dir = game.drift.telegraphDir || 1;
    ctx.fillStyle = `rgba(255,211,77,${0.5 + 0.5 * pulse})`;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + game.now / 900;
      const x = CX + RADII[r] * Math.cos(a);
      const y = CY + RADII[r] * Math.sin(a);
      const tang = a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(x + 9 * Math.cos(tang), y + 9 * Math.sin(tang));
      ctx.lineTo(x + 8 * Math.cos(tang + 2.5), y + 8 * Math.sin(tang + 2.5));
      ctx.lineTo(x + 8 * Math.cos(tang - 2.5), y + 8 * Math.sin(tang - 2.5));
      ctx.closePath();
      ctx.fill();
    }
  }
  // Cleared-spoke sweep: a bright line along the spoke just cleared.
  // Progress k is CLAMPED to [0,1]: a frozen sweep can never flip to the
  // opposite side or stretch past the board (the v6 cover bug).
  if (game.lastClear && game.now < game.lastClear.until) {
    const a = slotAngle(game.lastClear.spoke);
    const k = Math.max(0, Math.min(1, 1 - (game.lastClear.until - game.now) / 1200));
    ctx.beginPath();
    ctx.moveTo(CX + 44 * Math.cos(a), CY + 44 * Math.sin(a));
    ctx.lineTo(CX + (44 + 244 * k) * Math.cos(a), CY + (44 + 244 * k) * Math.sin(a));
    ctx.strokeStyle = 'rgba(125,255,168,0.9)';
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  // Tiles.
  for (let r = 0; r < RINGS; r++) {
    for (let s = 0; s < SPOKES; s++) {
      const letter = game.tiles[r][s];
      if (letter === null || letter === undefined) continue;
      const p = tilePos(r, s);
      drawTile(ctx, p.x, p.y, letter, r, r === game.selected, r !== game.selected);
    }
  }
  // Just-cleared flash: a green glow around tiles that scored (staged stills).
  for (const fl of game.flashTiles || []) {
    const p = tilePos(fl.ring, fl.slot);
    ctx.save();
    ctx.strokeStyle = fl.color || '#7dffa8';
    ctx.lineWidth = 4;
    ctx.shadowColor = fl.color || '#7dffa8';
    ctx.shadowBlur = 18;
    roundRect(ctx, p.x - TILE / 2 - 4, p.y - TILE / 2 - 4, TILE + 8, TILE + 8, 14);
    ctx.stroke();
    ctx.restore();
  }
  // The beacon draws AFTER the tiles, so its outline, arrow and ghost chip
  // sit on top of the tiles instead of being buried under them.
  drawBeacon(ctx, game);
  // Clear particles: fading glows where tiles vanished.
  for (const pt of game.particles) {
    const p = tilePos(pt.ring, pt.slot);
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 12 + (1 - pt.life) * 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // NEAR markers: gold dots on spoke tips one rotation from a word.
  for (let s = 0; s < SPOKES; s++) {
    if (!game.near[s]) continue;
    const a = slotAngle(s);
    const x = CX + 296 * Math.cos(a);
    const y = CY + 296 * Math.sin(a);
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#201500';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Center hub + circular timer arc.
  ctx.fillStyle = '#101736';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(CX, CY, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const frac = Math.max(0, Math.min(1, game.timeLeft / 150));
  if (frac > 0 && game.phase === 'playing') {
    ctx.beginPath();
    ctx.arc(CX, CY, 48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.strokeStyle = game.timeLeft <= 20 ? '#ff6b6b' : '#4ade80';
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WORD', CX, CY - 9);
  ctx.fillText('ORBIT', CX, CY + 9);
}

// Words per minute: the true rate, floored at 15 seconds so the first
// seconds of a round do not read absurdly high.
function wordsPerMinute(game) {
  return game.words.length / Math.max(0.25, game.elapsed / 60);
}

function drawBanner(ctx, game) {
  const x = 20, y = 10, w = 600, h = 48;
  ctx.save();
  if (game.banner && game.now < game.banner.until) {
    ctx.fillStyle = 'rgba(255,211,77,0.16)';
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(game.banner.line1, x + 16, y + h / 2);
    const line1Width = ctx.measureText(game.banner.line1).width;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(game.banner.line2, x + 16 + line1Width + 90, y + h / 2);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WORD ORBIT  ·  spin the rings, line up the words', x + w / 2, y + h / 2);
  }
  ctx.restore();
}

// ---- HUD -------------------------------------------------------------------

function drawHud(ctx, game) {
  const x = 680;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // Score.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('S C O R E', x, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(String(game.score), x, 156);
  // Level / words / best word.
  const cols = [
    ['LEVEL', String(game.level)],
    ['WORDS', String(game.words.length)],
    ['BEST WORD', String(game.best)],
  ];
  cols.forEach(([label, value], i) => {
    const cx = x + i * 190;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(label, cx, 196);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(value, cx, 230);
  });
  // Timer.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('TIME LEFT', x, 272);
  ctx.fillStyle = game.timeLeft <= 20 ? '#ff6b6b' : '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(formatTime(game.timeLeft), x, 316);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, x, 328, 560, 10, 5);
  ctx.fill();
  ctx.fillStyle = game.timeLeft <= 20 ? '#ff6b6b' : '#4ade80';
  const frac = Math.max(0, Math.min(1, game.timeLeft / 150));
  if (frac > 0) {
    roundRect(ctx, x, 328, Math.max(10, 560 * frac), 10, 5);
    ctx.fill();
  }
  // Target word panel.
  ctx.fillStyle = 'rgba(255,211,77,0.07)';
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, 352, 560, 96, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('TARGET WORD  ·  +100', x + 16, 378);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillText(game.target, x + 16, 414);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`Spell it to win +100  ·  Targets done: ${game.targetsDone}`, x + 16, 436);
  // Drift line.
  let y = 472;
  ctx.fillStyle = '#ffd34d';
  ctx.font = '700 14px system-ui, sans-serif';
  if (game.freezeUntil && game.now < game.freezeUntil) {
    const left = Math.ceil((game.freezeUntil - game.now) / 1000);
    ctx.fillText(`❄ DRIFT FROZEN — ${left}s left  ·  drift never scores`, x, y);
  } else if (game.level >= DRIFT_START_LEVEL) {
    const ring = game.drift.telegraphRing >= 0
      ? `RING ${game.drift.telegraphRing + 1} turning soon — watch the chevrons`
      : 'rings turn on their own — drift never scores';
    ctx.fillText(`◌ DRIFT: ${ring}`, x, y);
  } else {
    ctx.fillText('◌ DRIFT: rings start turning on their own at level 2', x, y);
  }
  y += 22;
  // Selected ring + rotate buttons.
  ctx.fillStyle = '#2dd4bf';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(`Selected: ${RING_NAMES[game.selected]} · ${RING_SUBS[game.selected]} —  ←  →  rotates it`, x, y);
  ctx.fillStyle = 'rgba(45,212,191,0.15)';
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x + 400, y - 18, 40, 26, 6);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, x + 448, y - 18, 40, 26, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2dd4bf';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('◀', x + 420, y + 1);
  ctx.fillText('▶', x + 468, y + 1);
  ctx.textAlign = 'left';
  y += 22;
  // Hint line: the beacon, in words.
  ctx.fillStyle = '#ffd34d';
  ctx.font = '700 14px system-ui, sans-serif';
  if (game.hint) {
    const h = game.hint;
    const dirArrow = h.dir > 0 ? '→' : '←';
    ctx.fillText(`◆ HINT: spin ${RING_NAMES[h.ring]} ${dirArrow} to spell ${h.word}  ·  H for next hint`, x, y);
  } else {
    ctx.fillText('◆ HINT: no move one spin away — keep looking', x, y);
  }
  y += 24;
  // Streak / best streak + chain meter.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(`STREAK ×${game.streak}  ·  BEST ×${game.bestStreak}`, x, y);
  // "CHAIN" label sits LEFT of the pills, never under them.
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('CHAIN', x + 360, y);
  ctx.textAlign = 'left';
  for (let c = 1; c <= 3; c++) {
    const bx = x + 372 + (c - 1) * 62;
    const active = game.maxChain >= c;
    ctx.fillStyle = active ? '#ffd34d' : 'rgba(255,255,255,0.12)';
    roundRect(ctx, bx, y - 16, 54, 22, 6);
    ctx.fill();
    ctx.fillStyle = active ? '#201500' : 'rgba(255,255,255,0.5)';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`×${c}`, bx + 27, y);
    ctx.textAlign = 'left';
  }
  y += 26;
  // Words per minute + level progress.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 14px system-ui, sans-serif';
  const wpm = wordsPerMinute(game);
  ctx.fillText(`${wpm.toFixed(1)} WORDS / MIN`, x, y);
  ctx.textAlign = 'right';
  ctx.fillText(`LEVEL ${game.level}  ·  ${game.score % 400}/400 to level ${game.level + 1}`, x + 560, y);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, x, y + 6, 560, 8, 4);
  ctx.fill();
  ctx.fillStyle = '#60a5fa';
  roundRect(ctx, x, y + 6, Math.max(8, 560 * ((game.score % 400) / 400)), 8, 4);
  ctx.fill();
  y += 30;
  // Ring legend.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('RINGS', x, y);
  const legend = [
    [0, 'RING 1 · INNER'], [1, 'RING 2 · MIDDLE'],
    [2, 'RING 3 · OUTER'], [3, 'RING 4 · EDGE'],
  ];
  legend.forEach(([r, label], i) => {
    const lx = x + (i % 2) * 280;
    const ly = y + 20 + Math.floor(i / 2) * 22;
    ctx.fillStyle = RING_COLORS[r];
    ctx.beginPath();
    ctx.arc(lx + 6, ly - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(label, lx + 18, ly);
    const isNext = game.drift.telegraphRing === r;
    ctx.fillStyle = isNext ? '#ffd34d' : 'rgba(255,255,255,0.4)';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(isNext ? 'NEXT ↻' : '↻', lx + 200, ly);
  });
  y += 66;
  // Words found.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('WORDS FOUND', x, y);
  y += 22;
  const shown = game.words.slice(-6);
  ctx.font = '800 16px system-ui, sans-serif';
  shown.forEach((w) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillText(w.word, x, y);
    if (w.target) {
      ctx.fillStyle = '#ff6b9d';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText('TARGET', x + 90, y);
      ctx.font = '800 16px system-ui, sans-serif';
    }
    if (w.chain > 1) {
      ctx.fillStyle = '#ffd34d';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText(`×${w.chain}`, x + 150, y);
      ctx.font = '800 16px system-ui, sans-serif';
    }
    ctx.fillStyle = '#4ade80';
    ctx.textAlign = 'right';
    ctx.fillText(`+${w.points}`, x + 560, y);
    ctx.textAlign = 'left';
    y += 22;
  });
  if (game.words.length > 6) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(`...and ${game.words.length - 6} more`, x, y);
  }
  // Footer legend.
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('★ is wild: any letter  ·  click a ring to spin it  ·  1-4 select ring  ·  ← → rotate', 20, 748);
  ctx.fillText('P pause  ·  gold dot = one spin away from a word  ·  gold beacon = the best next spin  ·  H cycles hints', 20, 770);
}

// ---- start / end overlays --------------------------------------------------

function drawDemoTile(ctx, x, y, letter, color) {
  ctx.fillStyle = '#1b2340';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, 44, 44, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, x + 22, y + 23);
  ctx.textBaseline = 'alphabetic';
}

function drawStart(ctx, game) {
  ctx.fillStyle = 'rgba(5,7,15,0.55)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const bx = 70, by = 90, bw = 500, bh = 620;
  ctx.fillStyle = 'rgba(16,23,54,0.92)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  roundRect(ctx, bx, by, bw, bh, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText('WORD ORBIT', bx + bw / 2, by + 70);
  ctx.fillStyle = '#60a5fa';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Spin the rings. Line up the words.', bx + bw / 2, by + 102);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '400 16px system-ui, sans-serif';
  const lines = [
    'Four rings of letters turn around a center.',
    'Click a ring (or press 1-4, then ← →) to spin it.',
    'When one spoke reads a real word, it clears',
    'and new letters drop in — chains pay double, triple...',
    '★ is a wild tile: it counts as any letter you need.',
    'Rare letters pay more. Spell the TARGET word: +100,',
    'and clearing it freezes the drift for 10 seconds.',
    '150 seconds on the clock. At level 2 the rings',
    'start drifting on their own. Drift moves the rings,',
    'but it can never finish a word — only you score.',
    'The gold beacon shows the best next spin — press H',
    'to cycle hints.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, bx + bw / 2, by + 132 + i * 22));
  // 3-step demo strip.
  const dy = by + 412;
  const steps = [
    { tiles: ['C', 'A', 'R'], colors: ['#60a5fa', '#2dd4bf', '#f472b6'], label: '1 · SPIN A RING' },
    { tiles: ['C', 'A', 'T'], colors: ['#2dd4bf', '#2dd4bf', '#2dd4bf'], label: '2 · LINE UP A WORD' },
    { tiles: null, label: '3 · IT CLEARS!' },
  ];
  steps.forEach((step, i) => {
    const sx = bx + 24 + i * 156;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, sx, dy, 140, 92, 10);
    ctx.fill();
    ctx.stroke();
    if (step.tiles) {
      step.tiles.forEach((letter, j) => drawDemoTile(ctx, sx + 8 + j * 46, dy + 10, letter, step.colors[j]));
      ctx.fillStyle = '#4ade80';
      ctx.font = '800 13px system-ui, sans-serif';
      if (i === 1) ctx.fillText('CAT ✓', sx + 70, dy + 74);
      else ctx.fillText('↻', sx + 70, dy + 74);
    } else {
      ctx.fillStyle = '#ffd34d';
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.fillText('+30', sx + 70, dy + 40);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText('CHAIN ×2  +30', sx + 70, dy + 66);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(step.label, sx + 70, dy + 84);
  });
  ctx.fillStyle = '#4ade80';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('Press SPACE or click to play', bx + bw / 2, by + 548);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '400 14px system-ui, sans-serif';
  ctx.fillText(`${WORDS_COUNT} words in the book  ·  keyboard + mouse`, bx + bw / 2, by + 576);
  ctx.fillText(`First target: ${game.target}  ·  +100 when you spell it`, bx + bw / 2, by + 598);
  ctx.textAlign = 'left';
}

function drawEnd(ctx, game) {
  ctx.fillStyle = 'rgba(5,7,15,0.55)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const bx = 70, by = 90, bw = 500, bh = 620;
  ctx.fillStyle = 'rgba(16,23,54,0.92)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  roundRect(ctx, bx, by, bw, bh, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText("TIME'S UP!", bx + bw / 2, by + 62);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '400 16px system-ui, sans-serif';
  ctx.fillText('The orbit stops turning.', bx + bw / 2, by + 90);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('F I N A L   S C O R E', bx + bw / 2, by + 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(String(game.score), bx + bw / 2, by + 188);
  if (game.isNewBest) {
    ctx.fillStyle = '#ffd34d';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('★ NEW BEST', bx + bw / 2, by + 216);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '400 15px system-ui, sans-serif';
  ctx.fillText(`Words found: ${game.words.length}   Best word: ${game.bestWord || '—'} (+${game.best})`, bx + bw / 2, by + 244);
  const wpm = wordsPerMinute(game);
  ctx.fillText(`Best chain: ×${game.maxChain}   ${wpm.toFixed(1)} words/min   Targets done: ${game.targetsDone}   Level ${game.level}`, bx + bw / 2, by + 268);
  ctx.fillText(`Wilds used: ${game.wildsUsed}   Best streak: ×${game.bestStreak}`, bx + bw / 2, by + 292);
  // Best words: ONE vertical ranked column, top to bottom.
  ctx.fillStyle = '#ffd34d';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('YOUR BEST WORDS', bx + bw / 2, by + 326);
  const ranked = [...game.words].sort((a, b) => b.points - a.points).slice(0, 8);
  const medal = ['#ffd34d', '#cfd6e4', '#d08a4e'];
  ranked.forEach((w, i) => {
    const ry = by + 348 + i * 24;
    const isNewBestRow = i === 0 && game.isNewBest;
    if (isNewBestRow) {
      ctx.fillStyle = 'rgba(255,211,77,0.14)';
      roundRect(ctx, bx + 30, ry - 17, bw - 60, 22, 6);
      ctx.fill();
    }
    ctx.fillStyle = medal[i] || '#2a3358';
    ctx.beginPath();
    ctx.arc(bx + 92, ry - 5, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i < 3 ? '#201500' : '#ffffff';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText(String(i + 1), bx + 92, ry - 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(w.word, bx + 112, ry);
    if (w.target) {
      ctx.fillStyle = '#ff6b9d';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('TARGET', bx + 200, ry);
    }
    if (w.chain > 1) {
      ctx.fillStyle = '#ffd34d';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(`×${w.chain}`, bx + 260, ry);
    }
    ctx.fillStyle = '#4ade80';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`+${w.points}`, bx + bw - 60, ry);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#4ade80';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Press SPACE to play again', bx + bw / 2, by + 556);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '400 14px system-ui, sans-serif';
  ctx.fillText(`Best score: ${game.bestGame}`, bx + bw / 2, by + 582);
  ctx.textAlign = 'left';
}

// ---- main draw -------------------------------------------------------------

export function draw(ctx, game) {
  drawBackground(ctx);
  drawOrbit(ctx, game);
  drawBanner(ctx, game);
  drawHud(ctx, game);
  if (game.phase === 'title') drawStart(ctx, game);
  if (game.phase === 'over') drawEnd(ctx, game);
}
