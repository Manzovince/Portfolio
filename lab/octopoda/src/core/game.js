import { PLAYER_PRESETS, clone } from '../config.js';
import { makeRng } from './rng.js';
import { buildDeck, buildTokenReserve, makeHeadCard, resetCardIds } from './deck.js';
import { makeBoard, addCard, cardsAt } from './board.js';
import { resolveCard } from './cards.js';
import { evaluatePlacement, legalCells, hasAnyPlacement } from './rules.js';
import { traceOctopus } from './trace.js';
import { scoreGame, octopusFinished } from './scoring.js';

/**
 * Head spots, mirrored about the centre of the board so every octopus gets the
 * same room. `hi` is derived from `lo` rather than from a second fraction, which
 * is what keeps the margins equal whatever the grid size rounds to.
 */
function headPositions(n, cols, rows) {
  const lo = (span, f) => Math.max(1, Math.min(span - 2, Math.round((span - 1) * f)));
  const hi = (span, f) => span - 1 - lo(span, f);
  const mid = (span) => Math.max(1, Math.min(span - 2, Math.round((span - 1) / 2)));
  if (n === 1) return [[mid(cols), mid(rows)]];
  if (n === 2) return [[lo(cols, 0.25), mid(rows)], [hi(cols, 0.25), mid(rows)]];
  if (n === 3) return [[mid(cols), lo(rows, 0.18)], [lo(cols, 0.2), hi(rows, 0.18)], [hi(cols, 0.2), hi(rows, 0.18)]];
  return [
    [lo(cols, 0.25), lo(rows, 0.25)], [hi(cols, 0.25), lo(rows, 0.25)],
    [lo(cols, 0.25), hi(rows, 0.25)], [hi(cols, 0.25), hi(rows, 0.25)],
  ];
}

export class Game {
  constructor(config) {
    this.config = clone(config);
    this.rng = makeRng(this.config.seed);
    resetCardIds();

    const { cols, rows } = this.config.grid;
    this.board = makeBoard(cols, rows);
    this.items = new Map();      // capCardId -> { ownerId, type }
    this.listeners = new Set();
    this.log = [];
    this.turnIndex = 0;
    this.round = 1;
    this.over = false;
    this.pendingEnd = false;
    this.endsAtIndex = null;

    this.players = Array.from({ length: this.config.players }, (_, i) => {
      const preset = PLAYER_PRESETS[i % PLAYER_PRESETS.length];
      return {
        id: `p${i}`, index: i, name: preset.name, color: preset.color,
        deck: [], hand: [], tokens: [], openHoleId: null, stolen: 0,
      };
    });

    for (const p of this.players) {
      p.deck = buildDeck(p, this.config, this.rng);
      p.tokens = buildTokenReserve(this.config);
      this.draw(p);
    }

    const spots = headPositions(this.players.length, cols, rows);
    this.heads = this.players.map((p, i) => {
      const card = makeHeadCard(p);
      const [x, y] = spots[i];
      addCard(this.board, { ...card, x, y, rot: 0, flip: false, arms: [], cap: null, hole: null });
      return { playerId: p.id, cardId: card.id, x, y };
    });

    this.say(`${this.current.name} opens.`);
  }

  // --- plumbing -----------------------------------------------------------
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this); }
  say(text) { this.log.unshift({ text, round: this.round }); this.log.length = Math.min(this.log.length, 60); }

  get current() { return this.players[this.turnIndex]; }
  playerById(id) { return this.players.find((p) => p.id === id); }
  headOf(id) { return this.heads.find((h) => h.playerId === id); }
  unpairedHoleFor(player) { return player.openHoleId; }

  draw(player) {
    while (player.hand.length < this.config.handSize && player.deck.length) player.hand.push(player.deck.pop());
  }

  // --- queries used by the UI --------------------------------------------
  legalCellsFor(card, rot, flip, player = this.current) {
    return legalCells(this.board, card, rot, flip, this.config, this.unpairedHoleFor(player));
  }

  evaluate(card, rot, flip, x, y, player = this.current) {
    return evaluatePlacement(this.board, card, rot, flip, x, y, this.config, this.unpairedHoleFor(player));
  }

  /** Tips of this player's octopus that can still receive an item. */
  itemTargets(player = this.current) {
    const head = this.headOf(player.id);
    if (!head) return [];
    return traceOctopus(this.board, head)
      .filter((a) => a.status === 'capped' && !this.items.has(a.tip.cardId))
      .map((a) => a.tip);
  }

  availableItems(player = this.current) {
    const out = player.tokens.map((type, index) => ({ from: 'reserve', index, type }));
    if (this.config.items.mode === 'card') {
      for (const c of player.hand) if (c.kind === 'item') out.push({ from: 'hand', cardId: c.id, type: c.item });
    }
    return out;
  }

  /** False when the only thing left to do is discard or pass. */
  canAct(player = this.current) {
    if (this.availableItems(player).length && this.itemTargets(player).length) return true;
    const hole = this.unpairedHoleFor(player);
    return player.hand.some((c) => c.kind !== 'item' && hasAnyPlacement(this.board, c, this.config, hole));
  }

  // --- actions ------------------------------------------------------------
  playCard({ cardId, rot, flip, x, y }) {
    if (this.over) return { ok: false, reason: 'The game is over' };
    const player = this.current;
    const idx = player.hand.findIndex((c) => c.id === cardId);
    if (idx < 0) return { ok: false, reason: 'Not in hand' };
    const card = player.hand[idx];

    const verdict = this.evaluate(card, rot, flip, x, y, player);
    if (!verdict.ok) return verdict;

    const geo = resolveCard(card, rot, flip);
    const placed = { ...card, x, y, rot, flip, arms: geo.arms, cap: geo.cap, hole: geo.hole };

    if (card.kind === 'hole') {
      if (player.openHoleId) {
        const partner = this.board.byId.get(player.openHoleId);
        placed.holePartnerId = partner.id;
        placed.holeRole = 'out';
        partner.holePartnerId = placed.id;
        player.openHoleId = null;
        this.say(`${player.name} surfaces from a burrow.`);
      } else {
        placed.holeRole = 'in';
        player.openHoleId = placed.id;
        this.say(`${player.name} digs a burrow.`);
      }
    }

    addCard(this.board, placed);
    player.hand.splice(idx, 1);
    this.draw(player);

    this.resolveSteal(player, x, y, placed);
    if (card.kind !== 'hole') this.say(`${player.name} extends a tentacle.`);
    this.afterAction();
    return { ok: true };
  }

  /** Playing a tip onto another octopus's item takes that item. */
  resolveSteal(player, x, y, placed) {
    const needsCap = this.config.items.stealRequiresCap !== false;
    if (needsCap && placed.kind !== 'cap') return;
    for (const other of cardsAt(this.board, x, y)) {
      const item = this.items.get(other.id);
      if (!item || item.ownerId === player.id) continue;
      this.items.delete(other.id);
      player.tokens.push(item.type);
      player.stolen++;
      const victim = this.playerById(item.ownerId);
      this.say(`${player.name} steals a ${item.type.label} from ${victim ? victim.name : 'the reef'}.`);
    }
  }

  placeItem({ from, index, cardId, capCardId }) {
    if (this.over) return { ok: false, reason: 'The game is over' };
    const player = this.current;
    if (this.items.has(capCardId)) return { ok: false, reason: 'That tip already holds an item' };
    if (!this.itemTargets(player).some((t) => t.cardId === capCardId)) {
      return { ok: false, reason: 'Items go on your own finished tentacle tips' };
    }

    let type = null;
    if (from === 'reserve') {
      if (index == null || !player.tokens[index]) return { ok: false, reason: 'No such token' };
      type = player.tokens.splice(index, 1)[0];
    } else {
      const i = player.hand.findIndex((c) => c.id === cardId && c.kind === 'item');
      if (i < 0) return { ok: false, reason: 'No such item card' };
      type = player.hand[i].item;
      player.hand.splice(i, 1);
      this.draw(player);
    }

    this.items.set(capCardId, { ownerId: player.id, type });
    this.say(`${player.name} sets a ${type.label} (x${type.multiplier}).`);
    if (this.config.items.placeCostsTurn === false) { this.emit(); return { ok: true }; }
    this.afterAction();
    return { ok: true };
  }

  /** Discard one card and redraw, for when nothing fits. */
  discard(cardId) {
    if (this.over) return { ok: false, reason: 'The game is over' };
    const player = this.current;
    const i = player.hand.findIndex((c) => c.id === cardId);
    if (i < 0) return { ok: false, reason: 'Not in hand' };
    player.hand.splice(i, 1);
    this.draw(player);
    this.say(`${player.name} discards.`);
    this.afterAction();
    return { ok: true };
  }

  skip() {
    if (this.over) return { ok: false, reason: 'The game is over' };
    this.say(`${this.current.name} passes.`);
    this.afterAction();
    return { ok: true };
  }

  // --- turn flow ----------------------------------------------------------
  afterAction() {
    this.checkEnd();
    if (!this.over) this.advance();
    this.emit();
  }

  advance() {
    for (let hop = 0; hop < this.players.length + 1; hop++) {
      this.turnIndex = (this.turnIndex + 1) % this.players.length;
      if (this.turnIndex === 0) this.round++;
      if (this.pendingEnd && this.turnIndex === this.endsAtIndex) { this.finish('Final turn played.'); return; }
      if (this.config.end.mode === 'fixedRounds' && this.round > this.config.end.roundsPerPlayer) {
        this.finish('Round limit reached.');
        return;
      }
      const p = this.current;
      if (p.hand.length || p.tokens.length) return;
      this.say(`${p.name} has nothing left to play.`);
    }
    this.finish('No one can play.');
  }

  checkEnd() {
    if (this.over || this.pendingEnd) return;
    const mode = this.config.end.mode;
    if (mode === 'allCapped') {
      const rows = scoreGame(this);
      const done = rows.find(octopusFinished);
      if (done) this.triggerEnd(`${done.name} has finished all eight tentacles.`);
    } else if (mode === 'decksExhausted') {
      const spent = this.players.every((p) => !p.deck.length && !p.hand.length);
      if (spent) this.triggerEnd('The decks are empty.');
    }
  }

  triggerEnd(reason) {
    this.say(reason);
    if (this.config.end.finalTurnForOthers && this.players.length > 1) {
      this.pendingEnd = true;
      this.endsAtIndex = this.turnIndex;
      this.say('Everyone else takes one last turn.');
    } else {
      this.finish(reason);
    }
  }

  finish(reason) {
    this.over = true;
    this.pendingEnd = false;
    this.say(`Game over - ${reason}`);
  }

  scores() { return scoreGame(this); }
}

export const createGame = (config) => new Game(config);
