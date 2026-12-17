export const PLAYER_PRESETS = [
  { name: 'Coral',  color: '#c9705c' },
  { name: 'Lagoon', color: '#2f807b' },
  { name: 'Amber',  color: '#b98c30' },
  { name: 'Urchin', color: '#7d5c8d' },
];

// `count` is how many copies each player gets: item cards shuffled into the
// deck in card mode, tokens in the reserve in token mode.
export const ITEM_TYPES = [
  { key: 'shell',   label: 'Shell',    multiplier: 2, count: 1 },
  { key: 'coral',   label: 'Coral',    multiplier: 2, count: 1 },
  { key: 'pearl',   label: 'Pearl',    multiplier: 3, count: 1 },
  { key: 'amphora', label: 'Amphora',  multiplier: 4, count: 1 },
  { key: 'chest',   label: 'Treasure', multiplier: 5, count: 1 },
];

export const DEFAULT_CONFIG = {
  seed: '',
  players: 2,
  grid: { cols: 15, rows: 12 },
  handSize: 4,

  // Exact number of each card in every player's deck. The deck size is the
  // sum of these (plus item cards when items.mode === 'card') — 38 as set.
  // Two burrows is exactly one wormhole pair per player per game.
  deckCounts: {
    straight: 4, shift: 5, turnMed: 5, turnWide: 4, turnTight: 3, sameEdge: 0,
    arm2: 2, cap: 8, hole: 2,
  },

  items: {
    mode: 'card',    // 'card' = item cards in the deck | 'token' = reserve of loose tokens
    stealRequiresCap: true,  // you must play a tentacle tip on it to take it
    placeCostsTurn: true,    // false = setting an item is a free action
    types: ITEM_TYPES,
  },

  scoring: {
    countCapInLength: true,
    loopBonus: 5,
    closedArmScores: true,
  },

  rules: {
    requireAdjacency: true,    // must touch the existing tangle
    requireConnection: true,   // must join an open arm end
    strictColorMatch: true,    // an arm only extends an arm of its own colour
    allowOffBoardEnds: false,  // an arm may not be left pointing off the grid
    holeExitAnywhere: true,    // second half of a burrow pair ignores adjacency
  },

  end: {
    mode: 'allCapped',         // 'allCapped' | 'decksExhausted' | 'fixedRounds'
    roundsPerPlayer: 12,
    finalTurnForOthers: true,
  },

  // fitZoom is a percentage: 100 frames the whole grid, more zooms in on its centre.
  ui: { curtain: false, cardSize: 78, showLegal: true, fitZoom: 130 },
};

export const PARAM_SCHEMA = [
  {
    group: 'Table',
    fields: [
      { path: 'players', label: 'Players', type: 'int', min: 2, max: 4 },
      { path: 'grid.cols', label: 'Grid columns', type: 'int', min: 7, max: 31 },
      { path: 'grid.rows', label: 'Grid rows', type: 'int', min: 7, max: 25 },
      { path: 'seed', label: 'Seed (blank = random)', type: 'text' },
    ],
  },
  {
    group: 'Deck contents (cards per player)',
    deckTotal: true,
    fields: [
      { path: 'handSize', label: 'Cards in hand', type: 'int', min: 1, max: 12 },
      { path: 'deckCounts.straight', label: 'Straight through', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.shift', label: 'Offset through', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.turnMed', label: 'Turn', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.turnWide', label: 'Wide turn', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.turnTight', label: 'Tight turn', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.sameEdge', label: 'U-turn (same edge)', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.arm2', label: 'Two arms', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.cap', label: 'Tentacle tip', type: 'int', min: 0, max: 99 },
      { path: 'deckCounts.hole', label: 'Burrow', type: 'int', min: 0, max: 99 },
    ],
  },
  {
    group: 'Items',
    fields: [
      { path: 'items.mode', label: 'Item source', type: 'select', options: [
        { value: 'token', label: 'Loose tokens' },
        { value: 'card', label: 'Item cards in deck' },
      ] },
      { path: 'items.stealRequiresCap', label: 'Stealing needs a tentacle tip', type: 'bool' },
      { path: 'items.placeCostsTurn', label: 'Setting an item costs your turn', type: 'bool' },
    ],
  },
  {
    group: 'Items held or shuffled in, per player',
    itemTable: true,
    fields: [],
  },
  {
    group: 'Scoring',
    fields: [
      { path: 'scoring.loopBonus', label: 'Points per loop', type: 'int', min: 0, max: 50 },
      { path: 'scoring.countCapInLength', label: 'Tip card counts in arm length', type: 'bool' },
      { path: 'scoring.closedArmScores', label: 'Head-to-head closed arms score', type: 'bool' },
    ],
  },
  {
    group: 'Placement rules',
    fields: [
      { path: 'rules.requireAdjacency', label: 'Must touch existing cards', type: 'bool' },
      { path: 'rules.requireConnection', label: 'Must join an open arm end', type: 'bool' },
      { path: 'rules.strictColorMatch', label: 'Arms only extend their own colour', type: 'bool' },
      { path: 'rules.allowOffBoardEnds', label: 'Arm ends may point off-grid', type: 'bool' },
      { path: 'rules.holeExitAnywhere', label: 'Burrow exit can be placed anywhere', type: 'bool' },
    ],
  },
  {
    group: 'End of game',
    fields: [
      { path: 'end.mode', label: 'Ends when', type: 'select', options: [
        { value: 'allCapped', label: 'All 8 arms capped' },
        { value: 'decksExhausted', label: 'Decks run out' },
        { value: 'fixedRounds', label: 'Fixed rounds' },
      ] },
      { path: 'end.roundsPerPlayer', label: 'Rounds per player', type: 'int', min: 1, max: 60 },
      { path: 'end.finalTurnForOthers', label: 'Others get one last turn', type: 'bool' },
    ],
  },
  {
    group: 'Interface',
    fields: [
      { path: 'ui.curtain', label: 'Pass-the-device curtain', type: 'bool' },
      { path: 'ui.showLegal', label: 'Highlight legal cells', type: 'bool' },
      { path: 'ui.cardSize', label: 'Card size (px)', type: 'int', min: 40, max: 160 },
      { path: 'ui.fitZoom', label: 'Default zoom (%)', type: 'int', min: 60, max: 300 },
    ],
  },
];

export const clone = (v) => JSON.parse(JSON.stringify(v));

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
  return obj;
}
