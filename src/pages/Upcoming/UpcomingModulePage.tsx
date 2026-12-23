import React from 'react';
import { ArrowRight, Compass, Library, Target } from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';

interface UpcomingModuleProps {
  kind: 'puzzles' | 'openings' | 'encyclopedia';
}

const MODULE_COPY = {
  puzzles: {
    title: 'Tactical Training',
    icon: Target,
    phase: 'Planned for Phase 2',
    summary:
      'Focused puzzle drills covering forks, pins, skewers, discovered attacks, and back-rank checkmates—complete with Stockfish verification and Gemini explanations.',
    roadmap: [
      'Pattern-recognition puzzle sets grouped by beginner difficulty.',
      'Step-by-step tactical hints that guide without spoiling the answer.',
      'Dedicated tactical accuracy tracking inside your local IndexedDB profile.',
    ],
  },
  openings: {
    title: 'Opening Explorer',
    icon: Compass,
    phase: 'Planned for Phase 2',
    summary:
      'Interactive guides to classic beginner openings including the Italian Game, London System, and Queen’s Gambit—teaching ideas rather than rote memorization.',
    roadmap: [
      'Visual move trees paired with plain-language opening principles.',
      'Practice sparring directly from key opening positions against Stockfish.',
      'Track opening mastery alongside your core curriculum progress.',
    ],
  },
  encyclopedia: {
    title: 'Chess Encyclopedia',
    icon: Library,
    phase: 'Planned for Phase 2',
    summary:
      'A searchable dark-academy reference library explaining chess terms, endgames, historic games, and notation rules with interactive board diagrams.',
    roadmap: [
      'Concise beginner entries for castling, en passant, opposition, and zugzwang.',
      'One-click live board previews directly inside every article.',
      'Cross-linked lessons connecting encyclopedia concepts to interactive practice.',
    ],
  },
} as const;

export function UpcomingModulePage({ kind }: UpcomingModuleProps) {
  const { setRoute } = useAcademy();
  const data = MODULE_COPY[kind];
  const Icon = data.icon;

  return (
    <div className="max-w-2xl py-8 space-y-6">
      <div className="w-12 h-12 rounded-lg bg-[var(--accent-gold-soft)] flex items-center justify-center text-[var(--accent-gold)]">
        <Icon className="w-6 h-6" />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--accent-gold)]">{data.phase}</p>
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{data.title}</h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{data.summary}</p>
      </div>
      <div className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5">
        <h2 className="text-xs font-semibold text-[var(--text-primary)]">What’s coming next</h2>
        <ul className="space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
          {data.roadmap.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="text-[var(--accent-gold)]">•</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setRoute('academy')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] cursor-pointer"
        >
          Go to Chess Academy <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setRoute('play')}
          className="px-4 py-2 rounded-md text-xs font-medium border border-[var(--border-strong)] cursor-pointer"
        >
          Play Chess
        </button>
      </div>
    </div>
  );
}
