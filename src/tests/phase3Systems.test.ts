import { describe, expect, it } from 'vitest';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeThumbnailUrl,
  extractYouTubeId,
} from '@/src/utils/youtube';
import {
  formatMoveForSpeech,
  prepareTextForSpeech,
} from '@/src/services/voice/speechService';
import { applyChessMove, INITIAL_FEN } from '@/src/engines/chess/chessRules';
import { GUIDED_CLASSIC_GAMES } from '@/src/data/guidedGames/classicGames';
import { mergeAcademyData } from '@/src/services/firebase/cloudSyncService';
import type {
  GameRecord,
  LessonProgressRecord,
  UserProfile,
  VideoRecord,
  XPTransaction,
} from '@/src/types/domain';

describe('Phase 3: YouTube URL parsing & safe embeds', () => {
  it('extracts 11-char IDs from standard, short, embed, shorts, live, and bare formats', () => {
    expect(extractYouTubeId('https://www.youtube.com/watch?v=OCSbzArwB10')).toBe('OCSbzArwB10');
    expect(extractYouTubeId('https://youtu.be/Ao9iOeK_jvU?t=42')).toBe('Ao9iOeK_jvU');
    expect(extractYouTubeId('https://www.youtube.com/embed/i9YQ6xZ4oOo')).toBe('i9YQ6xZ4oOo');
    expect(extractYouTubeId('https://www.youtube.com/shorts/Z-2FpiEzeYI')).toBe('Z-2FpiEzeYI');
    expect(extractYouTubeId('https://www.youtube.com/live/IvxhIozo_zo')).toBe('IvxhIozo_zo');
    expect(extractYouTubeId('OCSbzArwB10')).toBe('OCSbzArwB10');
  });

  it('rejects invalid URLs and non-YouTube domains', () => {
    expect(extractYouTubeId('')).toBeNull();
    expect(extractYouTubeId('https://vimeo.com/123456789')).toBeNull();
    expect(extractYouTubeId('https://example.com/watch?v=OCSbzArwB10')).toBeNull();
    expect(extractYouTubeId('not-a-valid-id')).toBeNull();
  });

  it('builds privacy-enhanced youtube-nocookie embed URLs', () => {
    const embed = buildYouTubeEmbedUrl('OCSbzArwB10');
    expect(embed.startsWith('https://www.youtube-nocookie.com/embed/OCSbzArwB10')).toBe(true);
    expect(buildYouTubeThumbnailUrl('OCSbzArwB10')).toContain('/vi/OCSbzArwB10/');
  });
});

describe('Phase 3: Speech text & move narration formatting', () => {
  it('expands SAN notation into natural spoken phrases', () => {
    expect(prepareTextForSpeech('1. O-O and O-O-O')).toContain('castles kingside');
    expect(prepareTextForSpeech('1. O-O and O-O-O')).toContain('castles queenside');
    expect(prepareTextForSpeech('Nxf7+')).toBe('knight captures f7 check');
    expect(prepareTextForSpeech('Rd8#')).toBe('Rd8 checkmate');
    expect(prepareTextForSpeech('exd5')).toBe('e captures d5');
    expect(prepareTextForSpeech('Result 1-0')).toContain('one to zero');
    expect(prepareTextForSpeech('Result 1/2-1/2')).toContain('draw');
  });

  it('formats standard moves, captures, castling, promotion, check, and checkmate', () => {
    const e4 = applyChessMove({ fen: INITIAL_FEN, san: 'e4', ply: 0 });
    expect(e4.success && e4.moveEntry).toBeTruthy();
    expect(formatMoveForSpeech(e4.moveEntry!)).toBe('White moves pawn from e2 to e4.');

    const castled = applyChessMove({
      fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      san: 'O-O',
      ply: 6,
    });
    expect(castled.success && castled.moveEntry).toBeTruthy();
    expect(formatMoveForSpeech(castled.moveEntry!)).toBe('White castles kingside.');

    const promoMate = applyChessMove({
      fen: '6k1/4P3/6K1/8/8/8/8/8 w - - 0 1',
      from: 'e7',
      to: 'e8',
      promotion: 'q',
      ply: 40,
    });
    expect(promoMate.success && promoMate.moveEntry).toBeTruthy();
    expect(formatMoveForSpeech(promoMate.moveEntry!)).toContain('promoting to a queen');
    expect(formatMoveForSpeech(promoMate.moveEntry!).toLowerCase()).toContain('checkmate');
  });
});

describe('Phase 3: Guided Classic Games chess.js legality verification', () => {
  it('replays every single move of all curated guided classic games legally', () => {
    expect(GUIDED_CLASSIC_GAMES.length).toBeGreaterThanOrEqual(4);

    for (const game of GUIDED_CLASSIC_GAMES) {
      let curFen = game.initialFen || INITIAL_FEN;
      expect(game.moves.length, `${game.id} should have moves`).toBeGreaterThan(0);

      game.moves.forEach((m, idx) => {
        const res = applyChessMove({ fen: curFen, san: m.san, ply: idx });
        expect(
          res.success,
          `Illegal move in ${game.id} at ply ${idx + 1} (${m.san}) from FEN ${curFen}`
        ).toBe(true);
        curFen = res.nextFen;
      });
    }
  });
});

describe('Phase 3: Cloud Sync pure merge logic', () => {
  const baseProfile: UserProfile = {
    id: 'local_1',
    schemaVersion: 1,
    displayName: 'Guest',
    avatarId: 'knight',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    currentStreak: 2,
    longestStreak: 2,
    totalStudyMinutes: 15,
    lastActiveDate: '2026-01-02',
    isGuest: true,
  };

  it('deduplicates XP, unions lessons with max score, preserves completed cloud games, and merges videos', () => {
    const cloudProfile: Partial<UserProfile> = {
      id: 'uid_abc',
      displayName: 'Alice',
      currentStreak: 5,
      longestStreak: 7,
      totalStudyMinutes: 40,
      lastActiveDate: '2026-01-05',
      updatedAt: '2026-01-05T00:00:00.000Z',
      isGuest: false,
    };

    const localLesson: LessonProgressRecord = {
      id: 'l1',
      lessonId: 'l1',
      completed: true,
      completedAt: '2026-01-02T00:00:00.000Z',
      exerciseCompleted: true,
      bestQuizScore: 100,
      attempts: 2,
      updatedAt: '2026-01-02T00:00:00.000Z',
    };
    const cloudLesson: LessonProgressRecord = {
      id: 'l1',
      lessonId: 'l1',
      completed: true,
      completedAt: '2026-01-01T00:00:00.000Z',
      exerciseCompleted: false,
      bestQuizScore: 75,
      attempts: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const xp1: XPTransaction = {
      id: 'xp_1',
      dedupKey: 'lesson:l1',
      amount: 50,
      reason: 'Completed l1',
      category: 'lesson',
      createdAt: '2026-01-02T00:00:00.000Z',
    };
    const xp1Dup: XPTransaction = { ...xp1, id: 'xp_1_dup' };
    const xp2: XPTransaction = {
      id: 'xp_2',
      dedupKey: 'video:v1',
      amount: 30,
      reason: 'Watched v1',
      category: 'video',
      createdAt: '2026-01-03T00:00:00.000Z',
    };

    const localGame: GameRecord = {
      id: 'g1',
      schemaVersion: 1,
      title: 'Match',
      mode: 'vs_stockfish',
      playerColor: 'w',
      engineDepth: 3,
      status: 'active',
      result: '*',
      initialFen: INITIAL_FEN,
      currentFen: INITIAL_FEN,
      pgn: '',
      moves: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-09T00:00:00.000Z', // newer locally, but cloud already completed!
    };
    const cloudGame: GameRecord = {
      ...localGame,
      status: 'completed',
      result: '1-0',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };

    const localVideo: VideoRecord = {
      id: 'v1',
      youtubeId: 'OCSbzArwB10',
      title: 'Beginner Guide',
      channel: 'GothamChess',
      category: 'foundations',
      difficulty: 'beginner',
      durationLabel: '24:00',
      summary: 'Beginner chess overview.',
      isCustom: false,
      watched: true,
      note: 'Great opening tips',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-04T00:00:00.000Z',
    };
    const cloudVideo: VideoRecord = {
      ...localVideo,
      watched: false,
      note: 'Old note',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };

    const merged = mergeAcademyData(
      {
        profile: baseProfile,
        lessons: [localLesson],
        quizzes: [],
        games: [localGame],
        xp: [xp1],
        achievements: [],
        videos: [localVideo],
        puzzles: [],
        openings: [],
      },
      {
        profile: cloudProfile,
        lessons: [cloudLesson],
        quizzes: [],
        games: [cloudGame],
        xp: [xp1Dup, xp2],
        achievements: [],
        videos: [cloudVideo],
      }
    );

    expect(merged.profile.currentStreak).toBe(5);
    expect(merged.profile.longestStreak).toBe(7);
    expect(merged.profile.displayName).toBe('Alice');

    expect(merged.lessons).toHaveLength(1);
    expect(merged.lessons[0].bestQuizScore).toBe(100);
    expect(merged.lessons[0].exerciseCompleted).toBe(true);

    expect(merged.xp).toHaveLength(2);
    expect(merged.xp.map((x) => x.dedupKey).sort()).toEqual(['lesson:l1', 'video:v1']);

    // Terminal state lock: never overwrite a completed cloud game with an active local copy
    expect(merged.games[0].status).toBe('completed');
    expect(merged.games[0].result).toBe('1-0');
    expect(merged.toPush.games).toHaveLength(0);

    // Video watched OR + newer note
    expect(merged.videos[0].watched).toBe(true);
    expect(merged.videos[0].note).toBe('Great opening tips');
    expect(merged.toPush.videos).toHaveLength(1);
  });
});
