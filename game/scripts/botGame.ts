// Bot archétypal §12 — joue une partie complète avec EXACTEMENT le moteur du
// jeu. Déterministe : le hasard des décisions bot est seedé (mulberry32),
// comme le moteur. Sert au harnais de simulation ET aux fixtures des tests
// serveur (de vrais GameLogs, jamais de logs bricolés).

import { DEFAULT_CONFIG } from '../src/engine/config';
import { GameEngine } from '../src/engine/engine';
import { mulberry32 } from '../src/engine/rng';
import type { GameLog, PlayerId } from '../src/engine/types';

/** Cadence de décision des bots : 1 s par décision (même hypothèse que l'oracle Python). */
const DECISION_MS = 1000;

export interface BotGameResult {
  engine: GameEngine;
  log: GameLog;
}

/** Surcharges par joueur des paramètres bot — pilote la calibration ocean-1 (§10). */
export interface BotPersona {
  /** Surcharges par joueur des deux paramètres historiques (défaut : les arguments partagés). */
  opensTarget?: number;
  cutProb?: number;
  eventChoice?: 'accept' | 'negotiate' | 'refuse'; // défaut : aléatoire
  shopPolicy?: 'collab' | 'selfish' | 'safety' | 'none' | 'random'; // défaut random
  /** Fraction du don égalisateur versée quand le bot est le plus riche (0 = jamais). */
  givePolicy?: number;
  /** Ouvre la Mystère en priorité quand elle est disponible. */
  preferMystery?: boolean;
  /** Cadence de décision en ms (défaut 1000). */
  decisionMs?: number;
  /** Tempo erratique : délai aléatoire ajouté à chaque décision (0..jitter ms).
   *  Simule la fébrilité humaine (signal latencyVariance du N) que la cadence
   *  fixe des bots rend invisible. Consomme rand() — persona uniquement. */
  latencyJitterMs?: number;
  /** Appétit d'épargne (défaut 1 = comportement historique). < 1 : garde un
   *  matelas plus gros et ne banque qu'une fraction (radin en banque) ; > 1 :
   *  matelas réduit, capitalise tôt. Le « tout le surplus » systématique du
   *  bot écrasait le signal bankRatio. */
  bankPolicy?: number;
}

export function playBotGame(
  opensTarget: number,
  cutProb: number,
  seed: number,
  persona?: BotPersona,
  persona1?: BotPersona,
): BotGameResult {
  const engine = new GameEngine(DEFAULT_CONFIG, seed, ['A', 'B']);
  const rand = mulberry32(seed ^ 0x9e3779b9);
  let t = 0;
  engine.startGame(t);

  const P = (id: PlayerId): BotPersona => (id === 0 ? persona : (persona1 ?? persona)) ?? {};
  const stepMs = Math.min(P(0).decisionMs ?? DECISION_MS, P(1).decisionMs ?? DECISION_MS);
  const lastDecision: [number, number] = [0, 0];

  // garde-fou : une partie ne dure jamais plus de quelques minutes simulées
  const T_MAX = 10 * 60 * 1000;

  while (engine.state.phase !== 'GAME_OVER' && t < T_MAX) {
    t += stepMs;
    engine.tick(t);
    const s = engine.state;

    if (s.phase === 'ROUND') {
      for (const p of s.players) {
        if (p.status !== 'active') continue;
        const personaP = P(p.id);
        let decisionMs = personaP.decisionMs ?? DECISION_MS;
        if (personaP.latencyJitterMs) decisionMs += rand() * personaP.latencyJitterMs;
        if (t - lastDecision[p.id] < decisionMs) continue;
        lastDecision[p.id] = t;
        const effOpensTarget = personaP.opensTarget ?? opensTarget;
        const effCutProb = personaP.cutProb ?? cutProb;
        if (p.afterSetback && p.canStop && rand() < effCutProb) {
          engine.stop(p.id, t);
          continue;
        }
        if (p.opensThisRound >= effOpensTarget && p.canStop) {
          engine.stop(p.id, t);
          continue;
        }
        let idx = -1;
        if (personaP.preferMystery) {
          idx = p.grid.findIndex((c) => !c.opened && c.type === 'MYSTERE');
        }
        if (idx < 0) idx = p.grid.findIndex((c) => !c.opened);
        if (idx >= 0) engine.openEnvelope(p.id, idx, t);
      }
    } else if (s.phase === 'EVENT') {
      for (const p of s.players) {
        if (p.eventAnswered || !p.eventKey) continue;
        const choice =
          P(p.id).eventChoice ??
          (['accept', 'negotiate', 'refuse'] as const)[Math.floor(rand() * 3)];
        engine.answerEvent(p.id, choice, t);
      }
    } else if (s.phase === 'ROUND_END') {
      for (const p of s.players) {
        if (p.ready) continue;
        if (p.status !== 'eliminated') {
          const shopPolicy = P(p.id).shopPolicy;
          if (shopPolicy === 'collab') {
            engine.setShopItem(p.id, 'seminaire');
          } else if (shopPolicy === 'selfish') {
            engine.setShopItem(p.id, 'rolex');
          } else if (shopPolicy === 'safety') {
            engine.setShopItem(p.id, 'assurance');
          } else if (shopPolicy === 'none') {
            // pas d'achat
          } else if (rand() < 0.5) {
            const items = ['rolex', 'seminaire', 'assurance', 'garantie'] as const;
            engine.setShopItem(p.id, items[Math.floor(rand() * 4)]);
          }
          const givePolicy = P(p.id).givePolicy ?? 0;
          if (givePolicy > 0) {
            const partner = s.players[1 - p.id];
            const gap = s.players[p.id].treasury - partner.treasury;
            if (gap > 0) engine.adjustPending(p.id, 'give', givePolicy * (gap / 2));
          }
          const nextMelt = DEFAULT_CONFIG.MELT_PER_SECOND[s.round + 1] ?? 0;
          const buffer = nextMelt * 12 + DEFAULT_CONFIG.STARTING_CAPITAL * 0.5;
          const bp = P(p.id).bankPolicy ?? 1;
          const toBank =
            Math.max(0, engine.availableForTransfer(p.id) - buffer / bp) * Math.min(1, bp);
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
