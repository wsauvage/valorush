// Moteur de règles FONDATEURS — pur TypeScript, zéro dépendance, zéro DOM.
// Le temps est injecté (tick/actions reçoivent `now` en ms) : le même moteur
// tourne en temps réel dans l'UI et en temps simulé dans le harnais (§12).

import type { EventChoice, GameConfig, ShopItem } from './config';
import { mulberry32, shuffleInPlace, type Rng } from './rng';
import type {
  EliminationCause,
  EnvelopeCell,
  EnvelopeType,
  GameEvent,
  GameLog,
  GameState,
  OpenOutcome,
  PlayerId,
  PlayerState,
} from './types';

export class GameEngine {
  readonly cfg: GameConfig;
  readonly state: GameState;
  readonly events: GameEvent[] = [];
  readonly seed: number;
  readonly startupName: string;

  private rng: Rng;
  private startedAt: number | null = null;
  private startedAtEpochMs = 0;
  private lastTick: number | null = null;
  /** Instant où le choix courant (ouvrir/STOP) a été offert à chaque joueur — pour la latence de décision. */
  private choiceOfferedAt: [number, number] = [0, 0];
  /** Compteur d'actions dans le panneau de fin de manche (qui agit en premier). */
  private panelActionCount = 0;
  private panelCancellations: [number, number] = [0, 0];
  /** §9 : séquence d'événements de chaque joueur (tirée au démarrage, un par trimestre T1-T3). */
  private eventSeq: [string[], string[]] = [[], []];

  constructor(cfg: GameConfig, seed: number, names: [string, string], startupName = '') {
    this.cfg = cfg;
    this.seed = seed;
    this.startupName = startupName;
    this.rng = mulberry32(seed);
    this.state = {
      phase: 'LOBBY',
      round: 0,
      bank: 0,
      players: [this.makePlayer(0, names[0]), this.makePlayer(1, names[1])],
      countdownEndsAt: null,
      endReason: null,
    };
  }

  private makePlayer(id: PlayerId, name: string): PlayerState {
    return {
      id,
      name,
      treasury: this.cfg.STARTING_CAPITAL,
      bankContribution: 0,
      status: 'active',
      eliminatedCause: null,
      eliminatedRound: null,
      grid: [],
      opensThisRound: 0,
      contractsThisRound: 0,
      roundEntryTreasury: this.cfg.STARTING_CAPITAL,
      canStop: false,
      afterSetback: false,
      pendingBank: 0,
      pendingGive: 0,
      ready: false,
      eventKey: null,
      eventAnswered: false,
      pendingShopItem: null,
      contractBonusPct: 0,
      safetyNet: 0,
    };
  }

  // ------------------------------------------------------------- scores §5.2

  individualScore(id: PlayerId): number {
    const p = this.state.players[id];
    return p.bankContribution + p.treasury;
  }

  teamScore(): number {
    return this.state.bank + this.state.players[0].treasury + this.state.players[1].treasury;
  }

  // ------------------------------------------------------------------ cycle

  startGame(now: number): void {
    if (this.state.phase !== 'LOBBY') return;
    this.startedAt = now;
    this.startedAtEpochMs = Date.now();
    // §9 : chacun tire sa séquence d'événements (EVENTS_PER_GAME parmi le pool, sans remise)
    for (const p of this.state.players) {
      const keys = this.cfg.EVENT_POOL.map((e) => e.key);
      shuffleInPlace(keys, this.rng);
      this.eventSeq[p.id] = keys.slice(0, this.cfg.EVENTS_PER_GAME);
    }
    this.log({ t: 'game_start', ts: 0, seed: this.seed, names: [this.state.players[0].name, this.state.players[1].name], startupName: this.startupName });
    this.beginCountdown(now);
  }

  private beginCountdown(now: number): void {
    this.state.phase = 'COUNTDOWN';
    this.state.countdownEndsAt = now + this.cfg.COUNTDOWN_SECONDS * 1000;
  }

  private startRound(now: number): void {
    const s = this.state;
    s.phase = 'ROUND';
    s.countdownEndsAt = null;
    this.lastTick = now;
    for (const p of s.players) {
      if (p.status === 'eliminated') continue; // spectateur toute la manche
      p.status = 'active';
      p.grid = this.buildGrid(s.round);
      p.opensThisRound = 0;
      p.contractsThisRound = 0;
      p.roundEntryTreasury = p.treasury;
      p.canStop = false;
      p.afterSetback = false;
      this.choiceOfferedAt[p.id] = now;
      // Entré à 0 (a tout donné/banqué) → éliminé immédiatement par la fonte.
      if (p.treasury <= 0) this.eliminate(p, 'FONTE', now);
    }
    this.log({
      t: 'round_start',
      ts: this.rel(now),
      round: s.round,
      entries: [s.players[0].treasury, s.players[1].treasury],
    });
    this.checkRoundOver(now);
  }

  private buildGrid(round: number): EnvelopeCell[] {
    const c = this.cfg;
    const types: EnvelopeType[] = [
      ...Array<EnvelopeType>(c.FAILLITE_PER_ROUND[round]).fill('FAILLITE'),
      ...Array<EnvelopeType>(c.URSSAF_PER_ROUND[round]).fill('URSSAF'),
      ...Array<EnvelopeType>(c.MYSTERY_PER_ROUND[round]).fill('MYSTERE'),
    ];
    while (types.length < c.ENVELOPES) types.push('CONTRAT');
    shuffleInPlace(types, this.rng);
    return types.map((type) => ({ type, opened: false }));
  }

  /** À appeler en continu (rAF côté UI, pas de temps simulé côté harnais). Gère fonte + transitions. */
  tick(now: number): void {
    const s = this.state;
    if (s.phase === 'COUNTDOWN' && s.countdownEndsAt !== null && now >= s.countdownEndsAt) {
      this.startRound(s.countdownEndsAt);
      // poursuit le tick sur le temps restant après le début de manche
    }
    if (s.phase !== 'ROUND') {
      this.lastTick = now;
      return;
    }
    const dt = this.lastTick === null ? 0 : (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (dt <= 0) return;
    const melt = this.cfg.MELT_PER_SECOND[s.round];
    for (const p of s.players) {
      if (p.status !== 'active') continue; // STOP ou éliminé → fonte gelée (§5.3)
      p.treasury -= melt * dt;
      if (p.treasury <= 0) {
        p.treasury = 0;
        this.eliminate(p, 'FONTE', now);
      }
    }
    this.checkRoundOver(now);
  }

  // ---------------------------------------------------------------- actions

  /** Taper une enveloppe. Retourne l'issue (pour le feedback UI) ou null si l'action est invalide. */
  openEnvelope(id: PlayerId, index: number, now: number): OpenOutcome | null {
    const s = this.state;
    const p = s.players[id];
    if (s.phase !== 'ROUND' || p.status !== 'active') return null;
    const cell = p.grid[index];
    if (!cell || cell.opened) return null;

    this.tick(now); // applique la fonte jusqu'à l'instant du tap
    if (p.status !== 'active') return null; // mort de fonte à cet instant précis

    cell.opened = true;
    const before = p.treasury;
    const outcome = this.resolveOutcome(cell.type, p);
    const mysteryAvailable =
      cell.type !== 'MYSTERE' && p.grid.some((c) => !c.opened && c.type === 'MYSTERE');
    const wasAfterSetback = p.afterSetback;

    if (cell.type === 'CONTRAT') {
      // §3 (décision playtest 21/07) : le contrat n°k amène la valorisation du
      // trimestre vers ×M_k de l'ENTRÉE — gain additif (M_k − M_{k−1}) × entrée,
      // pas de composition sur la trésorerie courante (elle explosait).
      // §10 : bonus Rolex/Séminaire sur les gains de Contrats de la manche.
      const gain = this.contractDelta(p.contractsThisRound) * p.roundEntryTreasury;
      p.treasury = before + gain * (1 + p.contractBonusPct);
      p.contractsThisRound += 1;
    } else {
      p.treasury = before * outcome.mult;
    }
    p.opensThisRound += 1;

    this.log({
      t: 'open',
      ts: this.rel(now),
      round: s.round,
      player: id,
      index,
      type: cell.type,
      mult: outcome.mult,
      mysteryKey: outcome.mysteryKey,
      treasuryBefore: before,
      treasuryAfter: p.treasury,
      latencyMs: now - this.choiceOfferedAt[id],
      mysteryAvailableNotChosen: mysteryAvailable,
      afterSetback: wasAfterSetback,
      opensSoFarThisRound: p.opensThisRound,
    });

    if (outcome.fatal) {
      p.treasury = 0;
      this.eliminate(p, 'FAILLITE', now); // un filet §10 peut le sauver → reste actif
    }
    if (p.status === 'active') {
      p.canStop = true;
      p.afterSetback = outcome.fatal ? true : outcome.setback; // sauvé par le filet = revers
      this.choiceOfferedAt[id] = now;
      // Plus aucune enveloppe jouable (il ne reste que des Faillites certaines) → STOP forcé (§5.4).
      if (!p.grid.some((c) => !c.opened && c.type !== 'FAILLITE')) {
        this.stop(id, now, true);
      }
    }
    this.checkRoundOver(now);
    return outcome;
  }

  /** ×M (vs entrée de trimestre) atteint par le prochain Contrat — affichage et log. */
  contractMult(id: PlayerId): number {
    const curve = this.cfg.MULT_CURVE;
    return curve[Math.min(this.state.players[id].contractsThisRound, curve.length - 1)];
  }

  /** Gain du contrat de rang k (0-based), en multiples de l'entrée de trimestre :
   *  M_k − M_{k−1} (avec M_{−1} = 1) ; au-delà de la courbe, le dernier palier se répète. */
  private contractDelta(k: number): number {
    const c = this.cfg.MULT_CURVE;
    if (k < c.length) return c[k] - (k === 0 ? 1 : c[k - 1]);
    return c.length >= 2 ? c[c.length - 1] - c[c.length - 2] : c[0] - 1;
  }

  private resolveOutcome(type: EnvelopeType, p: PlayerState): OpenOutcome {
    const c = this.cfg;
    switch (type) {
      case 'CONTRAT':
        return { mult: this.contractMult(p.id), fatal: false, setback: false };
      case 'URSSAF':
        return { mult: c.URSSAF_MULT, fatal: false, setback: true };
      case 'FAILLITE':
        return { mult: 0, fatal: true, setback: false };
      case 'MYSTERE': {
        // §8 : tirage d'un événement nommé dans la distribution configurée
        let r = this.rng();
        let ev = c.MYSTERY_EVENTS[c.MYSTERY_EVENTS.length - 1];
        for (const e of c.MYSTERY_EVENTS) {
          if (r < e.p) {
            ev = e;
            break;
          }
          r -= e.p;
        }
        return { mult: ev.mult, fatal: !!ev.fatal, setback: !!ev.setback, mysteryKey: ev.key };
      }
    }
  }

  stop(id: PlayerId, now: number, forced = false): void {
    const s = this.state;
    const p = s.players[id];
    if (s.phase !== 'ROUND' || p.status !== 'active' || (!p.canStop && !forced)) return;
    this.tick(now);
    if (p.status !== 'active') return;
    p.status = 'stopped'; // fonte gelée jusqu'à la fin de la manche (§5.3)
    this.log({
      t: 'stop',
      ts: this.rel(now),
      round: s.round,
      player: id,
      opens: p.opensThisRound,
      treasury: p.treasury,
      latencyMs: now - this.choiceOfferedAt[id],
      forced,
      afterSetback: p.afterSetback,
    });
    this.checkRoundOver(now);
  }

  private eliminate(p: PlayerState, cause: EliminationCause, now: number): void {
    // §10 : filet de sécurité (Assurance/Garantie) — réanimé du montant payé, une seule fois.
    if (p.safetyNet > 0) {
      const amount = p.safetyNet;
      p.safetyNet = 0;
      p.treasury = amount;
      this.log({ t: 'shop_save', ts: this.rel(now), round: this.state.round, player: p.id, cause, amount });
      return;
    }
    p.status = 'eliminated';
    p.eliminatedCause = cause;
    p.eliminatedRound = this.state.round;
    p.canStop = false;
    this.log({ t: 'eliminated', ts: this.rel(now), round: this.state.round, player: p.id, cause });
  }

  // ------------------------------------------------- fin de manche & panneau

  /** Un joueur a « fini la manche » s'il a stoppé ou s'il est éliminé (y compris avant la manche). */
  private checkRoundOver(now: number): void {
    const s = this.state;
    if (s.phase !== 'ROUND') return;
    if (s.players.some((p) => p.status === 'active')) return;

    this.log({
      t: 'round_end',
      ts: this.rel(now),
      round: s.round,
      treasuries: [s.players[0].treasury, s.players[1].treasury],
      bank: s.bank,
    });

    const bothDead = s.players.every((p) => p.status === 'eliminated');
    const lastRound = s.round >= this.cfg.ROUNDS - 1;
    if (bothDead && (s.bank <= 0 || lastRound)) {
      // Vraie fin sur double faillite : plus de filet (banque vide), ou dernier
      // trimestre (rien à continuer — la banque compte au pro-rata dans les scores).
      this.endGame(now, 'double_elimination');
    } else if (bothDead) {
      this.bankRescue(now);
    } else if (lastRound) {
      this.endGame(now, 'completed');
    } else if (s.round < this.cfg.EVENTS_PER_GAME) {
      this.beginEventPhase(now);
    } else {
      this.beginRoundEnd();
    }
  }

  /** v4 : les deux associés ruinés mais la banque commune n'est pas vide →
   *  partage 50/50 sur les comptes courants, réanimation, la partie continue.
   *  Le coup dur §9 est sauté : sauvetage → panneau directement (spec 23/07). */
  private bankRescue(now: number): void {
    const s = this.state;
    const bankBefore = s.bank;
    const amountEach = bankBefore / 2;
    for (const p of s.players) {
      p.treasury += amountEach;
      p.bankContribution = 0; // l'argent est sur les comptes courants — sans remise à zéro il compterait double au score
      p.status = 'stopped'; // même mécanisme que la réanimation par don : redevient actif au trimestre suivant
      p.eliminatedCause = null;
      p.eliminatedRound = null;
    }
    s.bank = 0;
    this.log({ t: 'bank_rescue', ts: this.rel(now), round: s.round, bankBefore, amountEach });
    this.beginRoundEnd();
  }

  // ------------------------------------------------- événements d'assertivité §9

  private beginEventPhase(now: number): void {
    const s = this.state;
    s.phase = 'EVENT';
    for (const p of s.players) {
      if (p.status === 'eliminated') {
        p.eventKey = null;
        p.eventAnswered = true; // pas de solde, pas de demande
      } else {
        p.eventKey = this.eventSeq[p.id][s.round] ?? null;
        p.eventAnswered = p.eventKey === null;
        this.choiceOfferedAt[p.id] = now;
      }
    }
    // Pool trop petit ou séquence vide : personne n'a d'événement → allocation directe.
    if (s.players.every((p) => p.eventAnswered)) this.beginRoundEnd();
  }

  answerEvent(id: PlayerId, choice: EventChoice, now: number): void {
    const s = this.state;
    const p = s.players[id];
    if (s.phase !== 'EVENT' || p.eventAnswered || p.eventKey === null) return;
    const demandPct = this.cfg.EVENT_POOL.find((e) => e.key === p.eventKey)?.demandPct ?? 0;
    const outcomes = this.cfg.EVENT_OUTCOMES[choice];
    let r = this.rng();
    let factor = outcomes[outcomes.length - 1].factor;
    for (const o of outcomes) {
      if (r < o.p) {
        factor = o.factor;
        break;
      }
      r -= o.p;
    }
    const lossPct = Math.min(factor * demandPct, this.cfg.EVENT_MAX_CONSEQUENCE_PCT);
    const before = p.treasury;
    p.treasury = before * (1 - lossPct);
    p.eventAnswered = true;
    this.log({
      t: 'event_choice',
      ts: this.rel(now),
      round: s.round,
      player: id,
      eventKey: p.eventKey,
      demandPct,
      choice,
      lossPct,
      treasuryBefore: before,
      treasuryAfter: p.treasury,
      latencyMs: now - this.choiceOfferedAt[id],
    });
    if (s.players.every((q) => q.eventAnswered)) this.beginRoundEnd();
  }

  private beginRoundEnd(): void {
    const s = this.state;
    s.phase = 'ROUND_END';
    this.panelActionCount = 0;
    this.panelCancellations = [0, 0];
    for (const p of s.players) {
      p.pendingBank = 0;
      p.pendingGive = 0;
      p.ready = false;
      p.eventKey = null;
    }
  }

  /** Montant encore transférable par le joueur dans le panneau (achat boutique déduit). */
  availableForTransfer(id: PlayerId): number {
    const p = this.state.players[id];
    const shopCost = p.pendingShopItem ? this.shopPrice(id) : 0;
    return Math.max(0, p.treasury - p.pendingBank - p.pendingGive - shopCost);
  }

  /** §10 : prix d'un item = % du solde courant, arrondi au millier (plancher 1 000 €). */
  shopPrice(id: PlayerId): number {
    const p = this.state.players[id];
    return Math.max(1000, Math.round((p.treasury * this.cfg.SHOP_PRICE_PCT) / 1000) * 1000);
  }

  /** Choisir un item (ou null pour annuler) — un seul, remplacé au re-tap. */
  setShopItem(id: PlayerId, item: ShopItem | null): void {
    const s = this.state;
    const p = s.players[id];
    if (s.phase !== 'ROUND_END' || p.status === 'eliminated' || p.ready || !this.cfg.SHOP_ENABLED) return;
    if (item !== null && this.shopPrice(id) > p.treasury - p.pendingBank - p.pendingGive) return;
    p.pendingShopItem = item;
  }

  adjustPending(id: PlayerId, kind: 'bank' | 'give', delta: number): void {
    const s = this.state;
    const p = s.players[id];
    if (s.phase !== 'ROUND_END' || p.status === 'eliminated' || p.ready) return;
    const key = kind === 'bank' ? 'pendingBank' : 'pendingGive';
    const max = p[key] + this.availableForTransfer(id);
    const next = Math.min(max, Math.max(0, p[key] + delta));
    if (next < p[key]) this.panelCancellations[id] += 1;
    p[key] = next;
  }

  setReady(id: PlayerId, now: number): void {
    const s = this.state;
    const p = s.players[id];
    if (s.phase !== 'ROUND_END' || p.ready) return;
    p.ready = true;
    const order = s.players.filter((q) => q.ready).length as 1 | 2;
    this.log({ t: 'ready', ts: this.rel(now), round: s.round, player: id, order });
    // Tout le monde tape Prêt, y compris un joueur éliminé (§5.5).
    if (s.players.every((q) => q.ready)) {
      this.commitTransfersAndAdvance(now);
    }
  }

  private commitTransfersAndAdvance(now: number): void {
    const s = this.state;
    // Prix boutique figés AVANT les transferts (c'est ce que le panneau affichait).
    const shopPrices: [number, number] = [this.shopPrice(0), this.shopPrice(1)];
    for (const p of s.players) {
      const other = s.players[(1 - p.id) as PlayerId];
      if (p.pendingBank > 0) {
        this.panelActionCount += 1;
        p.treasury -= p.pendingBank;
        p.bankContribution += p.pendingBank;
        s.bank += p.pendingBank;
        this.log({
          t: 'transfer', ts: this.rel(now), round: s.round, player: p.id, kind: 'bank',
          amount: p.pendingBank, revives: false, actionOrder: this.panelActionCount,
          cancellations: this.panelCancellations[p.id],
        });
      }
      if (p.pendingGive > 0) {
        this.panelActionCount += 1;
        const revives = other.status === 'eliminated';
        p.treasury -= p.pendingGive;
        other.treasury += p.pendingGive * this.cfg.GIVE_MULTIPLIER;
        if (revives && other.treasury > 0) {
          other.status = 'stopped'; // réanimé : redeviendra actif au début de la manche suivante
          other.eliminatedCause = null;
          other.eliminatedRound = null;
        }
        this.log({
          t: 'transfer', ts: this.rel(now), round: s.round, player: p.id, kind: 'give',
          amount: p.pendingGive, revives, actionOrder: this.panelActionCount,
          cancellations: this.panelCancellations[p.id],
        });
      }
      p.pendingBank = 0;
      p.pendingGive = 0;
    }
    // §10 : achats boutique — payés maintenant, effets posés pour LE trimestre suivant.
    const bonus: [number, number] = [0, 0];
    const nets: [number, number] = [0, 0];
    for (const p of s.players) {
      const other = s.players[(1 - p.id) as PlayerId];
      const item = p.pendingShopItem;
      p.pendingShopItem = null;
      if (!item || p.status === 'eliminated') continue;
      const price = shopPrices[p.id];
      if (price > p.treasury) continue; // garde-fou (le panneau l'empêche déjà)
      p.treasury -= price;
      const beneficiary = item === 'rolex' || item === 'assurance' ? p.id : other.id;
      if (item === 'rolex' || item === 'seminaire') bonus[beneficiary] += this.cfg.SHOP_BONUS_PCT;
      else nets[beneficiary] += price;
      this.log({ t: 'shop_buy', ts: this.rel(now), round: s.round, player: p.id, item, price, beneficiary });
    }
    for (const p of s.players) {
      p.contractBonusPct = bonus[p.id];
      p.safetyNet = nets[p.id];
    }
    // §11 : rendement de la banque commune au passage de trimestre, réparti au
    // pro-rata sur les contributions (conserve Σ scores individuels = score équipe).
    if (s.bank > 0 && this.cfg.BANK_YIELD_PCT > 0) {
      const before = s.bank;
      const f = 1 + this.cfg.BANK_YIELD_PCT;
      s.bank *= f;
      for (const p of s.players) p.bankContribution *= f;
      this.log({
        t: 'bank_yield', ts: this.rel(now), round: s.round,
        rate: this.cfg.BANK_YIELD_PCT, bankBefore: before, bankAfter: s.bank,
      });
    }
    s.round += 1;
    this.beginCountdown(now);
  }

  private endGame(now: number, reason: 'completed' | 'double_elimination'): void {
    const s = this.state;
    s.phase = 'GAME_OVER';
    s.endReason = reason;
    this.log({
      t: 'game_over',
      ts: this.rel(now),
      reason,
      individualScores: [this.individualScore(0), this.individualScore(1)],
      teamScore: this.teamScore(),
      bank: s.bank,
      survived: [s.players[0].status !== 'eliminated', s.players[1].status !== 'eliminated'],
    });
  }

  // ------------------------------------------------------------------ utils

  private rel(now: number): number {
    return Math.round(now - (this.startedAt ?? now));
  }

  private log(e: GameEvent): void {
    this.events.push(e);
  }

  toLog(): GameLog {
    return {
      version: 1,
      seed: this.seed,
      startedAtEpochMs: this.startedAtEpochMs,
      config: this.cfg,
      names: [this.state.players[0].name, this.state.players[1].name],
      events: [...this.events],
    };
  }
}
