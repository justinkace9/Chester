import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Search, Volume2, VolumeX } from 'lucide-react';
import {
  ENCYCLOPEDIA_CATEGORY_LABELS,
  ENCYCLOPEDIA_ENTRIES,
} from '@/src/data/encyclopedia/encyclopediaEntries';
import type { EncyclopediaCategory } from '@/src/types/domain';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { ChessBoard } from '@/src/components/chessboard/ChessBoard';
import { speakText, stopSpeech } from '@/src/services/voice/speechService';

const CATEGORIES: Array<{ id: 'all' | EncyclopediaCategory; label: string }> = [
  { id: 'all', label: 'All Entries' },
  { id: 'rules', label: ENCYCLOPEDIA_CATEGORY_LABELS.rules },
  { id: 'tactics', label: ENCYCLOPEDIA_CATEGORY_LABELS.tactics },
  { id: 'strategy', label: ENCYCLOPEDIA_CATEGORY_LABELS.strategy },
  { id: 'endgames', label: ENCYCLOPEDIA_CATEGORY_LABELS.endgames },
  { id: 'notation', label: ENCYCLOPEDIA_CATEGORY_LABELS.notation },
];

export function EncyclopediaPage() {
  const { preferences, setRoute } = useAcademy();
  const [category, setCategory] = useState<'all' | EncyclopediaCategory>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(ENCYCLOPEDIA_ENTRIES[0].id);
  const [speaking, setSpeaking] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ENCYCLOPEDIA_ENTRIES.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      return `${entry.term} ${entry.shortDef} ${entry.explanation} ${entry.keyPoints.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [category, query]);

  const activeEntry = useMemo(
    () => filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? ENCYCLOPEDIA_ENTRIES[0],
    [filtered, selectedId]
  );

  const chesterContext = useMemo(
    () => ({
      route: 'encyclopedia' as const,
      title: activeEntry.term,
      subtitle: ENCYCLOPEDIA_CATEGORY_LABELS[activeEntry.category],
      entityId: activeEntry.id,
      fen: activeEntry.fen,
      extraNotes: `${activeEntry.shortDef} ${activeEntry.explanation}`,
      quickPrompts: [
        `Give me another example of ${activeEntry.term}`,
        `How do I spot ${activeEntry.term} in my own games?`,
        `Compare ${activeEntry.term} to a related concept`,
      ],
    }),
    [activeEntry]
  );
  usePublishChesterContext(chesterContext);

  const handleListen = async () => {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    await speakText(
      `${activeEntry.term}. ${activeEntry.explanation} Key takeaways: ${activeEntry.keyPoints.join(' ')}`,
      {
        provider: preferences.voiceProvider,
        geminiVoice: preferences.geminiVoiceName,
        geminiStyle: preferences.geminiVoiceStyle,
        rate: preferences.speechRate,
        volume: preferences.speechVolume,
        voiceName: preferences.preferredVoiceName,
      }
    );
    setSpeaking(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Chess Encyclopedia
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Fast, visual reference guide for rules, tactics, strategy, endgames, and algebraic notation.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search terms (e.g. fork, castling, PGN)…"
            aria-label="Search encyclopedia"
            className="w-full pl-8 pr-3 py-2 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          />
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
              category === cat.id
                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Master-Detail Reader */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Entry Index */}
        <div className="xl:col-span-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-primary)]">Reference Index</span>
            <span className="font-mono-tabular text-[var(--text-muted)]">{filtered.length} terms</span>
          </div>
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">
              No encyclopedia terms match “{query}”.
            </p>
          ) : (
            <div className="max-h-[560px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {filtered.map((entry) => {
                const isSelected = entry.id === activeEntry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      stopSpeech();
                      setSpeaking(false);
                      setSelectedId(entry.id);
                    }}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer space-y-0.5 ${
                      isSelected ? 'bg-[var(--accent-gold-soft)]' : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs ${isSelected ? 'font-semibold text-[var(--accent-gold)]' : 'font-medium text-[var(--text-primary)]'}`}>
                        {entry.term}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {ENCYCLOPEDIA_CATEGORY_LABELS[entry.category]}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">
                      {entry.shortDef}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Diagram & Explanation Stage */}
        <div className="xl:col-span-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 max-w-[380px] w-full mx-auto lg:mx-0">
            <ChessBoard
              fen={activeEntry.fen}
              interactive={false}
              boardTheme={preferences.boardTheme}
              showCoordinates={preferences.showCoordinates}
              showLegalMoves={false}
              highlights={{
                focusSquare: activeEntry.focusSquares?.[0] ?? null,
                highlightSquares: [
                  ...(activeEntry.focusSquares?.slice(1) ?? []),
                  ...(activeEntry.highlightSquares ?? []),
                ],
              }}
            />
          </div>

          <div className="lg:col-span-7 p-6 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[var(--accent-gold)] font-medium">
                  {ENCYCLOPEDIA_CATEGORY_LABELS[activeEntry.category]}
                </p>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] mt-0.5">
                  {activeEntry.term}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleListen}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] cursor-pointer"
              >
                {speaking ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Stop
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Listen
                  </>
                )}
              </button>
            </div>

            <p className="text-sm font-medium text-[var(--text-primary)]">
              {activeEntry.shortDef}
            </p>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {activeEntry.explanation}
            </p>

            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
              <h3 className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Key Takeaways
              </h3>
              <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                {activeEntry.keyPoints.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <span className="text-[var(--accent-gold)]">•</span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            {activeEntry.relatedRoute && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setRoute(activeEntry.relatedRoute!.route)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
                >
                  {activeEntry.relatedRoute.label} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
