// game/src/ui/recap.ts
// Dernier écran de la session : la récompense (photo d'équipe en polaroid,
// mini-cartes profil, verdict duo) puis la saisie des emails — clavier
// setup étendu (chiffres + symboles email). Wording : src/ui/copy.yaml —
// DA : src/style.css (même langage papier/kraft que reveal.ts/leaderboard.ts).

import type { SessionReveal } from '../profile';
import { COPY } from './copy';

/** Validation minimale — la forme seule (offline-first : jamais de vérif DNS/MX). */
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface RecapCtx {
  reveal: SessionReveal;
  /** Avatars de session (photos individuelles) — repli si la photo d'équipe manque. */
  avatarUrls: [string | null, string | null];
  /** Object URL de la photo d'équipe (photoStore), null tant qu'elle charge ou est absente. */
  teamPhotoUrl: string | null;
  emails: [string, string];
  focus: 0 | 1;
}

const ART = (name: string): string => `/art/${name}.png`;

// Mêmes lettres que le clavier du setup, complétées §1d d'une ligne chiffres
// et d'une ligne symboles email (avec .COM/.FR en touches larges — le
// domaine le plus fréquent au festival).
const KB_LETTER_ROWS = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN'];
const KB_DIGIT_ROW = '1234567890';
const KB_EMAIL_SYMBOLS = ['@', '.', '-', '_'];

function kbKey(k: string, wide = false): string {
  return `<button class="kb-key${wide ? ' kb-wide' : ''}" data-action="recap-kb" data-k="${k}">${k}</button>`;
}

function renderKeyboard(): string {
  const letterRows = KB_LETTER_ROWS.map(
    (row) => `<div class="kb-row">${[...row].map((k) => kbKey(k)).join('')}</div>`,
  ).join('');
  const digitRow = `<div class="kb-row">${[...KB_DIGIT_ROW].map((k) => kbKey(k)).join('')}</div>`;
  const symbolRow = `
    <div class="kb-row">
      ${KB_EMAIL_SYMBOLS.map((k) => kbKey(k)).join('')}
      ${kbKey('.COM', true)}
      ${kbKey('.FR', true)}
    </div>`;
  const controlRow = `
    <div class="kb-row">
      <button class="kb-key kb-wide" data-action="recap-kb" data-k="back">⌫</button>
      <button class="kb-key kb-wide kb-ok" data-action="recap-kb" data-k="ok">OK</button>
    </div>`;
  return `<div class="kb rc-kb">${letterRows}${digitRow}${symbolRow}${controlRow}</div>`;
}

function renderField(idx: 0 | 1, label: string, value: string, focused: boolean): string {
  const invalid = value.length > 0 && !EMAIL_RE.test(value);
  // data-live sur la valeur/le champ/la note d'erreur : le clavier (recap-kb, main.ts)
  // met ces trois nœuds à jour directement à chaque lettre, sans rebuild — sinon
  // chaque frappe rejouerait l'animation d'entrée de l'écran (retour test borne 24/07).
  return `
    <div class="rc-field-wrap">
      <button class="rc-field${focused ? ' focused' : ''}${invalid ? ' invalid' : ''}" data-action="recap-focus" data-idx="${idx}" data-live="recap-field-${idx}">
        <small>${label}</small>
        <span data-live="recap-email-${idx}">${value || '&nbsp;'}</span>
      </button>
      <p class="rc-invalid" data-live="recap-invalid-${idx}"${invalid ? '' : ' hidden'}>${COPY.recap.invalid}</p>
    </div>`;
}

function renderAvatarFallback(name: string, url: string | null): string {
  if (url) return `<img class="rc-duo-avatar" src="${url}" alt="" draggable="false">`;
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  return `<span class="rc-duo-avatar rc-duo-avatar-fallback">${initial}</span>`;
}

export function renderRecap(ctx: RecapCtx): string {
  const c = COPY.recap;
  const r = ctx.reveal;
  const cards = ([0, 1] as const)
    .map((i) => {
      const p = r.profiles[i];
      const pc = COPY.profiles[p.profileKey];
      const av = ctx.avatarUrls[i];
      return `
        <article class="rc-mini" style="--pc: var(--p${i + 1})">
          ${av ? `<img class="rc-mini-avatar" src="${av}" alt="" draggable="false">` : ''}
          <div class="rc-mini-body">
            <div class="rc-mini-name">${r.names[i]}</div>
            <div class="rc-mini-title">${pc.title}</div>
            <div class="rc-mini-tagline">${pc.tagline}</div>
          </div>
        </article>`;
    })
    .join('');
  const duo = COPY.duos[r.duo];
  const teamPhoto = ctx.teamPhotoUrl
    ? `<span class="rc-polaroid"><img src="${ctx.teamPhotoUrl}" alt="" draggable="false"></span>`
    : `<span class="rc-polaroid rc-polaroid-duo">
        ${renderAvatarFallback(r.names[0], ctx.avatarUrls[0])}
        ${renderAvatarFallback(r.names[1], ctx.avatarUrls[1])}
      </span>`;
  return `
    <div class="recap">
      <div class="rc-reward">
        ${teamPhoto}
        <div class="rc-mini-cards">${cards}</div>
        <div class="rc-duo-line"><img class="rc-seal" src="${ART('valorush-emblem')}" alt="" draggable="false">${duo.title}</div>
      </div>
      <div class="rc-form">
        <p class="rc-pitch">${c.pitch}</p>
        <div class="rc-fields">
          ${renderField(0, r.names[0], ctx.emails[0], ctx.focus === 0)}
          ${renderField(1, r.names[1], ctx.emails[1], ctx.focus === 1)}
        </div>
        ${renderKeyboard()}
        <p class="rc-rgpd">${c.rgpd}</p>
        <button class="cta rc-done" data-action="recap-done">${c.done}</button>
      </div>
    </div>`;
}

/** Écran confirmation plein écran, court (~3 s puis retour attract auto). */
export function renderThanks(): string {
  return `
    <div class="thanks">
      <img class="thanks-img" src="${ART('valorush-emblem')}" alt="" draggable="false">
      <h1>${COPY.recap.thanks}</h1>
    </div>`;
}
