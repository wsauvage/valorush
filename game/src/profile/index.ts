// Profil d'entrepreneur — STUB v0 (spec backend 2026-07-23).
// L'algo complet (§9 métriques + §10 mapping OCEAN, 20 archétypes) fera
// l'objet d'une spec dédiée ; chaque profil stocké porte algoVersion pour
// permettre le recalcul de toute la base quand l'algo évoluera.
// Module PARTAGÉ borne/serveur : aucun import DOM ici.

import type { GameLog, PlayerId } from '../engine/types';

export const PROFILE_ALGO_VERSION = 'stub-0';

export type StyleKey = 'fonceur' | 'batisseur-prudent' | 'stratege';

export interface ProfileMetrics {
  /** Ouvertures moyennes par manche jouée (proxy risk_push). */
  avgOpens: number;
  /** Part banquée : banqué / (banqué + dernière trésorerie connue) (proxy bank_ratio). */
  bankRatio: number;
}

export interface PlayerProfile {
  algoVersion: string;
  metrics: ProfileMetrics;
  styleKey: StyleKey;
}

export function computeProfile(log: GameLog, player: PlayerId): PlayerProfile {
  let opens = 0;
  let rounds = 0;
  let banked = 0;
  let lastTreasury = 0;
  for (const e of log.events) {
    if (e.t === 'round_start') rounds += 1;
    else if (e.t === 'open' && e.player === player) opens += 1;
    else if (e.t === 'transfer' && e.player === player && e.kind === 'bank') banked += e.amount;
    else if (e.t === 'round_end') lastTreasury = e.treasuries[player];
  }
  const avgOpens = rounds > 0 ? opens / rounds : 0;
  const bankRatio = banked + lastTreasury > 0 ? banked / (banked + lastTreasury) : 0;
  const styleKey: StyleKey = avgOpens >= 5 ? 'fonceur' : bankRatio >= 0.4 ? 'batisseur-prudent' : 'stratege';
  return { algoVersion: PROFILE_ALGO_VERSION, metrics: { avgOpens, bankRatio }, styleKey };
}
