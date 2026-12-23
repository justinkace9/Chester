import React, { useMemo, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { applyChessMove, INITIAL_FEN, isValidFen } from '@/src/engines/chess/chessRules';
import { analyzeOpponentThreats } from '@/src/engines/chess/opponentInsights';
import { askCoachQuestion } from '@/src/services/ai/coachService';
import { ChessBoard } from '@/src/components/chessboard/ChessBoard';

interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const STARTER_QUESTIONS = [
  'Why is controlling the center important for beginners?',
  'When should I castle my king?',
  'What opening principles should I follow on moves 1 to 5?',
  'How do I check if a piece is safely defended?',
];

export function CoachPage() {
  const { preferences, unlockAchievement } = useAcademy();
  const [fen, setFen] = useState(INITIAL_FEN);
  const [fenInput, setFenInput] = useState(INITIAL_FEN);
  const [moves, setMoves] = useState<string[]>([]);
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chesterOpponentSummary = useMemo(() => analyzeOpponentThreats(fen).summary, [fen]);
  const chesterContext = useMemo(
    () => ({
      route: 'coach' as const,
      title: 'AI Chess Coach Board',
      subtitle: `${preferences.commentaryMode} coaching`,
      fen,
      pgnSnippet: moves.slice(-12).join(' '),
      opponentThreats: chesterOpponentSummary,
      quickPrompts: [
        'Evaluate the key imbalances on this board',
        'What threats should I watch right now?',
        'Suggest a solid beginner plan from here',
      ],
    }),
    [chesterOpponentSummary, fen, moves, preferences.commentaryMode]
  );
  usePublishChesterContext(chesterContext);

  const sendQuestion = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || loading) return;

    setInput('');
    setError(null);
    const nextHistory: CoachMessage[] = [
      ...messages,
      { id: `u_${Date.now()}`, role: 'user', text: trimmed },
    ];
    setMessages(nextHistory);
    setLoading(true);
    unlockAchievement('coach_curious').catch(() => undefined);

    const res = await askCoachQuestion({
      fen,
      question: trimmed,
      mode: preferences.commentaryMode,
      pgnSnippet: moves.join(' '),
      history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
    });

    setLoading(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    if (res.reply) {
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: res.reply! },
      ]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          AI Chess Coach
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Interactive Gemini tutoring grounded in the live board position · Mode: {preferences.commentaryMode}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3 max-w-[480px]">
          <ChessBoard
            fen={fen}
            interactive={true}
            showCoordinates={preferences.showCoordinates}
            showLegalMoves={preferences.showLegalMoves}
            onMoveAttempt={(from, to, promotion) => {
              const res = applyChessMove({ fen, from, to, promotion, ply: moves.length });
              if (!res.success || !res.moveEntry) return false;
              setFen(res.nextFen);
              setFenInput(res.nextFen);
              setMoves((prev) => [...prev, res.moveEntry!.san]);
              return true;
            }}
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              aria-label="Position FEN"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-md font-mono-tabular text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
            />
            <button
              type="button"
              onClick={() => {
                if (isValidFen(fenInput.trim())) {
                  setFen(fenInput.trim());
                  setMoves([]);
                  setError(null);
                } else {
                  setError('Invalid FEN string.');
                }
              }}
              className="px-3 py-1.5 rounded-md text-xs border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-gold)] cursor-pointer"
            >
              Load FEN
            </button>
            <button
              type="button"
              onClick={() => {
                setFen(INITIAL_FEN);
                setFenInput(INITIAL_FEN);
                setMoves([]);
              }}
              className="px-3 py-1.5 rounded-md text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] h-[520px] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
            {messages.length === 0 && (
              <div className="space-y-4">
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  Move pieces on the board to set up any moment, or ask a fundamental chess question below. Gemini answers using the active position while chess.js remains the authority on legal moves.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendQuestion(q)}
                      className="text-left p-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`text-sm leading-relaxed rounded-md px-4 py-2.5 ${
                  m.role === 'user'
                    ? 'bg-[var(--accent-gold-soft)] text-[var(--text-primary)] ml-10'
                    : 'bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] mr-6'
                }`}
              >
                {m.text}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-gold)]" />
                Consulting Gemini Coach…
              </div>
            )}

            {error && (
              <div className="p-3 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] text-xs text-[var(--text-primary)]">
                {error}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion();
            }}
            className="p-3.5 border-t border-[var(--border-hairline)] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask your Chess Coach about this position…"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" /> Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
