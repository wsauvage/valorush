// Configuration §6 du cahier des charges — composition F validée par simulation.
// TOUT paramètre de jeu vit ici ; la logique (engine.ts) ne contient aucune valeur en dur.

export interface MysteryOutcomes {
  faillite_p: number;
  urssaf_p: number;
  gains: number[];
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

  MYSTERY_OUTCOMES: MysteryOutcomes;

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

  MYSTERY_OUTCOMES: {
    faillite_p: 0.08,
    urssaf_p: 0.12,
    gains: [1.4, 1.6, 1.8, 2.0, 2.2],
  },

  URSSAF_ALLOWS_CONTINUE: true,
  FIRST_ENVELOPE_SAFE: false,

  MAX_GAMES_PER_SESSION: 3,
  PROFILE_FROM_GAME: 1,
  PROFILE_MIN_ROUNDS: 2,
  PROFILE_MIN_DECISIONS: 4,

  SESSION_IDLE_TIMEOUT_SECONDS: 45,
  GIVE_MULTIPLIER: 1.0,
  BANK_YIELD_PCT: 0.1,

  COUNTDOWN_SECONDS: 3,
  INPUT_INCREMENT_PCT: 0.1,
};
