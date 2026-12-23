import React, { useMemo } from 'react';
import { Award, Flame, Swords, Target, TrendingUp } from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { TACTICAL_PUZZLES } from '@/src/data/puzzles/tacticalPuzzles';
import { OPENINGS_LIBRARY } from '@/src/data/openings/openingsData';
import { CURATED_VIDEOS } from '@/src/data/videos/curatedVideos';
import { ACADEMY_LESSONS } from '@/src/data/curriculum/lessons';

export function ProgressAnalyticsPage() {
  const {
    stats,
    rankInfo,
    games,
    puzzles,
    openings,
    videos,
    xpTransactions,
    setRoute,
  } = useAcademy();

  const puzzleSolved = useMemo(
    () => puzzles.filter((p) => p.solved).length,
    [puzzles]
  );
  const puzzleAccuracy = useMemo(() => {
    const attempted = puzzles.filter((p) => p.attempts > 0);
    if (attempted.length === 0) return 0;
    const firstTry = attempted.filter((p) => p.bestAttemptCorrect).length;
    return Math.round((firstTry / attempted.length) * 100);
  }, [puzzles]);

  const openingsStudied = useMemo(
    () => openings.filter((o) => o.studied).length,
    [openings]
  );
  const videosWatched = useMemo(
    () => videos.filter((v) => v.watched).length,
    [videos]
  );

  // Game outcome distribution (completed games)
  const gameCounts = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let draws = 0;
    games.forEach((g) => {
      if (g.status !== 'completed') return;
      if (g.result === '1/2-1/2') draws += 1;
      else if (g.result === '1-0') {
        if (g.playerColor === 'w') wins += 1;
        else losses += 1;
      } else if (g.result === '0-1') {
        if (g.playerColor === 'b') wins += 1;
        else losses += 1;
      }
    });
    return { wins, losses, draws, total: wins + losses + draws };
  }, [games]);

  // SVG Donut chart arcs
  const donut = useMemo(() => {
    const r = 42;
    const c = 2 * Math.PI * r;
    const total = Math.max(1, gameCounts.total);
    const wLen = (gameCounts.wins / total) * c;
    const dLen = (gameCounts.draws / total) * c;
    const lLen = (gameCounts.losses / total) * c;
    return { r, c, wLen, dLen, lLen };
  }, [gameCounts]);

  // Category XP breakdown for custom bar chart
  const categoryXp = useMemo(() => {
    const totals = new Map<string, number>();
    xpTransactions.forEach((tx) => {
      totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
    });
    const rows = [
      { key: 'lesson', label: 'Lessons', value: totals.get('lesson') ?? 0 },
      { key: 'quiz', label: 'Quizzes', value: totals.get('quiz') ?? 0 },
      { key: 'puzzle', label: 'Tactics', value: totals.get('puzzle') ?? 0 },
      { key: 'opening', label: 'Openings', value: totals.get('opening') ?? 0 },
      { key: 'game', label: 'Games', value: totals.get('game') ?? 0 },
      { key: 'video', label: 'Videos', value: totals.get('video') ?? 0 },
      { key: 'achievement', label: 'Badges', value: totals.get('achievement') ?? 0 },
    ];
    const maxVal = Math.max(50, ...rows.map((r) => r.value));
    return { rows, maxVal };
  }, [xpTransactions]);

  const recentXp = useMemo(
    () =>
      xpTransactions
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 10),
    [xpTransactions]
  );

  const masteryBars = [
    {
      label: 'Academy Curriculum',
      done: stats.lessonsCompleted,
      total: ACADEMY_LESSONS.length,
      route: 'academy' as const,
    },
    {
      label: 'Tactical Puzzles',
      done: puzzleSolved,
      total: TACTICAL_PUZZLES.length,
      route: 'puzzles' as const,
    },
    {
      label: 'Openings Explorer',
      done: openingsStudied,
      total: OPENINGS_LIBRARY.length,
      route: 'openings' as const,
    },
    {
      label: 'Video Library',
      done: videosWatched,
      total: Math.max(CURATED_VIDEOS.length, videos.length),
      route: 'videos' as const,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          Progress &amp; Analytics
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Track mastery across lessons, tactical puzzles, openings, games, and study streaks.
        </p>
      </div>

      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-1">
          <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Total XP &amp; Rank
          </p>
          <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)]">
            {stats.totalXp}
          </p>
          <p className="text-[11px] text-[var(--accent-gold)]">
            {rankInfo.currentRank.title} · Lv. {rankInfo.currentRank.level}
          </p>
        </div>

        <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-1">
          <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-[var(--status-success)]" /> Puzzle Accuracy
          </p>
          <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)]">
            {puzzleAccuracy}%
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {puzzleSolved} / {TACTICAL_PUZZLES.length} solved
          </p>
        </div>

        <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-1">
          <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
            <Swords className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Games Completed
          </p>
          <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)]">
            {gameCounts.total}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] font-mono-tabular">
            {gameCounts.wins}W · {gameCounts.draws}D · {gameCounts.losses}L
          </p>
        </div>

        <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-1">
          <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Study Streak
          </p>
          <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)]">
            {stats.currentStreak}d
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {stats.achievementsUnlocked} / {stats.totalAchievements} badges
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* XP Breakdown SVG Bar Chart */}
        <section className="lg:col-span-7 p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">XP by Learning Pillar</h2>
          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 560 210"
              className="w-full h-auto max-h-[220px]"
              role="img"
              aria-label="XP earned across learning categories"
            >
              {categoryXp.rows.map((row, idx) => {
                const barWidth = 52;
                const gap = 24;
                const x = 22 + idx * (barWidth + gap);
                const barMaxH = 140;
                const h = row.value > 0 ? Math.max(8, Math.round((row.value / categoryXp.maxVal) * barMaxH)) : 4;
                const y = 166 - h;
                return (
                  <g key={row.key}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={h}
                      rx={4}
                      fill={row.value > 0 ? 'var(--accent-gold)' : 'var(--bg-subtle)'}
                      opacity={row.value > 0 ? 0.92 : 0.7}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="11"
                      fill="var(--text-secondary)"
                      className="font-mono-tabular"
                    >
                      {row.value}
                    </text>
                    <text
                      x={x + barWidth / 2}
                      y={188}
                      textAnchor="middle"
                      fontSize="11"
                      fill="var(--text-muted)"
                    >
                      {row.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Win / Draw / Loss SVG Donut */}
        <section className="lg:col-span-5 p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Game Outcomes</h2>
          <div className="flex items-center justify-around gap-4">
            <svg viewBox="0 0 120 120" className="w-32 h-32 shrink-0" role="img" aria-label="Completed game outcome distribution">
              <circle
                cx="60"
                cy="60"
                r={donut.r}
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="14"
              />
              {gameCounts.total > 0 && (
                <>
                  <circle
                    cx="60"
                    cy="60"
                    r={donut.r}
                    fill="none"
                    stroke="var(--status-success)"
                    strokeWidth="14"
                    strokeDasharray={`${donut.wLen} ${donut.c}`}
                    strokeDashoffset="0"
                    transform="rotate(-90 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={donut.r}
                    fill="none"
                    stroke="var(--accent-gold)"
                    strokeWidth="14"
                    strokeDasharray={`${donut.dLen} ${donut.c}`}
                    strokeDashoffset={-donut.wLen}
                    transform="rotate(-90 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={donut.r}
                    fill="none"
                    stroke="var(--status-danger)"
                    strokeWidth="14"
                    strokeDasharray={`${donut.lLen} ${donut.c}`}
                    strokeDashoffset={-(donut.wLen + donut.dLen)}
                    transform="rotate(-90 60 60)"
                  />
                </>
              )}
              <text
                x="60"
                y="64"
                textAnchor="middle"
                fontSize="16"
                fontWeight="600"
                fill="var(--text-primary)"
                className="font-mono-tabular"
              >
                {gameCounts.total}
              </text>
            </svg>

            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-success)]" />
                <span className="text-[var(--text-secondary)]">Wins</span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)] ml-auto pl-3">
                  {gameCounts.wins}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-gold)]" />
                <span className="text-[var(--text-secondary)]">Draws</span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)] ml-auto pl-3">
                  {gameCounts.draws}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-danger)]" />
                <span className="text-[var(--text-secondary)]">Losses</span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)] ml-auto pl-3">
                  {gameCounts.losses}
                </span>
              </div>
              {gameCounts.total === 0 && (
                <p className="text-[11px] text-[var(--text-muted)] pt-1">
                  Finish a match in Play Chess to populate outcomes.
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Mastery Bars & Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Module Mastery</h2>
          <div className="space-y-3.5">
            {masteryBars.map((bar) => {
              const pct = bar.total > 0 ? Math.min(100, Math.round((bar.done / bar.total) * 100)) : 0;
              return (
                <button
                  key={bar.label}
                  type="button"
                  onClick={() => setRoute(bar.route)}
                  className="w-full text-left space-y-1.5 group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-primary)] group-hover:text-[var(--accent-gold)] transition-colors">
                      {bar.label}
                    </span>
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {bar.done} / {bar.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent-gold)] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[var(--accent-gold)]" /> Recent Activity
            </h2>
            <span className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
              {xpTransactions.length} events
            </span>
          </div>

          {recentXp.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Complete a lesson, puzzle, or opening walkthrough to start tracking XP activity.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] max-h-[260px] overflow-y-auto">
              {recentXp.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-[var(--text-primary)] truncate">{tx.reason}</p>
                    <p className="text-[10px] text-[var(--text-muted)] capitalize">
                      {tx.category} · {new Date(tx.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="font-mono-tabular font-semibold text-[var(--status-success)] shrink-0">
                    +{tx.amount} XP
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
