import { DEFAULT_CONFIG, ITEM_TYPES, clone } from '../config.js';
import { createGame } from '../core/game.js';
import { renderBoard } from '../render/board.js';
import { cardThumb } from '../render/card.js';
import { cellKey } from '../core/board.js';
import { openParams } from './params.js';
import { rulesSheet, finalSheet, tokenChip, sheet } from './sheets.js';

const STORE = 'octopoda.config.v3';
const KIND_LABEL = { arm1: 'Arm', arm2: 'Two arms', cap: 'Tip', hole: 'Burrow', item: 'Item' };

/** Fill anything a saved config is missing from the defaults, key by key. */
function merge(base, saved) {
  if (saved === undefined || saved === null) return clone(base);
  if (Array.isArray(base) || typeof base !== 'object') return saved;
  const out = clone(base);
  for (const key of Object.keys(base)) out[key] = merge(base[key], saved[key]);
  return out;
}

const loadConfig = () => {
  let config = clone(DEFAULT_CONFIG);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved) config = merge(DEFAULT_CONFIG, saved);
  } catch { /* corrupt or unavailable storage - fall back to defaults */ }
  // An item type saved by an older build may be missing fields.
  config.items.types = (config.items.types || []).map((t) => {
    const fallback = ITEM_TYPES.find((d) => d.key === t.key) || ITEM_TYPES[0];
    return { ...fallback, ...t, multiplier: Number(t.multiplier) || fallback.multiplier, count: Number(t.count) || 0 };
  });
  if (!config.items.types.length) config.items.types = clone(ITEM_TYPES);
  return config;
};
const saveConfig = (c) => { try { localStorage.setItem(STORE, JSON.stringify(c)); } catch { /* private mode */ } };

export function boot() {
  const $ = (id) => document.getElementById(id);
  const dom = {
    board: $('board'), side: $('side'), tray: $('tray'), turnbar: $('turnbar'),
    modal: $('modal'), toast: $('toast'), curtain: $('curtain'),
  };

  let config = loadConfig();
  let game = null;
  let sel = null;                 // selected hand card id
  let mode = 'card';              // 'card' | 'item'
  let pendingItem = null;         // { from, index, cardId, type }
  let hover = null;               // { x, y }
  let legal = new Set();
  let curtainUp = false;
  let finalShown = false;
  const orient = new Map();       // cardId -> { rot, flip }
  let view = { x: 0, y: 0, w: 100, h: 100 };

  const S = () => config.ui.cardSize;
  const orientOf = (id) => orient.get(id) || { rot: 0, flip: false };
  const selCard = () => (sel ? game.current.hand.find((c) => c.id === sel) : null);

  // ---------- lifecycle ----------
  function newGame() {
    closeSheet();
    game = createGame(config);
    game.subscribe(onGameChange);
    sel = null; mode = 'card'; pendingItem = null; hover = null;
    curtainUp = false; finalShown = false;
    orient.clear();
    fit();
    renderAll();
  }

  function onGameChange() {
    sel = null; mode = 'card'; pendingItem = null; legal = new Set();
    if (!game.over && config.ui.curtain && game.players.length > 1) curtainUp = true;
    renderAll();
    if (game.over && !finalShown) { finalShown = true; showFinal(); }
  }

  // ---------- view ----------
  function fit() {
    const s = S();
    const pad = s * 0.35;
    const z = Math.max(0.6, (config.ui.fitZoom || 100) / 100);
    const bw = game.board.cols * s;
    const bh = game.board.rows * s;
    const w = (bw + pad * 2) / z;
    const h = (bh + pad * 2) / z;
    view = { x: (bw - w) / 2, y: (bh - h) / 2, w, h };
  }
  function applyViewBox() {
    dom.board.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  }
  function zoomBy(factor, cx, cy) {
    const s = S();
    const minW = s * 4;
    const maxW = game.board.cols * s * 3;
    const w = Math.max(minW, Math.min(maxW, view.w * factor));
    const k = w / view.w;
    view = { x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k, w, h: view.h * k };
    applyViewBox();
  }

  function toBoard(evt) {
    const m = dom.board.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    return new DOMPoint(evt.clientX, evt.clientY).matrixTransform(m.inverse());
  }
  function cellAt(evt) {
    const p = toBoard(evt);
    const s = S();
    return { x: Math.floor(p.x / s), y: Math.floor(p.y / s) };
  }

  // ---------- rendering ----------
  function recomputeLegal() {
    const card = selCard();
    legal = new Set();
    if (!card || mode !== 'card' || !config.ui.showLegal || card.kind === 'item') return;
    const { rot, flip } = orientOf(card.id);
    for (const c of game.legalCellsFor(card, rot, flip)) legal.add(cellKey(c.x, c.y));
  }

  function renderAll() {
    recomputeLegal();
    renderBoardSvg();
    renderTurnbar();
    renderSide();
    renderTray();
    renderCurtain();
  }

  function renderBoardSvg() {
    const card = selCard();
    let ghost = null;
    if (card && mode === 'card' && hover && !curtainUp && !game.over) {
      const { rot, flip } = orientOf(card.id);
      ghost = { card, rot, flip, ok: game.evaluate(card, rot, flip, hover.x, hover.y).ok };
    }
    dom.board.innerHTML = renderBoard(game, {
      S: S(), legal, hover, ghost, mode,
      tips: mode === 'item' && !curtainUp ? game.itemTargets() : [],
    });
    applyViewBox();
  }

  function renderTurnbar() {
    if (game.over) {
      dom.turnbar.innerHTML = '<span class="muted">Game over</span>';
      return;
    }
    const p = game.current;
    dom.turnbar.innerHTML = `<span class="dot" style="background:${p.color}"></span>
      <span>${p.name}</span>
      <span class="muted">&middot; round ${game.round}${game.pendingEnd ? ' &middot; last turn' : ''}</span>`;
  }

  function renderSide() {
    const rows = game.scores();
    const scores = rows.map((r) => {
      const active = !game.over && game.current.id === r.playerId;
      const p = game.playerById(r.playerId);
      return `<div class="scorerow ${active ? 'active' : ''}">
        <span class="dot" style="background:${r.color}"></span>
        <span class="who">${r.name}
          <small>${r.completed}/8 arms &middot; ${r.loops} loop${r.loops === 1 ? '' : 's'} &middot; ${p.deck.length} in deck</small>
        </span>
        <span class="pts">${r.total}</span>
      </div>`;
    }).join('');

    dom.side.innerHTML = `
      <div class="panel"><h3>Reef</h3>${scores}</div>
      <div class="panel"><h3>Log</h3>
        <ul class="loglist">${game.log.slice(0, 24).map((l) => `<li>${l.text}</li>`).join('') || '<li class="empty">Nothing yet.</li>'}</ul>
      </div>`;
  }

  function renderTray() {
    if (game.over) {
      dom.tray.innerHTML = `<div class="trayside"><div class="traymeta">The tide is out. Final scores are in the side panel.</div>
        <div class="controls"><button class="ghostbtn primary" data-act="new">New game</button>
        <button class="ghostbtn" data-act="final">Show final count</button></div></div>`;
      return;
    }
    if (curtainUp) { dom.tray.innerHTML = '<div class="empty">Hand hidden &mdash; pass the table.</div>'; return; }

    const p = game.current;
    const card = selCard();
    const hand = p.hand.map((c, i) => `
      <button class="handcard ${c.id === sel ? 'sel' : ''}" data-card="${c.id}" title="${KIND_LABEL[c.kind] || c.kind}">
        ${cardThumb(c, orientOf(c.id).rot, orientOf(c.id).flip, 84)}
        <span class="idx">${i + 1}</span>
        <span class="kindtag">${KIND_LABEL[c.kind] || c.kind}</span>
      </button>`).join('') || '<span class="empty">Hand empty.</span>';

    // Item cards live in the hand; the chip row is the reserve of loose tokens.
    const targets = game.itemTargets(p).length;
    const tokenRow = p.tokens.length
      ? p.tokens.map((t, i) => tokenChip(t, i, mode === 'item' && pendingItem
          && pendingItem.from === 'reserve' && pendingItem.index === i)).join('')
      : '<span class="empty">No loose items held.</span>';

    let hint = '';
    if (mode === 'item' && pendingItem) {
      hint = targets
        ? `<div class="traymeta" style="color:var(--gold)">Setting ${pendingItem.type.label} &times;${pendingItem.type.multiplier} &mdash; click one of your finished tips.</div>`
        : '<div class="traymeta" style="color:var(--warn)">No finished tips yet &mdash; end a tentacle before setting an item.</div>';
    } else if (p.openHoleId && card && card.kind === 'hole') {
      hint = '<div class="traymeta" style="color:var(--sea-deep)">This burrow surfaces &mdash; place it anywhere on the grid.</div>';
    } else if (!game.canAct(p)) {
      hint = '<div class="traymeta" style="color:var(--warn)">Nothing in hand fits &mdash; discard and draw, or pass.</div>';
    }
    const orientable = card && card.kind !== 'item';

    dom.tray.innerHTML = `
      <div class="hand">${hand}</div>
      <div class="trayside">
        <div class="traymeta">${p.deck.length} card${p.deck.length === 1 ? '' : 's'} left in your deck${p.openHoleId ? ' &middot; a burrow is open' : ''}</div>
        ${hint}
        <div class="controls">
          <button class="ghostbtn" data-act="rot" ${orientable ? '' : 'disabled'}>Rotate <span class="kbd">R</span></button>
          <button class="ghostbtn" data-act="flip" ${orientable ? '' : 'disabled'}>Mirror <span class="kbd">F</span></button>
          <button class="ghostbtn" data-act="discard" ${card ? '' : 'disabled'}>Discard &amp; draw</button>
          <button class="ghostbtn" data-act="pass">Pass</button>
        </div>
      </div>
      <div class="trayside">
        <div class="traymeta">Items &mdash; ${targets} free tip${targets === 1 ? '' : 's'}</div>
        <div class="tokens">${tokenRow}</div>
      </div>`;
  }

  function renderCurtain() {
    if (!curtainUp || game.over) { dom.curtain.hidden = true; return; }
    const p = game.current;
    dom.curtain.hidden = false;
    dom.curtain.innerHTML = `<span class="dot" style="background:${p.color};width:20px;height:20px"></span>
      <h2>Pass the table to ${p.name}</h2>
      <button class="ghostbtn primary" data-act="reveal">I&rsquo;m ready</button>`;
  }

  let toastTimer = null;
  function toast(text) {
    dom.toast.textContent = text;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { dom.toast.hidden = true; }, 1900);
  }

  function showSheet(html, wire) {
    dom.modal.innerHTML = html;
    dom.modal.hidden = false;
    dom.modal.onclick = (e) => {
      if (e.target === dom.modal || e.target.closest('[data-close]')) closeSheet();
      else if (wire) wire(e);
    };
  }
  function closeSheet() { dom.modal.hidden = true; dom.modal.innerHTML = ''; dom.modal.onclick = null; }
  function showFinal() {
    showSheet(finalSheet(game.scores()), (e) => {
      if (e.target.closest('[data-newgame]')) { closeSheet(); newGame(); }
    });
  }

  // ---------- interaction ----------
  function selectCard(id) {
    const card = game.current.hand.find((c) => c.id === id);
    // An item card is played onto a finished tip, not onto the grid.
    if (card && card.kind === 'item') {
      const already = mode === 'item' && pendingItem && pendingItem.cardId === id;
      pickItem(already ? null : { from: 'hand', cardId: id, type: card.item }, id);
      return;
    }
    sel = sel === id ? null : id;
    mode = 'card'; pendingItem = null;
    renderAll();
  }

  /** Arm (or clear) the item about to be set on a tip. */
  function pickItem(descriptor, selectId = null) {
    if (!descriptor) { mode = 'card'; sel = null; pendingItem = null; renderAll(); return; }
    mode = 'item';
    sel = selectId;
    pendingItem = descriptor;
    renderAll();
    toast(game.itemTargets().length
      ? 'Choose one of your finished tentacle tips.'
      : 'No finished tips yet - end a tentacle first.');
  }

  function rotate(delta) {
    const card = selCard();
    if (!card || card.kind === 'item') return;
    const o = orientOf(card.id);
    orient.set(card.id, { rot: (o.rot + delta + 4) % 4, flip: o.flip });
    renderAll();
  }
  function mirror() {
    const card = selCard();
    if (!card || card.kind === 'item') return;
    const o = orientOf(card.id);
    orient.set(card.id, { rot: o.rot, flip: !o.flip });
    renderAll();
  }

  function tryPlace(cell) {
    const card = selCard();
    if (!card) { toast('Pick a card first.'); return; }
    const { rot, flip } = orientOf(card.id);
    const verdict = game.evaluate(card, rot, flip, cell.x, cell.y);
    if (!verdict.ok) { toast(verdict.reason); return; }
    game.playCard({ cardId: card.id, rot, flip, x: cell.x, y: cell.y });
  }

  function tryPlaceItem(cell) {
    if (!pendingItem) { toast('Pick an item first.'); return; }
    const tip = game.itemTargets().find((t) => t.x === cell.x && t.y === cell.y);
    if (!tip) { toast('Items go on one of your own finished tentacle tips.'); return; }
    const r = game.placeItem({
      from: pendingItem.from, index: pendingItem.index, cardId: pendingItem.cardId, capCardId: tip.cardId,
    });
    if (!r.ok) toast(r.reason);
    else if (config.items.placeCostsTurn === false) { mode = 'card'; sel = null; pendingItem = null; renderAll(); }
  }

  // board pointer: drag to pan, click to place
  let down = null;
  let dragging = false;
  dom.board.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, board: toBoard(e) };
    dragging = false;
    dom.board.setPointerCapture(e.pointerId);
  });
  dom.board.addEventListener('pointermove', (e) => {
    if (down && (e.buttons & 1)) {
      if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) {
        dragging = true;
        dom.board.classList.add('dragging');
      }
      if (dragging) {
        const now = toBoard(e);
        view.x -= now.x - down.board.x;
        view.y -= now.y - down.board.y;
        applyViewBox();
      }
      return;
    }
    if (curtainUp || game.over) return;
    const cell = cellAt(e);
    if (!hover || hover.x !== cell.x || hover.y !== cell.y) {
      hover = cell;
      renderBoardSvg();
    }
  });
  dom.board.addEventListener('pointerup', (e) => {
    dom.board.classList.remove('dragging');
    const wasDrag = dragging;
    down = null; dragging = false;
    if (wasDrag || curtainUp || game.over) return;
    const cell = cellAt(e);
    if (cell.x < 0 || cell.y < 0 || cell.x >= game.board.cols || cell.y >= game.board.rows) return;
    if (mode === 'item') tryPlaceItem(cell);
    else tryPlace(cell);
  });
  dom.board.addEventListener('pointerleave', () => { hover = null; renderBoardSvg(); });
  dom.board.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = toBoard(e);
    zoomBy(e.deltaY > 0 ? 1.12 : 1 / 1.12, p.x, p.y);
  }, { passive: false });

  dom.tray.addEventListener('click', (e) => {
    const cardBtn = e.target.closest('[data-card]');
    if (cardBtn) { selectCard(cardBtn.dataset.card); return; }
    const token = e.target.closest('[data-token]');
    if (token) {
      const index = Number(token.dataset.token);
      const already = mode === 'item' && pendingItem && pendingItem.from === 'reserve' && pendingItem.index === index;
      pickItem(already ? null : { from: 'reserve', index, type: game.current.tokens[index] });
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    switch (act.dataset.act) {
      case 'rot': rotate(1); break;
      case 'flip': mirror(); break;
      case 'discard': if (sel) game.discard(sel); break;
      case 'pass': game.skip(); break;
      case 'new': newGame(); break;
      case 'final': showFinal(); break;
      default: break;
    }
  });

  dom.curtain.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="reveal"]')) { curtainUp = false; renderAll(); }
  });

  document.querySelector('.zoom').addEventListener('click', (e) => {
    const b = e.target.closest('[data-zoom]');
    if (!b) return;
    const cx = view.x + view.w / 2;
    const cy = view.y + view.h / 2;
    if (b.dataset.zoom === 'in') zoomBy(1 / 1.25, cx, cy);
    else if (b.dataset.zoom === 'out') zoomBy(1.25, cx, cy);
    else { fit(); applyViewBox(); }
  });

  $('btn-new').addEventListener('click', newGame);
  $('btn-help').addEventListener('click', () => showSheet(rulesSheet()));
  $('btn-params').addEventListener('click', () => openParams(dom.modal, config, {
    onApply: (next, restart) => {
      config = next;
      saveConfig(config);
      if (restart) newGame();
      else { fit(); renderAll(); }
    },
  }));

  window.addEventListener('keydown', (e) => {
    if (!dom.modal.hidden || curtainUp) return;
    if (e.target.matches('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'r') { rotate(e.shiftKey ? -1 : 1); e.preventDefault(); }
    else if (k === 'f') { mirror(); e.preventDefault(); }
    else if (k === 'escape') { sel = null; mode = 'card'; pendingItem = null; renderAll(); }
    else if (k >= '1' && k <= '9') {
      const card = game.current.hand[Number(k) - 1];
      if (card) selectCard(card.id);
    }
  });

  window.addEventListener('resize', () => applyViewBox());

  // Handle for tinkering from the console: octopoda.game, octopoda.config, ...
  window.octopoda = {
    get game() { return game; },
    get config() { return config; },
    newGame, render: renderAll, fit,
  };

  newGame();
}
