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

## 3. Profiler OCEAN + reveal (1-1,5 jour)

- [ ] `src/profiler/` : `GameLog` → métriques §9.2 → z-scores relatifs à la
      population du jour (priors de démarrage) → 5 scores OCEAN (poids en
      config, §10)
- [ ] Sélection de la **partie de référence** (partie 1 + repli §8)
- [ ] Mapping OCEAN → 20 archétypes Vocaneo (structure + placeholders, contenus
      fournis par Vocaneo) + 4-6 verdicts de compatibilité du duo
- [ ] Écran REVEAL : carte par cofondateur (format story vertical,
      partageable), compatibilité, valorisation + rang du jour
- [ ] **Règle non-couperet vérifiée sur tous les contenus**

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
- [ ] Email opt-in **non bloquant** + écran consentement RGPD (§14),
      pseudonymisation des logs tant que pas de consentement — **spec restante**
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
