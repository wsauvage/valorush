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

// Ancres/poids : point de départ de la spec, ajustés par le harnais
// sim:profiles (§10, Task 11 + reprise contrôleur). Philosophie de
// calibration : les ancres restent SÉMANTIQUES (un comportement franchement
// bas/haut pour un humain) — quand un persona bot sortait mal, on a d'abord
// humanisé le bot (latencyJitterMs, givePolicy varié) plutôt que de plier
// les ancres aux artefacts de simulation (cadence fixe, zéro don spontané).
// Écarts retenus vs valeurs de départ de la spec, et pourquoi :
// - lossReaction hi 0.85 (vs 1) : chasser 85 % du temps est déjà extrême,
//   le 100 % strict était quasi inatteignable sur peu de revers.
// - latencyMedian hi 4000 (vs 5000) : 4 s de médiane est déjà très délibéré
//   sur une partie de 4 minutes.
// - latencyVariance {0.15, 0.9} (vs {0.2, 1.2}) : les CV observés (bots
//   jittés ET plausibles humains) plafonnent vers 0.8-0.9.
// - betConsistency lo 2.5 (vs 3) : σ de 2.5 ouvertures/manche est déjà
//   franchement irrégulier sur une grille de 16.
// - pressureDelta hi 3 (vs 4) : ±3 ouvertures entre T1 et T3-T4 est déjà
//   une altération franche.
// - poids N 0.65 / 0.175 / 0.175 (vs 0.6 / 0.25 / 0.15) : lossReaction est
//   le coeur du signal N (§9.2) — le renforcer permet au chasseur de titrer
//   N+ malgré le bruit des autres axes, sans que les queues petites-séries
//   (1-2 revers par partie) ne volent trop de parties aux autres profils.
// - noveltyRatio lo -0.3 (vs 0) : le taux « indifférent » de choix de la
//   Mystère est le taux de chance (~1 enveloppe sur 10 disponibles, soit
//   ~10 %), pas 30 % — l'ancre basse négative place ce taux de base juste
//   sous le neutre : 10 % → 0.44, éviter systématiquement (0 %) → 0.33
//   (penche Artisan sans écraser les autres axes), la chercher (60 %+) → 1
//   (Explorateur).
export const DEFAULT_PROFILE_TUNING: ProfileTuning = {
  anchors: {
    noveltyRatio: { lo: -0.3, hi: 0.6 },
    bankRatio: { lo: 0, hi: 0.6 },
    latencyMedian: { lo: 800, hi: 4000 },
    betConsistency: { lo: 2.5, hi: 0 },
    shopSafety: { lo: 0, hi: 1 },
    assertiveness: { lo: 0, hi: 1 },
    riskPush: { lo: 2, hi: 8 },
    coopInitiative: { lo: 0, hi: 1 },
    giveRatio: { lo: 0, hi: 1 },
    shopMirror: { lo: 0, hi: 1 },
    lossReaction: { lo: 0, hi: 0.85 },
    pressureDelta: { lo: 0, hi: 3 },
    latencyVariance: { lo: 0.15, hi: 0.9 },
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
      { metric: 'lossReaction', weight: 0.65 },
      { metric: 'pressureDelta', weight: 0.175 },
      { metric: 'latencyVariance', weight: 0.175 },
    ],
  },
  giveSignificantPct: 0.05,
  reviveWeight: 2,
  // minPresent A relevé à 2 (calibration) : coopInitiative seule suffisait à
  // titrer Fédérateur quand don et boutique n'avaient pas eu d'occasion.
  minPresent: { O: 1, C: 2, E: 2, A: 2, N: 2 },
  core: { N: 'lossReaction' },
  tieBreakOrder: ['C', 'A', 'E', 'O', 'N'],
  duo: { twinMax: 0.1, oppositeMin: 0.28, initiativeGap: 0.5, riskGap: 0.35 },
};
