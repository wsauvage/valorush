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

// Ancres/poids issus de la calibration sim:profiles (harnais §10, Task 11).
// Trois biais systémiques ont été corrigés par rapport aux valeurs de départ :
// - noveltyRatio et giveRatio : la quasi-totalité des bots (personas sans
//   preferMystery/givePolicy) affiche une valeur brute proche de 0 (ils ne
//   choisissent jamais la Mystère ni ne donnent par hasard), ce qui saturait
//   l'ancre [0, hi] et faisait ressortir O- ou A- pour presque tout le monde.
//   Les ancres sont élargies côté bas (lo négatif) pour recentrer ce
//   comportement "par défaut" autour de 0.5.
// - latencyMedian/betConsistency (axe C) : bankRatio a un signe incohérent
//   entre architecte (radin en banque) et sprinteur (banque tout, faute
//   d'achat boutique) — il est retiré de l'axe C. latencyMedian porte
//   l'essentiel du poids (ancre resserrée [500,2600] pour bien séparer les
//   trois cadences de décision 300/1000/2000/3000 ms utilisées par les
//   personas), complété par shopSafety (signal propre et non ambigu pour
//   l'architecte) et betConsistency (ancre resserrée à 1.8 pour amplifier
//   le signal).
// coopInitiative reste dans les axes E et A par fidélité à la spec, mais son
// poids est réduit : dans le harnais bot, le joueur d'indice 0 est toujours
// itéré en premier dans playBotGame, donc coopInitiative(joueur 0) vaut
// quasi-systématiquement 1 en auto-jeu (artefact de simulation, pas un vrai
// signal comportemental) — un poids élevé aurait ajouté un biais constant.
export const DEFAULT_PROFILE_TUNING: ProfileTuning = {
  anchors: {
    noveltyRatio: { lo: -0.5, hi: 0.6 },
    bankRatio: { lo: 0, hi: 0.6 },
    latencyMedian: { lo: 500, hi: 2600 },
    betConsistency: { lo: 1.8, hi: 0 },
    shopSafety: { lo: 0, hi: 1 },
    assertiveness: { lo: 0, hi: 1 },
    riskPush: { lo: 2, hi: 8 },
    coopInitiative: { lo: 0, hi: 1 },
    giveRatio: { lo: -1, hi: 1 },
    shopMirror: { lo: 0, hi: 1 },
    lossReaction: { lo: 0, hi: 0.85 },
    pressureDelta: { lo: 0, hi: 4 },
    latencyVariance: { lo: 0.2, hi: 1.2 },
  },
  axes: {
    O: [{ metric: 'noveltyRatio', weight: 1 }],
    C: [
      { metric: 'latencyMedian', weight: 0.74 },
      { metric: 'betConsistency', weight: 0.205 },
      { metric: 'shopSafety', weight: 0.055 },
    ],
    E: [
      { metric: 'assertiveness', weight: 0.61 },
      { metric: 'riskPush', weight: 0.18 },
      { metric: 'coopInitiative', weight: 0.21 },
    ],
    A: [
      { metric: 'giveRatio', weight: 0.35 },
      { metric: 'shopMirror', weight: 0.6 },
      { metric: 'coopInitiative', weight: 0.05 },
    ],
    N: [
      { metric: 'lossReaction', weight: 0.6 },
      { metric: 'pressureDelta', weight: 0.2 },
      { metric: 'latencyVariance', weight: 0.2 },
    ],
  },
  giveSignificantPct: 0.05,
  reviveWeight: 2,
  minPresent: { O: 1, C: 2, E: 2, A: 1, N: 2 },
  core: { N: 'lossReaction' },
  tieBreakOrder: ['C', 'A', 'E', 'O', 'N'],
  duo: { twinMax: 0.1, oppositeMin: 0.28, initiativeGap: 0.5, riskGap: 0.35 },
};
