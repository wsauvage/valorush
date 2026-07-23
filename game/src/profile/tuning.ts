// Config de l'algo de profil ocean-1 (spec 2026-07-23). TOUT seuil/poids/ancre
// vit ici — jamais de valeur en dur dans metrics/ocean/duo. Les valeurs sont
// le point de départ de la spec, ajustées par le harnais sim:profiles.

export const AXIS_KEYS = ['O', 'C', 'E', 'A', 'N'] as const;
export type AxisKey = (typeof AXIS_KEYS)[number];

export type MetricKey =
  | 'noveltyRatio'    // O : Mystère choisie / occasions
  | 'bankRatio'       // C : banqué / trésoreries disponibles aux panneaux
  | 'latencyMedian'   // C : médiane des latences de décision (ms)
  | 'betConsistency'  // C : écart type des ouvertures par manche (inversé par l'ancre)
  | 'shopSafety'      // C : filet (1) vs bonus (0) vs rien (0.5)
  | 'assertiveness'   // E : négocier 1 / refuser 0.5 / accepter 0
  | 'riskPush'        // E : ouvertures moyennes par manche, corrigées du bonus
  | 'coopInitiative'  // E et A : part des panneaux où le joueur agit en premier
  | 'giveRatio'       // A : don / don égalisateur, plafonné à 1
  | 'shopMirror'      // A : achats pour l'associé (1) vs pour soi (0)
  | 'lossReaction'    // N : CONTINUER après revers / décisions après revers
  | 'pressureDelta'   // N : |ouvertures T3-T4 − ouvertures T1|
  | 'latencyVariance'; // N : coefficient de variation des latences

/** Projection (v − lo) / (hi − lo), clampée 0-1. lo > hi inverse l'échelle. */
export interface Anchor {
  lo: number;
  hi: number;
}

export interface AxisMetric {
  metric: MetricKey;
  weight: number;
}

export interface ProfileTuning {
  anchors: Record<MetricKey, Anchor>;
  axes: Record<AxisKey, AxisMetric[]>;
  /** Écart minimal (fraction du solde du plus riche) pour compter une occasion de don. */
  giveSignificantPct: number;
  /** Poids d'une occasion de réanimation dans la moyenne du giveRatio. */
  reviveWeight: number;
  /** Nb minimal de métriques présentes pour qu'un axe soit fiable. */
  minPresent: Record<AxisKey, number>;
  /** Métrique coeur : si absente, l'axe est « faible confiance » quoi qu'il arrive. */
  core: Partial<Record<AxisKey, MetricKey>>;
  /** Départage des extrémités égales (§3 spec : ordre de fiabilité). */
  tieBreakOrder: AxisKey[];
  duo: {
    twinMax: number;       // distance en dessous → Jumeaux
    oppositeMin: number;   // distance au-dessus → Opposés complémentaires
    initiativeGap: number; // écart de coopInitiative normalisée → Meneur et Pilier
    riskGap: number;       // écart de riskPush normalisée → Accélérateur et Frein
  };
}

export const DEFAULT_PROFILE_TUNING: ProfileTuning = {
  anchors: {
    noveltyRatio: { lo: 0, hi: 0.6 },
    bankRatio: { lo: 0, hi: 0.6 },
    latencyMedian: { lo: 800, hi: 5000 },
    betConsistency: { lo: 3, hi: 0 },
    shopSafety: { lo: 0, hi: 1 },
    assertiveness: { lo: 0, hi: 1 },
    riskPush: { lo: 2, hi: 8 },
    coopInitiative: { lo: 0, hi: 1 },
    giveRatio: { lo: 0, hi: 1 },
    shopMirror: { lo: 0, hi: 1 },
    lossReaction: { lo: 0, hi: 1 },
    pressureDelta: { lo: 0, hi: 4 },
    latencyVariance: { lo: 0.2, hi: 1.2 },
  },
  axes: {
    O: [{ metric: 'noveltyRatio', weight: 1 }],
    C: [
      { metric: 'bankRatio', weight: 0.35 },
      { metric: 'latencyMedian', weight: 0.25 },
      { metric: 'betConsistency', weight: 0.2 },
      { metric: 'shopSafety', weight: 0.2 },
    ],
    E: [
      { metric: 'assertiveness', weight: 0.5 },
      { metric: 'riskPush', weight: 0.35 },
      { metric: 'coopInitiative', weight: 0.15 },
    ],
    A: [
      { metric: 'giveRatio', weight: 0.5 },
      { metric: 'shopMirror', weight: 0.35 },
      { metric: 'coopInitiative', weight: 0.15 },
    ],
    N: [
      { metric: 'lossReaction', weight: 0.6 },
      { metric: 'pressureDelta', weight: 0.25 },
      { metric: 'latencyVariance', weight: 0.15 },
    ],
  },
  giveSignificantPct: 0.05,
  reviveWeight: 2,
  minPresent: { O: 1, C: 2, E: 2, A: 1, N: 2 },
  core: { N: 'lossReaction' },
  tieBreakOrder: ['C', 'A', 'E', 'O', 'N'],
  duo: { twinMax: 0.1, oppositeMin: 0.28, initiativeGap: 0.5, riskGap: 0.35 },
};
