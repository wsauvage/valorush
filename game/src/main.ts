// UI du module jeu — vanilla TS + DOM. Aucune règle du jeu ici : tout passe
// par le moteur (actions entrantes, état + événements sortants).
// Wording : src/ui/copy.ts — DA : src/style.css.

import '@fontsource/alfa-slab-one';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/700.css';
import '@fontsource/caveat/700.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import './style.css';

import { DEFAULT_CONFIG, transferStep, type EventChoice, type ShopItem } from './engine/config';
import { GameEngine } from './engine/engine';
import type { GameLog, PlayerId, PlayerState } from './engine/types';
import { sfx, unlockAudio } from './ui/audio';
import { COPY } from './ui/copy';
import { recordGame } from './sync/localGames';
import { createSyncQueue } from './sync/syncQueue';
import { computeSessionReveal, type SessionReveal } from './profile';
import { PROFILE_ART, renderReveal } from './ui/reveal';
import { renderRanking, type RankingCtx, type RankingState } from './ui/leaderboard';
import { EMAIL_RE, renderRecap, renderThanks, type RecapCtx } from './ui/recap';
import { createContactQueue, enqueueContact } from './sync/contactQueue';
import { createPhotoStore, type PhotoKind } from './photo/photoStore';
import { createPhotoQueue } from './photo/photoQueue';
import { closeCamera, openCamera, takePhoto } from './photo/capture';

const CFG = DEFAULT_CONFIG;

/** Sprites générés (voir art/MANIFEST.md + public/art/LICENSES.md). */
const ART = (name: string): string => `/art/${name}.png`;
const ALL_SPRITES = [
  'envelope-kraft-closed', 'envelope-kraft-open', 'envelope-mystery', 'card-contract',
  'stamp-imprint', 'explosion-cartoon', 'paper-crumpled', 'banknotes-bundle', 'coins-stack',
  'rubber-stamp-tool', 'safe', 'postit-yellow', 'folder-kraft', 'trophy', 'desk-plant',
  'coffee-mug', 'calculator', 'lightbulb',
  // v3 : événements §9, boutique §10, Mystère nommés §8
  'porsche-toy', 'letter-official', 'star-cracked', 'wall-half',
  'rolex-watch', 'flipchart', 'shield', 'lifebuoy',
  'newspaper', 'giftbox', 'bug-cartoon', 'wallet-empty', 'justice-scale', 'siren-alarm',
  // logo VALORUSH : emblème sans texte, le wordmark reste typographique
  'valorush-emblem',
  // écran photos : déco du photomaton (parcours d'entrée)
  'camera-cartoon',
  // reveal : les 10 illustrations de profil, préchargées pour le climax
  ...Object.values(PROFILE_ART),
];

/** §9 : illustration de chaque événement d'assertivité. */
const EVENT_ART: Record<string, string> = {
  investisseur: 'porsche-toy',
  tva: 'letter-official',
  avis: 'star-cracked',
  freelance: 'wall-half',
  comptable: 'calculator',
};

/** §10 : sprite de chaque item de boutique. */
const SHOP_ART: Record<ShopItem, string> = {
  rolex: 'rolex-watch',
  seminaire: 'flipchart',
  assurance: 'shield',
  garantie: 'lifebuoy',
};

/** §8 : sprite de chaque événement Mystère nommé. */
const MYSTERY_ART: Record<string, string> = {
  concours: 'trophy',
  presse: 'newspaper',
  subvention: 'giftbox',
  bug: 'bug-cartoon',
  payeur: 'wallet-empty',
  prudhommes: 'justice-scale',
  controle: 'siren-alarm',
};
for (const s of ALL_SPRITES) {
  const img = new Image();
  img.src = ART(s);
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
// Espace insécable avant € : le symbole ne part jamais seul à la ligne.
const euros = (n: number): string => `${nf.format(Math.max(0, Math.round(n)))} €`;
const mult = (m: number): string => `×${m.toLocaleString('fr-FR')}`;
/** Gain affiché arrondi au millier (§3 : le joueur raisonne sur le ×, pas sur les centimes). */
const eurosRounded = (n: number): string =>
  euros(Math.abs(n) >= 1000 ? Math.round(n / 1000) * 1000 : n);
/** Montants des coups durs §9 arrondis à la centaine (retour playtest 22/07). */
const euros100 = (n: number): string => euros(Math.round(n / 100) * 100);

// ------------------------------------------------------------- état de session

let engine = new GameEngine(CFG, newSeed(), [...COPY.defaultNames]);
let eventCursor = 0;
let gamesPlayed = 0;
let bestValuation = 0;
let bestValuationGame = 0;
let sessionLogs: GameLog[] = [];
let revealData: SessionReveal | null = null;
/** Tokens publics des parties de la session, dans l'ordre de `sessionLogs` (poussé au
 *  game_over par recordGame). Permet de retrouver le token de la partie de référence
 *  du reveal pour interroger le classement avec le bon `token=`. */
let sessionTokens: (string | null)[] = [];
let rankingState: RankingState = { status: 'idle' };
/** Requête de classement en cours : permet d'ignorer une réponse tardive après un retry. */
let rankingRequestId = 0;
/** D'où vient l'écran classement — change le libellé du CTA de sortie et sa
 *  destination (retour test borne 24/07 : consultable direct depuis l'accueil,
 *  sans passer par une session). */
let rankingOrigin: 'reveal' | 'attract' = 'reveal';
/** Écran récap (dernier écran) : emails saisis (minuscules seulement à la validation,
 *  cf. `recap-done`) et champ actif du clavier partagé. */
let recapEmails: [string, string] = ['', ''];
let recapFocus: 0 | 1 = 0;
/** Object URL de la photo d'équipe préchargée à l'entrée sur l'écran récap
 *  (photoStore est async, l'action de soumission doit rester synchrone). */
let recapTeamPhotoUrl: string | null = null;
/** Nombre de photos gardées (`photo-keep`) dans la session en cours — compteur
 *  synchrone, toujours juste au moment où `recap-done` en a besoin. Le comptage
 *  via IndexedDB (photoStore) est asynchrone : s'il n'a pas fini de résoudre
 *  quand TERMINER est tapé, il vaudrait 0 et l'email partirait sans attendre
 *  les photos — d'où ce compteur qui ne dépend d'aucune promesse. */
let photosTaken = 0;
/** Retour attract programmé après la confirmation d'envoi (~3 s) — annulé si
 *  la session se termine autrement entretemps. */
let thanksTimer: ReturnType<typeof setTimeout> | null = null;
let lastSignature = '';
let lastCountdown = -1;

// Synchro serveur (spec backend 2026-07-23) — no-op si VITE_API_URL absent.
const syncQueue = import.meta.env.VITE_API_URL
  ? createSyncQueue({
      apiUrl: import.meta.env.VITE_API_URL,
      apiKey: import.meta.env.VITE_API_KEY ?? '',
      borneId: import.meta.env.VITE_BORNE_ID ?? 'borne-1',
      eventKey: import.meta.env.VITE_EVENT_KEY ?? 'delta-2026',
    })
  : null;
syncQueue?.start();

// File photos : même contrat que syncQueue — no-op si VITE_API_URL absent.
const photoStore = createPhotoStore();
const photoQueue = import.meta.env.VITE_API_URL
  ? createPhotoQueue(
      { apiUrl: import.meta.env.VITE_API_URL, apiKey: import.meta.env.VITE_API_KEY ?? '' },
      photoStore,
    )
  : null;
photoQueue?.start();

// File contacts (emails du récap) : même contrat que syncQueue/photoQueue —
// no-op si VITE_API_URL absent. `start()` dès le boot : les contacts d'une
// session précédente (borne éteinte avant envoi) repartent après un reboot.
const contactQueue = import.meta.env.VITE_API_URL
  ? createContactQueue({
      apiUrl: import.meta.env.VITE_API_URL,
      apiKey: import.meta.env.VITE_API_KEY ?? '',
    })
  : null;
contactQueue?.start();

// ------------------------------------------------------------- parcours d'entrée
type UiScreen =
  | 'attract' | 'setup' | 'photos' | 'onboarding' | 'game' | 'reveal' | 'ranking' | 'recap' | 'thanks';
type SetupField = 'p0' | 'p1' | 'startup';
let uiScreen: UiScreen = 'attract';
let setupFocus: SetupField = 'p0';
let setupValues: Record<SetupField, string> = { p0: '', p1: '', startup: '' };
let startupName = '';
// ------------------------------------------------------------- photos de session
const PHOTO_KINDS: [PhotoKind, PhotoKind, PhotoKind] = ['p0', 'p1', 'team'];
let sessionId = '';
/** Étape courante de la prise de photos : 0 = fondateur 1, 1 = fondateur 2, 2 = équipe. */
let photoStep: 0 | 1 | 2 = 0;
/** Compte à rebours 3-2-1 en cours (0 = pas de compte à rebours). */
let photoCountdown = 0;
let photoCountdownTimer: ReturnType<typeof setInterval> | null = null;
/** Dernière prise en attente de validation (aperçu figé + blob à persister). */
let photoShot: Blob | null = null;
let photoPreviewUrl: string | null = null;
let cameraStream: MediaStream | null = null;
/** Avatars de la session (object URLs des photos individuelles validées). */
let avatarUrls: [string | null, string | null] = [null, null];
/** Étape courante (1-5) et état prêt de chaque joueur dans le tutoriel. */
let onbStep: [number, number] = [1, 1];
let onbReady: [boolean, boolean] = [false, false];
/** Enveloppe démo (étape 2) : ouverte → reveal de la règle + bouton SUIVANT. */
let onbDemoOpened: [boolean, boolean] = [false, false];
let onboardingSeen = false;
/** Intérêts du coffre produits au dernier passage de trimestre (affichés au countdown). */
let lastYieldGain = 0;
/** Issue du dernier événement §9 de chaque joueur (feedback sur la carte). */
/** Issue d'un coup dur §9 : verdict court + montant coloré par gravité
 *  (full = plein tarif en rouge, reduced = négocié en orange, none = rien en vert). */
type EventOutcomeNote = {
  loss: number;
  label: string;
  tone: 'full' | 'reduced' | 'none';
  key: string | null;
};
let lastEventOutcome: [EventOutcomeNote | null, EventOutcomeNote | null] = [null, null];
/** §9 : l'issue s'affiche sur l'écran de l'événement ; on la maintient quelques
 *  secondes après le passage en ROUND_END pour que le dernier répondeur la voie. */
/** Verdict d'un coup dur : label court + montant énorme coloré par gravité. */
function renderEventVerdict(out: EventOutcomeNote): string {
  return `
    <div class="ev-verdict ${out.tone}">
      <span class="ev-verdict-label">${out.label}</span>
      <b class="ev-amount">${out.tone === 'none' ? euros(0) : `−${euros100(out.loss)}`}</b>
      ${out.tone === 'none' ? `<small>${COPY.event.outcomes.nothing}</small>` : ''}
    </div>`;
}

/** §9 : l'issue reste affichée en ROUND_END jusqu'au tap CONTINUER (pas de timer,
 *  retour playtest 22/07 : l'utilisateur n'avait pas le temps de lire). */
let eventHold: [boolean, boolean] = [false, false];
const eventHoldActive = (id: PlayerId): boolean =>
  eventHold[id] && lastEventOutcome[id] !== null;
/** v4 : double faillite sauvée par la banque — l'écran reste affiché en ROUND_END
 *  jusqu'au tap CONTINUER de chaque joueur (même pattern que le hold des coups durs). */
let rescueHold: [boolean, boolean] = [false, false];
let lastRescueAmount = 0;
/** Filet §10 déclenché : message de sauvetage affiché en gros pendant quelques secondes. */
let savedNote: [{ text: string; until: number } | null, { text: string; until: number } | null] = [null, null];
/** Résultats d'ouverture par joueur/cellule pour re-rendre les cellules déjà ouvertes. */
type CellResult = { type: string; mult: number; gain: number; mysteryKey?: string };
let cellResults: [Map<number, CellResult>, Map<number, CellResult>] = [new Map(), new Map()];

function newSeed(): number {
  return (Math.random() * 2 ** 31) | 0;
}

function resetGame(): void {
  const names: [string, string] = [engine.state.players[0].name, engine.state.players[1].name];
  engine = new GameEngine(CFG, newSeed(), names, startupName);
  eventCursor = 0;
  cellResults = [new Map(), new Map()];
}

/** Clôture de session : purge tout l'état et revient à l'attract. */
function endSession(): void {
  gamesPlayed = 0;
  bestValuation = 0;
  bestValuationGame = 0;
  sessionLogs = [];
  revealData = null;
  sessionTokens = [];
  rankingState = { status: 'idle' };
  rankingRequestId += 1;
  rankingOrigin = 'reveal';
  if (recapTeamPhotoUrl) URL.revokeObjectURL(recapTeamPhotoUrl);
  recapTeamPhotoUrl = null;
  photosTaken = 0;
  recapEmails = ['', ''];
  recapFocus = 0;
  if (thanksTimer) clearTimeout(thanksTimer);
  thanksTimer = null;
  cancelPhotoCountdown();
  for (const url of avatarUrls) if (url) URL.revokeObjectURL(url);
  avatarUrls = [null, null];
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = null;
  photoShot = null;
  closeCamera(cameraStream);
  cameraStream = null;
  photoStep = 0;
  // Hygiène : les photos synchronisées des sessions terminées ne servent plus localement.
  void photoStore.purge(null).catch(() => {});
  sessionId = '';
  uiScreen = 'attract';
  setupFocus = 'p0';
  setupValues = { p0: '', p1: '', startup: '' };
  startupName = '';
  onbStep = [1, 1];
  onbReady = [false, false];
  onbDemoOpened = [false, false];
  onboardingSeen = false;
  engine = new GameEngine(CFG, newSeed(), [...COPY.defaultNames]);
  eventCursor = 0;
  cellResults = [new Map(), new Map()];
}

/** Annule un compte à rebours photo en cours (skip, fin d'écran, fin de session). */
function cancelPhotoCountdown(): void {
  if (photoCountdownTimer) {
    clearInterval(photoCountdownTimer);
    photoCountdownTimer = null;
  }
  photoCountdown = 0;
}

/** Sort de l'écran photos (fin ou caméra indisponible) : nettoie et enchaîne sur le tutoriel. */
function finishPhotos(): void {
  cancelPhotoCountdown();
  if (photoPreviewUrl) {
    URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = null;
  }
  photoShot = null;
  closeCamera(cameraStream);
  cameraStream = null;
  uiScreen = 'onboarding';
  void photoQueue?.flush();
}

// Pilotage des scénarios de playtest depuis la console (forcer une grille, etc.).
// Dev uniquement : jamais présent dans le build borne.
if (import.meta.env.DEV) {
  (window as unknown as { __engine: () => GameEngine }).__engine = () => engine;
}

// ------------------------------------------------------------- classements serveur

/** Token de la partie de référence du reveal (celle qui a produit les profils) —
 *  c'est sur cette partie qu'on interroge `you` (rang réel) au serveur.
 *  Repli : si cette partie précise n'a pas de token (échec réseau ponctuel au
 *  game_over), n'importe quel autre token de la session pointe vers le même
 *  contact — on prend le dernier connu plutôt que d'abandonner le lien. `null`
 *  seulement si aucune partie de la session n'a de token. */
function referenceToken(): string | null {
  if (!revealData) return null;
  const direct = sessionTokens[revealData.referenceIndex];
  if (direct) return direct;
  for (let i = sessionTokens.length - 1; i >= 0; i--) {
    if (sessionTokens[i]) return sessionTokens[i];
  }
  return null;
}

function rankingCtx(): RankingCtx {
  const s = engine.state;
  return {
    names: [s.players[0].name, s.players[1].name],
    startupName,
    avatarUrls,
    teamScore: engine.teamScore(),
    origin: rankingOrigin,
  };
}

async function fetchLeaderboardScope(
  apiUrl: string,
  scope: 'team' | 'individual',
  token: string | null,
  signal: AbortSignal,
): Promise<import('./ui/leaderboard').LeaderboardPayload> {
  const url = new URL('/api/leaderboard', apiUrl);
  url.searchParams.set('scope', scope);
  url.searchParams.set('limit', '10');
  if (token) url.searchParams.set('token', token);
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as import('./ui/leaderboard').LeaderboardPayload;
}

/** Charge les deux volets (équipe/individuel) du classement — jamais bloquant :
 *  timeout 5 s par requête, échec réseau → état 'error' (message + Réessayer + Continuer). */
function loadRanking(): void {
  const apiUrl = import.meta.env.VITE_API_URL;
  if (!apiUrl) return; // écran sauté par l'appelant, garde-fou
  const requestId = ++rankingRequestId;
  rankingState = { status: 'loading' };
  const token = referenceToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  Promise.all([
    fetchLeaderboardScope(apiUrl, 'team', token, controller.signal),
    fetchLeaderboardScope(apiUrl, 'individual', token, controller.signal),
  ])
    .then(([team, individual]) => {
      if (requestId !== rankingRequestId) return; // réponse d'une requête annulée par un retry
      rankingState = { status: 'ok', team, individual };
    })
    .catch(() => {
      if (requestId !== rankingRequestId) return;
      rankingState = { status: 'error' };
    })
    .finally(() => clearTimeout(timer));
}

// ------------------------------------------------------------- récap + emails

function recapCtx(): RecapCtx {
  return {
    reveal: revealData!,
    avatarUrls,
    teamPhotoUrl: recapTeamPhotoUrl,
    emails: recapEmails,
    focus: recapFocus,
  };
}

/** Met à jour DOM directe (pattern data-live) après une frappe sur le clavier email :
 *  valeur du champ, classe `invalid`, visibilité de la note d'erreur — sans passer
 *  par signature()/rebuild() (retour test borne 24/07 : sinon chaque lettre rejoue
 *  l'animation d'entrée de l'écran récap). */
function updateRecapFieldLive(idx: 0 | 1): void {
  const value = recapEmails[idx];
  const valueEl = live(`recap-email-${idx}`);
  if (valueEl) valueEl.textContent = value.length > 0 ? value : ' ';
  const invalid = value.length > 0 && !EMAIL_RE.test(value);
  live(`recap-field-${idx}`)?.classList.toggle('invalid', invalid);
  const noteEl = live(`recap-invalid-${idx}`);
  if (noteEl) noteEl.hidden = !invalid;
}

/** Précharge la photo d'équipe (object URL) au montage de l'écran récap —
 *  affichage uniquement : `recap-done` n'a plus besoin de cette résolution
 *  asynchrone, il utilise le compteur synchrone `photosTaken`. */
function loadRecapAssets(): void {
  const sid = sessionId;
  void photoStore
    .sessionPhotos(sid)
    .then((photos) => {
      if (sessionId !== sid) return; // session déjà close/relancée entretemps
      const team = photos.find((p) => p.kind === 'team');
      if (team) recapTeamPhotoUrl = URL.createObjectURL(team.blob);
    })
    .catch(() => {
      // Pas de photos disponibles : le récap retombe sur le repli avatars.
    });
}

// ------------------------------------------------------------- squelette DOM

const app = document.getElementById('app')!;
app.innerHTML = `
  <section class="half" id="half-0" style="--p: var(--p1)"></section>
  <div class="spine">
    <div class="spine-safe"><img src="${ART('safe')}" alt="" draggable="false"></div>
    <div class="spine-bank"><small>${COPY.spine.bank}</small><span class="money" id="spine-bank">0 €</span></div>
    <div class="spine-valo"><small>${COPY.spine.valo}</small><span class="money" id="spine-valo">0 €</span></div>
    <div class="spine-round" id="spine-round"></div>
    <div class="spine-best" id="spine-best"></div>
  </div>
  <section class="half" id="half-1" style="--p: var(--p2)"></section>
  <div class="overlay" id="overlay" hidden></div>
`;

const halves = [document.getElementById('half-0')!, document.getElementById('half-1')!];
const overlay = document.getElementById('overlay')!;
const spineBank = document.getElementById('spine-bank')!;
const spineValo = document.getElementById('spine-valo')!;
const spineRound = document.getElementById('spine-round')!;
const spineBest = document.getElementById('spine-best')!;

// ------------------------------------------------------------- rendu par phase

function signature(): string {
  const s = engine.state;
  const ps = s.players
    .map((p) => `${p.status}:${p.ready}:${p.eventAnswered}:${eventHoldActive(p.id)}:${rescueHold[p.id]}`)
    .join('|');
  // photoCountdown est volontairement absent : le compte à rebours met le DOM à
  // jour directement (pattern cd-num), sinon signature() changerait chaque
  // seconde et rebuild() recréerait le <video> (flicker du flux caméra).
  // recapEmails est volontairement absent aussi (retour test borne 24/07) : sinon
  // chaque lettre tapée change signature() et rebuild() recrée tout l'écran récap,
  // rejouant son animation d'entrée à chaque frappe. Le clavier (`recap-kb`) met
  // le DOM à jour directement (data-live) ; recapFocus reste ici, un rebuild par
  // changement de champ est acceptable.
  const entry = `${uiScreen}|${setupFocus}|${Object.values(setupValues).join('')}|${photoStep}|${photoPreviewUrl ?? ''}|${cameraStream !== null}|${onbStep.join()}|${onbReady.join()}|${onbDemoOpened.join()}|${onboardingSeen}|${rankingState.status}|${recapFocus}|${recapTeamPhotoUrl ?? ''}`;
  return `${s.phase}|${s.round}|${ps}|${entry}|${gamesPlayed}`;
}

function rebuild(): void {
  const s = engine.state;
  for (const p of s.players) {
    const half = halves[p.id];
    switch (s.phase) {
      case 'LOBBY':
        half.innerHTML = uiScreen === 'onboarding' ? renderOnboarding(p.id) : `<div class="lobby"></div>`;
        break;
      case 'COUNTDOWN':
        half.innerHTML = renderHud(p) + renderInterlude(p);
        break;
      case 'ROUND':
        half.innerHTML = renderHud(p) + renderRoundBody(p) + renderVeil(p);
        break;
      case 'EVENT':
        half.innerHTML = renderHud(p) + renderEventCard(p);
        break;
      case 'ROUND_END':
        half.innerHTML =
          renderHud(p) +
          (rescueHold[p.id] ? renderRescue(p) : eventHoldActive(p.id) ? renderEventHold(p) : renderPanel(p));
        break;
      case 'GAME_OVER':
        half.innerHTML = renderHud(p) + `<div class="lobby"></div>`;
        break;
    }
    // Bilan d'allocation : buvard uni, sans lignes de cahier (retour playtest 22/07 :
    // les lignes se lisaient comme des séparateurs mal placés entre les cartes).
    half.classList.toggle('bilan', s.phase === 'ROUND_END' && !eventHoldActive(p.id) && !rescueHold[p.id]);
  }
  const entryOverlay =
    s.phase === 'LOBBY' && (uiScreen === 'attract' || uiScreen === 'setup' || uiScreen === 'photos');
  // Le classement est consultable depuis l'accueil (phase LOBBY, retour test borne
  // 24/07) comme depuis le reveal (phase GAME_OVER) : sa page ne dépend donc pas
  // de la phase moteur, contrairement aux autres écrans de fin de session.
  const rankingPage = uiScreen === 'ranking';
  overlay.hidden = !(entryOverlay || rankingPage || s.phase === 'COUNTDOWN' || s.phase === 'GAME_OVER');
  // Écrans d'entrée : fond papier opaque (le voile sombre est réservé au countdown/fin).
  // Le reveal est une vraie page papier (comme les écrans d'entrée), pas une
  // modale sur voile sombre : c'est le climax de la session.
  const revealPage = s.phase === 'GAME_OVER' && uiScreen === 'reveal' && revealData !== null;
  const recapPage = s.phase === 'GAME_OVER' && uiScreen === 'recap' && revealData !== null;
  const thanksPage = s.phase === 'GAME_OVER' && uiScreen === 'thanks';
  overlay.classList.toggle('entry', entryOverlay || revealPage || rankingPage || recapPage || thanksPage);
  if (entryOverlay) {
    overlay.innerHTML =
      uiScreen === 'attract' ? renderAttract() : uiScreen === 'setup' ? renderSetup() : renderPhotos();
    // Le rebuild recrée le <video> : rebrancher le flux caméra à chaque fois.
    if (uiScreen === 'photos') {
      const v = document.getElementById('photo-video') as HTMLVideoElement | null;
      if (v && v.srcObject !== cameraStream) {
        v.srcObject = cameraStream;
        void v.play().catch(() => {});
      }
    }
    return;
  }
  if (rankingPage) {
    overlay.innerHTML = renderRanking(rankingState, rankingCtx());
    return;
  }
  if (s.phase === 'COUNTDOWN') {
    overlay.innerHTML = `
      <div class="cd">
        <div class="cd-round">${COPY.countdown.round(s.round + 1, CFG.ROUNDS)}</div>
        <div class="cd-melt">${COPY.countdown.melt(nf.format(CFG.MELT_PER_SECOND[s.round]))}</div>
        ${lastYieldGain > 0 ? `<div class="cd-yield">${COPY.countdown.yield(euros(lastYieldGain))}</div>` : ''}
        <div class="cd-num" id="cd-num"></div>
      </div>`;
    lastCountdown = -1;
  }
  if (s.phase === 'GAME_OVER')
    overlay.innerHTML =
      uiScreen === 'reveal' && revealData
        ? renderReveal(revealData, avatarUrls)
        : uiScreen === 'recap' && revealData
          ? renderRecap(recapCtx())
          : uiScreen === 'thanks'
            ? renderThanks()
            : renderGameOver();
}

function renderAttract(): string {
  return `
    <div class="attract">
      <img class="attract-hero" src="${ART('valorush-emblem')}" alt="" draggable="false">
      <div class="logo attract-logo">${COPY.attract.titleA}<em>${COPY.attract.titleB}</em></div>
      <div class="attract-byline">${COPY.attract.byline} <img src="/art/vocaneo-logo.svg" alt="Vocaneo" draggable="false"></div>
      <p class="attract-hook">${COPY.attract.hook}</p>
      <p class="attract-tagline">${COPY.attract.tagline}</p>
      <button class="cta attract-cta" data-action="attract-go">${COPY.attract.cta}</button>
      ${
        import.meta.env.VITE_API_URL
          ? `<button class="cta attract-ranking-cta" data-action="attract-ranking">${COPY.attract.leaderboardCta}</button>`
          : ''
      }
      <p class="attract-sub">${COPY.attract.sub}</p>
    </div>`;
}

const KB_ROWS = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN-'];

function renderSetup(): string {
  const field = (key: SetupField, label: string, cls: string): string => `
    <button class="setup-field ${cls}${setupFocus === key ? ' focused' : ''}" data-action="setup-focus" data-field="${key}">
      <small>${label}</small>
      <span>${setupValues[key] || '&nbsp;'}</span>
    </button>`;
  const keys = KB_ROWS.map(
    (row) => `<div class="kb-row">${[...row].map((k) => `<button class="kb-key" data-action="kb" data-k="${k}">${k}</button>`).join('')}</div>`,
  ).join('');
  return `
    <div class="setup">
      <h2>${COPY.setup.title}</h2>
      <div class="setup-fields">
        ${field('p0', COPY.setup.fieldP1, 'f-p1')}
        ${field('p1', COPY.setup.fieldP2, 'f-p2')}
        ${field('startup', COPY.setup.fieldStartup, 'f-startup')}
      </div>
      <div class="kb">
        ${keys}
        <div class="kb-row">
          <button class="kb-key kb-wide" data-action="kb" data-k="space">␣</button>
          <button class="kb-key kb-wide" data-action="kb" data-k="back">⌫</button>
          <button class="kb-key kb-wide kb-ok" data-action="kb" data-k="ok">OK</button>
        </div>
      </div>
      <button class="cta setup-go" data-action="setup-go">${COPY.setup.go}</button>
    </div>`;
}

/** Écran photomaton du parcours d'entrée : 3 étapes (fondateur 1, fondateur 2,
 *  équipe), chacune passable. Le viseur (rond pour un portrait, large « photo
 *  de classe » pour l'équipe) devient une pièce polaroid une fois l'aperçu figé. */
function renderPhotos(): string {
  const kind = PHOTO_KINDS[photoStep];
  const c = COPY.photos;
  const title = kind === 'team' ? c.stepTeam : c.stepPlayer(engine.state.players[photoStep as PlayerId].name);
  const dots = [0, 1, 2]
    .map((n) => `<span class="onb-dot${n === photoStep ? ' on' : n < photoStep ? ' done' : ''}"></span>`)
    .join('');
  const captured = photoPreviewUrl !== null;
  const stage = photoPreviewUrl
    ? `<img class="photo-view" src="${photoPreviewUrl}" alt="" draggable="false">`
    : `<video class="photo-view mirror" id="photo-video" autoplay playsinline muted></video>`;
  const actions = photoPreviewUrl
    ? `<button class="cta photo-cta secondary" data-action="photo-retake">${c.retake}</button>
       <button class="cta photo-cta" data-action="photo-keep">${c.keep}</button>`
    : `<button class="cta photo-cta" data-action="photo-take">${c.take}</button>`;
  return `
    <div class="photos">
      <div class="onb-dots">${dots}</div>
      <p class="photo-kicker">${c.kicker}</p>
      <h2 class="photo-title">${title}</h2>
      <div class="photo-frame">
        ${captured ? '' : `<img class="photo-deco" src="${ART('camera-cartoon')}" alt="" draggable="false">`}
        <div class="photo-stage ${kind === 'team' ? 'wide' : 'round'}${captured ? ' captured flash' : ''}">
          ${stage}
          <div class="photo-count" id="photo-count" hidden></div>
        </div>
      </div>
      <p class="photo-hint">${kind === 'team' ? c.hintTeam : c.hintPlayer}</p>
      <div class="photo-actions">${actions}</div>
      <button class="onb-skip" data-action="photo-skip">${c.skip}</button>
    </div>`;
}

function renderOnboarding(id: PlayerId): string {
  const other = engine.state.players[(1 - id) as PlayerId];
  if (onbReady[id]) {
    return `
      <div class="panel onb">
        <div class="waiting">${COPY.onboarding.waiting(other.name)}</div>
      </div>`;
  }
  const step = onbStep[id];
  const dots = [1, 2, 3, 4, 5]
    .map((n) => `<span class="onb-dot${n === step ? ' on' : n < step ? ' done' : ''}"></span>`)
    .join('');
  const skip = `<button class="onb-skip" data-action="onb-skip" data-p="${id}">${COPY.onboarding.skip}</button>`;
  const next = `<button class="ready-btn" data-action="onb-next" data-p="${id}">${COPY.onboarding.next}</button>`;
  const o = COPY.onboarding;
  let body = '';
  if (step === 1) {
    // Scène : le vrai compteur du jeu qui fond en direct (piloté par updateLive).
    body = `
      <h2>${o.step1.title}</h2>
      <p class="onb-caption onb-lead">${o.step1.lead}</p>
      <div class="onb-scene">
        <img class="onb-sprite" src="${ART('banknotes-bundle')}" alt="" draggable="false">
        <div class="treasury onb-counter" data-live="onb-melt-${id}">${euros(CFG.STARTING_CAPITAL / 2)}</div>
        <div class="onb-melt-chip">−${nf.format(CFG.MELT_PER_SECOND[0])} €/s</div>
        <div class="melt-bar onb-melt-bar"><i></i></div>
      </div>
      <p class="onb-caption">${o.step1.caption}</p>
      ${next}`;
  } else if (step === 2) {
    // Scène : la chaîne de multiplicateurs + la vraie enveloppe à ouvrir.
    const opened = onbDemoOpened[id];
    const mults = CFG.MULT_CURVE.slice(0, 4)
      .map((m, i) => `<span class="onb-mult m${i}">${mult(m)}</span>`)
      .join('<span class="onb-mult-arrow">➜</span>');
    // Avant l'ouverture : l'invitation seule. Au reveal : la règle du pourcentage
    // + un bouton SUIVANT (retour playtest 22/07 : le timer ne laissait pas lire).
    body = `
      <h2>${o.step2.title}</h2>
      <p class="onb-caption onb-lead">${o.step2.lead}</p>
      <div class="onb-mults">${mults}</div>
      ${
        opened
          ? `<div class="onb-demo-card">${o.demoCard} <b>${mult(CFG.MULT_CURVE[0])}</b>
               <span class="onb-gain">+${euros((CFG.STARTING_CAPITAL / 2) * (CFG.MULT_CURVE[0] - 1))}</span>
             </div>
             <p class="onb-caption">${o.step2.revealCaption}<br>
               <mark class="onb-punch">${o.step2.revealPunch}</mark></p>
             ${next}`
          : `<button class="onb-demo" data-action="onb-demo" data-p="${id}">
               <img src="${ART('envelope-kraft-closed')}" alt="" draggable="false">
             </button>
             <p class="onb-hint">${o.demoHint}</p>`
      }`;
  } else if (step === 3) {
    // Scène : 3 cartes risque, l'effet en gros symbole plutôt qu'en phrase.
    const cards = o.step3.risks
      .map(
        ([sprite, name, effect, cls, sub]) => `
          <div class="onb-risk ${cls}">
            <img src="${ART(sprite)}" alt="" draggable="false">
            <b>${name}</b>
            <span class="onb-effect">${effect}</span>
            <small>${sub}</small>
          </div>`,
      )
      .join('');
    body = `
      <h2>${o.step3.title}</h2>
      <p class="onb-caption onb-lead">${o.step3.lead}</p>
      <div class="onb-risks">${cards}</div>
      <div class="onb-faillite-banner">${o.step3.failliteWarning}</div>
      <p class="onb-caption">${o.step3.stopPre} <span class="onb-stop-pill">${COPY.stopBtn}</span></p>
      ${next}`;
  } else if (step === 4) {
    // Scène : les deux choix de fin de trimestre en face à face.
    body = `
      <h2>${o.step4.title}</h2>
      <p class="onb-caption onb-lead">${o.step4.lead}</p>
      <div class="onb-choices">
        <div class="onb-choice epargne">
          <img src="${ART('safe')}" alt="" draggable="false">
          <b>${o.step4.epargnerName}</b>
          <span class="onb-effect ok">+${nf.format(CFG.BANK_YIELD_PCT * 100)} %</span>
          <small>${o.step4.epargnerNote}</small>
        </div>
        <div class="onb-choice investir">
          <img src="${ART('rolex-watch')}" alt="" draggable="false">
          <b>${o.step4.investirName}</b>
          <span class="onb-effect gold">+${nf.format(CFG.SHOP_BONUS_PCT * 100)} %</span>
          <small>${o.step4.investirNote}</small>
        </div>
      </div>
      ${next}`;
  } else {
    // Scène : l'équation de la valorisation, lisible sans lire.
    body = `
      <h2>${o.step5.title}</h2>
      <p class="onb-caption">${o.step5.lead}</p>
      <div class="onb-equation">
        <div class="onb-eq-item me"><img src="${ART('coins-stack')}" alt="" draggable="false"><small>${o.step5.you}</small></div>
        <span class="onb-eq-op">+</span>
        <div class="onb-eq-item mate"><img src="${ART('coins-stack')}" alt="" draggable="false"><small>${o.step5.mate}</small></div>
        <span class="onb-eq-op">+</span>
        <div class="onb-eq-item"><img src="${ART('safe')}" alt="" draggable="false"><small>${o.step5.savings}</small></div>
        <span class="onb-eq-op">=</span>
        <div class="onb-eq-item valo"><img src="${ART('trophy')}" alt="" draggable="false"><small>${o.step5.valo}</small></div>
      </div>
      <p class="onb-caption onb-goal">${o.step5.goal}</p>
      <button class="ready-btn" data-action="onb-ready" data-p="${id}">${o.ready}</button>
      <button class="onb-restart" data-action="onb-restart" data-p="${id}">${o.restart}</button>`;
  }
  return `<div class="panel onb"><div class="onb-dots">${dots}</div>${body}${skip}</div>`;
}

/** Avatar rond : la photo de session si elle existe, sinon l'initiale sur la couleur du joueur. */
function avatarHtml(id: PlayerId): string {
  const url = avatarUrls[id];
  if (url) {
    return `<span class="avatar" style="--pc: var(--p${id + 1})"><img src="${url}" alt="" draggable="false"></span>`;
  }
  const initial = (engine.state.players[id].name.trim()[0] ?? '?').toUpperCase();
  return `<span class="avatar avatar-initial" style="--pc: var(--p${id + 1})">${initial}</span>`;
}

function renderHud(p: PlayerState): string {
  return `
    <div class="hud">
      ${avatarHtml(p.id)}
      <div class="hud-body">
        <div class="name">${p.name}</div>
        <div class="sub">
          <span>${COPY.hud.indiv} <b data-live="indiv-${p.id}"></b></span>
          <span>${COPY.hud.bankContrib} <b data-live="contrib-${p.id}"></b></span>
        </div>
      </div>
    </div>`;
}

function renderInterlude(p: PlayerState): string {
  const dead = p.status === 'eliminated';
  return `
    <div class="lobby">
      <div class="treasury${dead ? ' danger' : ''}" data-live="treasury-${p.id}"></div>
      <p class="tagline">${dead ? COPY.interlude.dead : COPY.interlude.ready}</p>
    </div>`;
}

function renderRoundBody(p: PlayerState): string {
  if (p.status === 'eliminated' && p.eliminatedRound !== engine.state.round) {
    // éliminé lors d'une manche précédente : pas de grille du tout
    return `<div class="lobby"><div class="treasury danger">0 €</div></div>`;
  }
  const cells = p.grid.map((_c, i) => renderCell(p.id, i)).join('');
  return `
    <div class="treasury-wrap">
      <div class="treasury" data-live="treasury-${p.id}"></div>
      <div class="melt-line">
        <span class="melt-rate">−${nf.format(CFG.MELT_PER_SECOND[engine.state.round])} €/s</span>
        <span class="melt-bar"><i data-live="melt-${p.id}"></i></span>
      </div>
    </div>
    <div class="coach" data-live="coach-${p.id}"></div>
    <div class="mult-line" data-live="multline-${p.id}">
      <span class="m-cur">${COPY.multLine.current} <b data-live="multcur-${p.id}"></b></span>
      <span class="m-next">${COPY.multLine.next} <b data-live="multnext-${p.id}"></b></span>
    </div>
    <div class="grid" id="grid-${p.id}" style="--rows:${CFG.GRID_ROWS};--cols:${CFG.GRID_COLS}">${cells}</div>
    <button class="stop-btn" data-action="stop" data-p="${p.id}" data-live="stop-${p.id}">${COPY.stopBtn}</button>`;
}

function renderCell(id: PlayerId, index: number): string {
  const p = engine.state.players[id];
  const cell = p.grid[index];
  if (!cell.opened) {
    return cell.type === 'MYSTERE'
      ? `<button class="env mystery" data-action="open" data-p="${id}" data-idx="${index}"><img src="${ART('envelope-mystery')}" alt="" draggable="false"><span class="q">?</span></button>`
      : `<button class="env" data-action="open" data-p="${id}" data-idx="${index}"><img src="${ART('envelope-kraft-closed')}" alt="" draggable="false"></button>`;
  }
  const r = cellResults[id].get(index);
  if (!r) return `<div class="env opened"></div>`;
  let cls = '';
  let sprite = '';
  let big = '';
  let lbl = '';
  // §8 : une Mystère affiche le NOM et le sprite de l'événement tiré (repli générique)
  const mysteryName = r.type === 'MYSTERE' ? (r.mysteryKey && COPY.mystery[r.mysteryKey]) : undefined;
  const mysterySprite = r.mysteryKey ? MYSTERY_ART[r.mysteryKey] : undefined;
  if (r.mult === 0) {
    cls = 'faillite';
    sprite = r.type === 'MYSTERE' ? (mysterySprite ?? 'explosion-cartoon') : 'explosion-cartoon';
    big = '';
    lbl = r.type === 'MYSTERE' ? (mysteryName ?? COPY.cards.mystereFaillite) : COPY.cards.faillite;
  } else if (r.mult === CFG.URSSAF_MULT) {
    cls = 'urssaf';
    sprite = r.type === 'MYSTERE' ? (mysterySprite ?? '') : '';
    big = mult(r.mult);
    lbl = r.type === 'MYSTERE' ? (mysteryName ?? COPY.cards.mystereUrssaf) : COPY.cards.urssaf;
  } else if (r.type === 'MYSTERE') {
    cls = 'mystere-gain';
    sprite = mysterySprite ?? 'coins-stack';
    big = mult(r.mult);
    lbl = mysteryName ?? COPY.cards.mystereGain;
  } else {
    cls = 'contrat';
    sprite = 'banknotes-bundle';
    big = mult(r.mult);
    lbl = COPY.cards.contrat;
  }
  const img = sprite ? `<img class="r-img" src="${ART(sprite)}" alt="" draggable="false">` : '';
  const multHtml = big ? `<span class="mult">${big}</span>` : '';
  // §5 : sur un gain, afficher le montant encaissé (arrondi au millier)
  const amtHtml = r.gain > 0 ? `<span class="amt">+${eurosRounded(r.gain)}</span>` : '';
  return `<div class="env opened"><div class="result ${cls}">${img}${multHtml}${amtHtml}<span class="lbl">${lbl}</span></div></div>`;
}

function renderVeil(p: PlayerState): string {
  const other = engine.state.players[(1 - p.id) as PlayerId];
  const watching = other.status === 'active' ? `<p>${COPY.veil.watching(other.name)}</p>` : '';
  if (p.status === 'stopped') {
    return `
      <div class="veil secured">
        <img class="v-img" src="${ART('safe')}" alt="" draggable="false">
        <h2>${COPY.veil.securedTitle}</h2>
        <div class="big-money">${euros(p.treasury)}</div>
        <p>${COPY.veil.securedSub}</p>
        ${watching}
      </div>`;
  }
  if (p.status === 'eliminated') {
    const melted = p.eliminatedCause === 'FONTE';
    const cause = melted ? COPY.veil.deadByMelt : COPY.veil.deadByHit;
    return `
      <div class="veil dead">
        <img class="v-img" src="${ART(melted ? 'paper-crumpled' : 'explosion-cartoon')}" alt="" draggable="false">
        <h2>${COPY.veil.deadTitle}</h2>
        <p>${cause}</p>
        <p>${COPY.veil.reviveHint}</p>
        ${watching}
      </div>`;
  }
  return '';
}

/** v4 : double faillite sauvée par la banque commune. L'écran enseigne la règle :
 *  la banque est le filet des associés ; vide, la prochaine faillite est fatale. */
function renderRescue(p: PlayerState): string {
  return `
    <div class="panel event-card rescue-card">
      <div class="ev-tag">${COPY.rescue.tag}</div>
      <img class="ev-img" src="${ART('safe-open')}" alt="" draggable="false">
      <h2>${COPY.rescue.title}</h2>
      <div class="ev-verdict none">
        <small>${COPY.rescue.share}</small>
        <b class="ev-amount">+${euros(lastRescueAmount)}</b>
      </div>
      <p class="rescue-warning">${COPY.rescue.warning}</p>
      <button class="ready-btn" data-action="rescue-continue" data-p="${p.id}">${COPY.rescue.continue}</button>
    </div>`;
}

/** §9 : l'issue reste affichée quelques secondes en ROUND_END (l'engine a déjà
 *  effacé eventKey, d'où le recours aux données mémorisées par l'UI). */
function renderEventHold(p: PlayerState): string {
  const out = lastEventOutcome[p.id]!;
  const ev = out.key ? COPY.event.pool[out.key] : null;
  const art = out.key && EVENT_ART[out.key]
    ? `<img class="ev-img" src="${ART(EVENT_ART[out.key])}" alt="" draggable="false">`
    : '';
  return `
    <div class="panel event-card">
      <div class="ev-tag">${COPY.event.tag}</div>
      ${art}
      ${ev ? `<h2>${ev.title}</h2>` : ''}
      ${renderEventVerdict(out)}
      <button class="ready-btn" data-action="ev-continue" data-p="${p.id}">${COPY.event.continue}</button>
    </div>`;
}

function renderEventCard(p: PlayerState): string {
  if (p.status === 'eliminated' || !p.eventKey) {
    return `
      <div class="panel">
        <div class="dead-note">${COPY.panel.deadNote}</div>
        <p class="summary">${COPY.event.deadWait}</p>
      </div>`;
  }
  const ev = COPY.event.pool[p.eventKey];
  const demandPct = CFG.EVENT_POOL.find((e) => e.key === p.eventKey)?.demandPct ?? 0;
  const art = EVENT_ART[p.eventKey]
    ? `<img class="ev-img" src="${ART(EVENT_ART[p.eventKey])}" alt="" draggable="false">`
    : '';
  if (!p.eventAnswered) {
    const demand = demandPct * p.treasury;
    // La contre-offre affichée = l'issue favorable de la négociation (facteur config).
    const offer = demand * CFG.EVENT_OUTCOMES.negotiate[0].factor;
    return `
      <div class="panel event-card">
        <div class="ev-tag">${COPY.event.tag}</div>
        ${art}
        <h2>${ev.title}</h2>
        <p class="summary">${ev.pitch(`<b>${euros100(demand)}</b>`)}</p>
        <div class="ev-choices">
          <button class="ev-btn" data-action="event" data-p="${p.id}" data-choice="accept">${COPY.event.accept}</button>
          <button class="ev-btn" data-action="event" data-p="${p.id}" data-choice="negotiate">${COPY.event.negotiate(`<b class="ev-offer">${euros100(offer)}</b>`)}</button>
          <button class="ev-btn" data-action="event" data-p="${p.id}" data-choice="refuse">${COPY.event.refuse}</button>
        </div>
      </div>`;
  }
  const out = lastEventOutcome[p.id];
  return `
    <div class="panel event-card">
      <div class="ev-tag">${COPY.event.tag}</div>
      ${art}
      <h2>${ev.title}</h2>
      ${out ? renderEventVerdict(out) : ''}
      <div class="waiting-mate">${COPY.event.waitingMate}</div>
    </div>`;
}

function renderPanel(p: PlayerState): string {
  const other = engine.state.players[(1 - p.id) as PlayerId];
  const round = engine.state.round;
  if (p.status === 'eliminated') {
    return `
      <div class="panel">
        <div class="dead-note">${COPY.panel.deadNote}</div>
        <p class="summary">${COPY.panel.deadHint(other.name)}</p>
        <div class="incoming" data-live="incoming-${p.id}"></div>
        ${
          p.ready
            ? `<div class="waiting-mate">${COPY.panel.waitingMate}</div>`
            : `<button class="ready-btn" data-action="ready" data-p="${p.id}">PRÊT</button>`
        }
      </div>`;
  }
  const reviveMode = other.status === 'eliminated';
  // §7 : incrément en % du solde — la trésorerie est figée pendant le panneau
  const step = transferStep(p.treasury, CFG.INPUT_INCREMENT_PCT);
  // Bilan de la manche : le gagnant est celui qui a le plus gagné sur le trimestre.
  // L'autre solde n'est pas dupliqué ici : il se lit sur l'autre moitié de la borne.
  const gain = p.treasury - p.roundEntryTreasury;
  const oGain = other.treasury - other.roundEntryTreasury;
  const meWin = reviveMode || gain > oGain;
  const tie = !meWin && oGain === gain;
  const verdict = tie ? COPY.panel.tieRound : COPY.panel.wonRound(meWin ? p.name : other.name);
  return `
    <div class="panel alloc">
      <h2>${COPY.panel.title(round + 1)}</h2>
      <div class="solde-plaque">
        <small>${COPY.panel.soldeLabel}</small>
        <b>${euros(p.treasury)}</b>
        <span class="solde-delta ${gain >= 0 ? 'up' : 'down'}">${COPY.panel.soldeDelta(`${gain >= 0 ? '+' : '−'}${euros(Math.abs(gain))}`)}</span>
      </div>
      <div class="ribbon${tie ? ' tie' : ''}"><img src="${ART('trophy')}" alt="" draggable="false">${verdict}</div>
      <div class="transfer">
        <span class="t-label">${COPY.panel.bankLabel} <small>${COPY.panel.bankHint(nf.format(CFG.BANK_YIELD_PCT * 100))}</small></span>
        <div class="stepper">
          <button data-action="adj" data-p="${p.id}" data-kind="bank" data-delta="-${step}">−</button>
          <span class="val" data-live="pbank-${p.id}"></span>
          <button data-action="adj" data-p="${p.id}" data-kind="bank" data-delta="${step}">+</button>
          <button class="max" data-action="adjmax" data-p="${p.id}" data-kind="bank">MAX</button>
        </div>
      </div>
      <div class="transfer${reviveMode ? ' revive' : ''}">
        <span class="t-label">${reviveMode ? COPY.panel.reviveLabel(other.name) : COPY.panel.giveLabel(other.name)}</span>
        <div class="stepper">
          <button data-action="adj" data-p="${p.id}" data-kind="give" data-delta="-${step}">−</button>
          <span class="val" data-live="pgive-${p.id}"></span>
          <button data-action="adj" data-p="${p.id}" data-kind="give" data-delta="${step}">+</button>
          <button class="max" data-action="adjmax" data-p="${p.id}" data-kind="give">MAX</button>
        </div>
      </div>
      ${renderShop(p)}
      <div class="rest-box">
        <div class="rest-calc">
          <span class="rc"><b>${euros(p.treasury)}</b><small>${COPY.panel.calcAccount}</small></span>
          <span class="rc-op">−</span>
          <span class="rc off"><b data-live="rcbank-${p.id}"></b><small>${COPY.panel.calcBank}</small></span>
          <span class="rc-op">−</span>
          <span class="rc off"><b data-live="rcgive-${p.id}"></b><small>${COPY.panel.calcGive(other.name)}</small></span>
          <span class="rc-op">−</span>
          <span class="rc off"><b data-live="rcshop-${p.id}"></b><small>${COPY.panel.calcShop}</small></span>
        </div>
        <p class="rest">${COPY.panel.rest(round + 2)} <b data-live="rest-${p.id}"></b></p>
      </div>
      ${
        p.ready
          ? `<div class="waiting-mate">${COPY.panel.waitingMate}</div>`
          : `<button class="ready-btn" data-action="ready" data-p="${p.id}">${COPY.panel.ready(round + 2)}</button>`
      }
    </div>`;
}

// Boutique simplifiée (playtest 22/07) : seule la paire miroir de gains est proposée.
// L'engine garde le support assurance/garantie (§10) si on veut les réactiver.
const SHOP_ITEMS: ShopItem[] = ['rolex', 'seminaire'];

function renderShop(p: PlayerState): string {
  if (!CFG.SHOP_ENABLED) return '';
  const other = engine.state.players[(1 - p.id) as PlayerId];
  const price = engine.shopPrice(p.id);
  const amount = euros(price);
  const pct = nf.format(CFG.SHOP_BONUS_PCT * 100);
  const it = COPY.panel.shopItems;
  const descs: Record<ShopItem, string> = {
    rolex: it.rolex.desc(pct),
    seminaire: it.seminaire.desc(pct, other.name),
    assurance: it.assurance.desc(amount),
    garantie: it.garantie.desc(amount, other.name),
  };
  const cards = SHOP_ITEMS.map(
    (item) => `
      <button class="shop-item" data-action="shop" data-p="${p.id}" data-item="${item}" data-live="shop-${item}-${p.id}">
        <img src="${ART(SHOP_ART[item])}" alt="" draggable="false">
        <div class="shop-item-txt"><b>${it[item].name}</b><span>${descs[item]}</span></div>
        <span class="shop-pay">${COPY.panel.shopPay(amount)}</span>
      </button>`,
  ).join('');
  return `
    <div class="shop">
      <div class="shop-title">${COPY.panel.shopTitle}</div>
      <div class="shop-grid">${cards}</div>
    </div>`;
}

function renderGameOver(): string {
  const s = engine.state;
  const sunk = s.endReason === 'double_elimination';
  const scores = [engine.individualScore(0), engine.individualScore(1)];
  const mvp: PlayerId | -1 = scores[0] === scores[1] ? -1 : scores[0] > scores[1] ? 0 : 1;
  const playersHtml = s.players
    .map((p) => {
      const dead = p.status === 'eliminated';
      return `
        <div class="go-player">
          <span class="n" style="color:${p.id === 0 ? 'var(--p1)' : 'var(--p2)'}">${p.name} ${p.id === mvp ? '👑' : ''}</span>
          <span class="s">${euros(scores[p.id])}</span>
          <span class="st">${dead ? COPY.gameOver.dead((p.eliminatedRound ?? 0) + 1) : COPY.gameOver.survived}</span>
        </div>`;
    })
    .join('');
  const canReplay = gamesPlayed < CFG.MAX_GAMES_PER_SESSION;
  return `
    <div class="go-card">
      <img class="go-img" src="${ART(sunk ? 'explosion-cartoon' : 'trophy')}" alt="" draggable="false">
      <h1 class="${sunk ? 'sunk' : ''}">${sunk ? COPY.gameOver.titleSunk(startupName) : COPY.gameOver.titleCompleted(startupName)}</h1>
      <div class="go-valo"><small>${COPY.gameOver.valoLabel}</small><b>${euros(engine.teamScore())}</b></div>
      <div class="go-players">${playersHtml}</div>
      ${bestValuation > 0 ? `<div class="go-note">${COPY.gameOver.best(euros(bestValuation), bestValuationGame)}</div>` : ''}
      <div class="go-actions">
        ${canReplay ? `<button class="primary" data-action="replay">${COPY.gameOver.replay(gamesPlayed, CFG.MAX_GAMES_PER_SESSION)}</button>` : ''}
        <button class="secondary" data-action="download">${COPY.gameOver.download}</button>
        <button class="primary" data-action="reveal">${COPY.gameOver.reveal}</button>
      </div>
      <div class="go-note">${COPY.gameOver.note}</div>
    </div>`;
}

// ------------------------------------------------------------- mises à jour live

function live(id: string): HTMLElement | null {
  return document.querySelector(`[data-live="${id}"]`);
}

function updateLive(): void {
  const s = engine.state;
  // Tutoriel étape 1 : le compteur fond sous les yeux du joueur (boucle 5 000 → 2 000).
  if (uiScreen === 'onboarding') {
    for (const id of [0, 1] as PlayerId[]) {
      const el = live(`onb-melt-${id}`);
      if (el) {
        const elapsed = (performance.now() % 12000) / 1000;
        el.textContent = euros(CFG.STARTING_CAPITAL / 2 - elapsed * CFG.MELT_PER_SECOND[0]);
      }
    }
  }
  for (const p of s.players) {
    const t = live(`treasury-${p.id}`);
    if (t) {
      const txt = euros(p.treasury);
      if (t.textContent !== txt) t.textContent = txt;
      const danger =
        s.phase === 'ROUND' && p.status === 'active' && p.treasury < CFG.MELT_PER_SECOND[s.round] * 6;
      t.classList.toggle('danger', danger || p.status === 'eliminated');
    }
    const bar = live(`melt-${p.id}`);
    if (bar) {
      const ratio = p.roundEntryTreasury > 0 ? Math.min(1, p.treasury / p.roundEntryTreasury) : 0;
      bar.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
    const ind = live(`indiv-${p.id}`);
    if (ind) ind.textContent = euros(engine.individualScore(p.id));
    const contrib = live(`contrib-${p.id}`);
    if (contrib) contrib.textContent = euros(p.bankContribution);
    const stop = live(`stop-${p.id}`) as HTMLButtonElement | null;
    if (stop) stop.disabled = !(p.status === 'active' && p.canStop);
    // bandeau multiplicateur (§3) : × du prochain Contrat, et celui d'après
    const mline = live(`multline-${p.id}`);
    if (mline) {
      mline.classList.toggle('off', p.status !== 'active');
      const curve = CFG.MULT_CURVE;
      const cur = live(`multcur-${p.id}`);
      if (cur) {
        const bonus = p.contractBonusPct > 0 ? ` +${nf.format(p.contractBonusPct * 100)} %` : '';
        const txt = mult(engine.contractMult(p.id)) + bonus;
        if (cur.textContent !== txt) cur.textContent = txt;
      }
      const next = live(`multnext-${p.id}`);
      if (next) {
        const txt = mult(curve[Math.min(p.contractsThisRound + 1, curve.length - 1)]);
        if (next.textContent !== txt) next.textContent = txt;
      }
    }
    const coach = live(`coach-${p.id}`);
    if (coach) {
      let msg = '';
      let saved = false;
      const note = savedNote[p.id];
      if (note && performance.now() < note.until && p.status === 'active') {
        msg = note.text; // §10 : le sauvetage par le filet prime sur tout
        saved = true;
      } else if (p.status === 'active') {
        if (p.opensThisRound === 0) msg = COPY.coach.firstOpen;
        else if (p.afterSetback) msg = COPY.coach.afterSetback;
        else msg = COPY.coach.cruising;
      }
      if (coach.textContent !== msg) coach.textContent = msg;
      coach.classList.toggle('saved', saved);
    }
    // panneau — boutique §10 : sélection et accessibilité en direct
    if (s.phase === 'ROUND_END' && p.status !== 'eliminated') {
      const affordable = engine.shopPrice(p.id) <= p.treasury - p.pendingBank - p.pendingGive;
      for (const item of SHOP_ITEMS) {
        const btn = live(`shop-${item}-${p.id}`) as HTMLButtonElement | null;
        if (!btn) continue;
        const selected = p.pendingShopItem === item;
        btn.classList.toggle('selected', selected);
        btn.disabled = p.ready || (!selected && !affordable);
      }
    }
    const pb = live(`pbank-${p.id}`);
    if (pb) pb.textContent = euros(p.pendingBank);
    const pg = live(`pgive-${p.id}`);
    if (pg) pg.textContent = euros(p.pendingGive);
    // décomposition du solde de départ : chaque terme s'estompe tant qu'il est nul
    const shopCost = p.pendingShopItem ? engine.shopPrice(p.id) : 0;
    const calcTerms: [string, number][] = [
      [`rcbank-${p.id}`, p.pendingBank],
      [`rcgive-${p.id}`, p.pendingGive],
      [`rcshop-${p.id}`, shopCost],
    ];
    for (const [key, value] of calcTerms) {
      const el = live(key);
      if (el) {
        el.textContent = euros(value);
        el.closest('.rc')?.classList.toggle('off', value === 0);
      }
    }
    const rest = live(`rest-${p.id}`);
    if (rest) rest.textContent = euros(engine.availableForTransfer(p.id));
    const inc = live(`incoming-${p.id}`);
    if (inc) {
      const other = s.players[(1 - p.id) as PlayerId];
      const msg = other.pendingGive > 0 ? COPY.panel.incoming(other.name, euros(other.pendingGive)) : '';
      if (inc.textContent !== msg) inc.textContent = msg;
    }
  }
  spineBank.textContent = euros(s.bank);
  spineValo.textContent = euros(engine.teamScore());
  spineRound.textContent =
    s.phase === 'LOBBY'
      ? COPY.spine.game(gamesPlayed + 1)
      : COPY.spine.round(Math.min(s.round + 1, CFG.ROUNDS), CFG.ROUNDS);
  spineBest.textContent =
    s.phase !== 'LOBBY' && startupName
      ? startupName
      : bestValuation > 0
        ? COPY.spine.best(euros(bestValuation))
        : COPY.spine.idle;

  // compte à rebours
  if (s.phase === 'COUNTDOWN' && s.countdownEndsAt !== null) {
    const remaining = Math.max(0, Math.ceil((s.countdownEndsAt - performance.now()) / 1000));
    if (remaining !== lastCountdown) {
      lastCountdown = remaining;
      const el = document.getElementById('cd-num');
      if (el) {
        const node = el.cloneNode(false) as HTMLElement; // retrigger l'animation CSS
        node.textContent = remaining > 0 ? String(remaining) : COPY.countdown.go;
        el.replaceWith(node);
      }
      if (remaining > 0) sfx.countdownBeep();
      else sfx.go();
    }
  }
}

// ------------------------------------------------------------- effets des événements

function consumeEvents(): void {
  const evts = engine.events;
  while (eventCursor < evts.length) {
    const e = evts[eventCursor++];
    switch (e.t) {
      case 'round_start':
        cellResults = [new Map(), new Map()];
        lastYieldGain = 0;
        lastEventOutcome = [null, null];
        eventHold = [false, false];
        rescueHold = [false, false];
        savedNote = [null, null];
        break;
      case 'event_choice': {
        const loss = e.treasuryBefore - e.treasuryAfter;
        const o = COPY.event.outcomes;
        let label: string;
        let tone: EventOutcomeNote['tone'];
        if (e.choice === 'accept') {
          label = o.accept;
          tone = 'full';
        } else if (e.choice === 'negotiate') {
          const reduced = e.lossPct < e.demandPct * 0.99;
          label = reduced ? o.negoLow : o.negoHigh;
          tone = reduced ? 'reduced' : 'full';
        } else {
          label = e.lossPct === 0 ? o.refuseOk : o.refuseHit;
          tone = e.lossPct === 0 ? 'none' : 'full';
        }
        lastEventOutcome[e.player] = { loss, label, tone, key: e.eventKey ?? null };
        eventHold[e.player] = true;
        if (loss > 0) {
          sfx.stamp();
          flashTreasury(live(`treasury-${e.player}`), false);
        } else {
          sfx.kaChing();
        }
        break;
      }
      case 'bank_yield':
        lastYieldGain = e.bankAfter - e.bankBefore;
        sfx.kaChing();
        break;
      case 'shop_save': {
        sfx.revive();
        flashTreasury(live(`treasury-${e.player}`), true);
        const label = e.cause === 'FAILLITE' ? COPY.shopSave.fromFaillite : COPY.shopSave.fromMelt;
        savedNote[e.player] = { text: label(euros(e.amount)), until: performance.now() + 5000 };
        break;
      }
      case 'bank_rescue': {
        sfx.revive();
        lastRescueAmount = e.amountEach;
        rescueHold = [true, true];
        break;
      }
      case 'open': {
        cellResults[e.player].set(e.index, {
          type: e.type,
          mult: e.mult,
          gain: e.treasuryAfter - e.treasuryBefore,
          mysteryKey: e.mysteryKey,
        });
        const grid = document.getElementById(`grid-${e.player}`);
        if (grid && grid.children[e.index]) {
          const fresh = document.createElement('template');
          fresh.innerHTML = renderCell(e.player, e.index);
          grid.children[e.index].replaceWith(fresh.content.firstElementChild!);
        }
        const t = live(`treasury-${e.player}`);
        if (e.type === 'MYSTERE') sfx.mystery();
        if (e.mult === 0) {
          sfx.explosion();
          halves[e.player].classList.remove('shake');
          void halves[e.player].offsetWidth;
          halves[e.player].classList.add('shake');
        } else if (e.mult <= CFG.URSSAF_MULT) {
          sfx.stamp();
          flashTreasury(t, false);
        } else if (e.mult >= 1.8) {
          sfx.bigGain();
          flashTreasury(t, true);
        } else {
          sfx.kaChing();
          flashTreasury(t, true);
        }
        break;
      }
      case 'stop':
        sfx.stopSecure();
        break;
      case 'eliminated':
        if (e.cause === 'FONTE') sfx.explosion();
        break;
      case 'transfer':
        if (e.revives) sfx.revive();
        break;
      case 'ready':
        sfx.tap();
        break;
      case 'game_over': {
        gamesPlayed += 1;
        if (e.teamScore > bestValuation) {
          bestValuation = e.teamScore;
          bestValuationGame = gamesPlayed;
        }
        if (e.reason === 'completed') sfx.revive();
        else sfx.explosion();
        try {
          const log = engine.toLog();
          sessionLogs.push(log);
          // sessionTokens doit rester aligné index à index sur sessionLogs (referenceIndex
          // du reveal indexe les deux) : même si recordGame échoue, on pousse un repli.
          try {
            sessionTokens.push(recordGame(log, sessionId || undefined).token);
          } catch (err) {
            sessionTokens.push(null);
            throw err;
          }
        } catch (err) {
          console.error('persistance locale de la partie impossible', err);
        }
        void syncQueue?.flush();
        break;
      }
      default:
        break;
    }
  }
}

function flashTreasury(el: HTMLElement | null, up: boolean): void {
  if (!el) return;
  el.classList.remove('flash-up', 'flash-down');
  void el.offsetWidth;
  el.classList.add(up ? 'flash-up' : 'flash-down');
}

// ------------------------------------------------------------- entrées tactiles

/** répétition automatique pour les steppers (appui maintenu) */
const repeats = new Map<number, ReturnType<typeof setInterval>>();

app.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!target) return;
  ev.preventDefault();
  const now = performance.now();
  const action = target.dataset.action!;
  const p = Number(target.dataset.p ?? -1) as PlayerId;

  switch (action) {
    case 'attract-go':
      sfx.tap();
      uiScreen = 'setup';
      break;
    case 'attract-ranking':
      sfx.tap();
      rankingOrigin = 'attract';
      uiScreen = 'ranking';
      loadRanking();
      break;
    case 'setup-focus':
      sfx.tap();
      setupFocus = target.dataset.field as SetupField;
      break;
    case 'kb': {
      sfx.tap();
      const k = target.dataset.k!;
      const cur = setupValues[setupFocus];
      if (k === 'back') setupValues[setupFocus] = cur.slice(0, -1);
      else if (k === 'ok') setupFocus = setupFocus === 'p0' ? 'p1' : 'startup';
      else if (cur.length < 12) setupValues[setupFocus] = cur + (k === 'space' ? ' ' : k);
      break;
    }
    case 'setup-go': {
      sfx.tap();
      const n0 = setupValues.p0.trim() || COPY.defaultNames[0];
      const n1 = setupValues.p1.trim() || COPY.defaultNames[1];
      startupName = setupValues.startup.trim() || COPY.setup.defaultStartup;
      engine = new GameEngine(CFG, newSeed(), [n0, n1], startupName);
      eventCursor = 0;
      cellResults = [new Map(), new Map()];
      sessionId = crypto.randomUUID();
      photoStep = 0;
      uiScreen = 'photos';
      void openCamera().then((stream) => {
        if (uiScreen !== 'photos') {
          // L'utilisateur a déjà quitté l'écran (caméra lente) : on libère.
          closeCamera(stream);
          return;
        }
        if (!stream) {
          // Caméra refusée/absente : on saute l'écran, sans erreur visible (§13).
          finishPhotos();
          return;
        }
        cameraStream = stream;
      });
      break;
    }
    case 'photo-take': {
      if (photoCountdown > 0 || photoPreviewUrl) break;
      sfx.countdownBeep();
      photoCountdown = 3;
      // Mise à jour DOM directe (pattern cd-num) : passer par signature()/rebuild
      // recréerait le <video> à chaque seconde (flicker du flux caméra).
      const showCount = (): void => {
        const el = document.getElementById('photo-count');
        if (!el) return;
        const node = el.cloneNode(false) as HTMLElement; // retrigger l'animation CSS (pattern cd-num)
        node.hidden = photoCountdown === 0;
        node.textContent = String(photoCountdown);
        el.replaceWith(node);
      };
      showCount();
      photoCountdownTimer = setInterval(() => {
        photoCountdown -= 1;
        showCount();
        if (photoCountdown > 0) {
          sfx.countdownBeep();
          return;
        }
        clearInterval(photoCountdownTimer!);
        photoCountdownTimer = null;
        const video = document.getElementById('photo-video') as HTMLVideoElement | null;
        if (!video || video.videoWidth === 0) return; // flux pas prêt : retour au direct
        void takePhoto(video, PHOTO_KINDS[photoStep])
          .then((blob) => {
            sfx.go();
            photoShot = blob;
            photoPreviewUrl = URL.createObjectURL(blob);
          })
          .catch(() => {
            // Capture échouée : on reste sur le direct, le joueur peut retenter.
          });
      }, 1000);
      break;
    }
    case 'photo-retake':
      sfx.tap();
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = null;
      photoShot = null;
      break;
    case 'photo-keep': {
      sfx.tap();
      const kind = PHOTO_KINDS[photoStep];
      if (photoShot) {
        photosTaken += 1;
        void photoStore
          .put(sessionId, kind, photoShot)
          .then(() => photoQueue?.flush())
          .catch((err) => console.error('persistance photo impossible', err));
        if (kind !== 'team' && photoPreviewUrl) {
          // L'object URL devient l'avatar de la session : transfert, pas de revoke.
          avatarUrls[photoStep as PlayerId] = photoPreviewUrl;
          photoPreviewUrl = null;
        }
      }
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = null;
      photoShot = null;
      if (photoStep === 2) finishPhotos();
      else photoStep = (photoStep + 1) as 0 | 1 | 2;
      break;
    }
    case 'photo-skip':
      sfx.tap();
      cancelPhotoCountdown();
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = null;
      photoShot = null;
      if (photoStep === 2) finishPhotos();
      else photoStep = (photoStep + 1) as 0 | 1 | 2;
      break;
    case 'onb-next':
      sfx.tap();
      onbStep[p] = Math.min(5, onbStep[p] + 1);
      break;
    case 'onb-demo':
      sfx.kaChing();
      onbDemoOpened[p] = true;
      break;
    case 'onb-restart':
      sfx.tap();
      onbStep[p] = 1;
      onbDemoOpened[p] = false;
      break;
    case 'ev-continue':
      sfx.tap();
      eventHold[p] = false;
      break;
    case 'rescue-continue':
      sfx.tap();
      rescueHold[p] = false;
      break;
    case 'onb-skip':
    case 'onb-ready':
      sfx.tap();
      onbReady[p] = true;
      break;
    case 'open':
      engine.openEnvelope(p, Number(target.dataset.idx), now);
      break;
    case 'stop':
      engine.stop(p, now);
      break;
    case 'ready':
      engine.setReady(p, now);
      break;
    case 'event':
      engine.answerEvent(p, target.dataset.choice as EventChoice, now);
      break;
    case 'shop': {
      const item = target.dataset.item as ShopItem;
      const cur = engine.state.players[p].pendingShopItem;
      engine.setShopItem(p, cur === item ? null : item);
      sfx.tap();
      break;
    }
    case 'adj': {
      const kind = target.dataset.kind as 'bank' | 'give';
      const delta = Number(target.dataset.delta);
      const doAdj = (): void => {
        engine.adjustPending(p, kind, delta);
        sfx.tap();
      };
      doAdj();
      const start = setTimeout(() => {
        repeats.set(ev.pointerId, setInterval(doAdj, 110));
      }, 380);
      repeats.set(ev.pointerId, start as unknown as ReturnType<typeof setInterval>);
      break;
    }
    case 'adjmax': {
      const kind = target.dataset.kind as 'bank' | 'give';
      engine.adjustPending(p, kind, engine.availableForTransfer(p) + 1e9);
      sfx.tap();
      break;
    }
    case 'replay':
      sfx.tap();
      resetGame();
      engine.startGame(now);
      break;
    case 'reveal':
      sfx.tap();
      try {
        revealData = computeSessionReveal(sessionLogs, CFG);
        uiScreen = 'reveal';
      } catch (err) {
        // Jamais de cul-de-sac sur la borne : quota atteint, ce bouton est la
        // seule sortie du game over — en cas d'échec, on clôt la session.
        console.error('reveal impossible', err);
        endSession();
      }
      break;
    case 'reveal-end':
      sfx.tap();
      if (import.meta.env.VITE_API_URL) {
        rankingOrigin = 'reveal';
        uiScreen = 'ranking';
        loadRanking();
      } else {
        // VITE_API_URL absent : écran classements sauté (il dépend du serveur),
        // mais le récap est offline-first (contactQueue) : la session continue.
        uiScreen = 'recap';
        loadRecapAssets();
      }
      break;
    case 'ranking-retry':
      sfx.tap();
      loadRanking();
      break;
    case 'ranking-continue':
      sfx.tap();
      if (rankingOrigin === 'attract') {
        // Consultation depuis l'accueil : rien à conclure, retour direct.
        uiScreen = 'attract';
      } else {
        uiScreen = 'recap';
        loadRecapAssets();
      }
      break;
    case 'recap-focus':
      sfx.tap();
      recapFocus = Number(target.dataset.idx) as 0 | 1;
      break;
    case 'recap-kb': {
      sfx.tap();
      const k = target.dataset.k!;
      if (k === 'ok') {
        // Changement de champ actif : reste sur signature()/rebuild (recapFocus y
        // est toujours) — un rebuild par champ est acceptable, ce n'est pas le
        // chemin chaud (contrairement à une lettre tapée).
        recapFocus = recapFocus === 0 ? 1 : 0;
        break;
      }
      const cur = recapEmails[recapFocus];
      recapEmails[recapFocus] = k === 'back' ? cur.slice(0, -1) : cur.length < 40 ? cur + k : cur;
      updateRecapFieldLive(recapFocus);
      break;
    }
    case 'recap-done': {
      sfx.tap();
      const validEmails = ([0, 1] as const)
        .map((i) => ({ playerIndex: i, email: recapEmails[i].trim().toLowerCase() }))
        .filter((e) => EMAIL_RE.test(e.email));
      const token = referenceToken();
      // token null seulement dans le cas dégénéré où aucune partie de la
      // session n'a de token (aucun game_over enregistré). Une chaîne vide
      // serait rejetée définitivement par le serveur (400) : on refuse
      // d'enqueue plutôt que de perdre le contact silencieusement, et on ne
      // montre pas l'écran « merci » puisque rien ne sera jamais envoyé.
      if (validEmails.length > 0 && token) {
        enqueueContact({
          sessionId,
          referenceToken: token,
          photosExpected: photosTaken,
          emails: validEmails,
        });
        void contactQueue?.flush();
        uiScreen = 'thanks';
        thanksTimer = setTimeout(() => {
          thanksTimer = null;
          if (uiScreen === 'thanks') endSession();
        }, 3000);
      } else {
        endSession();
      }
      break;
    }
    case 'download':
      downloadLog();
      break;
  }
});

const clearRepeat = (ev: PointerEvent): void => {
  const r = repeats.get(ev.pointerId);
  if (r !== undefined) {
    clearTimeout(r);
    clearInterval(r);
    repeats.delete(ev.pointerId);
  }
};
window.addEventListener('pointerup', clearRepeat);
window.addEventListener('pointercancel', clearRepeat);

document.addEventListener('contextmenu', (e) => e.preventDefault());

function downloadLog(): void {
  const blob = new Blob([JSON.stringify(engine.toLog(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `valorush-log-${engine.seed}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ------------------------------------------------------------- mise à l'échelle de la scène

// La scène est fixe (1920×1080 = la borne) et mise à l'échelle pour tenir
// dans la fenêtre : rendu identique partout, letterbox si le ratio diffère.
const STAGE_W = 1920;
const STAGE_H = 1080;

function fitStage(): void {
  const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  app.style.setProperty('--stage-scale', scale.toFixed(4));
}

window.addEventListener('resize', fitStage);
fitStage();

// ------------------------------------------------------------- boucle principale

function frame(): void {
  engine.tick(performance.now());
  consumeEvents();
  // Les deux prêts → la partie démarre.
  if (uiScreen === 'onboarding' && onbReady[0] && onbReady[1]) {
    uiScreen = 'game';
    onboardingSeen = true;
    engine.startGame(performance.now());
  }
  const sig = signature();
  if (sig !== lastSignature) {
    lastSignature = sig;
    rebuild();
  }
  updateLive();
  requestAnimationFrame(frame);
}

rebuild();
lastSignature = signature();
requestAnimationFrame(frame);
