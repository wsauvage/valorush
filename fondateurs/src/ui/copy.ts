// Le wording vit dans copy.yaml (relecture/traduction) — ce fichier n'est que le
// pont typé vers le code : mêmes clés, mêmes signatures qu'avant. On édite le YAML,
// pas ici, sauf pour ajouter une nouvelle clé (la déclarer des deux côtés).

import raw from './copy.yaml';

/** Interpole {name} → vars.name ; laisse le placeholder visible si la valeur manque. */
const t = (tpl: string, vars: Record<string, string | number>): string =>
  tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

export const COPY = {
  defaultNames: raw.defaultNames as [string, string],

  lobby: {
    titleA: raw.lobby.titleA as string,
    titleB: raw.lobby.titleB as string,
    tagline: raw.lobby.tagline as string,
    cta: raw.lobby.cta as string,
    waiting: raw.lobby.waiting as string,
  },

  rules: {
    title: raw.rules.title as string,
    /** [sprite, nom, description] — le sprite vient de public/art/. */
    items: raw.rules.items as [string, string, string][],
    melt: raw.rules.melt as string,
    bank: (pct: string) => t(raw.rules.bank, { pct }),
    goal: raw.rules.goal as string,
    cta: raw.rules.cta as string,
  },

  hud: {
    indiv: raw.hud.indiv as string,
    bankContrib: raw.hud.bankContrib as string,
  },

  coach: {
    firstOpen: raw.coach.firstOpen as string,
    afterSetback: raw.coach.afterSetback as string,
    cruising: raw.coach.cruising as string,
  },

  stopBtn: raw.stopBtn as string,

  /** Bandeau multiplicateur (§3 avenant v3) — le joueur raisonne sur le ×. */
  multLine: {
    current: raw.multLine.current as string,
    next: raw.multLine.next as string,
  },

  cards: {
    contrat: raw.cards.contrat as string,
    urssaf: raw.cards.urssaf as string,
    faillite: raw.cards.faillite as string,
    mystereGain: raw.cards.mystereGain as string,
    mystereUrssaf: raw.cards.mystereUrssaf as string,
    mystereFaillite: raw.cards.mystereFaillite as string,
  },

  /** §8 : noms courts des événements Mystère (affichés au tirage sur la carte). */
  mystery: raw.mystery as Record<string, string>,

  veil: {
    securedTitle: raw.veil.securedTitle as string,
    securedSub: raw.veil.securedSub as string,
    deadTitle: raw.veil.deadTitle as string,
    deadByMelt: raw.veil.deadByMelt as string,
    deadByHit: raw.veil.deadByHit as string,
    reviveHint: raw.veil.reviveHint as string,
    watching: (name: string) => t(raw.veil.watching, { name }),
  },

  interlude: {
    ready: raw.interlude.ready as string,
    dead: raw.interlude.dead as string,
  },

  countdown: {
    round: (n: number, total: number) => t(raw.countdown.round, { n, total }),
    melt: (rate: string) => t(raw.countdown.melt, { rate }),
    yield: (amount: string) => t(raw.countdown.yield, { amount }),
    go: raw.countdown.go as string,
  },

  panel: {
    title: (n: number) => t(raw.panel.title, { n }),
    summary: (treasury: string, delta: string) => t(raw.panel.summary, { treasury, delta }),
    bankLabel: raw.panel.bankLabel as string,
    bankHint: (pct: string) => t(raw.panel.bankHint, { pct }),
    giveLabel: (name: string) => t(raw.panel.giveLabel, { name }),
    reviveLabel: (name: string) => t(raw.panel.reviveLabel, { name }),
    shopTitle: (price: string) => t(raw.panel.shopTitle, { price }),
    shopItems: {
      rolex: {
        name: raw.panel.shopItems.rolex.name as string,
        desc: (pct: string) => t(raw.panel.shopItems.rolex.desc, { pct }),
      },
      seminaire: {
        name: raw.panel.shopItems.seminaire.name as string,
        desc: (pct: string, name: string) => t(raw.panel.shopItems.seminaire.desc, { pct, name }),
      },
      assurance: {
        name: raw.panel.shopItems.assurance.name as string,
        desc: (amount: string) => t(raw.panel.shopItems.assurance.desc, { amount }),
      },
      garantie: {
        name: raw.panel.shopItems.garantie.name as string,
        desc: (amount: string, name: string) => t(raw.panel.shopItems.garantie.desc, { amount, name }),
      },
    },
    rest: (n: number) => t(raw.panel.rest, { n }),
    ready: (n: number) => t(raw.panel.ready, { n }),
    waitingMate: raw.panel.waitingMate as string,
    deadNote: raw.panel.deadNote as string,
    deadHint: (name: string) => t(raw.panel.deadHint, { name }),
    incoming: (name: string, amount: string) => t(raw.panel.incoming, { name, amount }),
  },

  /** §10 : le filet (Assurance/Garantie) vient de sauver le joueur — à afficher en GROS,
   *  sinon une faillite qui continue ressemble à un bug (retour playtest 21/07). */
  shopSave: {
    fromFaillite: (amount: string) => t(raw.shopSave.fromFaillite, { amount }),
    fromMelt: (amount: string) => t(raw.shopSave.fromMelt, { amount }),
  },

  /** §9 : événements d'assertivité. Boutons volontairement au MÊME poids visuel
   *  (ne pas biaiser la mesure). La demande est toujours illégitime. */
  event: {
    tag: raw.event.tag as string,
    pool: Object.fromEntries(
      Object.entries(raw.event.pool as Record<string, { title: string; pitch: string }>).map(
        ([key, e]) => [key, { title: e.title, pitch: (amount: string) => t(e.pitch, { amount }) }],
      ),
    ) as Record<string, { title: string; pitch: (amount: string) => string }>,
    accept: raw.event.accept as string,
    negotiate: raw.event.negotiate as string,
    refuse: raw.event.refuse as string,
    outcomes: {
      accept: (amount: string) => t(raw.event.outcomes.accept, { amount }),
      negoLow: (amount: string) => t(raw.event.outcomes.negoLow, { amount }),
      negoHigh: (amount: string) => t(raw.event.outcomes.negoHigh, { amount }),
      refuseOk: raw.event.outcomes.refuseOk as string,
      refuseHit: (amount: string) => t(raw.event.outcomes.refuseHit, { amount }),
    },
    waitingMate: raw.event.waitingMate as string,
    deadWait: raw.event.deadWait as string,
  },

  spine: {
    bank: raw.spine.bank as string,
    valo: raw.spine.valo as string,
    game: (n: number) => t(raw.spine.game, { n }),
    round: (n: number, total: number) => t(raw.spine.round, { n, total }),
    idle: raw.spine.idle as string,
    best: (amount: string) => t(raw.spine.best, { amount }),
  },

  gameOver: {
    titleCompleted: raw.gameOver.titleCompleted as string,
    titleSunk: raw.gameOver.titleSunk as string,
    valoLabel: raw.gameOver.valoLabel as string,
    survived: raw.gameOver.survived as string,
    dead: (round: number) => t(raw.gameOver.dead, { round }),
    best: (amount: string, game: number) => t(raw.gameOver.best, { amount, game }),
    replay: (played: number, max: number) => t(raw.gameOver.replay, { played, max }),
    download: raw.gameOver.download as string,
    newSession: raw.gameOver.newSession as string,
    note: raw.gameOver.note as string,
  },
} as const;
