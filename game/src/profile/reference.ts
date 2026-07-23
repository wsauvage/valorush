// Sélection de la partie de référence (§8) : partie 1 = réaction à l'instinct,
// repli si elle manque de matière. La même partie sert aux DEUX joueurs.

import type { GameConfig } from '../engine/config';
import type { GameLog, PlayerId } from '../engine/types';

function roundsReached(log: GameLog): number {
  return log.events.filter((e) => e.t === 'round_start').length;
}

function decisions(log: GameLog, player: PlayerId): number {
  return log.events.filter(
    (e) =>
      ('player' in e && e.player === player) &&
      (e.t === 'open' || (e.t === 'stop' && !e.forced) || e.t === 'event_choice' || e.t === 'transfer'),
  ).length;
}

function eligible(log: GameLog, cfg: GameConfig): boolean {
  return (
    roundsReached(log) >= cfg.PROFILE_MIN_ROUNDS &&
    Math.max(decisions(log, 0), decisions(log, 1)) >= cfg.PROFILE_MIN_DECISIONS
  );
}

export function selectReferenceGame(logs: GameLog[], cfg: GameConfig): number {
  if (logs.length === 0) throw new Error('selectReferenceGame: aucune partie');
  const start = Math.max(0, cfg.PROFILE_FROM_GAME - 1);
  for (let i = start; i < logs.length; i++) if (eligible(logs[i], cfg)) return i;
  let best = 0;
  const completeness = (i: number): [number, number] => [
    roundsReached(logs[i]),
    decisions(logs[i], 0) + decisions(logs[i], 1),
  ];
  for (let i = 1; i < logs.length; i++) {
    const [br, bd] = completeness(best);
    const [r, d] = completeness(i);
    if (r > br || (r === br && d > bd)) best = i;
  }
  return best;
}
