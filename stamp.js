// Stamp phase rules: where a symbol may go, what it costs, and its placement side effects.
import { CONFIG } from './config.js';
import { isStampableCell, setRoom, blankNeighbors, stampableCells, setHidden } from './map.js';

export function stampCost(symbol) {
  return CONFIG.symbols[symbol].cost;
}

// Returns { ok: true } or { ok: false, reason }.
export function canStamp(map, x, y, symbol, ink) {
  if (!CONFIG.symbols[symbol]) return { ok: false, reason: 'Pick a symbol first.' };
  if (!isStampableCell(map, x, y)) return { ok: false, reason: 'Stamps must go on a blank cell touching an existing room.' };
  const cost = stampCost(symbol);
  if (cost > ink) return { ok: false, reason: `${symbol} costs ${cost} ink; you have ${ink}.` };
  return { ok: true };
}

// Places the stamp. Returns a list of placements (the stamp itself plus any side effects).
export function applyStamp(map, x, y, symbol) {
  const placed = [{ x, y, symbol, cost: CONFIG.symbols[symbol] ? stampCost(symbol) : 0 }];
  setRoom(map, x, y, symbol);

  // Shrine downside: random adjacent blank cell(s) become Monsters.
  if (symbol === 'Shrine') {
    for (let i = 0; i < CONFIG.symbols.Shrine.monstersSpawned; i++) {
      const blanks = blankNeighbors(map, x, y);
      if (!blanks.length) break;
      const [mx, my] = blanks[Math.floor(Math.random() * blanks.length)];
      setRoom(map, mx, my, 'Monster');
      placed.push({ x: mx, y: my, symbol: 'Monster', cost: 0, cause: 'Shrine' });
    }
  }
  return placed;
}

// "The dungeon draws too": after the player stamps, the dungeon places its own rooms on
// random valid blank cells. They (and anything a Shrine spawns) start hidden.
export function dungeonDraws(map) {
  const added = [];
  const weights = CONFIG.dungeonRoomWeights;
  const total = weights.reduce((s, w) => s + w.weight, 0);
  for (let i = 0; i < CONFIG.dungeonRoomsPerRun; i++) {
    const cells = stampableCells(map);
    if (!cells.length) break;
    const [x, y] = cells[Math.floor(Math.random() * cells.length)];
    let r = Math.random() * total;
    const type = (weights.find((w) => (r -= w.weight) < 0) || weights[weights.length - 1]).type;
    for (const p of applyStamp(map, x, y, type)) {
      setHidden(map, p.x, p.y, true);
      added.push({ x: p.x, y: p.y, type: p.symbol, cause: p.cause || 'Dungeon' });
    }
  }
  return added;
}
