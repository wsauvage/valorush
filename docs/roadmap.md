# Roadmap — du prototype validé à la version festival

Échéance : festival dans la semaine. Ordre pensé pour qu'à tout moment on ait
une version démontrable. Les critères de fin sont ceux du §15 du cahier des
charges (Definition of Done).

## 1. Fondations de chantier (½ journée)

- [x] `git init` + commit du prototype validé (point de retour sûr)
- [ ] Découpe en modules effective : `src/app/` (app web) à côté de
      `src/game/`, moteur inchangé — le jeu reste isolé derrière le `GameLog`
- [ ] Idle timeout de session (45 s → retour accueil, §7)

## 2. Module app web — onboarding & session (1 jour)

- [x] Écran ATTRACT — fait le 22/07 en version statique soignée (accroche
      profil + CTA) ; restent la boucle d'attraction animée et l'accès
      classements
- [x] Pseudos + nom de startup : SETUP commun avec clavier AZERTY custom
      (22/07) ; tutoriel visuel 5 étapes par joueur avec skip
- [ ] Photo caméra optionnelle avec dégradation propre (§13)
- [ ] Gestion de session : 1-3 parties, abandon/idle → reset propre

## 3. Profiler OCEAN + reveal (fait le 23/07)

- [x] **Profil `ocean-1` (23/07)** : `game/src/profile/` — GameLog → 13
      métriques §9.2 → échelles ancrées par design (`tuning.ts`, tout en
      config) → 5 scores OCEAN → 10 profils (un par pôle, axe dominant) +
      5 verdicts duo. Sélection de la partie de référence (§8, partie 1 +
      repli). Calibration validée par `npm run sim:profiles` (8 personas
      bots ≥ 50 % sur leur axe, 10 profils répartis 3-17 %, 5 verdicts).
      Spec : [superpowers/specs/2026-07-23-profil-ocean-design.md](superpowers/specs/2026-07-23-profil-ocean-design.md).
- [x] Écran REVEAL fin de session : 2 cartes profil illustrées (10 sprites
      fal.ai) + carte duo, bouton « Découvrir vos profils » sur le game over,
      « Terminer » → attract. Wording 100 % copy.yaml, jamais de verdict.
- [ ] Écart assumé vs cahier des charges : 10 profils maison ancrés OCEAN au
      lieu des 20 archétypes Vocaneo (re-mapping possible plus tard,
      `algoVersion` stocké) ; pas de format story partageable ni rang du jour
      sur l'écran en v1.
- [ ] Seuils duo à revalider sur des joueurs réels (les paires bots sur-
      produisent « opposés complémentaires »)

## 4. Persistance, classements, capture (1 jour)

- [x] **Backend + synchro (23/07)** : API Fastify/better-sqlite3 (`server/`,
      voir [serveur.md](serveur.md)) + synchro borne `localStorage → syncQueue →
      API` (offline-first, backoff, no-op sans config), ingestion idempotente,
      classements équipe/individuel, page de partie publique. **Réserve : la
      mise en service VPS (DNS, certbot, clé d'API, cron) n'a pas encore été
      déroulée** — checklist « Première mise en service » dans serveur.md,
      backend construit et testé en local/E2E navigateur uniquement à ce
      stade. Récap : [sessions/2026-07-23-backend-sync.md](sessions/2026-07-23-backend-sync.md).
- [ ] Leaderboards consultables depuis ATTRACT (côté UI jeu — l'API existe déjà)
- [ ] QR de partage (généré localement) + lien Vocagram
- [x] **Photos + emails différés (24/07)** : tunnel de capture d'emails contre
      incentive (photos + récap de partie), envoi Brevo différé (jamais
      dépendant du Wi-Fi du stand), purge RGPD 7 jours — remplace l'ancien
      item « spec restante ». Spec :
      [superpowers/specs/2026-07-24-photos-emails-design.md](superpowers/specs/2026-07-24-photos-emails-design.md).
      Brique 1/3 (borne — photomaton, sessionId, avatars) et brique 2/3
      (serveur — tables sessions/photos/contacts, upload photo idempotent,
      contact, classements enrichis `photoUrl`/rang perso, page de partie avec
      photos, job Brevo tick 5 min + filet 1 h + retry, purge 7 j fichiers-
      d'abord) livrées et testées. Détail : [serveur.md](serveur.md) (Contrat
      API + § Brevo) ; récaps : [sessions/2026-07-24-photos-borne.md](sessions/2026-07-24-photos-borne.md).
      **Réserve : mise en service VPS de cette brique pas encore déroulée**
      (dossier photos, vhost `/photos/`, clé Brevo réelle) — checklist étendue
      dans serveur.md ; jusque-là la borne reçoit des 404 transitoires sur les
      photos (rien n'est perdu, rattrapé au premier tick après mise en
      service).
- [ ] Brique 3/3 (borne + web) : écrans classements et récap/emails, page
      publique `/p/:token`, permission CAMERA Capacitor + validation caméra
      sur la borne réelle
- [ ] Export CSV/JSON de la journée (bouton admin caché)

## 5. Polish & durcissement (au fil de l'eau + 1 jour)

- [ ] Bruitages réels CC0 (Kenney Casino/Interface + Pixabay) → voir assets.md
- [ ] Animation d'ouverture d'enveloppe (sprite `envelope-kraft-open`) et
      frappe du tampon URSSAF (`rubber-stamp-tool`)
- [ ] Écran ATTRACT : props générés supplémentaires si besoin
- [ ] Test d'endurance 8 h + revue mémoire ; reset de crash → ATTRACT (§7)
- [ ] Passe d'accessibilité festival : contrastes plein soleil, zones de tap

## 6. Borne (matériel reçu, APK installé le 22/07)

- [x] Wrapper Capacitor + déploiement en une commande (`npm run borne`) —
      voir [deploiement-borne.md](deploiement-borne.md)
- [ ] Restant : APK release signé, multitouch réel, caméra dans la WebView,
      journée de test complète (pas de mode kiosque — choix assumé)

## Garde-fous permanents

- Le §2 du cahier des charges est **non négociable** : jamais de mécanique
  dépendant de la vitesse de tap ; latence de décision = seul signal temporel.
- Toute retouche des règles/config → `npm run sim` et comparaison à l'oracle.
- Tout nouveau comportement mesurable → un événement dans le `GameLog` (le
  profiler ne voit que le log).
- Reveal : toujours positif, jamais de porte fermée (§3.4).
