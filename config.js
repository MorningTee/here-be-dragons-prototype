// Every tunable number lives here. All values are starting guesses (see the brief).

export const CONFIG = {
  // ---- World ----
  gridSize: 9,

  // ---- Player ----
  startInk: 20,
  playerMaxHp: 20,

  // ---- Starter map (run 1, and what the dev reset restores) ----
  // Coordinates are [x, y], x = column (0 = left), y = row (0 = top).
  starterMap: [
    { x: 4, y: 4, type: 'Start' },
    { x: 6, y: 2, type: 'Exit' },
    { x: 4, y: 3, type: 'Empty' },
    { x: 4, y: 2, type: 'Empty' },
    { x: 5, y: 4, type: 'Empty' },
    { x: 6, y: 4, type: 'Monster' },
    { x: 6, y: 3, type: 'Empty' },
    { x: 3, y: 4, type: 'Monster' },
    { x: 2, y: 4, type: 'Empty' },
    { x: 4, y: 5, type: 'Empty' },
  ],

  // ---- Map symbols (stamp phase) ----
  symbols: {
    Treasure: {
      cost: 4,
      score: 10,            // score gained after beating the guardian
      guardian: 'elite',    // enemy type that guards it
    },
    Monster: {
      cost: 1,
      inkRefundOnWin: 3,
    },
    Shrine: {
      cost: 3,
      monstersSpawned: 1,   // random adjacent blank cells that become Monsters when the Shrine is stamped
    },
    Shortcut: {
      cost: 3,
      adjacentMonsterBecomes: 'elite',
    },
    Unknown: {
      cost: 2,              // brief's starting guess was 0; raised after the free-Unknown flood exploit
    },
  },

  // Order the stamp buttons appear in.
  stampOrder: ['Treasure', 'Monster', 'Shrine', 'Shortcut', 'Unknown'],

  // Enemy types a normal Monster room can roll (picked at random when entered).
  monsterPool: ['grunt', 'charger', 'archer'],

  // What an Unknown room turns into when entered (weighted random, re-rolled each run).
  unknownOutcomes: [
    { outcome: 'Empty', weight: 3 },
    { outcome: 'Monster', weight: 3 },
    { outcome: 'Treasure', weight: 2 },
    { outcome: 'Shrine', weight: 1 },
    { outcome: 'Dragon', weight: 1 },
  ],

  // ---- The dungeon draws too (approved addition) ----
  // After the player's stamp phase, the dungeon places this many rooms on random valid blank cells.
  // They stay hidden (even in the stamp phase) until the player charts them in a run.
  dungeonRoomsPerRun: 3,
  dungeonRoomWeights: [
    { type: 'Monster', weight: 4 },
    { type: 'Unknown', weight: 2 },
    { type: 'Treasure', weight: 1 },
    { type: 'Shrine', weight: 1 },
    { type: 'Empty', weight: 1 },
  ],

  // ---- Death costs your map (approved addition) ----
  // Fraction of leftover ink you may still stamp with after dying (0 = no stamp phase,
  // though the dungeon still draws), and fraction of that run's treasure score you keep.
  deathPenalty: {
    inkKeptFraction: 0,
    scoreKeptFraction: 0,
  },

  // ---- Rising Dragon odds (approved addition) ----
  // Every Unknown that resolves to something other than a Dragon adds this much to the
  // Dragon chance for the rest of the campaign. Base chance comes from unknownOutcomes weights.
  dragonChanceIncreasePerUnknown: 0.05,

  // ---- Combat mode ----
  // 'cards' = milestone 7 terrain card combat. 'auto' = milestone 6 instant auto-fights (kept for comparison).
  combatMode: 'cards',

  // ---- Milestone 7 terrain card combat ----
  battle: {
    size: 6,                 // battle grid is size x size
    playerMove: 2,           // free move: up to this many tiles per turn
    playerAttack: 3,         // free attack: damage to one adjacent enemy per turn
    highGroundMultiplier: 2, // player damage multiplier while standing on High Ground
    handSize: 4,             // cards drawn each turn (hand fully refills)
    // 12-card stamp deck
    deck: { Wall: 3, River: 3, Pit: 3, HighGround: 3 },
    cards: {
      Wall:       { label: 'Wall',        cost: 1 }, // blocks movement and line of sight
      River:      { label: 'River',       cost: 1 }, // enemies must stop when they enter it
      Pit:        { label: 'Pit',         cost: 2, damage: 5 }, // enemies entering take damage
      HighGround: { label: 'High Ground', cost: 2 }, // player deals extra damage standing on it
    },
    // behaviour: melee = walk toward you and hit when adjacent; charge = straight-line charge;
    // ranged = keep keepDistance tiles away and shoot in line of sight.
    enemies: {
      grunt:   { label: 'Grunt',   hp: 6,  move: 2, damage: 2, behaviour: 'melee' },
      charger: { label: 'Charger', hp: 8,  move: 4, damage: 4, behaviour: 'charge', lineUpMove: 2 },
      archer:  { label: 'Archer',  hp: 4,  move: 2, damage: 2, behaviour: 'ranged', keepDistance: 3 },
      elite:   { label: 'Elite',   hp: 12, move: 2, damage: 3, behaviour: 'melee' },
      dragon:  { label: 'Dragon',  hp: 24, move: 2, damage: 5, behaviour: 'melee' },
    },
    // Which enemies appear for each kind of fight (the room decides the kind).
    encounters: {
      grunt:   ['grunt', 'grunt'],
      charger: ['charger'],
      archer:  ['archer', 'grunt'],
      elite:   ['elite', 'grunt'],
      dragon:  ['dragon'],
    },
  },

  // ---- Milestone 6 auto-fights (used when combatMode is 'auto') ----
  // A fight resolves instantly: the player loses hpCost HP and inkCost ink.
  // If the player has less ink than inkCost, each missing ink costs hpPerMissingInk extra HP instead.
  // The player wins if HP is still above 0 afterwards.
  autoFight: {
    hpPerMissingInk: 1,
    enemies: {
      grunt:   { label: 'Grunt',   hpCost: 3,  inkCost: 2 },
      charger: { label: 'Charger', hpCost: 4,  inkCost: 2 },
      archer:  { label: 'Archer',  hpCost: 2,  inkCost: 3 },
      elite:   { label: 'Elite',   hpCost: 7,  inkCost: 4 },
      dragon:  { label: 'Dragon',  hpCost: 14, inkCost: 6 },
    },
  },

  // ---- Presentation ----
  colors: {
    background: 0x15161a,
    blank: 0x22242b,
    stampTarget: 0x3b5d3b,
    uncharted: 0x4a4d57,
    player: 0xffffff,
    shortcutLine: 0xd9b44a,
    battle: {
      floor: 0x2c2f38,
      reach: 0x3d4a63,       // tiles you can move to this turn
      target: 0x3b5d3b,      // valid tiles for the selected card
      enemy: 0xc8503c,
      enemyAttackable: 0xff8a5c,
      player: 0xffffff,
      Wall: 0x6b5a48,
      River: 0x2f6fa8,
      Pit: 0x111114,
      HighGround: 0x8f8a4a,
    },
    rooms: {
      Start: 0x5b8fd9,
      Exit: 0x58c27d,
      Empty: 0x8a8f9c,
      Treasure: 0xe0b23c,
      Monster: 0xc8503c,
      Shrine: 0x5cc9c9,
      Shortcut: 0xb98a3a,
      Unknown: 0x9a6ad1,
    },
  },
  tileSize: 0.92,            // fraction of a cell a tile covers (gap between tiles)
  labelFontScale: 0.2,       // label font size as a fraction of one cell's pixel width
  labelFontMin: 7,
  labelFontMax: 15,
  messageLogLines: 6,

  // ---- Dev ----
  devResetKey: 'R',          // with Shift held
};
