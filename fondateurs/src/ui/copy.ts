// Tout le wording du jeu, centralisé — on itère ici sans toucher à la logique.
// Voix : tutoiement (cohérent Vocaneo), phrases courtes lisibles à 2 m,
// énergie start-up complice. Le duo est vouvoyé (« vous » = les deux associés).

export const COPY = {
  defaultNames: ['FONDATEUR 1', 'FONDATEUR 2'] as [string, string],

  lobby: {
    titleA: 'FONDA',
    titleB: 'TEURS',
    tagline:
      '10 000 € en caisse. Des charges qui tombent. Du courrier à ouvrir. Tenez 4 trimestres — une année d’exercice — et découvrez quels entrepreneurs vous êtes.',
    cta: '🚀 ON MONTE LA BOÎTE',
    waiting: '✓ Prêt ! On attend ton associé…',
  },

  rules: {
    title: 'LES RÈGLES, EN 20 SECONDES',
    items: [
      ['✉️', 'CONTRAT', 'tu encaisses — et chaque contrat du trimestre rapporte plus : ×1,5 puis ×2, ×3, ×5…'],
      ['📮', 'URSSAF', 'contrôle : ta caisse est divisée par 2.'],
      ['💥', 'FAILLITE', 'caisse à zéro. Ton associé pourra te réanimer.'],
      ['❓', 'MYSTÈRE', 'une surprise. Souvent bonne. Souvent.'],
    ] as [string, string, string][],
    melt: '🔥 Tes charges brûlent la caisse en continu — tape STOP pour sécuriser tes gains.',
    bank: (pct: string) =>
      `🏦 Entre les trimestres : le coffre commun rapporte +${pct} % par trimestre.`,
    goal: '🏆 Le but : finir l’année (4 trimestres) avec la meilleure valorisation, à deux.',
    cta: '✅ J’AI COMPRIS — ON Y VA',
  },

  hud: {
    indiv: 'TA PART',
    bankContrib: 'au coffre',
  },

  coach: {
    firstOpen: '📬 Le courrier s’empile — ouvre une enveloppe !',
    afterSetback: '⚡ Ça pique… Tu coupes, ou tu te refais ?',
    cruising: '💰 Tu pousses encore, ou tu mets au chaud ?',
  },

  stopBtn: '🔒 STOP — JE SÉCURISE',

  /** Bandeau multiplicateur (§3 avenant v3) — le joueur raisonne sur le ×. */
  multLine: {
    current: 'CONTRAT :',
    next: 'Prochaine :',
  },

  cards: {
    contrat: 'NOUVEAU CONTRAT',
    urssaf: 'URSSAF',
    faillite: 'FAILLITE',
    mystereGain: 'MYSTÈRE 💎',
    mystereUrssaf: 'MYSTÈRE… URSSAF',
    mystereFaillite: 'MYSTÈRE… FAILLITE',
  },

  veil: {
    securedTitle: 'AU CHAUD !',
    securedSub: 'Ta caisse est à l’abri des charges.',
    deadTitle: 'EN FAILLITE',
    deadByMelt: 'Les charges ont vidé ta caisse…',
    deadByHit: 'Le coup de trop : caisse à zéro.',
    reviveHint: '💚 Ton associé pourra te réanimer à la fin du trimestre.',
    watching: (name: string) => `👀 ${name} joue encore — regarde bien…`,
  },

  interlude: {
    ready: 'Échauffe-toi les pouces…',
    dead: '💥 En faillite — ton associé peut encore te réanimer.',
  },

  countdown: {
    round: (n: number, total: number) => `TRIMESTRE ${n}/${total}`,
    melt: (rate: string) => `🔥 charges : −${rate} €/s`,
    yield: (amount: string) => `🏦 intérêts du coffre : +${amount}`,
    go: 'GO 💸',
  },

  panel: {
    title: (n: number) => `FIN DU TRIMESTRE ${n}`,
    summary: (treasury: string, delta: string) => `En caisse : ${treasury} (${delta} sur le trimestre)`,
    bankLabel: '🏦 METTRE AU COFFRE',
    bankHint: (pct: string) => `(à l’abri • +${pct} %/trimestre)`,
    giveLabel: (name: string) => `🤝 RENFLOUER ${name}`,
    reviveLabel: (name: string) => `💚 RÉANIMER ${name}`,
    rest: (n: number) => `Tu repars en T${n} avec`,
    ready: (n: number) => `PRÊT ➜ TRIMESTRE ${n}`,
    waitingMate: '✓ On attend ton associé…',
    deadNote: '💥 EN FAILLITE',
    deadHint: (name: string) => `${name} peut te remettre en selle.`,
    incoming: (name: string, amount: string) => `💚 ${name} te prépare ${amount}…`,
  },

  spine: {
    bank: 'LE COFFRE COMMUN',
    valo: 'VALORISATION',
    game: (n: number) => `PARTIE ${n}`,
    round: (n: number, total: number) => `TRIMESTRE ${n}/${total}`,
    idle: 'à deux, montez\nvotre boîte',
    best: (amount: string) => `record session\n${amount}`,
  },

  gameOver: {
    titleCompleted: '📈 BILAN DE LA PARTIE',
    titleSunk: '💥 LA BOÎTE A COULÉ',
    valoLabel: 'VALORISATION DE LA BOÎTE',
    survived: '🏁 a tenu jusqu’au bout',
    dead: (round: number) => `💥 en faillite (T${round})`,
    best: (amount: string, game: number) => `Record de la session : ${amount} (partie ${game})`,
    replay: (played: number, max: number) => `🔁 REJOUER — VISER PLUS HAUT (${played}/${max})`,
    download: '⬇ LOG JSON',
    newSession: '✚ NOUVELLE SESSION',
    note: 'Ton profil « Quel entrepreneur es-tu ? » arrive à la fin de la session.',
  },
} as const;
