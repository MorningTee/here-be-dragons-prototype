// World map model: a gridSize x gridSize grid, each cell a room type or null (blank).
// `hidden` marks rooms the dungeon drew that the player hasn't charted yet.
import { CONFIG } from './config.js';

export const ROOM_TYPES = ['Start', 'Exit', 'Empty', 'Treasure', 'Monster', 'Shrine', 'Shortcut', 'Unknown'];
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function createEmptyMap() {
  const n = CONFIG.gridSize;
  return { size: n, cells: Array(n * n).fill(null), hidden: Array(n * n).fill(false) };
}

export function createStarterMap() {
  const map = createEmptyMap();
  for (const r of CONFIG.starterMap) setRoom(map, r.x, r.y, r.type);
  return map;
}

export function inBounds(map, x, y) {
  return x >= 0 && y >= 0 && x < map.size && y < map.size;
}

export function getRoom(map, x, y) {
  return inBounds(map, x, y) ? map.cells[y * map.size + x] : null;
}

export function setRoom(map, x, y, type) {
  map.cells[y * map.size + x] = type;
}

export function isHidden(map, x, y) {
  return inBounds(map, x, y) && map.hidden[y * map.size + x];
}

export function setHidden(map, x, y, value) {
  map.hidden[y * map.size + x] = value;
}

export function neighbors(map, x, y) {
  return DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => inBounds(map, nx, ny));
}

export function isAdjacent(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by) === 1;
}

export function findRooms(map, type) {
  const out = [];
  for (let y = 0; y < map.size; y++)
    for (let x = 0; x < map.size; x++)
      if (getRoom(map, x, y) === type) out.push([x, y]);
  return out;
}

export function findFirst(map, type) {
  return findRooms(map, type)[0] || null;
}

// A blank cell that touches an existing room (keeps the map connected).
export function isStampableCell(map, x, y) {
  if (!inBounds(map, x, y) || getRoom(map, x, y) !== null) return false;
  return neighbors(map, x, y).some(([nx, ny]) => getRoom(map, nx, ny) !== null);
}

export function stampableCells(map) {
  const out = [];
  for (let y = 0; y < map.size; y++)
    for (let x = 0; x < map.size; x++)
      if (isStampableCell(map, x, y)) out.push([x, y]);
  return out;
}

export function blankNeighbors(map, x, y) {
  return neighbors(map, x, y).filter(([nx, ny]) => getRoom(map, nx, ny) === null);
}

// Shortcut downside: a Monster room next to any Shortcut is an elite fight.
export function isEliteMonster(map, x, y) {
  return neighbors(map, x, y).some(([nx, ny]) => getRoom(map, nx, ny) === 'Shortcut');
}

export function cloneMap(map) {
  return { size: map.size, cells: map.cells.slice(), hidden: map.hidden.slice() };
}

// Compact, human-readable form for saving / exporting / the run log.
export function serializeMap(map) {
  const rooms = [];
  for (let y = 0; y < map.size; y++)
    for (let x = 0; x < map.size; x++) {
      const t = getRoom(map, x, y);
      if (t) rooms.push(isHidden(map, x, y) ? { x, y, type: t, hidden: true } : { x, y, type: t });
    }
  return { size: map.size, rooms };
}

// Returns a map, or throws an Error explaining what is wrong.
export function deserializeMap(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.rooms)) throw new Error('Not a map file (missing "rooms").');
  if (data.size !== CONFIG.gridSize) throw new Error(`Map size must be ${CONFIG.gridSize}.`);
  const map = createEmptyMap();
  for (const r of data.rooms) {
    if (!Number.isInteger(r.x) || !Number.isInteger(r.y) || !inBounds(map, r.x, r.y)) throw new Error(`Room out of bounds: ${JSON.stringify(r)}`);
    if (!ROOM_TYPES.includes(r.type)) throw new Error(`Unknown room type: ${r.type}`);
    if (getRoom(map, r.x, r.y)) throw new Error(`Two rooms on cell ${r.x},${r.y}.`);
    setRoom(map, r.x, r.y, r.type);
    if (r.hidden) setHidden(map, r.x, r.y, true);
  }
  if (findRooms(map, 'Start').length !== 1) throw new Error('Map needs exactly one Start room.');
  if (findRooms(map, 'Exit').length !== 1) throw new Error('Map needs exactly one Exit room.');
  return map;
}
