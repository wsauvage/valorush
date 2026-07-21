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

  /** Multiplicateur d'un Contrat selon le rang du Contrat ouvert dans la manche (§3 avenant v3).
   *  Le rang n'avance que sur les Contrats (sémantique validée par sim_v3_full.py). */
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

  COUNTDOWN_SECONDS: number;
  TRANSFER_STEP: number; // pas des sélecteurs Renflouer/Banquer (UI)
}

export const DEFAULT_CONFIG: GameConfig = {
  STARTING_CAPITAL: 10000,
  ROUND_SECONDS: 30,
  ROUNDS: 4,
  MELT_PER_SECOND: [250, 400, 550, 700],
  GRID_ROWS: 4,
  GRID_COLS: 4,
  ENVELOPES: 16,

  MULT_CURVE: [1.5, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200, 300, 500, 800, 1200],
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

  COUNTDOWN_SECONDS: 3,
  TRANSFER_STEP: 500,
};
