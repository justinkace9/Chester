import React from 'react';
import { Award, CheckCircle2, Lock } from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { ACHIEVEMENT_DEFINITIONS } from '@/src/data/achievements';
import { ACADEMY_RANKS } from '@/src/data/ranks';

export function AchievementsPage() {
  const { achievements, rankInfo, stats, xpTransactions } = useAcademy();
  const unlockedMap = new Map(achievements.map((a) => [a.achievementId, a]));

  return (
    <div className="space-y-8">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          Achievements &amp; Academy Ranks
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Educational progression ranks earned locally through lessons, practice, and games (not official FIDE titles).
        </p>
      </div>

      {/* Rank Progress Summary */}
      <section className="p-6 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs text-[var(--accent-gold)] font-medium">Current Academy Rank</p>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              {rankInfo.currentRank.level}. {rankInfo.currentRank.title}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{rankInfo.currentRank.description}</p>
          </div>
          <div className="text-right font-mono-tabular">
            <p className="text-2xl font-semibold text-[var(--accent-gold)]">{stats.totalXp} XP</p>
            <p className="text-xs text-[var(--text-muted)]">
              {rankInfo.nextRank ? `${rankInfo.xpNeededForNext} XP to ${rankInfo.nextRank.title}` : 'Max rank reached'}
            </p>
          </div>
        </div>
        <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className="h-full bg-[var(--accent-gold)] transition-all duration-300"
            style={{ width: `${rankInfo.progressPercent}%` }}
          />
        </div>

        {/* 10-Rank Ladder */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
          {ACADEMY_RANKS.map((rank) => {
            const reached = stats.totalXp >= rank.minXp;
            const current = rank.level === rankInfo.currentRank.level;
            return (
              <div
                key={rank.level}
                className={`p-3 rounded-md border text-xs ${
                  current
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                    : reached
                      ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                      : 'border-[var(--border-hairline)] opacity-60'
                }`}
              >
                <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  Lv. {rank.level} · {rank.minXp}+ XP
                </p>
                <p className="font-medium text-[var(--text-primary)] mt-0.5 truncate">{rank.title}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievement Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Milestones
          </h2>
          <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
            {stats.achievementsUnlocked} / {stats.totalAchievements} unlocked
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ACHIEVEMENT_DEFINITIONS.map((def) => {
            const unlocked = unlockedMap.get(def.id);
            return (
              <div
                key={def.id}
                className={`p-4 rounded-lg border transition-colors ${
                  unlocked
                    ? 'border-[var(--accent-gold)]/70 bg-[var(--bg-surface)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {unlocked ? (
                      <Award className="w-4 h-4 text-[var(--accent-gold)] shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    )}
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {def.title}
                    </h3>
                  </div>
                  <span className="text-xs font-mono-tabular text-[var(--accent-gold)] shrink-0">
                    +{def.xpReward} XP
                  </span>
                </div>
                <p className="mt-2 text-xs text-[var(--text-secondary)] leading-relaxed">{def.description}</p>
                {unlocked && (
                  <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-[var(--status-success)]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked {new Date(unlocked.unlockedAt).toLocaleDateString()}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent XP Ledger */}
      {xpTransactions.length > 0 && (
        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">Recent XP Activity</h2>
          <div className="divide-y divide-[var(--border-hairline)] text-xs">
            {xpTransactions.slice(0, 10).map((tx) => (
              <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--text-secondary)] truncate">{tx.reason}</span>
                <span className="font-mono-tabular text-[var(--accent-gold)] shrink-0">+{tx.amount} XP</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
