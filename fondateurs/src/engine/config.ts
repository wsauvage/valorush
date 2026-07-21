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

  CONTRAT_MULT: number;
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
  ROUNDS: 3,
  MELT_PER_SECOND: [300, 600, 900],
  GRID_ROWS: 3,
  GRID_COLS: 4,
  ENVELOPES: 12,

  CONTRAT_MULT: 1.5,
  URSSAF_MULT: 0.5,

  FAILLITE_PER_ROUND: [1, 1, 1],
  URSSAF_PER_ROUND: [1, 2, 2],
  MYSTERY_PER_ROUND: [1, 1, 1],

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
