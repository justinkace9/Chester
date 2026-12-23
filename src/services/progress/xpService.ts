import type {
  AchievementRecord,
  GameRecord,
  LearningStats,
  LessonProgressRecord,
  QuizResultRecord,
  XPTransaction,
} from '@/src/types/domain';
import { ACHIEVEMENT_DEFINITIONS, ACHIEVEMENT_MAP } from '@/src/data/achievements';
import { AcademyRepository, createId } from '@/src/repositories/AcademyRepository';

export class XpService {
  private readonly repo: AcademyRepository;

  constructor(repo: AcademyRepository) {
    this.repo = repo;
  }

  /**
   * Awards XP only once per unique dedupKey to prevent accidental double rewards.
   */
  async award(params: {
    dedupKey: string;
    amount: number;
    reason: string;
    category: XPTransaction['category'];
  }): Promise<{ awarded: boolean; transaction: XPTransaction | null }> {
    const cleanAmount = Math.max(0, Math.round(params.amount));
    if (cleanAmount === 0) {
      return { awarded: false, transaction: null };
    }
    const tx: XPTransaction = {
      id: createId('xp'),
      dedupKey: params.dedupKey,
      amount: cleanAmount,
      reason: params.reason,
      category: params.category,
      createdAt: new Date().toISOString(),
    };
    return this.repo.recordXpTransaction(tx);
  }

  async unlockAchievementIfNew(achievementId: string): Promise<boolean> {
    const def = ACHIEVEMENT_MAP.get(achievementId);
    if (!def) return false;
    const unlocked = await this.repo.unlockAchievement(achievementId);
    if (unlocked) {
      await this.award({
        dedupKey: `achievement:${achievementId}`,
        amount: def.xpReward,
        reason: `Achievement: ${def.title}`,
        category: 'achievement',
      });
    }
    return unlocked;
  }

  static sumXp(transactions: XPTransaction[]): number {
    return transactions.reduce((sum, tx) => sum + Math.max(0, tx.amount), 0);
  }

  static computeStats(params: {
    xp: XPTransaction[];
    lessons: LessonProgressRecord[];
    quizzes: QuizResultRecord[];
    games: GameRecord[];
    achievements: AchievementRecord[];
    currentStreak: number;
    totalLessons: number;
    introLessonIds: string[];
    pieceLessonIds: string[];
  }): LearningStats {
    const completedSet = new Set(params.lessons.filter((l) => l.completed).map((l) => l.lessonId));
    const passedSet = new Set(params.quizzes.filter((q) => q.passed).map((q) => q.lessonId));
    const avgQuiz =
      params.quizzes.length > 0
        ? Math.round(params.quizzes.reduce((sum, q) => sum + q.percentage, 0) / params.quizzes.length)
        : 0;
    const totalMoves = params.games.reduce((sum, g) => sum + g.moves.length, 0);
    const gamesWon = params.games.filter(
      (g) =>
        g.status === 'completed' &&
        ((g.playerColor === 'w' && g.result === '1-0') || (g.playerColor === 'b' && g.result === '0-1'))
    ).length;

    return {
      totalXp: XpService.sumXp(params.xp),
      lessonsCompleted: completedSet.size,
      totalLessons: params.totalLessons,
      introCompleted: params.introLessonIds.filter((id) => completedSet.has(id)).length,
      piecesCompleted: params.pieceLessonIds.filter((id) => completedSet.has(id)).length,
      quizzesPassed: passedSet.size,
      averageQuizScore: avgQuiz,
      gamesPlayed: params.games.length,
      gamesWon,
      totalMovesPlayed: totalMoves,
      achievementsUnlocked: params.achievements.length,
      totalAchievements: ACHIEVEMENT_DEFINITIONS.length,
      currentStreak: params.currentStreak,
    };
  }
}
