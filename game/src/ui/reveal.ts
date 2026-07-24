// game/src/ui/reveal.ts
// Écran de reveal de fin de session (spec ocean-1 §6) : deux cartes profil
// côte à côte + carte duo. Le wording vient de copy.yaml, jamais d'ici.

import type { PoleKey, SessionReveal } from '../profile';
import { COPY } from './copy';

export const PROFILE_ART: Record<PoleKey, string> = {
  'O+': 'profil-explorateur',
  'O-': 'profil-artisan',
  'C+': 'profil-architecte',
  'C-': 'profil-sprinteur',
  'E+': 'profil-negociateur',
  'E-': 'profil-stratege',
  'A+': 'profil-federateur',
  'A-': 'profil-independant',
  'N+': 'profil-combatif',
  'N-': 'profil-roc',
};

const ART = (name: string): string => `/art/${name}.png`;

export function renderReveal(
  r: SessionReveal,
  avatars: [string | null, string | null] = [null, null],
): string {
  const cards = ([0, 1] as const)
    .map((i) => {
      const p = r.profiles[i];
      const c = COPY.profiles[p.profileKey];
      const av = avatars[i];
      return `
        <article class="rv-card" style="--pc: var(--p${i + 1})">
          <div class="rv-tab">${av ? `<img class="rv-avatar" src="${av}" alt="" draggable="false">` : ''}${r.names[i]}</div>
          <img class="rv-img" src="${ART(PROFILE_ART[p.profileKey])}" alt="" draggable="false">
          <div class="rv-kickline">${COPY.reveal.youAre}</div>
          <h2 class="rv-title">${c.title}</h2>
          <div class="rv-tagline">${c.tagline}</div>
          <p class="rv-desc">${c.desc}</p>
          <p class="rv-nuance">${COPY.nuances[p.secondaryKey]}</p>
        </article>`;
    })
    .join('');
  const duo = COPY.duos[r.duo];
  return `
    <div class="reveal">
      <header class="rv-head">
        <div class="rv-kicker">${COPY.reveal.kicker}</div>
        <h1 class="rv-h1">${COPY.reveal.title}</h1>
      </header>
      <div class="rv-cards">${cards}</div>
      <div class="rv-duo">
        <img class="rv-seal" src="${ART('valorush-emblem')}" alt="" draggable="false">
        <div class="rv-duo-body">
          <div class="rv-duo-label">${COPY.reveal.duoTitle}</div>
          <div class="rv-duo-title">${duo.title}</div>
          <p class="rv-duo-text">${duo.text}</p>
        </div>
      </div>
      <div class="go-actions rv-actions"><button class="primary" data-action="reveal-end">${COPY.reveal.end}</button></div>
      <div class="rv-note">${COPY.reveal.refNote}</div>
    </div>`;
}
