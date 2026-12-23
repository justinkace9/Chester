import React, { useMemo } from 'react';
import { ArrowRight, Award, Cpu, GraduationCap, Play, Swords } from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { ACADEMY_LESSONS, DAILY_CHALLENGE_ID, INTRO_LESSON_IDS, PIECE_LESSON_IDS } from '@/src/data/curriculum/lessons';
import { ACHIEVEMENT_MAP } from '@/src/data/achievements';
import { ImageWithFallback } from '@/src/components/shared/ImageWithFallback';

const HERO_IMG = '/src/assets/images/academy_hero_board_1797976880538.jpg';
const INTRO_IMG = '/src/assets/images/module_intro_chess_1797976879864.jpg';
const PIECE_IMG = '/src/assets/images/module_piece_tactics_1797976880830.jpg';

export function DashboardPage() {
  const {
    profile,
    rankInfo,
    stats,
    lessons,
    games,
    achievements,
    setRoute,
    openLesson,
    openSavedGame,
  } = useAcademy();

  const completedSet = useMemo(
    () => new Set(lessons.filter((l) => l.completed).map((l) => l.lessonId)),
    [lessons]
  );

  const recommendedLesson = useMemo(() => {
    return ACADEMY_LESSONS.find((l) => !completedSet.has(l.id)) ?? ACADEMY_LESSONS[0];
  }, [completedSet]);

  const dailyChallengeLesson = useMemo(() => {
    return ACADEMY_LESSONS.find((l) => l.id === DAILY_CHALLENGE_ID) ?? ACADEMY_LESSONS[0];
  }, []);

  const recentGames = games.slice(0, 4);
  const recentAchievements = achievements.slice(0, 3);

  return (
    <div className="space-y-8">
      {/* Hero Banner with measured scrim and single focal CTA */}
      <section className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] min-h-[270px] flex items-end">
        <ImageWithFallback
          src={HERO_IMG}
          alt="Deep slate and warm walnut chessboard under a brass library lamp"
          fallbackTitle="Chess Academy"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(95deg, rgba(18,19,22,0.94) 0%, rgba(18,19,22,0.82) 48%, rgba(18,19,22,0.34) 100%)',
          }}
        />
        <div className="relative z-10 w-full p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <p className="text-xs text-[#C9A25B] font-medium tracking-wide">
              Welcome back · {profile?.displayName ?? 'Academy Guest'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#ECE6DA] leading-tight">
              Your quiet study for mastering chess.
            </h1>
            <p className="text-sm sm:text-[15px] text-[#C8C2B6] leading-relaxed">
              Learn every piece and rule step by step, spar against Stockfish at your own pace, and read plain-language Gemini explanations after every move.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openLesson(recommendedLesson.id)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-sm font-semibold bg-[#C9A25B] text-[#121316] hover:bg-[#D8B572] transition-colors cursor-pointer whitespace-nowrap"
              >
                <GraduationCap className="w-4 h-4" />
                {stats.lessonsCompleted === 0 ? 'Start Learning' : 'Continue Learning'}
              </button>
              <button
                type="button"
                onClick={() => setRoute('play')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium border border-[#5B564D] text-[#ECE6DA] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Swords className="w-4 h-4" />
                Play Chess
              </button>
            </div>
          </div>

          <div className="w-full lg:w-72 p-4 rounded-lg bg-[#121316]/80 border border-white/10 backdrop-blur-[3px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-lg text-[#ECE6DA]">
                {rankInfo.currentRank.title}
              </span>
              <span className="font-mono-tabular text-xs text-[#C9A25B]">
                Level {rankInfo.currentRank.level}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#A8A297] font-mono-tabular">
              {stats.totalXp} XP
              {rankInfo.nextRank ? ` · ${rankInfo.xpNeededForNext} XP to ${rankInfo.nextRank.title}` : ' · Top Academy Tier'}
            </p>
            <div className="mt-3 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#C9A25B] transition-all duration-300"
                style={{ width: `${rankInfo.progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Clean 4-column unboxed learning stats strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 border-y border-[var(--border-hairline)] py-5">
        <div>
          <p className="text-xs text-[var(--text-muted)]">Academy XP</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)]">
            {stats.totalXp}
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {rankInfo.currentRank.title}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--text-muted)]">Lessons Completed</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)]">
            {stats.lessonsCompleted}
            <span className="text-base font-normal text-[var(--text-muted)]"> / {stats.totalLessons}</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Intro {stats.introCompleted}/{INTRO_LESSON_IDS.length} · Pieces {stats.piecesCompleted}/{PIECE_LESSON_IDS.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--text-muted)]">Daily Streak</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)]">
            {stats.currentStreak}
            <span className="text-sm font-normal text-[var(--text-muted)]"> {stats.currentStreak === 1 ? 'day' : 'days'}</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Best streak {profile?.longestStreak ?? 1} days
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--text-muted)]">Games &amp; Quiz Avg</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)]">
            {stats.gamesPlayed}
            <span className="text-sm font-normal text-[var(--text-muted)]"> games</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {stats.quizzesPassed > 0 ? `Quiz avg ${stats.averageQuizScore}%` : 'No quizzes taken yet'}
          </p>
        </div>
      </section>

      {/* Recommended Lesson, Daily Challenge & AI Lab */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        <button
          type="button"
          onClick={() => openLesson(recommendedLesson.id)}
          className="group text-left flex flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden hover:border-[var(--accent-gold)] transition-colors cursor-pointer"
        >
          <div className="relative h-36 w-full overflow-hidden">
            <ImageWithFallback
              src={INTRO_IMG}
              alt="Ivory king on a slate and walnut chessboard"
              fallbackTitle="Recommended Lesson"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          </div>
          <div className="p-5 flex-1 flex flex-col">
            <p className="text-xs text-[var(--accent-gold)] font-medium">
              Recommended Lesson · {recommendedLesson.durationMinutes} min
            </p>
            <h2 className="mt-1.5 font-display text-lg font-semibold text-[var(--text-primary)]">
              {recommendedLesson.title}
            </h2>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed flex-1 line-clamp-3">
              {recommendedLesson.summary}
            </p>
            <div className="mt-4 flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
              Open lesson <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openLesson(dailyChallengeLesson.id)}
          className="group text-left flex flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden hover:border-[var(--accent-gold)] transition-colors cursor-pointer"
        >
          <div className="relative h-36 w-full overflow-hidden">
            <ImageWithFallback
              src={PIECE_IMG}
              alt="Obsidian knight facing an ivory queen"
              fallbackTitle="Daily Challenge"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          </div>
          <div className="p-5 flex-1 flex flex-col">
            <p className="text-xs text-[var(--accent-gold)] font-medium">
              Daily Challenge · +{dailyChallengeLesson.xpReward} XP
            </p>
            <h2 className="mt-1.5 font-display text-lg font-semibold text-[var(--text-primary)]">
              Master {dailyChallengeLesson.title}
            </h2>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed flex-1">
              Practice jumping past blocking pawns and test yourself on the interactive capture exercise.
            </p>
            <div className="mt-4 flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
              Try challenge <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoute('lab')}
          className="text-left flex flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent-gold)] transition-colors cursor-pointer justify-between"
        >
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-md bg-[var(--accent-gold-soft)] flex items-center justify-center text-[var(--accent-gold)]">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-[var(--accent-gold)] font-medium">Engine Sandbox</p>
              <h2 className="mt-1 font-display text-lg font-semibold text-[var(--text-primary)]">
                AI Laboratory
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Inspect any FEN position with Stockfish WebAssembly running in a background Web Worker, view principal variations, or watch AI-versus-AI sparring unfold move by move.
            </p>
          </div>
          <div className="mt-5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
            Launch AI Laboratory <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
          </div>
        </button>
      </section>

      {/* Recent Games & Recent Achievements */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">Recent Games</h2>
            <button
              type="button"
              onClick={() => setRoute('history')}
              className="text-xs text-[var(--accent-gold)] hover:underline cursor-pointer whitespace-nowrap"
            >
              View all
            </button>
          </div>
          {recentGames.length === 0 ? (
            <div className="py-8 text-center space-y-2.5">
              <p className="text-sm text-[var(--text-secondary)]">No saved games yet.</p>
              <p className="text-xs text-[var(--text-muted)]">
                Play a practice game or challenge Stockfish and every move saves locally in IndexedDB.
              </p>
              <button
                type="button"
                onClick={() => setRoute('play')}
                className="inline-flex items-center gap-1.5 mt-1 px-4 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-gold)] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Start your first game
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {recentGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => openSavedGame(game.id)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">{game.title}</p>
                    <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                      {game.moves.length} half-moves · {game.mode === 'vs_stockfish' ? `Stockfish d${game.engineDepth}` : 'Local board'}
                    </p>
                  </div>
                  <span className="text-xs font-mono-tabular text-[var(--accent-gold)] shrink-0">
                    {game.status === 'active' ? 'Resume' : game.result}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">Recent Achievements</h2>
            <button
              type="button"
              onClick={() => setRoute('achievements')}
              className="text-xs text-[var(--accent-gold)] hover:underline cursor-pointer whitespace-nowrap"
            >
              {stats.achievementsUnlocked}/{stats.totalAchievements} unlocked
            </button>
          </div>
          {recentAchievements.length === 0 ? (
            <div className="py-8 text-center space-y-2.5">
              <Award className="w-6 h-6 mx-auto text-[var(--text-muted)]" />
              <p className="text-sm text-[var(--text-secondary)]">Your trophy shelf is ready.</p>
              <p className="text-xs text-[var(--text-muted)]">
                Complete your first lesson or play an opening move to unlock your first academy milestone.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {recentAchievements.map((rec) => {
                const def = ACHIEVEMENT_MAP.get(rec.achievementId);
                if (!def) return null;
                return (
                  <div key={rec.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">{def.title}</p>
                      <p className="text-xs text-[var(--text-muted)] truncate">{def.description}</p>
                    </div>
                    <span className="text-xs font-mono-tabular text-[var(--accent-gold)] shrink-0">
                      +{def.xpReward} XP
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
