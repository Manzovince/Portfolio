import { traceOctopus } from './trace.js';

/**
 * Arm score = cards in the arm x item multiplier on its tip.
 * Loops add a flat bonus each. Unfinished arms score nothing.
 */
export function scoreGame(game) {
  const { board, config } = game;
  return game.players.map((player) => {
    const head = game.heads.find((h) => h.playerId === player.id);
    const arms = head ? traceOctopus(board, head) : [];
    const rows = [];
    let armPoints = 0;
    let loops = 0;
    let resolvedPorts = 0;
    let completed = 0;

    for (const arm of arms) {
      loops += arm.loops;
      const scoring = arm.status === 'capped' || (arm.status === 'closed' && config.scoring.closedArmScores);
      if (!scoring) {
        rows.push({ startPort: arm.startPort, status: arm.status, length: arm.length, multiplier: 0, points: 0, loops: arm.loops });
        continue;
      }
      resolvedPorts += arm.portsUsed;
      completed++;
      let length = arm.length;
      if (arm.status === 'capped' && !config.scoring.countCapInLength) length = Math.max(0, length - 1);

      const item = arm.tip ? game.items.get(arm.tip.cardId) : null;
      const usable = item && item.ownerId === player.id ? item : null;
      const multiplier = usable ? usable.type.multiplier : 1;
      const points = length * multiplier;
      armPoints += points;
      rows.push({
        startPort: arm.startPort,
        status: arm.status,
        length,
        multiplier,
        item: usable ? usable.type : null,
        points,
        loops: arm.loops,
      });
    }

    const loopPoints = loops * config.scoring.loopBonus;
    return {
      playerId: player.id,
      name: player.name,
      color: player.color,
      arms: rows,
      completed,
      resolvedPorts,
      loops,
      armPoints,
      loopPoints,
      total: armPoints + loopPoints,
    };
  });
}

/** True when every one of this octopus's eight head ports is finished. */
export const octopusFinished = (scoreRow) => scoreRow.resolvedPorts >= 8;
