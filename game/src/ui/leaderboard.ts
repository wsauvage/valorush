// game/src/ui/leaderboard.ts
// Écran classements (après le reveal) : rang réel de la session dans
// l'événement du festival, servi par le serveur (GET /api/leaderboard).
// Offline-first : erreur réseau jamais bloquante (message + Réessayer + Continuer),
// écran sauté entièrement si VITE_API_URL est absent (géré par main.ts).
// Wording : src/ui/copy.yaml — DA : src/style.css (mêmes classes .rk-* que le reveal).

import { COPY } from './copy';

/** Les noms viennent du serveur (autres équipes, autres clients de l'API) : jamais de HTML brut. */
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Une ligne de classement telle que renvoyée par GET /api/leaderboard. */
export interface LbEntry {
  rank: number;
  startupName: string;
  pseudos?: [string, string];
  pseudo?: string;
  teamScore?: number;
  individualScore?: number;
  photoUrl: string | null;
}

/** Rang réel de CETTE session dans l'événement (omis si le token est inconnu du serveur). */
export interface LeaderboardYou {
  teamRank: number;
  teamCount: number;
  individual: { playerIndex: 0 | 1; rank: number }[];
}

export interface LeaderboardPayload {
  entries: LbEntry[];
  you?: LeaderboardYou;
}

export type RankingStatus = 'idle' | 'loading' | 'ok' | 'error';

export interface RankingState {
  status: RankingStatus;
  team?: LeaderboardPayload;
  individual?: LeaderboardPayload;
}

export interface RankingCtx {
  names: [string, string];
  startupName: string;
  /** Avatars de LA session en cours (photos individuelles) — repli d'affichage si le
   *  serveur n'a pas encore reçu/exposé la photo (upload en file, réseau juste revenu…). */
  avatarUrls: [string | null, string | null];
  teamScore: number;
  /** D'où vient la navigation vers cet écran : depuis le reveal (fin de session,
   *  le CTA continue vers le récap) ou depuis l'accueil (simple consultation,
   *  le CTA revient à l'accueil). Absent = 'reveal' (comportement historique). */
  origin?: 'reveal' | 'attract';
}

export interface RankingRow {
  rank: number;
  title: string;
  sub?: string;
  score: number;
  photoUrl: string | null;
  mine: boolean;
}

export interface RankingView {
  team: {
    /** Rangs 1-3, illustrés en podium. */
    podium: RankingRow[];
    /** Rangs 4-10, liste compacte. */
    rest: RankingRow[];
    /** "Vous êtes 14e sur 27" — toujours affiché dès que le serveur connaît notre rang
     *  (même si l'équipe est déjà visible dans le top 10 : la ligne surlignée peut
     *  passer inaperçue sur une borne consultée en mouvement). */
    youNote: string | null;
  };
  individual: {
    /** Top 10. */
    rows: RankingRow[];
    /** Une note par joueur de la session, toujours affichée (même logique que youNote). */
    youNotes: string[];
  };
}

/** "1er", "2e", "14e"… — jamais de suffixe figé dans le copy (le cas 1 diffère des autres). */
function ordinal(n: number): string {
  return n === 1 ? '1er' : `${n}e`;
}

/** Sessions jamais réellement jouées (champs laissés au défaut, ex. quitté à la
 *  volée en test) : elles polluent le classement sous un nom qui ressemble
 *  trait pour trait à un vrai visiteur qui n'a pas encore joué. On les exclut
 *  purement et simplement, quel que soit `origin` — ce n'est pas une vraie
 *  concurrente, jamais une question de "qui regarde l'écran". */
const isPlaceholderTeam = (name: string): boolean => name === COPY.setup.defaultStartup;
const isPlaceholderPseudo = (name: string): boolean => (COPY.defaultNames as readonly string[]).includes(name);

export function buildRankingView(
  team: LeaderboardPayload | undefined,
  individual: LeaderboardPayload | undefined,
  ctx: RankingCtx,
): RankingView {
  const teamEntries = (team?.entries ?? []).filter((e) => !isPlaceholderTeam(e.startupName));
  // Depuis l'accueil (aucune partie jouée), aucun "vous" ne doit apparaître —
  // même si le serveur, par un token résiduel, en renvoyait un : on l'ignore
  // à la source plutôt que de compter sur un filtrage d'affichage fragile.
  const teamYou = ctx.origin === 'attract' ? undefined : team?.you;
  const teamRows: RankingRow[] = teamEntries.map((e) => ({
    rank: e.rank,
    title: esc(e.startupName),
    sub: e.pseudos ? e.pseudos.map(esc).join(' & ') : undefined,
    score: e.teamScore ?? 0,
    photoUrl: e.photoUrl,
    mine: teamYou !== undefined && e.rank === teamYou.teamRank,
  }));
  // Toujours affiché quand le serveur connaît notre rang — pas seulement hors top 10 :
  // « Vous êtes 1er sur 1 » doit se lire même quand l'équipe est déjà en tête du podium.
  const youNote = teamYou ? `${esc(ctx.startupName)} — ${COPY.ranking.you(ordinal(teamYou.teamRank), teamYou.teamCount)}` : null;

  const indivEntries = (individual?.entries ?? []).filter((e) => !isPlaceholderPseudo(e.pseudo ?? ''));
  const indivYou = ctx.origin === 'attract' ? undefined : individual?.you;
  const mineRanks = new Map((indivYou?.individual ?? []).map((i) => [i.rank, i.playerIndex] as const));
  const indivRows: RankingRow[] = indivEntries.map((e) => {
    const playerIndex = mineRanks.get(e.rank);
    const mine = playerIndex !== undefined;
    return {
      rank: e.rank,
      title: esc(e.pseudo ?? ''),
      score: e.individualScore ?? 0,
      // Repli sur l'avatar de session si le serveur n'a pas (encore) de photo pour MA ligne.
      photoUrl: mine && e.photoUrl === null ? ctx.avatarUrls[playerIndex] : e.photoUrl,
      mine,
    };
  });
  // Total individuel = 2 joueurs par équipe : le serveur n'expose que le nombre d'équipes.
  const indivTotal = indivYou ? indivYou.teamCount * 2 : 0;
  const youNotes = (indivYou?.individual ?? []).map(
    (i) => `${esc(ctx.names[i.playerIndex])} — ${COPY.ranking.youIndividual(ordinal(i.rank), indivTotal)}`,
  );

  return {
    team: {
      podium: teamRows.slice(0, 3),
      rest: teamRows.slice(3, 10),
      youNote,
    },
    individual: {
      rows: indivRows.slice(0, 10),
      youNotes,
    },
  };
}

const ART = (name: string): string => `/art/${name}.png`;

function rowAvatar(row: RankingRow, shape: 'polaroid' | 'round'): string {
  if (row.photoUrl) {
    const escapedUrl = esc(row.photoUrl);
    return shape === 'polaroid'
      ? `<span class="rk-polaroid"><img src="${escapedUrl}" alt="" draggable="false"></span>`
      : `<span class="rk-avatar"><img src="${escapedUrl}" alt="" draggable="false"></span>`;
  }
  if (shape === 'polaroid') {
    return `<span class="rk-polaroid rk-polaroid-fallback"><img src="${ART('valorush-emblem')}" alt="" draggable="false"></span>`;
  }
  const initial = (row.title.trim()[0] ?? '?').toUpperCase();
  return `<span class="rk-avatar rk-avatar-fallback">${initial}</span>`;
}

function renderPodiumSpot(row: RankingRow | undefined, place: 1 | 2 | 3): string {
  if (!row) return `<div class="rk-spot rk-spot-${place} empty"><div class="rk-step rk-step-${place}"></div></div>`;
  // Le podium se lit comme un vrai podium de festival : marche or/argent/bronze
  // sous chaque équipe, trophée en écusson au-dessus de la 1ère place.
  const crown = place === 1 ? `<img class="rk-crown" src="${ART('trophy')}" alt="" draggable="false">` : '';
  return `
    <div class="rk-spot rk-spot-${place}${row.mine ? ' mine' : ''}">
      ${crown}
      ${rowAvatar(row, 'polaroid')}
      <div class="rk-name">${row.title}</div>
      <div class="rk-score">${Math.round(row.score).toLocaleString('fr-FR')} €</div>
      <div class="rk-step rk-step-${place}"><span class="rk-step-num">${row.rank}</span></div>
    </div>`;
}

function renderTeamRestRow(row: RankingRow): string {
  return `
    <div class="rk-row${row.mine ? ' mine' : ''}">
      <span class="rk-row-rank">${row.rank}</span>
      <span class="rk-row-name">${row.title}</span>
      <span class="rk-row-score">${Math.round(row.score).toLocaleString('fr-FR')} €</span>
    </div>`;
}

function renderIndivRow(row: RankingRow): string {
  return `
    <div class="rk-row rk-row-indiv${row.mine ? ' mine' : ''}">
      <span class="rk-row-rank">${row.rank}</span>
      ${rowAvatar(row, 'round')}
      <span class="rk-row-name">${row.title}</span>
      <span class="rk-row-score">${Math.round(row.score).toLocaleString('fr-FR')} €</span>
    </div>`;
}

function renderPanels(state: RankingState, ctx: RankingCtx): string {
  const view = buildRankingView(state.team, state.individual, ctx);
  const podium = [1, 2, 3].map((n) => renderPodiumSpot(view.team.podium[n - 1], n as 1 | 2 | 3)).join('');
  const teamRest = view.team.rest.map(renderTeamRestRow).join('');
  const indivRows = view.individual.rows.map(renderIndivRow).join('');
  return `
    <div class="rk-panels">
      <section class="rk-panel">
        <h2 class="rk-panel-title">${COPY.ranking.teamTitle}</h2>
        <div class="rk-podium">${podium}</div>
        ${teamRest ? `<div class="rk-list">${teamRest}</div>` : ''}
        ${view.team.youNote ? `<p class="rk-outside">${view.team.youNote}</p>` : ''}
      </section>
      <section class="rk-panel">
        <h2 class="rk-panel-title">${COPY.ranking.indivTitle}</h2>
        <div class="rk-list rk-list-indiv">${indivRows}</div>
        ${view.individual.youNotes.map((n) => `<p class="rk-outside">${n}</p>`).join('')}
      </section>
    </div>`;
}

export function renderRanking(state: RankingState, ctx: RankingCtx): string {
  const c = COPY.ranking;
  // Consulté depuis l'accueil : le bouton ramène à l'accueil plutôt que d'enchaîner
  // vers le récap (il n'y a pas de session à conclure).
  const continueLabel = ctx.origin === 'attract' ? c.backHome : c.continue;
  const head = `
    <header class="rk-head">
      <div class="rk-kicker">${c.kicker}</div>
      <h1 class="rk-h1">${c.title}</h1>
    </header>`;

  if (state.status === 'error') {
    return `
      <div class="ranking">
        ${head}
        <div class="rk-error">
          <p>${c.error}</p>
          <div class="go-actions">
            <button class="secondary" data-action="ranking-retry">${c.retry}</button>
            <button class="primary" data-action="ranking-continue">${continueLabel}</button>
          </div>
        </div>
      </div>`;
  }

  if (state.status !== 'ok') {
    return `
      <div class="ranking">
        ${head}
        <p class="rk-loading">${c.loading}</p>
      </div>`;
  }

  return `
    <div class="ranking">
      ${head}
      ${renderPanels(state, ctx)}
      <div class="go-actions rk-actions"><button class="primary" data-action="ranking-continue">${continueLabel}</button></div>
    </div>`;
}
