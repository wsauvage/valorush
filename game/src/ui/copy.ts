// Le wording vit dans copy.yaml (relecture/traduction) — ce fichier n'est que le
// pont typé vers le code : mêmes clés, mêmes signatures qu'avant. On édite le YAML,
// pas ici, sauf pour ajouter une nouvelle clé (la déclarer des deux côtés).

import raw from './copy.yaml';

/** Interpole {name} → vars.name ; laisse le placeholder visible si la valeur manque. */
const t = (tpl: string, vars: Record<string, string | number>): string =>
  tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

export const COPY = {
  defaultNames: raw.defaultNames as [string, string],

  attract: {
    titleA: raw.attract.titleA as string,
    titleB: raw.attract.titleB as string,
    hook: raw.attract.hook as string,
    tagline: raw.attract.tagline as string,
    byline: raw.attract.byline as string,
    sub: raw.attract.sub as string,
    cta: raw.attract.cta as string,
    leaderboardCta: raw.attract.leaderboardCta as string,
  },

  setup: {
    title: raw.setup.title as string,
    fieldP1: raw.setup.fieldP1 as string,
    fieldP2: raw.setup.fieldP2 as string,
    fieldStartup: raw.setup.fieldStartup as string,
    defaultStartup: raw.setup.defaultStartup as string,
    go: raw.setup.go as string,
  },

  photos: {
    kicker: raw.photos.kicker as string,
    stepPlayer: (name: string) => t(raw.photos.stepPlayer, { name }),
    stepTeam: raw.photos.stepTeam as string,
    hintPlayer: raw.photos.hintPlayer as string,
    hintTeam: raw.photos.hintTeam as string,
    take: raw.photos.take as string,
    retake: raw.photos.retake as string,
    keep: raw.photos.keep as string,
    skip: raw.photos.skip as string,
  },

  onboarding: {
    skip: raw.onboarding.skip as string,
    next: raw.onboarding.next as string,
    ready: raw.onboarding.ready as string,
    restart: raw.onboarding.restart as string,
    demoHint: raw.onboarding.demoHint as string,
    demoCard: raw.onboarding.demoCard as string,
    waiting: (name: string) => t(raw.onboarding.waiting, { name }),
    step1: {
      title: raw.onboarding.step1.title as string,
      lead: raw.onboarding.step1.lead as string,
      caption: raw.onboarding.step1.caption as string,
    },
    step2: {
      title: raw.onboarding.step2.title as string,
      lead: raw.onboarding.step2.lead as string,
      revealCaption: raw.onboarding.step2.revealCaption as string,
      revealPunch: raw.onboarding.step2.revealPunch as string,
    },
    step3: {
      title: raw.onboarding.step3.title as string,
      lead: raw.onboarding.step3.lead as string,
      risks: raw.onboarding.step3.risks as [string, string, string, string, string][],
      failliteWarning: raw.onboarding.step3.failliteWarning as string,
      stopPre: raw.onboarding.step3.stopPre as string,
    },
    step4: {
      title: raw.onboarding.step4.title as string,
      lead: raw.onboarding.step4.lead as string,
      epargnerName: raw.onboarding.step4.epargnerName as string,
      epargnerNote: raw.onboarding.step4.epargnerNote as string,
      investirName: raw.onboarding.step4.investirName as string,
      investirNote: raw.onboarding.step4.investirNote as string,
    },
    step5: {
      title: raw.onboarding.step5.title as string,
      lead: raw.onboarding.step5.lead as string,
      you: raw.onboarding.step5.you as string,
      mate: raw.onboarding.step5.mate as string,
      savings: raw.onboarding.step5.savings as string,
      valo: raw.onboarding.step5.valo as string,
      goal: raw.onboarding.step5.goal as string,
    },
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
    soldeLabel: raw.panel.soldeLabel as string,
    soldeDelta: (delta: string) => t(raw.panel.soldeDelta, { delta }),
    wonRound: (name: string) => t(raw.panel.wonRound, { name }),
    tieRound: raw.panel.tieRound as string,
    bankLabel: raw.panel.bankLabel as string,
    bankHint: (pct: string) => t(raw.panel.bankHint, { pct }),
    giveLabel: (name: string) => t(raw.panel.giveLabel, { name }),
    reviveLabel: (name: string) => t(raw.panel.reviveLabel, { name }),
    shopTitle: raw.panel.shopTitle as string,
    shopPay: (price: string) => t(raw.panel.shopPay, { price }),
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
    calcAccount: raw.panel.calcAccount as string,
    calcBank: raw.panel.calcBank as string,
    calcGive: (name: string) => t(raw.panel.calcGive, { name }),
    calcShop: raw.panel.calcShop as string,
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

  rescue: {
    tag: raw.rescue.tag as string,
    title: raw.rescue.title as string,
    share: raw.rescue.share as string,
    warning: raw.rescue.warning as string,
    continue: raw.rescue.continue as string,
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
    negotiate: (amount: string) => t(raw.event.negotiate, { amount }),
    refuse: raw.event.refuse as string,
    continue: raw.event.continue as string,
    outcomes: {
      accept: raw.event.outcomes.accept as string,
      negoLow: raw.event.outcomes.negoLow as string,
      negoHigh: raw.event.outcomes.negoHigh as string,
      refuseOk: raw.event.outcomes.refuseOk as string,
      refuseHit: raw.event.outcomes.refuseHit as string,
      nothing: raw.event.outcomes.nothing as string,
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
    titleCompleted: (startup: string) => t(raw.gameOver.titleCompleted, { startup }),
    titleSunk: (startup: string) => t(raw.gameOver.titleSunk, { startup }),
    valoLabel: raw.gameOver.valoLabel as string,
    survived: raw.gameOver.survived as string,
    dead: (round: number) => t(raw.gameOver.dead, { round }),
    best: (amount: string, game: number) => t(raw.gameOver.best, { amount, game }),
    replay: (played: number, max: number) => t(raw.gameOver.replay, { played, max }),
    download: raw.gameOver.download as string,
    reveal: raw.gameOver.reveal as string,
    note: raw.gameOver.note as string,
  },

  reveal: {
    kicker: raw.revealScreen.kicker as string,
    title: raw.revealScreen.title as string,
    youAre: raw.revealScreen.youAre as string,
    refNote: raw.revealScreen.refNote as string,
    duoTitle: raw.revealScreen.duoTitle as string,
    end: raw.revealScreen.end as string,
  },

  ranking: {
    kicker: raw.ranking.kicker as string,
    title: raw.ranking.title as string,
    teamTitle: raw.ranking.teamTitle as string,
    indivTitle: raw.ranking.indivTitle as string,
    loading: raw.ranking.loading as string,
    you: (rank: string, total: number) => t(raw.ranking.you, { rank, total }),
    youIndividual: (rank: string, total: number) => t(raw.ranking.youIndividual, { rank, total }),
    error: raw.ranking.error as string,
    retry: raw.ranking.retry as string,
    continue: raw.ranking.continue as string,
    backHome: raw.ranking.backHome as string,
  },

  recap: {
    pitch: raw.recap.pitch as string,
    invalid: raw.recap.invalid as string,
    rgpd: raw.recap.rgpd as string,
    done: raw.recap.done as string,
    thanks: raw.recap.thanks as string,
  },
  profiles: raw.profiles as Record<string, { title: string; tagline: string; desc: string }>,
  nuances: raw.nuances as Record<string, string>,
  duos: raw.duos as Record<string, { title: string; text: string }>,
} as const;
