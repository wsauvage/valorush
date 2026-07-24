// Logique pure de l'écran classements (Task 1) : fusion entries + you + fallbacks.
// Le fetch réseau n'est pas testé ici (E2E contrôleur) — seul buildRankingView l'est.

import { describe, expect, it } from 'vitest';
import { buildRankingView, renderRanking, type LeaderboardPayload, type RankingCtx, type RankingState } from './leaderboard';

const ctx: RankingCtx = {
  names: ['Alice', 'Bob'],
  startupName: 'MaBoîte',
  avatarUrls: [null, null],
  teamScore: 42_000,
};

describe('buildRankingView', () => {
  it('nominal avec photos : mon équipe et mes joueurs sont dans le top et marqués mine', () => {
    const team: LeaderboardPayload = {
      entries: [
        { rank: 1, startupName: 'Licorne SAS', pseudos: ['A', 'B'], teamScore: 99_000, photoUrl: '/photos/1/team.jpg' },
        { rank: 2, startupName: 'MaBoîte', pseudos: ['Alice', 'Bob'], teamScore: 42_000, photoUrl: '/photos/2/team.jpg' },
        { rank: 3, startupName: 'Autre', pseudos: ['C', 'D'], teamScore: 10_000, photoUrl: null },
      ],
      you: { teamRank: 2, teamCount: 5, individual: [{ playerIndex: 0, rank: 3 }, { playerIndex: 1, rank: 4 }] },
    };
    const individual: LeaderboardPayload = {
      entries: [
        { rank: 1, pseudo: 'A', startupName: 'Licorne SAS', individualScore: 60_000, photoUrl: '/photos/1/p0.jpg' },
        { rank: 2, pseudo: 'B', startupName: 'Licorne SAS', individualScore: 39_000, photoUrl: '/photos/1/p1.jpg' },
        { rank: 3, pseudo: 'Alice', startupName: 'MaBoîte', individualScore: 22_000, photoUrl: '/photos/2/p0.jpg' },
        { rank: 4, pseudo: 'Bob', startupName: 'MaBoîte', individualScore: 20_000, photoUrl: '/photos/2/p1.jpg' },
      ],
      you: { teamRank: 2, teamCount: 5, individual: [{ playerIndex: 0, rank: 3 }, { playerIndex: 1, rank: 4 }] },
    };

    const view = buildRankingView(team, individual, ctx);

    expect(view.team.podium.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(view.team.podium.find((r) => r.rank === 2)?.mine).toBe(true);
    expect(view.team.podium.find((r) => r.rank === 1)?.mine).toBe(false);
    // Toujours affiché, même déjà visible dans le top 3 (lisibilité à 2 m).
    expect(view.team.youNote).toContain('2e');
    expect(view.team.youNote).toContain('5');

    expect(view.individual.rows.find((r) => r.rank === 3)?.mine).toBe(true);
    expect(view.individual.rows.find((r) => r.rank === 4)?.mine).toBe(true);
    expect(view.individual.rows.find((r) => r.rank === 1)?.mine).toBe(false);
    expect(view.individual.youNotes).toHaveLength(2);
    expect(view.individual.youNotes[0]).toContain('Alice');
    expect(view.individual.youNotes[0]).toContain('3e');
  });

  it('you hors top 10 : note "Xe sur N" affichée, aucune ligne marquée mine', () => {
    const team: LeaderboardPayload = {
      entries: Array.from({ length: 10 }, (_, i) => ({
        rank: i + 1,
        startupName: `Startup ${i + 1}`,
        pseudos: ['X', 'Y'] as [string, string],
        teamScore: 10_000 - i * 100,
        photoUrl: null,
      })),
      you: { teamRank: 14, teamCount: 27, individual: [{ playerIndex: 0, rank: 15 }, { playerIndex: 1, rank: 20 }] },
    };
    const individual: LeaderboardPayload = {
      entries: Array.from({ length: 10 }, (_, i) => ({
        rank: i + 1,
        pseudo: `Joueur ${i + 1}`,
        startupName: `Startup ${i + 1}`,
        individualScore: 5000 - i * 50,
        photoUrl: null,
      })),
      you: { teamRank: 14, teamCount: 27, individual: [{ playerIndex: 0, rank: 15 }, { playerIndex: 1, rank: 20 }] },
    };

    const view = buildRankingView(team, individual, ctx);

    expect(view.team.podium.every((r) => !r.mine)).toBe(true);
    expect(view.team.rest.every((r) => !r.mine)).toBe(true);
    expect(view.team.youNote).toContain('14e');
    expect(view.team.youNote).toContain('27');

    expect(view.individual.rows.every((r) => !r.mine)).toBe(true);
    expect(view.individual.youNotes).toHaveLength(2);
    expect(view.individual.youNotes[0]).toContain('Alice');
    expect(view.individual.youNotes[0]).toContain('15e');
    // Total individuel dérivé du teamCount (2 joueurs par équipe) : pas de champ dédié côté API.
    expect(view.individual.youNotes[0]).toContain('54');
    expect(view.individual.youNotes[1]).toContain('Bob');
    expect(view.individual.youNotes[1]).toContain('20e');
  });

  it('payload sans "you" : rien n est marqué mine, aucune note ajoutée', () => {
    const team: LeaderboardPayload = {
      entries: [{ rank: 1, startupName: 'Solo', pseudos: ['A', 'B'], teamScore: 1000, photoUrl: null }],
    };
    const individual: LeaderboardPayload = {
      entries: [{ rank: 1, pseudo: 'A', startupName: 'Solo', individualScore: 600, photoUrl: null }],
    };

    const view = buildRankingView(team, individual, ctx);

    expect(view.team.podium[0].mine).toBe(false);
    expect(view.team.youNote).toBeNull();
    expect(view.individual.rows[0].mine).toBe(false);
    expect(view.individual.youNotes).toEqual([]);
  });

  it('photoUrl null : passe null tel quel, avec repli sur l avatar de session pour mes joueurs', () => {
    const team: LeaderboardPayload = {
      entries: [{ rank: 1, startupName: 'MaBoîte', pseudos: ['Alice', 'Bob'], teamScore: 42_000, photoUrl: null }],
      you: { teamRank: 1, teamCount: 1, individual: [{ playerIndex: 0, rank: 1 }, { playerIndex: 1, rank: 2 }] },
    };
    const individual: LeaderboardPayload = {
      entries: [
        { rank: 1, pseudo: 'Alice', startupName: 'MaBoîte', individualScore: 22_000, photoUrl: null },
        { rank: 2, pseudo: 'Bob', startupName: 'MaBoîte', individualScore: 20_000, photoUrl: null },
      ],
      you: { teamRank: 1, teamCount: 1, individual: [{ playerIndex: 0, rank: 1 }, { playerIndex: 1, rank: 2 }] },
    };
    const ctxWithAvatars: RankingCtx = { ...ctx, avatarUrls: ['blob:avatar-0', 'blob:avatar-1'] };

    const view = buildRankingView(team, individual, ctxWithAvatars);

    expect(view.team.podium[0].photoUrl).toBeNull();
    expect(view.individual.rows.find((r) => r.rank === 1)?.photoUrl).toBe('blob:avatar-0');
    expect(view.individual.rows.find((r) => r.rank === 2)?.photoUrl).toBe('blob:avatar-1');
    // Cas E2E festival (session isolée, un seul groupe) : la note doit dire "1er", pas "1e".
    expect(view.team.youNote).toContain('1er sur 1');
  });

  it('origin "attract" (accueil, aucune partie jouée) : aucun "vous" même si le serveur en renvoie un', () => {
    const team: LeaderboardPayload = {
      entries: [{ rank: 1, startupName: 'MaBoîte', pseudos: ['Alice', 'Bob'], teamScore: 42_000, photoUrl: null }],
      you: { teamRank: 1, teamCount: 1, individual: [{ playerIndex: 0, rank: 1 }, { playerIndex: 1, rank: 2 }] },
    };
    const individual: LeaderboardPayload = {
      entries: [
        { rank: 1, pseudo: 'Alice', startupName: 'MaBoîte', individualScore: 22_000, photoUrl: null },
        { rank: 2, pseudo: 'Bob', startupName: 'MaBoîte', individualScore: 20_000, photoUrl: null },
      ],
      you: { teamRank: 1, teamCount: 1, individual: [{ playerIndex: 0, rank: 1 }, { playerIndex: 1, rank: 2 }] },
    };
    const attractCtx: RankingCtx = { ...ctx, origin: 'attract' };

    const view = buildRankingView(team, individual, attractCtx);

    expect(view.team.youNote).toBeNull();
    expect(view.team.podium.every((r) => !r.mine)).toBe(true);
    expect(view.individual.rows.every((r) => !r.mine)).toBe(true);
    expect(view.individual.youNotes).toEqual([]);

    const state: RankingState = { status: 'ok', team, individual };
    const html = renderRanking(state, attractCtx);
    expect(html).not.toContain('rk-outside');
    expect(html).not.toContain('mine');
  });

  it('filtre les sessions jamais jouées (nom/pseudos restés au défaut) hors du classement, quel que soit origin', () => {
    const team: LeaderboardPayload = {
      entries: [
        { rank: 1, startupName: 'Licorne SAS', pseudos: ['A', 'B'], teamScore: 99_000, photoUrl: null },
        { rank: 2, startupName: 'VOTRE BOÎTE', pseudos: ['FONDATEUR 1', 'FONDATEUR 2'], teamScore: 0, photoUrl: null },
      ],
    };
    const individual: LeaderboardPayload = {
      entries: [
        { rank: 1, pseudo: 'A', startupName: 'Licorne SAS', individualScore: 60_000, photoUrl: null },
        { rank: 2, pseudo: 'FONDATEUR 1', startupName: 'VOTRE BOÎTE', individualScore: 0, photoUrl: null },
        { rank: 3, pseudo: 'FONDATEUR 2', startupName: 'VOTRE BOÎTE', individualScore: 0, photoUrl: null },
      ],
    };

    const view = buildRankingView(team, individual, ctx);

    expect(view.team.podium.map((r) => r.title)).toEqual(['Licorne SAS']);
    expect(view.team.rest).toEqual([]);
    expect(view.individual.rows.map((r) => r.title)).toEqual(['A']);

    const html = renderRanking({ status: 'ok', team, individual }, ctx);
    expect(html).not.toContain('VOTRE BOÎTE');
    expect(html).not.toContain('FONDATEUR 1');
    expect(html).not.toContain('FONDATEUR 2');
  });

  it('échappe le HTML des données serveur (startupName/pseudo hostiles)', () => {
    const team: LeaderboardPayload = {
      entries: [
        { rank: 1, startupName: '<img src=x onerror=alert(1)>', pseudos: ['A', 'B'], teamScore: 100, photoUrl: null },
      ],
      you: { teamRank: 1, teamCount: 1, individual: [] },
    };
    const individual: LeaderboardPayload = {
      entries: [
        { rank: 1, pseudo: '<script>alert(1)</script>', startupName: 'S', individualScore: 50, photoUrl: null },
      ],
      you: { teamRank: 1, teamCount: 1, individual: [] },
    };

    const state: RankingState = { status: 'ok', team, individual };
    const html = renderRanking(state, ctx);

    // Vérifie qu'aucune balise hostile non échappée ne survit dans le HTML
    expect(html).not.toContain('<img src=x onerror=');
    expect(html).not.toContain('<script>alert');

    // Vérifie que les entités HTML sont présentes (startupName et pseudo sont échappés)
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
