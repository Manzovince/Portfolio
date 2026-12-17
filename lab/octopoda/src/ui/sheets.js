import { itemGlyph } from '../render/glyphs.js';

export const sheet = (title, body, footer) => `
  <div class="sheet">
    <header><h2>${title}</h2></header>
    <div class="body">${body}</div>
    <footer>${footer}</footer>
  </div>`;

export const rulesSheet = () => sheet('How Octopoda works', `
  <div class="rules">
    <h4>The table</h4>
    <p>Every card is a transparent square with eight connection slots &mdash; two per edge. Your octopus head sits on the grid with all eight arms reaching out, two per side. Because a side carries two arms, you often need to <em>superpose</em> two cards on the same square to feed both.</p>
    <h4>Your turn</h4>
    <ul>
      <li>Pick a card, rotate it (<span class="kbd">R</span>) or mirror it (<span class="kbd">F</span>), place it, then draw back up.</li>
      <li>A card must sit next to cards already on the table and must join one of your own open arm ends. Colours never mix.</li>
      <li>Two cards can share a square as long as they do not claim the same slot.</li>
    </ul>
    <h4>Burrows</h4>
    <p>A rare burrow card swallows an arm. Once one is open, your next burrow card can be dropped <em>anywhere</em> on the grid &mdash; the tentacle surfaces there and carries on.</p>
    <h4>Items and stealing</h4>
    <p>Items sit on a finished tentacle tip and multiply that arm. Play a tentacle tip onto another octopus&rsquo;s item and you take it, to re-set on a tip of your own.</p>
    <h4>Scoring</h4>
    <ul>
      <li>Each finished arm scores <b>cards in the arm &times; its item multiplier</b>. Unfinished arms score nothing.</li>
      <li>Every <b>loop</b> &mdash; a tentacle curling back over a square it already crosses &mdash; adds a flat bonus.</li>
    </ul>
  </div>`, '<button class="ghostbtn primary" data-close>Close</button>');

export function finalSheet(rows) {
  const best = Math.max(...rows.map((r) => r.total));
  const body = `<table class="final">
    <thead><tr><th>Octopus</th><th>Arms</th><th>Loops</th><th>Arm pts</th><th>Loop pts</th><th>Total</th></tr></thead>
    <tbody>${rows.slice().sort((a, b) => b.total - a.total).map((r) => `
      <tr class="${r.total === best ? 'win' : ''}">
        <td class="name"><span class="dot" style="display:inline-block;background:${r.color};margin-right:7px"></span>${r.name}</td>
        <td>${r.completed} / 8</td><td>${r.loops}</td><td>${r.armPoints}</td><td>${r.loopPoints}</td>
        <td><b>${r.total}</b></td>
      </tr>`).join('')}</tbody></table>
    <p class="empty" style="margin-top:14px">Arm points are the cards in each finished tentacle multiplied by the item on its tip.</p>`;
  return sheet('Final count', body, '<button class="ghostbtn" data-close>Keep looking</button><button class="ghostbtn primary" data-newgame>New game</button>');
}

export const tokenChip = (type, index, selected) => `
  <button class="token ${selected ? 'sel' : ''}" data-token="${index}">
    <svg viewBox="0 0 24 24" width="17" height="17">${itemGlyph(type.key, '#3a534f', 12, 12, 24)}</svg>
    ${type.label} <b>x${type.multiplier}</b>
  </button>`;
