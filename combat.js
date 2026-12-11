// Combat. Milestone 7: turn-based terrain card battles on a small grid.
// Milestone 6 auto-fights are kept (CONFIG.combatMode = 'auto') for comparison.
import { CONFIG } from './config.js';

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const key = (x, y) => `${x},${y}`;
const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function pickMonsterType() {
  const pool = CONFIG.monsterPool;
  return pool[Math.floor(Math.random() * pool.length)];
}

// ---------------- Milestone 6: auto-fight ----------------
// Mutates run.hp / run.ink. Returns a result record for the message log and run log.
export function autoFight(run, enemyType) {
  const e = CONFIG.autoFight.enemies[enemyType];
  const inkSpent = Math.min(run.ink, e.inkCost);
  const missingInk = e.inkCost - inkSpent;
  const hpLost = e.hpCost + missingInk * CONFIG.autoFight.hpPerMissingInk;
  run.ink -= inkSpent;
  run.hp = Math.max(0, run.hp - hpLost);
  return { enemy: enemyType, label: e.label, hpLost, inkSpent, missingInk, won: run.hp > 0 };
}

// ---------------- Milestone 7: terrain card battle ----------------

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// fightType is a key of CONFIG.battle.encounters ('grunt', 'elite', 'dragon', ...).
// The battle reads and writes run.hp and run.ink directly. `say` receives log lines.
export function createBattle(fightType, run, say) {
  const B = CONFIG.battle;
  const n = B.size;
  const types = B.encounters[fightType];
  const enemies = types.map((t, i) => {
    const s = B.enemies[t];
    return { id: i, type: t, label: s.label, hp: s.hp, maxHp: s.hp, x: Math.min(n - 1, Math.floor(((i + 1) * n) / (types.length + 1))), y: 0, intent: null };
  });
  const deck = [];
  for (const [card, count] of Object.entries(B.deck)) for (let i = 0; i < count; i++) deck.push(card);

  const s = {
    n, fightType, run, say,
    terrain: new Map(),
    enemies,
    player: { x: Math.floor((n - 1) / 2), y: n - 1 },
    deck: shuffle(deck), discard: [], hand: [],
    movesLeft: 0, attacked: false, selected: null,
    turn: 0, over: false, won: false,
    hpStart: run.hp, inkSpent: 0, cardsPlayed: {},
  };
  startTurn(s);
  return s;
}

export function battleResult(s) {
  return {
    enemy: s.fightType,
    enemies: CONFIG.battle.encounters[s.fightType],
    won: s.won,
    hpLost: s.hpStart - s.run.hp,
    inkSpent: s.inkSpent,
    turns: s.turn,
    cardsPlayed: s.cardsPlayed,
  };
}

// ---- board queries ----
const inBounds = (s, x, y) => x >= 0 && y >= 0 && x < s.n && y < s.n;
export const terrainAt = (s, x, y) => s.terrain.get(key(x, y)) || null;
export function enemyAt(s, x, y) {
  return s.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y) || null;
}
function occupied(s, x, y) {
  return (s.player.x === x && s.player.y === y) || !!enemyAt(s, x, y);
}
function walkable(s, x, y) {
  return inBounds(s, x, y) && terrainAt(s, x, y) !== 'Wall' && !occupied(s, x, y);
}
const alive = (s) => s.enemies.filter((e) => e.hp > 0);

// Line of sight between tile centres; Walls block it.
export function lineOfSight(s, ax, ay, bx, by) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(ax + (bx - ax) * t);
    const y = Math.round(ay + (by - ay) * t);
    if ((x !== ax || y !== ay) && (x !== bx || y !== by) && terrainAt(s, x, y) === 'Wall') return false;
  }
  return true;
}

// ---- player turn ----
function startTurn(s) {
  s.turn += 1;
  s.movesLeft = CONFIG.battle.playerMove;
  s.attacked = false;
  s.selected = null;
  s.discard.push(...s.hand);
  s.hand = [];
  while (s.hand.length < CONFIG.battle.handSize) {
    if (!s.deck.length) {
      s.deck = shuffle(s.discard);
      s.discard = [];
      if (!s.deck.length) break;
    }
    s.hand.push(s.deck.pop());
  }
  planIntents(s);
}

// Tiles the player can move to this turn: Map key -> steps.
export function playerReach(s) {
  const out = new Map();
  const queue = [[s.player.x, s.player.y, 0]];
  const seen = new Set([key(s.player.x, s.player.y)]);
  while (queue.length) {
    const [x, y, d] = queue.shift();
    if (d >= s.movesLeft) continue;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (seen.has(k) || !walkable(s, nx, ny)) continue;
      seen.add(k);
      out.set(k, d + 1);
      queue.push([nx, ny, d + 1]);
    }
  }
  return out;
}

export function movePlayer(s, x, y) {
  const d = playerReach(s).get(key(x, y));
  if (!d) return false;
  s.player = { x, y };
  s.movesLeft -= d;
  planIntents(s);
  return true;
}

export function playerDamage(s) {
  const B = CONFIG.battle;
  return B.playerAttack * (terrainAt(s, s.player.x, s.player.y) === 'HighGround' ? B.highGroundMultiplier : 1);
}

export function canAttack(s, e) {
  return !s.attacked && e && e.hp > 0 && manhattan(s.player.x, s.player.y, e.x, e.y) === 1;
}

export function attack(s, e) {
  if (!canAttack(s, e)) return false;
  const dmg = playerDamage(s);
  e.hp = Math.max(0, e.hp - dmg);
  s.attacked = true;
  s.say(`You hit the ${e.label} for ${dmg}${dmg > CONFIG.battle.playerAttack ? ' (High Ground)' : ''}.${e.hp <= 0 ? ` The ${e.label} falls.` : ''}`);
  checkWin(s);
  if (!s.over) planIntents(s);
  return true;
}

export function cardCost(card) {
  return CONFIG.battle.cards[card].cost;
}

export function canPlace(s, x, y) {
  return inBounds(s, x, y) && !terrainAt(s, x, y) && !occupied(s, x, y);
}

// Returns { ok } or { ok: false, reason }.
export function playCard(s, handIndex, x, y) {
  const card = s.hand[handIndex];
  if (!card) return { ok: false, reason: 'Pick a card first.' };
  const cost = cardCost(card);
  if (cost > s.run.ink) return { ok: false, reason: `${CONFIG.battle.cards[card].label} costs ${cost} ink; you have ${s.run.ink}.` };
  if (!canPlace(s, x, y)) return { ok: false, reason: 'Cards go on an empty tile (no terrain, nobody standing there).' };
  s.run.ink -= cost;
  s.inkSpent += cost;
  s.terrain.set(key(x, y), card);
  s.hand.splice(handIndex, 1);
  s.discard.push(card);
  s.cardsPlayed[card] = (s.cardsPlayed[card] || 0) + 1;
  s.selected = null;
  s.say(`Stamped ${CONFIG.battle.cards[card].label} (-${cost} ink).`);
  planIntents(s);
  return { ok: true };
}

export function endTurn(s) {
  if (s.over) return;
  for (const e of s.enemies) {
    if (e.hp <= 0 || s.over) continue;
    enemyAct(s, e);
    if (s.run.hp <= 0) {
      s.run.hp = 0;
      s.over = true;
      s.won = false;
      s.say('You fall in battle.');
      return;
    }
  }
  checkWin(s);
  if (!s.over) startTurn(s);
}

function checkWin(s) {
  if (!alive(s).length) {
    s.over = true;
    s.won = true;
  }
}

// ---- enemy AI ----
// BFS over the battle grid. Walls and units block; Rivers can be crossed over several turns
// (movement stops on entering one); Pits are avoided when there is any other way.
function bfsPath(s, e, isGoal) {
  for (const avoidPits of [true, false]) {
    const start = key(e.x, e.y);
    const prev = new Map([[start, null]]);
    const queue = [[e.x, e.y]];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (isGoal(x, y)) {
        const path = [];
        let k = key(x, y);
        while (k !== start) {
          const [px, py] = k.split(',').map(Number);
          path.unshift([px, py]);
          k = prev.get(k);
        }
        return path;
      }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, k = key(nx, ny);
        if (prev.has(k) || !walkable(s, nx, ny)) continue;
        if (avoidPits && terrainAt(s, nx, ny) === 'Pit') continue;
        prev.set(k, key(x, y));
        queue.push([nx, ny]);
      }
    }
  }
  return null;
}

// Trim a path to `move` tiles, stopping on the first River entered.
function trimSteps(s, path, move) {
  const steps = [];
  for (const [x, y] of path.slice(0, move)) {
    steps.push([x, y]);
    if (terrainAt(s, x, y) === 'River') break;
  }
  return steps;
}

// Tiles a ranged enemy could end on this turn (respecting River stops): [{x,y,path}].
function rangedOptions(s, e, move) {
  const out = [{ x: e.x, y: e.y, path: [] }];
  const queue = [[e.x, e.y, []]];
  const seen = new Set([key(e.x, e.y)]);
  while (queue.length) {
    const [x, y, path] = queue.shift();
    if (path.length >= move) continue;
    if (path.length && terrainAt(s, x, y) === 'River') continue; // stopped by the river
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (seen.has(k) || !walkable(s, nx, ny)) continue;
      seen.add(k);
      const p = [...path, [nx, ny]];
      out.push({ x: nx, y: ny, path: p });
      queue.push([nx, ny, p]);
    }
  }
  return out;
}

function clearStraightLine(s, ax, ay, bx, by) {
  if (ax !== bx && ay !== by) return false;
  const dx = Math.sign(bx - ax), dy = Math.sign(by - ay);
  let x = ax + dx, y = ay + dy;
  while (x !== bx || y !== by) {
    if (terrainAt(s, x, y) === 'Wall' || enemyAt(s, x, y)) return false;
    x += dx; y += dy;
  }
  return true;
}

// Plan what an enemy will do with the board as it is now: { steps, attack, text }.
function planEnemy(s, e) {
  const st = CONFIG.battle.enemies[e.type];
  const P = s.player;
  const adjacentToPlayer = (x, y) => manhattan(x, y, P.x, P.y) === 1;

  if (st.behaviour === 'ranged') {
    const opts = rangedOptions(s, e, st.move);
    let best = null, bestScore = Infinity;
    for (const o of opts) {
      const los = lineOfSight(s, o.x, o.y, P.x, P.y);
      const score = (los ? 0 : 10) + Math.abs(manhattan(o.x, o.y, P.x, P.y) - st.keepDistance)
        + (terrainAt(s, o.x, o.y) === 'Pit' && o.path.length ? 20 : 0) + o.path.length * 0.01;
      if (score < bestScore) { bestScore = score; best = o; }
    }
    const shoots = lineOfSight(s, best.x, best.y, P.x, P.y);
    return { steps: best.path, attack: shoots, text: shoots ? `Shoot ${st.damage}` : 'Reposition' };
  }

  if (adjacentToPlayer(e.x, e.y)) return { steps: [], attack: true, text: `Hit ${st.damage}` };

  if (st.behaviour === 'charge') {
    if (clearStraightLine(s, e.x, e.y, P.x, P.y)) {
      const dx = Math.sign(P.x - e.x), dy = Math.sign(P.y - e.y);
      const steps = [];
      let x = e.x, y = e.y;
      for (let i = 0; i < st.move; i++) {
        x += dx; y += dy;
        if (x === P.x && y === P.y) break;
        steps.push([x, y]);
        if (terrainAt(s, x, y) === 'River') break;
      }
      const end = steps.length ? steps[steps.length - 1] : [e.x, e.y];
      const hits = adjacentToPlayer(end[0], end[1]);
      return { steps, attack: hits, text: hits ? `Charge, hit ${st.damage}` : 'Charge' };
    }
    const path = bfsPath(s, e, (x, y) => (x === P.x || y === P.y) && clearStraightLine(s, x, y, P.x, P.y));
    return { steps: path ? trimSteps(s, path, st.lineUpMove) : [], attack: false, text: path ? 'Line up' : 'Wait' };
  }

  // melee
  const path = bfsPath(s, e, adjacentToPlayer);
  if (!path) return { steps: [], attack: false, text: 'Wait (blocked)' };
  const steps = trimSteps(s, path, st.move);
  const end = steps.length ? steps[steps.length - 1] : [e.x, e.y];
  const hits = adjacentToPlayer(end[0], end[1]);
  return { steps, attack: hits, text: hits ? `Move, hit ${st.damage}` : 'Advance' };
}

function planIntents(s) {
  for (const e of alive(s)) e.intent = planEnemy(s, e).text;
}

function enemyAct(s, e) {
  const st = CONFIG.battle.enemies[e.type];
  const plan = planEnemy(s, e);
  for (const [x, y] of plan.steps) {
    if (!walkable(s, x, y)) break; // something moved into the way
    e.x = x; e.y = y;
    const t = terrainAt(s, x, y);
    if (t === 'Pit') {
      const dmg = CONFIG.battle.cards.Pit.damage;
      e.hp = Math.max(0, e.hp - dmg);
      s.say(`The ${e.label} falls into a Pit: -${dmg} HP.${e.hp <= 0 ? ' It dies.' : ''}`);
      if (e.hp <= 0) return;
    }
    if (t === 'River') break;
  }
  if (!plan.attack) return;
  const P = s.player;
  const canHit = st.behaviour === 'ranged'
    ? lineOfSight(s, e.x, e.y, P.x, P.y)
    : manhattan(e.x, e.y, P.x, P.y) === 1;
  if (!canHit) return;
  s.run.hp = Math.max(0, s.run.hp - st.damage);
  s.say(`The ${e.label} ${st.behaviour === 'ranged' ? 'shoots' : 'hits'} you for ${st.damage}.`);
}
