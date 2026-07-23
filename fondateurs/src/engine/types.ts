// Types du moteur + contrat JSON de sortie (log d'événements §9).
// Le moteur ne connaît ni le DOM, ni OCEAN, ni les classements : il reçoit
// { joueurs, config, seed } et émet un GameLog. Rien d'autre.

import type { EventChoice, GameConfig, ShopItem } from './config';

export type PlayerId = 0 | 1;

export type EnvelopeType = 'CONTRAT' | 'URSSAF' | 'FAILLITE' | 'MYSTERE';

export type EliminationCause = 'FAILLITE' | 'FONTE';

export type PlayerStatus = 'active' | 'stopped' | 'eliminated';

export type GamePhase = 'LOBBY' | 'COUNTDOWN' | 'ROUND' | 'EVENT' | 'ROUND_END' | 'GAME_OVER';

export interface EnvelopeCell {
  type: EnvelopeType;
  opened: boolean;
}

/** Résultat concret d'une ouverture (une Mystère se résout en l'un des trois autres effets). */
export interface OpenOutcome {
  /** Multiplicateur appliqué à la trésorerie (0 = faillite). */
  mult: number;
  fatal: boolean;
  /** Revers non fatal (URSSAF ou Mystère ×0,5) → déclenche le choix couper/chasser. */
  setback: boolean;
  /** §8 : pour une Mystère, la clé de l'événement nommé tiré. */
  mysteryKey?: string;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  treasury: number;
  /** € que ce joueur a personnellement mis en banque commune (affichage discret + score individuel). */
  bankContribution: number;
  status: PlayerStatus;
  eliminatedCause: EliminationCause | null;
  /** Manche (0-based) où le joueur a été éliminé, null si vivant. */
  eliminatedRound: number | null;
  grid: EnvelopeCell[];
  opensThisRound: number;
  /** Contrats ouverts dans la manche — rang courant sur la MULT_CURVE (§3 avenant v3). */
  contractsThisRound: number;
  roundEntryTreasury: number;
  /** STOP disponible seulement après ≥1 ouverture non fatale dans la manche (§5.4). */
  canStop: boolean;
  /** La dernière ouverture était un revers → la prochaine décision est un signal de résilience. */
  afterSetback: boolean;
  // Panneau de fin de manche : montants en attente, appliqués quand les DEUX sont Prêt.
  pendingBank: number;
  pendingGive: number;
  ready: boolean;
  // Phase EVENT (§9) : l'événement du joueur pour ce trimestre, null si aucun (éliminé).
  eventKey: string | null;
  eventAnswered: boolean;
  // §10 : item choisi dans le panneau (payé quand les deux sont Prêt), et effets
  // actifs pour LA manche en cours (posés au passage de trimestre, un trimestre max).
  pendingShopItem: ShopItem | null;
  /** Bonus sur les gains de Contrats cette manche (Rolex à soi + Séminaire de l'associé). */
  contractBonusPct: number;
  /** Filet de sécurité : montant de réanimation si chute à 0 cette manche (0 = aucun). */
  safetyNet: number;
}

export interface GameState {
  phase: GamePhase;
  /** Manche courante, 0-based. */
  round: number;
  bank: number;
  players: [PlayerState, PlayerState];
  /** Timestamp (ms, horloge du moteur) de fin du compte à rebours. */
  countdownEndsAt: number | null;
  endReason: 'completed' | 'double_elimination' | null;
}

// ---------------------------------------------------------------------------
// Log d'événements (§9) — le contrat de sortie du module jeu.
// Tous les timestamps sont en ms, relatifs au démarrage de la partie.
// ---------------------------------------------------------------------------

export type GameEvent =
  | { t: 'game_start'; ts: number; seed: number; names: [string, string]; startupName: string }
  | { t: 'round_start'; ts: number; round: number; entries: [number, number] }
  | {
      t: 'open';
      ts: number;
      round: number;
      player: PlayerId;
      index: number;
      type: EnvelopeType;
      /** Effet final (pour une Mystère : l'issue tirée). */
      mult: number;
      treasuryBefore: number;
      treasuryAfter: number;
      /** ms écoulées depuis que le choix (STOP/CONTINUER ou 1ᵉʳ open) était offert. */
      latencyMs: number;
      /** Une Mystère « ? » était disponible et n'a pas été choisie (signal O). */
      mysteryAvailableNotChosen: boolean;
      /** §8 : événement nommé tiré si l'enveloppe était une Mystère. */
      mysteryKey?: string;
      /** Cette ouverture suit un revers → CONTINUER = chasser (signal N). */
      afterSetback: boolean;
      opensSoFarThisRound: number;
    }
  | {
      t: 'stop';
      ts: number;
      round: number;
      player: PlayerId;
      opens: number;
      treasury: number;
      latencyMs: number;
      forced: boolean;
      /** STOP juste après un revers = couper ses pertes (signal N). */
      afterSetback: boolean;
    }
  | { t: 'eliminated'; ts: number; round: number; player: PlayerId; cause: EliminationCause }
  | { t: 'round_end'; ts: number; round: number; treasuries: [number, number]; bank: number }
  | {
      t: 'transfer';
      ts: number;
      round: number;
      player: PlayerId;
      kind: 'bank' | 'give';
      amount: number;
      /** Pour un don : le destinataire était à 0 → réanimation (signal A fort). */
      revives: boolean;
      /** Rang d'action dans le panneau (1 = a agi en premier — coop_initiative). */
      actionOrder: number;
      cancellations: number;
    }
  | { t: 'ready'; ts: number; round: number; player: PlayerId; order: 1 | 2 }
  /** §11 : rendement de la banque commune appliqué au passage de trimestre. */
  | { t: 'bank_yield'; ts: number; round: number; rate: number; bankBefore: number; bankAfter: number }
  /** v4 : double faillite mais banque commune non vide → partage 50/50, la partie continue. */
  | { t: 'bank_rescue'; ts: number; round: number; bankBefore: number; amountEach: number }
  /** §10 : achat en boutique (commité au passage de trimestre) — signal A (bénéficiaire) + C. */
  | {
      t: 'shop_buy';
      ts: number;
      round: number;
      player: PlayerId;
      item: ShopItem;
      price: number;
      /** Qui profite de l'effet (item miroir : soi ou l'associé). */
      beneficiary: PlayerId;
    }
  /** §10 : filet déclenché — le joueur est réanimé du montant payé au lieu d'être éliminé. */
  | { t: 'shop_save'; ts: number; round: number; player: PlayerId; cause: EliminationCause; amount: number }
  /** §9 : réponse à un événement d'assertivité — le signal E brut. */
  | {
      t: 'event_choice';
      ts: number;
      round: number;
      player: PlayerId;
      eventKey: string;
      /** Demande illégitime, en % du solde au moment de l'événement. */
      demandPct: number;
      choice: EventChoice;
      /** Perte subie en % du solde (0 si l'adversaire bluffait), déjà plafonnée. */
      lossPct: number;
      treasuryBefore: number;
      treasuryAfter: number;
      latencyMs: number;
    }
  | {
      t: 'game_over';
      ts: number;
      reason: 'completed' | 'double_elimination';
      individualScores: [number, number];
      teamScore: number;
      bank: number;
      survived: [boolean, boolean];
    };

/** Le fichier JSON produit par une partie — seule sortie du module jeu. */
export interface GameLog {
  version: 1;
  seed: number;
  startedAtEpochMs: number;
  config: GameConfig;
  names: [string, string];
  events: GameEvent[];
}
