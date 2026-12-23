import type { VideoRecord } from '@/src/types/domain';

const SEED_TIME = '2026-12-23T00:00:00.000Z';

/**
 * Curated beginner & classic chess video catalog using verified YouTube video IDs.
 * Users can also add any custom YouTube URL into their personal library.
 */
export const CURATED_VIDEOS: VideoRecord[] = [
  {
    id: 'curated_gotham_beginner',
    youtubeId: 'OCSbzArwB10',
    title: 'How To Play Chess: The Ultimate Beginner Guide',
    channel: 'GothamChess',
    category: 'foundations',
    difficulty: 'beginner',
    durationLabel: '35 min',
    summary:
      'A complete beginner walkthrough covering board setup, how every piece moves, special rules like castling and en passant, and core habits for your first games.',
    watched: false,
    note: '',
    isCustom: false,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'curated_bartholomew_undefended',
    youtubeId: 'Ao9iOeK_jvU',
    title: 'Chess Fundamentals #1: Undefended Pieces',
    channel: 'John Bartholomew',
    category: 'tactics',
    difficulty: 'beginner',
    durationLabel: '24 min',
    summary:
      'Learn the single biggest reason beginners lose material: leaving pieces undefended. Practical game examples show how to spot loose pieces before every move.',
    watched: false,
    note: '',
    isCustom: false,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'curated_gotham_opera',
    youtubeId: 'i9YQ6xZ4oOo',
    title: 'The Most Famous Chess Game Of All Time (Opera Game)',
    channel: 'GothamChess',
    category: 'openings',
    difficulty: 'beginner',
    durationLabel: '14 min',
    summary:
      'Breaks down Paul Morphy’s 1858 Opera Game to illustrate why rapid development, central control, and early castling crush slow, greedy opening play.',
    watched: false,
    note: '',
    isCustom: false,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'curated_agadmator_opera',
    youtubeId: 'Z-2FpiEzeYI',
    title: 'A Night at the Opera — Classic Game Breakdown',
    channel: 'agadmator’s Chess Channel',
    category: 'classics',
    difficulty: 'beginner',
    durationLabel: '10 min',
    summary:
      'A calm, story-driven move-by-move breakdown of Paul Morphy vs. Duke Karl and Count Isouard, ending in the legendary Opera Mate pattern.',
    watched: false,
    note: '',
    isCustom: false,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'curated_gotham_endgames',
    youtubeId: 'IvxhIozo_zo',
    title: 'Play Chess Endgames Like Magnus Carlsen',
    channel: 'GothamChess',
    category: 'endgames',
    difficulty: 'intermediate',
    durationLabel: '22 min',
    summary:
      'Practical endgame principles for turning small advantages into wins, activating your king early, and avoiding common rook and pawn blunders.',
    watched: false,
    note: '',
    isCustom: false,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
];
