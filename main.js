// Game flow: run (explore + auto-fights) -> stamp phase -> dungeon draws -> save -> next run.
// Slaying a Dragon wins the campaign; a new campaign starts from the starter map.
import { CONFIG } from './config.js';
import {
  getRoom, findFirst, findRooms, isAdjacent, neighbors, isStampableCell, isEliteMonster,
  isHidden, setHidden, serializeMap, createStarterMap,
} from './map.js';
import { canStamp, applyStamp, stampCost, dungeonDraws } from './stamp.js';
import { autoFight, pickMonsterType } from './combat.js';
import {
  loadMap, saveMap, loadLog, saveLog, loadCampaign, saveCampaign, resetAll, exportMap, downloadLog, pickMapFile,
} from './save.js';
import { createView } from './render.js';

// ---------- State ----------
let map = loadMap();
let log = loadLog();
let campaign = loadCampaign();
let phase = 'run';      // 'run' | 'stamp' | 'won'
let run = null;
let stampState = null;
const messages = [];

const key = (x, y) => `${x},${y}`;
const $ = (id) => document.getElementById(id);

const view = createView($('view'), onCellTap);

// ---------- Messages ----------
function say(text, cls = '') {
  messages.push({ text, cls });
  while (messages.length > CONFIG.messageLogLines) messages.shift();
}

// ---------- Run ----------
function startRun() {
  const start = findFirst(map, 'Start');
  phase = 'run';
  stampState = null;
  run = {
    number: campaign.runs + 1,
    startedAt: new Date().toISOString(),
    mapAtStart: serializeMap(map),
    hp: CONFIG.playerMaxHp,
    ink: CONFIG.startInk,
    score: 0,
    pos: { x: start[0], y: start[1] },
    charted: new Set([key(start[0], start[1])]),
    resolved: new Map(),   // what Unknown rooms turned into this run
    fights: [],
    unknowns: [],          // every Unknown resolved this run, for the log
    inkSpentFights: 0,
    inkRefunded: 0,
    over: false,
  };
  say(`Campaign ${campaign.number}, run ${run.number} begins. ${run.hp} HP, ${run.ink} ink. Slay a Dragon to win.`, 'strong');
  refresh();
}

function tryMove(x, y) {
  if (phase !== 'run' || run.over) return;
  if (!isAdjacent(run.pos.x, run.pos.y, x, y)) return;
  const type = getRoom(map, x, y);
  if (!type) return say('No room there.');
  run.pos = { x, y };
  const k = key(x, y);
  if (!run.charted.has(k)) {
    run.charted.add(k);
    if (isHidden(map, x, y)) {
      setHidden(map, x, y, false); // known for good from now on
      say(`You discover a room the dungeon drew: ${type}.`);
    }
    trigger(x, y, type);
  }
  refresh();
}

function fight(x, y, enemy, refund) {
  const r = autoFight(run, enemy);
  run.inkSpentFights += r.inkSpent;
  let msg = `Fight: ${r.label}. -${r.hpLost} HP, -${r.inkSpent} ink`;
  if (r.missingInk) msg += ` (short ${r.missingInk} ink, paid in HP)`;
  if (r.won && refund) {
    run.ink += refund;
    run.inkRefunded += refund;
    msg += `. Won, +${refund} ink refunded.`;
  } else {
    msg += r.won ? '. Won.' : '. You died.';
  }
  run.fights.push({ x, y, ...r, inkRefunded: r.won ? refund : 0 });
  say(msg, r.won ? '' : 'bad');
  if (!r.won) endRun('died');
  return r.won;
}

function monsterRoom(x, y) {
  const enemy = isEliteMonster(map, x, y) ? CONFIG.symbols.Shortcut.adjacentMonsterBecomes : pickMonsterType();
  fight(x, y, enemy, CONFIG.symbols.Monster.inkRefundOnWin);
}

function treasureRoom(x, y) {
  const t = CONFIG.symbols.Treasure;
  say('Treasure! A guardian blocks the way.');
  if (fight(x, y, t.guardian, 0)) {
    run.score += t.score;
    say(`+${t.score} score.`, 'good');
  }
}

function shrineRoom() {
  run.hp = CONFIG.playerMaxHp;
  say(`Shrine: HP restored to ${run.hp}.`, 'good');
}

function trigger(x, y, type) {
  switch (type) {
    case 'Empty': say('An empty room.'); break;
    case 'Start': break;
    case 'Exit': say('You found the Exit.', 'good'); endRun('exit'); break;
    case 'Monster': monsterRoom(x, y); break;
    case 'Treasure': treasureRoom(x, y); break;
    case 'Shrine': shrineRoom(); break;
    case 'Shortcut': say('Shortcut: a passage leads straight to the Exit. Use the button to take it.'); break;
    case 'Unknown': {
      const chance = dragonChance();
      const outcome = rollUnknown();
      run.resolved.set(key(x, y), outcome);
      run.unknowns.push({ x, y, outcome, dragonChance: Math.round(chance * 100) / 100 });
      if (outcome !== 'Dragon') campaign.unknownsWithoutDragon += 1;
      say(`Unknown room: it's ${outcome === 'Empty' ? 'empty' : 'a ' + outcome}!`, outcome === 'Dragon' ? 'bad' : '');
      if (outcome === 'Monster') monsterRoom(x, y);
      else if (outcome === 'Treasure') treasureRoom(x, y);
      else if (outcome === 'Shrine') shrineRoom();
      else if (outcome === 'Dragon' && fight(x, y, 'dragon', 0)) {
        say('The Dragon is slain!', 'good');
        endRun('dragonSlain');
      }
      break;
    }
  }
}

// Dragon chance = base share of the Dragon weight + a bonus for every non-Dragon Unknown this campaign.
function dragonChance() {
  const list = CONFIG.unknownOutcomes;
  const total = list.reduce((s, o) => s + o.weight, 0);
  const base = list.filter((o) => o.outcome === 'Dragon').reduce((s, o) => s + o.weight, 0) / total;
  return Math.min(1, base + campaign.unknownsWithoutDragon * CONFIG.dragonChanceIncreasePerUnknown);
}

function rollUnknown() {
  if (Math.random() < dragonChance()) return 'Dragon';
  const rest = CONFIG.unknownOutcomes.filter((o) => o.outcome !== 'Dragon');
  let r = Math.random() * rest.reduce((s, o) => s + o.weight, 0);
  for (const o of rest) { if ((r -= o.weight) < 0) return o.outcome; }
  return rest[rest.length - 1].outcome;
}

function takeShortcut() {
  if (phase !== 'run' || run.over || getRoom(map, run.pos.x, run.pos.y) !== 'Shortcut') return;
  const exit = findFirst(map, 'Exit');
  run.pos = { x: exit[0], y: exit[1] };
  run.charted.add(key(exit[0], exit[1]));
  run.tookShortcut = true;
  say('You take the shortcut to the Exit.', 'good');
  endRun('exit');
  refresh();
}

function endRun(outcome) {
  run.over = true;
  run.outcome = outcome;
  const died = outcome === 'died';
  const D = CONFIG.deathPenalty;
  run.scoreKept = died ? Math.floor(run.score * D.scoreKeptFraction) : run.score;
  const stampInk = died ? Math.floor(run.ink * D.inkKeptFraction) : run.ink;
  campaign.runs = run.number;
  campaign.totalScore += run.scoreKept;
  if (outcome === 'dragonSlain') campaign.won = true;
  saveCampaign(campaign);
  const entry = {
    campaign: campaign.number,
    run: run.number,
    startedAt: run.startedAt,
    endedAt: new Date().toISOString(),
    outcome,
    tookShortcut: !!run.tookShortcut,
    score: run.scoreKept,
    scoreFoundThisRun: run.score,
    hpLeft: run.hp,
    roomsCharted: run.charted.size,
    inkStart: CONFIG.startInk,
    inkSpentInFights: run.inkSpentFights,
    inkRefundedFromFights: run.inkRefunded,
    inkLeftForStamping: run.ink,
    fights: run.fights,
    unknownsResolved: run.unknowns,
    dragonChanceAtEnd: Math.round(dragonChance() * 100) / 100,
    inkAllowedForStamping: stampInk,
    stampsPlaced: [],
    inkSpentOnMap: 0,
    inkUnspent: stampInk,
    mapAtRunStart: run.mapAtStart,
    mapAfterStamping: null,
    dungeonRoomsAdded: [],
  };
  log.push(entry);
  saveLog(log);

  if (outcome === 'dragonSlain') {
    enterWon();
    return;
  }
  phase = 'stamp';
  stampState = { ink: stampInk, selected: null, placed: [], inkSpent: 0, died };
  if (died) {
    const lost = run.score - run.scoreKept;
    say(`Run ${run.number} over: you died.${lost ? ` ${lost} treasure score lost.` : ''}`, 'bad');
    if (stampInk > 0) say(`Stamp phase: you salvaged ${stampInk} ink.`, 'strong');
    else say(`Your map is lost with you: no stamping this time. The dungeon still draws.`, 'bad');
  } else {
    say(`Run ${run.number} over: reached the Exit. Score ${run.score}.`, 'strong');
    say(`Stamp phase: spend ${stampState.ink} ink on blank cells next to rooms.`, 'strong');
  }
}

// ---------- Stamp phase ----------
function selectSymbol(sym) {
  if (phase !== 'stamp') return;
  const cost = stampCost(sym);
  if (cost > stampState.ink) {
    say(`Can't afford ${sym}: costs ${cost}, you have ${stampState.ink} ink.`, 'bad');
  } else {
    stampState.selected = sym;
  }
  refresh();
}

// After a death with no salvaged ink, the stamp phase is skipped (only "Continue").
function mapLost() {
  return stampState && stampState.died && stampState.ink === 0;
}

function tryStamp(x, y) {
  const s = stampState;
  if (mapLost()) return;
  if (!s.selected) { say('Pick a symbol first.'); return refresh(); }
  const check = canStamp(map, x, y, s.selected, s.ink);
  if (!check.ok) { say(check.reason, 'bad'); return refresh(); }
  const placed = applyStamp(map, x, y, s.selected);
  const cost = placed[0].cost;
  s.ink -= cost;
  s.inkSpent += cost;
  s.placed.push(...placed);
  say(`Stamped ${s.selected} (-${cost} ink).`);
  for (const p of placed.slice(1)) say(`The Shrine drew a Monster into the next cell.`, 'bad');
  if (stampCost(s.selected) > s.ink) s.selected = null;
  refresh();
}

function finishStamping() {
  if (phase !== 'stamp') return;
  const added = dungeonDraws(map);
  saveMap(map);
  const entry = log[log.length - 1];
  entry.dungeonRoomsAdded = added;
  entry.stampsPlaced = stampState.placed;
  entry.inkSpentOnMap = stampState.inkSpent;
  entry.inkUnspent = stampState.ink;
  entry.mapAfterStamping = serializeMap(map);
  saveLog(log);
  say(`Map saved. ${stampState.ink} unspent ink is lost.`);
  if (added.length) say(`The dungeon drew ${added.length} room${added.length > 1 ? 's' : ''} of its own somewhere on the edges...`, 'bad');
  startRun();
}

// ---------- Campaign win ----------
function enterWon() {
  phase = 'won';
  stampState = null;
  say(`Campaign ${campaign.number} won in ${campaign.runs} run${campaign.runs > 1 ? 's' : ''}! Total score ${campaign.totalScore}.`, 'strong');
}

function newCampaign() {
  campaign = { number: campaign.number + 1, runs: 0, totalScore: 0, won: false, unknownsWithoutDragon: 0 };
  saveCampaign(campaign);
  map = createStarterMap();
  saveMap(map);
  messages.length = 0;
  startRun();
}

// ---------- Input ----------
function onCellTap(x, y) {
  if (phase === 'run') tryMove(x, y);
  else if (phase === 'stamp') tryStamp(x, y);
}

// Dev reset (Shift+R, or the Reset button for phones): back to the starter map, log cleared.
function devReset() {
  if (!confirm('RESET: restore the starter map, end this campaign and delete the run log? (Download the log first if you need it.)')) return;
  resetAll();
  map = createStarterMap();
  log = [];
  campaign = loadCampaign();
  messages.length = 0;
  say('Reset: starter map restored, run log cleared.', 'strong');
  startRun();
}

window.addEventListener('keydown', (e) => {
  if (e.shiftKey && e.key.toUpperCase() === CONFIG.devResetKey) {
    devReset();
    return;
  }
  if (phase !== 'run' || !run) return;
  const d = { ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
    ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0] }[e.key];
  if (d) { e.preventDefault(); tryMove(run.pos.x + d[0], run.pos.y + d[1]); }
});

$('btn-export').onclick = () => exportMap(map);
$('btn-reset').onclick = devReset;
$('btn-log').onclick = () => downloadLog(log);
$('btn-import').onclick = async () => {
  try {
    const imported = await pickMapFile();
    if (!confirm('Replace the current map with the imported one? The current run is abandoned (not logged).')) return;
    map = imported;
    saveMap(map);
    say('Map imported.', 'strong');
    startRun();
  } catch (err) {
    say('Import failed: ' + err.message, 'bad');
    refresh();
  }
};

// ---------- View model ----------
function roomLabel(x, y, type) {
  if (type === 'Monster' && isEliteMonster(map, x, y)) return 'Elite\nMonster';
  if (type === 'Unknown' && run && run.resolved && phase !== 'stamp' && run.resolved.has(key(x, y))) return 'Unknown:\n' + run.resolved.get(key(x, y));
  return type;
}

function buildViewModel() {
  const n = CONFIG.gridSize;
  const C = CONFIG.colors;
  const cells = [];
  const visible = (x, y) => (phase === 'run' ? run.charted.has(key(x, y)) : !isHidden(map, x, y));

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const type = getRoom(map, x, y);
      if (type && visible(x, y)) {
        cells.push({ x, y, color: C.rooms[type], label: roomLabel(x, y, type) });
      } else if (type && (phase !== 'run' || neighbors(map, x, y).some(([a, b]) => run.charted.has(key(a, b))))) {
        cells.push({ x, y, color: C.uncharted, label: 'Hidden', labelClass: 'dim' });
      } else if (phase === 'stamp' && !mapLost() && isStampableCell(map, x, y)) {
        cells.push({ x, y, color: C.stampTarget, label: stampState.selected ? '+ ' + stampState.selected : '+', labelClass: 'dim' });
      } else {
        cells.push({ x, y, color: C.blank });
      }
    }
  }

  const lines = [];
  const exit = findFirst(map, 'Exit');
  for (const [sx, sy] of findRooms(map, 'Shortcut')) {
    if (visible(sx, sy)) lines.push({ from: [sx, sy], to: exit, color: C.shortcutLine, label: 'Shortcut' });
  }

  return { cells, lines, player: phase === 'stamp' ? null : run.pos };
}

// ---------- HUD ----------
function refresh() {
  view.draw(buildViewModel());

  const hud = $('hud');
  if (phase === 'run') {
    hud.innerHTML = `<b>Campaign ${campaign.number} · Run ${run.number}</b><span>HP ${run.hp}/${CONFIG.playerMaxHp}</span><span>Ink ${run.ink}</span><span>Score ${run.score}</span><span>Dragon chance ${Math.round(dragonChance() * 100)}%</span>`;
  } else if (phase === 'won') {
    hud.innerHTML = `<b>Dragon slain!</b><span>Campaign ${campaign.number} won in ${campaign.runs} runs</span><span>Total score ${campaign.totalScore}</span>`;
  } else {
    hud.innerHTML = `<b>Stamp phase</b><span>Ink ${stampState.ink}</span><span>Last run: ${run.outcome === 'exit' ? `Exit, score ${run.score}` : `Died, score ${run.scoreKept}`}</span><span>Dragon chance ${Math.round(dragonChance() * 100)}%</span>`;
  }

  $('messages').innerHTML = messages.map((m) => `<div class="msg ${m.cls}">${m.text}</div>`).join('');

  const actions = $('actions');
  actions.innerHTML = '';
  if (phase === 'run') {
    if (getRoom(map, run.pos.x, run.pos.y) === 'Shortcut' && !run.over) {
      actions.appendChild(button('Take shortcut to Exit', takeShortcut, 'primary'));
    }
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Tap a neighbouring room (or use arrow keys / WASD) to move.';
    actions.appendChild(hint);
  } else if (phase === 'won') {
    actions.appendChild(button('Start new campaign', newCampaign, 'primary'));
  } else {
    for (const sym of mapLost() ? [] : CONFIG.stampOrder) {
      const cost = stampCost(sym);
      const b = button(`${sym} · ${cost}`, () => selectSymbol(sym));
      if (cost > stampState.ink) b.classList.add('unaffordable');
      if (stampState.selected === sym) b.classList.add('selected');
      actions.appendChild(b);
    }
    actions.appendChild(button(mapLost() ? 'Continue → next run' : 'Done → next run', finishStamping, 'primary'));
  }
}

function button(text, onClick, cls = '') {
  const b = document.createElement('button');
  b.textContent = text;
  b.className = cls;
  b.onclick = onClick;
  return b;
}

if (campaign.won) {
  run = { number: campaign.runs, pos: { x: 0, y: 0 }, charted: new Set(), score: 0 };
  enterWon();
  run.pos = null;
  refresh();
} else {
  startRun();
}
