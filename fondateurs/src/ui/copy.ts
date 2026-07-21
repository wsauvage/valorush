// Tout le wording du jeu, centralisé — on itère ici sans toucher à la logique.
// Voix : tutoiement (cohérent Vocaneo), phrases courtes lisibles à 2 m,
// énergie start-up complice. Le duo est vouvoyé (« vous » = les deux associés).

export const COPY = {
  defaultNames: ['FONDATEUR 1', 'FONDATEUR 2'] as [string, string],

  lobby: {
    titleA: 'FONDA',
    titleB: 'TEURS',
    tagline:
      '10 000 € en caisse. Des charges qui tombent. Du courrier à ouvrir. Tenez 3 manches — et découvrez quels entrepreneurs vous êtes.',
    cta: '🚀 ON MONTE LA BOÎTE',
    waiting: '✓ Prêt ! On attend ton associé…',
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

  cards: {
    contrat: 'ENCAISSÉ',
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
    reviveHint: '💚 Ton associé pourra te réanimer à la fin de la manche.',
    watching: (name: string) => `👀 ${name} joue encore — regarde bien…`,
  },

  interlude: {
    ready: 'Échauffe-toi les pouces…',
    dead: '💥 En faillite — ton associé peut encore te réanimer.',
  },

  countdown: {
    round: (n: number, total: number) => `MANCHE ${n}/${total}`,
    melt: (rate: string) => `🔥 charges : −${rate} €/s`,
    go: 'GO 💸',
  },

  panel: {
    title: (n: number) => `FIN DE MANCHE ${n}`,
    summary: (treasury: string, delta: string) => `En caisse : ${treasury} (${delta} sur la manche)`,
    bankLabel: '🏦 METTRE AU COFFRE',
    bankHint: '(à l’abri, compte pour l’équipe)',
    giveLabel: (name: string) => `🤝 RENFLOUER ${name}`,
    reviveLabel: (name: string) => `💚 RÉANIMER ${name}`,
    rest: (n: number) => `Tu repars en manche ${n} avec`,
    ready: (n: number) => `PRÊT ➜ MANCHE ${n}`,
    waitingMate: '✓ On attend ton associé…',
    deadNote: '💥 EN FAILLITE',
    deadHint: (name: string) => `${name} peut te remettre en selle.`,
    incoming: (name: string, amount: string) => `💚 ${name} te prépare ${amount}…`,
  },

  spine: {
    bank: 'LE COFFRE COMMUN',
    valo: 'VALORISATION',
    game: (n: number) => `PARTIE ${n}`,
    round: (n: number, total: number) => `MANCHE ${n}/${total}`,
    idle: 'à deux, montez\nvotre boîte',
    best: (amount: string) => `record session\n${amount}`,
  },

  gameOver: {
    titleCompleted: '📈 BILAN DE LA PARTIE',
    titleSunk: '💥 LA BOÎTE A COULÉ',
    valoLabel: 'VALORISATION DE LA BOÎTE',
    survived: '🏁 a tenu jusqu’au bout',
    dead: (round: number) => `💥 en faillite (manche ${round})`,
    best: (amount: string, game: number) => `Record de la session : ${amount} (partie ${game})`,
    replay: (played: number, max: number) => `🔁 REJOUER — VISER PLUS HAUT (${played}/${max})`,
    download: '⬇ LOG JSON',
    newSession: '✚ NOUVELLE SESSION',
    note: 'Ton profil « Quel entrepreneur es-tu ? » arrive à la fin de la session.',
  },
} as const;
