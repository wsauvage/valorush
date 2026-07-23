// Bot archétypal §12 — joue une partie complète avec EXACTEMENT le moteur du
// jeu. Déterministe : le hasard des décisions bot est seedé (mulberry32),
// comme le moteur. Sert au harnais de simulation ET aux fixtures des tests
// serveur (de vrais GameLogs, jamais de logs bricolés).

import { DEFAULT_CONFIG } from '../src/engine/config';
import { GameEngine } from '../src/engine/engine';
import { mulberry32 } from '../src/engine/rng';
import type { GameLog } from '../src/engine/types';

/** Cadence de décision des bots : 1 s par décision (même hypothèse que l'oracle Python). */
const DECISION_MS = 1000;

export interface BotGameResult {
  engine: GameEngine;
  log: GameLog;
}

export function playBotGame(opensTarget: number, cutProb: number, seed: number): BotGameResult {
  const engine = new GameEngine(DEFAULT_CONFIG, seed, ['A', 'B']);
  const rand = mulberry32(seed ^ 0x9e3779b9);
  let t = 0;
  engine.startGame(t);

  // garde-fou : une partie ne dure jamais plus de quelques minutes simulées
  const T_MAX = 10 * 60 * 1000;

  while (engine.state.phase !== 'GAME_OVER' && t < T_MAX) {
    t += DECISION_MS;
    engine.tick(t);
    const s = engine.state;

    if (s.phase === 'ROUND') {
      for (const p of s.players) {
        if (p.status !== 'active') continue;
        if (p.afterSetback && p.canStop && rand() < cutProb) {
          engine.stop(p.id, t);
          continue;
        }
        if (p.opensThisRound >= opensTarget && p.canStop) {
          engine.stop(p.id, t);
          continue;
        }
        const idx = p.grid.findIndex((c) => !c.opened);
        if (idx >= 0) engine.openEnvelope(p.id, idx, t);
      }
    } else if (s.phase === 'EVENT') {
      for (const p of s.players) {
        if (p.eventAnswered || !p.eventKey) continue;
        const choice = (['accept', 'negotiate', 'refuse'] as const)[Math.floor(rand() * 3)];
        engine.answerEvent(p.id, choice, t);
      }
    } else if (s.phase === 'ROUND_END') {
      for (const p of s.players) {
        if (p.ready) continue;
        if (p.status !== 'eliminated') {
          if (rand() < 0.5) {
            const items = ['rolex', 'seminaire', 'assurance', 'garantie'] as const;
            engine.setShopItem(p.id, items[Math.floor(rand() * 4)]);
          }
          const nextMelt = DEFAULT_CONFIG.MELT_PER_SECOND[s.round + 1] ?? 0;
          const buffer = nextMelt * 12 + DEFAULT_CONFIG.STARTING_CAPITAL * 0.5;
          const toBank = Math.max(0, engine.availableForTransfer(p.id) - buffer);
          if (toBank > 0) engine.adjustPending(p.id, 'bank', toBank);
        }
        engine.setReady(p.id, t);
      }
      t += DEFAULT_CONFIG.COUNTDOWN_SECONDS * 1000 + 100;
      engine.tick(t);
    }
  }

  return { engine, log: engine.toLog() };
}
