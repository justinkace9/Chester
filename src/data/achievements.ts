import type { AchievementDefinition } from '@/src/types/domain';

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    id: 'first_lesson',
    title: 'First Lesson Complete',
    description: 'Finish your first lesson inside Chess Academy.',
    category: 'learning',
    xpReward: 40,
    icon: 'book',
  },
  {
    id: 'intro_graduate',
    title: 'Board Scholar',
    description: 'Complete all 8 lessons in Introduction to Chess.',
    category: 'learning',
    xpReward: 120,
    icon: 'compass',
  },
  {
    id: 'piece_apprentice',
    title: 'Piece Apprentice',
    description: 'Master the movement of 3 different chess pieces.',
    category: 'learning',
    xpReward: 75,
    icon: 'shield',
  },
  {
    id: 'piece_master',
    title: 'Army Commander',
    description: 'Complete all 6 piece introduction lessons.',
    category: 'mastery',
    xpReward: 160,
    icon: 'crown',
  },
  {
    id: 'perfect_quiz',
    title: 'Sharp Recall',
    description: 'Score 100% on any lesson knowledge check.',
    category: 'mastery',
    xpReward: 60,
    icon: 'target',
  },
  {
    id: 'first_game_move',
    title: 'Opening Move',
    description: 'Play your very first move on the live chessboard.',
    category: 'gameplay',
    xpReward: 25,
    icon: 'swords',
  },
  {
    id: 'first_game_saved',
    title: 'Game Completed',
    description: 'Reach checkmate, stalemate, or a draw in a saved game.',
    category: 'gameplay',
    xpReward: 80,
    icon: 'trophy',
  },
  {
    id: 'streak_three',
    title: 'Steady Habit',
    description: 'Return to practice for 3 consecutive days.',
    category: 'consistency',
    xpReward: 90,
    icon: 'flame',
  },
  {
    id: 'coach_curious',
    title: 'Thoughtful Student',
    description: 'Ask the AI Chess Coach a question about a position.',
    category: 'learning',
    xpReward: 35,
    icon: 'brain',
  },
  {
    id: 'engine_explorer',
    title: 'Lab Explorer',
    description: 'Run a Stockfish evaluation inside the AI Laboratory.',
    category: 'mastery',
    xpReward: 40,
    icon: 'sparkles',
  },
];

export const ACHIEVEMENT_MAP = new Map<string, AchievementDefinition>(
  ACHIEVEMENT_DEFINITIONS.map((def) => [def.id, def])
);
