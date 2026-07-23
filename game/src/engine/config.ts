// Configuration §6 du cahier des charges — composition F validée par simulation.
// TOUT paramètre de jeu vit ici ; la logique (engine.ts) ne contient aucune valeur en dur.

/** §8 : une issue nommée de l'enveloppe Mystère. mult s'applique à la trésorerie courante. */
export interface MysteryEvent {
  key: string;
  p: number;
  mult: number;
  /** Faillite immédiate (contrôle URSSAF surprise) — rare, ≈ une carte normale. */
  fatal?: boolean;
  /** Revers non fatal (≈ URSSAF) → déclenche le choix couper/chasser (signal N). */
  setback?: boolean;
}

/** §9 : un événement du pool — la demande (illégitime) en % du solde courant. */
export interface AssertEvent {
  key: string;
  demandPct: number;
}

export type EventChoice = 'accept' | 'negotiate' | 'refuse';

/** §10 : les 4 items de la boutique — deux paires miroir (moi / l'associé). */
export type ShopItem = 'rolex' | 'seminaire' | 'assurance' | 'garantie';

/** Issue possible d'une réponse : probabilité p, perte = factor × demande (plafonnée). */
export interface EventOutcome {
  p: number;
  factor: number;
}

export interface GameConfig {
  STARTING_CAPITAL: number;
  ROUND_SECONDS: number; // indicatif (pas de limite dure — décision de design validée)
  ROUNDS: number;
  MELT_PER_SECOND: number[];
  GRID_ROWS: number;
  GRID_COLS: number;
  ENVELOPES: number;

  /** §3 avenant v3, sémantique révisée au playtest du 21/07 : M_k = valorisation du trimestre
   *  (vs trésorerie d'ENTRÉE) atteinte par le k-ième Contrat de la manche. Le gain d'un contrat
   *  vaut (M_k − M_{k−1}) × entrée ; le rang n'avance que sur les Contrats. */
  MULT_CURVE: number[];
  URSSAF_MULT: number;

  FAILLITE_PER_ROUND: number[];
  URSSAF_PER_ROUND: number[];
  MYSTERY_PER_ROUND: number[];

  /** §8 : distribution des événements Mystère — probabilités sommant à 1, moyenne ~×1,5. */
  MYSTERY_EVENTS: MysteryEvent[];

  URSSAF_ALLOWS_CONTINUE: boolean;
  FIRST_ENVELOPE_SAFE: boolean;

  MAX_GAMES_PER_SESSION: number;
  PROFILE_FROM_GAME: number;
  PROFILE_MIN_ROUNDS: number;
  PROFILE_MIN_DECISIONS: number;

  SESSION_IDLE_TIMEOUT_SECONDS: number;
  GIVE_MULTIPLIER: number;
  /** §11 avenant v3 : rendement de la banque commune à chaque passage de trimestre. */
  BANK_YIELD_PCT: number;

  // ---- §9 : événements d'assertivité (fin de T1..T_EVENTS_PER_GAME) ----
  EVENT_POOL: AssertEvent[];
  /** Nombre d'événements par partie = manches concernées (fin de T1, T2, T3). */
  EVENTS_PER_GAME: number;
  /** Plafond de perte en % du solde — jamais létal, la mort reste le rôle de la Faillite. */
  EVENT_MAX_CONSEQUENCE_PCT: number;
  /** Distributions par réponse (perte = factor × demande, plafonnée). À calibrer :
   *  accept = perte sûre ; negotiate = moyenne, faible variance ; refuse = 0 ou contrecoup. */
  EVENT_OUTCOMES: Record<EventChoice, EventOutcome[]>;

  // ---- §10 : boutique d'investissement (phase d'allocation, effet le trimestre suivant) ----
  SHOP_ENABLED: boolean;
  /** Prix d'un item en % du solde courant, arrondi au millier. */
  SHOP_PRICE_PCT: number;
  /** Bonus sur les gains de Contrats — le MÊME pour Rolex et Séminaire (paire miroir pure). */
  SHOP_BONUS_PCT: number;

  COUNTDOWN_SECONDS: number;
  /** §7 avenant v3 : pas des sélecteurs Renflouer/Banquer = % du solde courant. */
  INPUT_INCREMENT_PCT: number;
}

/** Pas d'incrément d'un sélecteur (§7) : % du solde, arrondi à la centaine, plancher 100 €. */
export function transferStep(treasury: number, pct: number): number {
  return Math.max(100, Math.round((treasury * pct) / 100) * 100);
}

export const DEFAULT_CONFIG: GameConfig = {
  STARTING_CAPITAL: 10000,
  ROUND_SECONDS: 30,
  ROUNDS: 4,
  MELT_PER_SECOND: [250, 400, 550, 700],
  GRID_ROWS: 4,
  GRID_COLS: 4,
  ENVELOPES: 16,

  // Courbe K1 « plafond ×50 » (recalibrée playtest 21/07, oracle sim_v3b_entry_mult.py).
  // ×M = valorisation du trimestre vs entrée ; la courbe §13 d'origine, composée, explosait.
  MULT_CURVE: [1.5, 2, 3, 5, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 50],
  URSSAF_MULT: 0.5,

  FAILLITE_PER_ROUND: [1, 1, 1, 1],
  URSSAF_PER_ROUND: [1, 2, 2, 3],
  MYSTERY_PER_ROUND: [1, 1, 1, 1],

  // Recalibrée pour la sémantique v3 (playtest 21/07) : moyenne ×1,43, faillite 4 %
  // (≈ 1 carte normale sur 16) — l'ancienne 8 % était trop punitive face à la courbe K1.
  MYSTERY_EVENTS: [
    { key: 'concours', p: 0.22, mult: 2.0 },
    { key: 'presse', p: 0.22, mult: 1.8 },
    { key: 'subvention', p: 0.2, mult: 1.7 },
    { key: 'bug', p: 0.14, mult: 1.2 },
    { key: 'payeur', p: 0.09, mult: 0.5, setback: true },
    { key: 'prudhommes', p: 0.09, mult: 0.5, setback: true },
    { key: 'controle', p: 0.04, mult: 0, fatal: true },
  ],

  URSSAF_ALLOWS_CONTINUE: true,
  FIRST_ENVELOPE_SAFE: false,

  MAX_GAMES_PER_SESSION: 3,
  PROFILE_FROM_GAME: 1,
  PROFILE_MIN_ROUNDS: 2,
  PROFILE_MIN_DECISIONS: 4,

  SESSION_IDLE_TIMEOUT_SECONDS: 45,
  GIVE_MULTIPLIER: 1.0,
  BANK_YIELD_PCT: 0.1,

  EVENT_POOL: [
    { key: 'investisseur', demandPct: 0.15 },
    { key: 'tva', demandPct: 0.12 },
    { key: 'avis', demandPct: 0.08 },
    { key: 'freelance', demandPct: 0.12 },
    { key: 'comptable', demandPct: 0.1 },
  ],
  EVENTS_PER_GAME: 3,
  EVENT_MAX_CONSEQUENCE_PCT: 0.2,
  // EV ≈ demande × 1 / 0,76 / 0,76 : accepter reste la perte sûre, négocier lâche
  // souvent du lest, refuser est quitte ou double. Variances 0 < négo < refus.
  EVENT_OUTCOMES: {
    accept: [{ p: 1, factor: 1 }],
    negotiate: [
      { p: 0.6, factor: 0.6 },
      { p: 0.4, factor: 1.0 },
    ],
    refuse: [
      { p: 0.55, factor: 0 },
      { p: 0.25, factor: 1.5 },
      { p: 0.2, factor: 1.9 },
    ],
  },

  SHOP_ENABLED: true,
  SHOP_PRICE_PCT: 0.15,
  SHOP_BONUS_PCT: 0.15,

  COUNTDOWN_SECONDS: 3,
  INPUT_INCREMENT_PCT: 0.1,
};
