import { describe, expect, it } from 'vitest';
import { mergeAcademyData } from '@/src/services/firebase/cloudSyncService';
import {
  encodeFloat32ChunksAsWav,
  selectEvictionKeys,
} from '@/src/services/voice/voiceAudioCache';
import { analyzeOpponentThreats } from '@/src/engines/chess/opponentInsights';
import {
  getKnowledgeCorpus,
  retrieveRelevantKnowledge,
} from '@/src/data/knowledge/chesterKnowledgeCenter';
import { TACTICAL_PUZZLES } from '@/src/data/puzzles/tacticalPuzzles';
import type { UserProfile } from '@/src/types/domain';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'local_guest',
    schemaVersion: 1,
    displayName: 'Guest Player',
    avatarId: 'knight',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    lastActiveDate: '2026-01-02',
    currentStreak: 2,
    longestStreak: 3,
    totalStudyMinutes: 15,
    isGuest: true,
    ...overrides,
  };
}

describe('Phase 6 — Guest-to-Google Progress Merge (Puzzles & Openings)', () => {
  it('merges guest puzzles, openings, and puzzle/opening XP without losing cloud records or double-counting', () => {
    const merged = mergeAcademyData(
      {
        profile: makeProfile(),
        lessons: [],
        quizzes: [],
        games: [],
        videos: [],
        xp: [
          {
            id: 'xp_p1',
            dedupKey: 'puzzle:pz_1:solved',
            amount: 35,
            reason: 'Solved puzzle',
            category: 'puzzle',
            createdAt: '2026-01-02T00:00:00.000Z',
          },
          {
            id: 'xp_o1',
            dedupKey: 'opening:italian:studied',
            amount: 25,
            reason: 'Studied Italian',
            category: 'opening',
            createdAt: '2026-01-02T00:00:00.000Z',
          },
        ],
        achievements: [],
        puzzles: [
          {
            id: 'pz_1',
            puzzleId: 'pz_1',
            solved: true,
            attempts: 2,
            hintsUsed: 1,
            bestAttemptCorrect: false,
            solvedAt: '2026-01-02T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
          },
          {
            id: 'pz_guest_only',
            puzzleId: 'pz_guest_only',
            solved: true,
            attempts: 1,
            hintsUsed: 0,
            bestAttemptCorrect: true,
            solvedAt: '2026-01-02T00:05:00.000Z',
            updatedAt: '2026-01-02T00:05:00.000Z',
          },
        ],
        openings: [
          {
            id: 'italian',
            openingId: 'italian',
            studied: true,
            practicedCount: 3,
            studiedAt: '2026-01-02T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
          },
        ],
      },
      {
        profile: makeProfile({ displayName: 'Google User', isGuest: false }),
        lessons: [],
        quizzes: [],
        games: [],
        videos: [],
        xp: [
          {
            id: 'xp_p1_cloud',
            dedupKey: 'puzzle:pz_1:solved',
            amount: 35,
            reason: 'Solved puzzle',
            category: 'puzzle',
            createdAt: '2026-01-01T12:00:00.000Z',
          },
        ],
        achievements: [],
        puzzles: [
          {
            id: 'pz_1',
            puzzleId: 'pz_1',
            solved: false,
            attempts: 4,
            hintsUsed: 0,
            bestAttemptCorrect: false,
            updatedAt: '2026-01-01T12:00:00.000Z',
          },
        ],
        openings: [
          {
            id: 'italian',
            openingId: 'italian',
            studied: false,
            practicedCount: 1,
            updatedAt: '2026-01-01T12:00:00.000Z',
          },
          {
            id: 'sicilian',
            openingId: 'sicilian',
            studied: true,
            practicedCount: 2,
            studiedAt: '2026-01-01T12:00:00.000Z',
            updatedAt: '2026-01-01T12:00:00.000Z',
          },
        ],
      }
    );

    const pz1 = merged.puzzles.find((p) => p.puzzleId === 'pz_1');
    expect(pz1?.solved).toBe(true);
    expect(pz1?.attempts).toBe(4);
    expect(pz1?.hintsUsed).toBe(1);
    expect(merged.puzzles.find((p) => p.puzzleId === 'pz_guest_only')?.solved).toBe(true);
    expect(merged.toPush.puzzles.map((p) => p.puzzleId).sort()).toEqual(['pz_1', 'pz_guest_only']);

    const italian = merged.openings.find((o) => o.openingId === 'italian');
    expect(italian?.studied).toBe(true);
    expect(italian?.practicedCount).toBe(3);
    expect(merged.openings.find((o) => o.openingId === 'sicilian')?.studied).toBe(true);
    expect(merged.toPush.openings.map((o) => o.openingId)).toEqual(['italian']);

    // XP deduplicated strictly by dedupKey
    expect(merged.xp).toHaveLength(2);
    expect(merged.toPush.xp.map((x) => x.dedupKey)).toEqual(['opening:italian:studied']);
  });
});

describe('Phase 6 — Persistent Voice Audio Cache Helpers', () => {
  it('selects oldest entries first when evicting over entry or byte limits', () => {
    const entries = [
      { key: 'newest', byteSize: 500, lastUsedAt: 300 },
      { key: 'oldest', byteSize: 500, lastUsedAt: 100 },
      { key: 'middle', byteSize: 500, lastUsedAt: 200 },
    ];
    expect(selectEvictionKeys(entries, 2, 10_000)).toEqual(['oldest']);
    expect(selectEvictionKeys(entries, 10, 900)).toEqual(['oldest', 'middle']);
    expect(selectEvictionKeys(entries, 10, 10_000)).toEqual([]);
  });

  it('encodes Float32 PCM chunks into a valid RIFF/WAVE header buffer', () => {
    const chunk = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = encodeFloat32ChunksAsWav([chunk], 24000);
    expect(wav).not.toBeNull();
    expect(wav!.byteLength).toBe(44 + chunk.length * 2);

    const view = new DataView(wav!);
    const riff = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3)
    );
    const wave = String.fromCharCode(
      view.getUint8(8),
      view.getUint8(9),
      view.getUint8(10),
      view.getUint8(11)
    );
    expect(riff).toBe('RIFF');
    expect(wave).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(24000);
    expect(encodeFloat32ChunksAsWav([], 24000)).toBeNull();
  });
});

describe('Phase 6 — Opponent Threat Analyzer', () => {
  it('detects undefended targets, checks, and captures for the opponent', () => {
    // With Black knight on f6 blocking the f-file, White's real forcing check is Bxf7+ (not Qxf7+)
    const blockedFen = 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    const blockedInsights = analyzeOpponentThreats(blockedFen, 'w');
    expect(blockedInsights.sideLabel).toBe('White');
    expect(blockedInsights.checksAvailable).toContain('Bxf7+');
    expect(blockedInsights.checksAvailable).not.toContain('Qxf7+');
    expect(blockedInsights.summary.length).toBeGreaterThan(10);

    // With f6 open (Scholar's Mate threat), White has Qxf7#
    const mateThreatFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    const mateInsights = analyzeOpponentThreats(mateThreatFen, 'w');
    expect(mateInsights.checksAvailable).toContain('Qxf7#');
  });

  it('returns calm summary when no immediate checks or hanging pieces exist', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const insights = analyzeOpponentThreats(startFen, 'b');
    expect(insights.checksAvailable).toHaveLength(0);
    expect(insights.capturesAvailable).toHaveLength(0);
    expect(insights.hangingTargets).toHaveLength(0);
  });
});

describe('Phase 6 — Chester Knowledge Center', () => {
  it('indexes rules, lessons, encyclopedia, openings, classic games, and puzzles without leaking puzzle solutions', () => {
    const corpus = getKnowledgeCorpus();
    const kinds = new Set(corpus.map((d) => d.kind));
    expect(kinds.has('rule')).toBe(true);
    expect(kinds.has('lesson')).toBe(true);
    expect(kinds.has('encyclopedia')).toBe(true);
    expect(kinds.has('opening')).toBe(true);
    expect(kinds.has('classic_game')).toBe(true);
    expect(kinds.has('puzzle')).toBe(true);

    // Ensure puzzle docs do not embed raw solution move arrays
    for (const pz of TACTICAL_PUZZLES) {
      const doc = corpus.find((d) => d.kind === 'puzzle' && d.id === pz.id);
      expect(doc).toBeDefined();
      const firstMove = pz.solutionSan[0];
      if (firstMove && firstMove.length >= 3) {
        expect(doc!.summary).not.toContain(firstMove);
      }
    }
  });

  it('boosts active entityId and retrieves relevant chess rule documents', () => {
    const firstPuzzle = TACTICAL_PUZZLES[0];
    const results = retrieveRelevantKnowledge({
      question: 'give me a gentle hint',
      entityId: firstPuzzle.id,
      route: 'puzzles',
      maxResults: 4,
    });
    expect(results[0]?.id).toBe(firstPuzzle.id);

    const ruleResults = retrieveRelevantKnowledge({
      question: 'explain en passant and castling special rules',
      maxResults: 3,
    });
    expect(ruleResults.some((r) => r.id === 'rule_special_moves')).toBe(true);
  });
});
