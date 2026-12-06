# WORD ORBIT

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/ferdizi/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01-entry/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/ferdizi/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01-entry/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

A word game for the make.fun bounty "Build a Word Game People Want to Play"
(https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01).

## The game

Four rings of letters turn around a center, with eight radial spokes.
Spin a ring — by clicking it, or with keys 1-4 and the arrow keys — and
when one spoke reads a real word, it clears and new letters drop in.
Chains pay double, triple. One target word per round pays +100, and
clearing it freezes the rings' drift for 10 seconds.

The twist that makes it a game instead of a puzzle: from level 2 the rings
start drifting on their own. Drift moves the rings, but a drift step is
simulated first and rejected when it would complete a word — drift never
scores. Only you score. A gold beacon always shows the best next spin
(a pulsing gold outline, the ghost letter it would bring in, and an arrow
showing which way to spin); press H to cycle hints. A gold dot marks any
spoke one rotation away from a word. 150 seconds on the clock.

## How to play

- Click a ring to spin it (left half spins left, right half spins right),
  or press 1-4 to select a ring and ← → to rotate it.
- A spoke clears when its inner 3 letters, or all 4, spell a real word.
- ★ is a wild tile: it counts as any letter. Rare letters pay more.
- Spell the TARGET word for +100 and a 10-second drift freeze.
- SPACE starts / restarts, H cycles hints, P pauses.

## Files

- `game/index.html` — the page; everything runs from `game/` offline.
- `game/src/engine.js` — rules: rotation, clears, chains, drift + veto, hints.
- `game/src/render.js` — canvas drawing: orbit, beacon, HUD, start/end screens.
- `game/src/input.js` — keyboard + mouse.
- `game/src/shots.js` — the four staged screenshot scenes.
- `game/src/words.js` — the word book (clean common 3- and 4-letter words).
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes
  `/output/dossier.json` via the vendored make.fun library.

Built for the make.fun bounty above. No network, no install, no libraries.
