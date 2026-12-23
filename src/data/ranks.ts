import type { AcademyRank } from '@/src/types/domain';

/**
 * Educational academy progression ranks (not official FIDE titles).
 */
export const ACADEMY_RANKS: AcademyRank[] = [
  { level: 1, title: 'Chess Newcomer', minXp: 0, maxXp: 149, description: 'Taking the first steps across the 64 squares.' },
  { level: 2, title: 'Apprentice', minXp: 150, maxXp: 349, description: 'Learning how every piece moves and captures.' },
  { level: 3, title: 'Student', minXp: 350, maxXp: 649, description: 'Completing fundamentals and reading the board clearly.' },
  { level: 4, title: 'Defender', minXp: 650, maxXp: 1049, description: 'Protecting pieces and recognizing basic checks.' },
  { level: 5, title: 'Tactician', minXp: 1050, maxXp: 1549, description: 'Spotting forcing moves, captures, and simple forks.' },
  { level: 6, title: 'Strategist', minXp: 1550, maxXp: 2199, description: 'Planning around center control, development, and king safety.' },
  { level: 7, title: 'Competitor', minXp: 2200, maxXp: 2999, description: 'Playing disciplined games with fewer blunders.' },
  { level: 8, title: 'Expert', minXp: 3000, maxXp: 3999, description: 'Balancing tactics and positional ideas with poise.' },
  { level: 9, title: 'Master Candidate', minXp: 4000, maxXp: 5199, description: 'Consistent accuracy across openings, middlegames, and endgames.' },
  { level: 10, title: 'Chess Master', minXp: 5200, maxXp: null, description: 'Completed the highest Chess Academy training tier.' },
];

export function getRankForXp(xp: number): {
  currentRank: AcademyRank;
  nextRank: AcademyRank | null;
  progressPercent: number;
  xpIntoRank: number;
  xpNeededForNext: number | null;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  let currentRank = ACADEMY_RANKS[0];

  for (const rank of ACADEMY_RANKS) {
    if (safeXp >= rank.minXp) {
      currentRank = rank;
    } else {
      break;
    }
  }

  const nextIndex = currentRank.level; // 1-based level points directly to next array index
  const nextRank = nextIndex < ACADEMY_RANKS.length ? ACADEMY_RANKS[nextIndex] : null;

  if (!nextRank) {
    return {
      currentRank,
      nextRank: null,
      progressPercent: 100,
      xpIntoRank: safeXp - currentRank.minXp,
      xpNeededForNext: null,
    };
  }

  const span = nextRank.minXp - currentRank.minXp;
  const xpIntoRank = safeXp - currentRank.minXp;
  const progressPercent = Math.min(100, Math.max(0, Math.round((xpIntoRank / span) * 100)));

  return {
    currentRank,
    nextRank,
    progressPercent,
    xpIntoRank,
    xpNeededForNext: nextRank.minXp - safeXp,
  };
}
