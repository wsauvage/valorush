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
    /** [sprite, nom, description] — le sprite vient de public/art/. */
    items: [
      ['envelope-kraft-closed', 'CONTRAT', 'tu encaisses — et chaque contrat du trimestre rapporte plus : ×1,5 puis ×2, ×3, ×5…'],
      ['rubber-stamp-tool', 'URSSAF', 'contrôle : ta caisse est divisée par 2.'],
      ['explosion-cartoon', 'FAILLITE', 'caisse à zéro. Ton associé pourra te réanimer.'],
      ['envelope-mystery', 'MYSTÈRE', 'une surprise. Souvent bonne. Souvent.'],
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
    // §8 : replis si la clé d'événement Mystère manque
    mystereGain: 'MYSTÈRE 💎',
    mystereUrssaf: 'MYSTÈRE… URSSAF',
    mystereFaillite: 'MYSTÈRE… FAILLITE',
  },

  /** §8 : noms courts des événements Mystère (affichés au tirage sur la carte). */
  mystery: {
    concours: 'CONCOURS D’INNOVATION 🏆',
    presse: 'ARTICLE VIRAL 📰',
    subvention: 'SUBVENTION SURPRISE 🎁',
    bug: 'BUG DE FACTURATION 🐛',
    payeur: 'CLIENT MAUVAIS PAYEUR 😤',
    prudhommes: 'PRUD’HOMMES PERDUS ⚖️',
    controle: 'CONTRÔLE URSSAF SURPRISE 🚨',
  } as Record<string, string>,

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
    shopTitle: (price: string) => `🛒 INVESTIR — ${price} <small>(un seul, ou rien — effet au prochain trimestre)</small>`,
    shopItems: {
      rolex: {
        name: 'ROLEX',
        desc: (pct: string) => `+${pct} % sur TES contrats`,
      },
      seminaire: {
        name: 'SÉMINAIRE D’ÉQUIPE',
        desc: (pct: string, name: string) => `+${pct} % sur les contrats de ${name}`,
      },
      assurance: {
        name: 'ASSURANCE PRO',
        desc: (amount: string) => `si TU tombes à 0 : réanimé de ${amount}`,
      },
      garantie: {
        name: 'GARANTIE BANCAIRE',
        desc: (amount: string, name: string) => `si ${name} tombe à 0 : réanimé de ${amount}`,
      },
    },
    rest: (n: number) => `Tu repars en T${n} avec`,
    ready: (n: number) => `PRÊT ➜ TRIMESTRE ${n}`,
    waitingMate: '✓ On attend ton associé…',
    deadNote: '💥 EN FAILLITE',
    deadHint: (name: string) => `${name} peut te remettre en selle.`,
    incoming: (name: string, amount: string) => `💚 ${name} te prépare ${amount}…`,
  },

  /** §10 : le filet (Assurance/Garantie) vient de sauver le joueur — à afficher en GROS,
   *  sinon une faillite qui continue ressemble à un bug (retour playtest 21/07). */
  shopSave: {
    fromFaillite: (amount: string) =>
      `🛟 SAUVÉ ! Ton filet t’évite la faillite — réanimé à ${amount}.`,
    fromMelt: (amount: string) =>
      `🛟 SAUVÉ ! Ton filet éponge les charges — réanimé à ${amount}.`,
  },

  /** §9 : événements d'assertivité. Boutons volontairement au MÊME poids visuel
   *  (ne pas biaiser la mesure). La demande est toujours illégitime. */
  event: {
    tag: '📨 COUP DUR AU COURRIER',
    pool: {
      investisseur: {
        title: 'L’INVESTISSEUR CAPRICIEUX',
        pitch: (amount: string) =>
          `Ton investisseur historique exige un « dividende exceptionnel » pour s’acheter une Porsche. Il réclame ${amount}.`,
      },
      tva: {
        title: 'L’ERREUR DE TVA',
        pitch: (amount: string) =>
          `L’administration reconnaît que l’erreur vient d’elle… mais te réclame quand même ${amount}.`,
      },
      avis: {
        title: 'LE CHANTAGE À L’AVIS',
        pitch: (amount: string) =>
          `Un client exige ${amount} de « geste commercial », sinon il poste un avis 1 étoile partout.`,
      },
      freelance: {
        title: 'LE FREELANCE QUI SE SERT',
        pitch: (amount: string) =>
          `Il n’a livré que la moitié du chantier… et facture la totalité : ${amount}.`,
      },
      comptable: {
        title: 'LE COMPTABLE QUI GONFLE',
        pitch: (amount: string) =>
          `Ton comptable a augmenté ses honoraires sans prévenir : ${amount} de plus sur la facture.`,
      },
    } as Record<string, { title: string; pitch: (amount: string) => string }>,
    accept: 'J’ACCEPTE',
    negotiate: 'JE NÉGOCIE',
    refuse: 'JE REFUSE',
    outcomes: {
      accept: (amount: string) => `Tu paies sans discuter. −${amount}`,
      negoLow: (amount: string) => `Il lâche du lest : −${amount}`,
      negoHigh: (amount: string) => `Il ne lâche rien : −${amount}`,
      refuseOk: 'Il bluffait. Tu ne paies rien.',
      refuseHit: (amount: string) => `Il se braque : −${amount}`,
    },
    waitingMate: '✓ Réglé. On attend ton associé…',
    deadWait: 'Ton associé gère un coup dur — l’allocation arrive.',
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
