import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, PanelRightClose, Send, Sparkles } from 'lucide-react';
import type { CommentaryMode, MoveCommentary, MoveEntry } from '@/src/types/domain';
import { askCoachQuestion } from '@/src/services/ai/coachService';
import { PIECE_NAMES } from '@/src/engines/chess/chessRules';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface CoachDrawerProps {
  open: boolean;
  onClose: () => void;
  fen: string;
  pgnSnippet: string;
  mode: CommentaryMode;
  onModeChange: (mode: CommentaryMode) => void;
  autoExplain: boolean;
  onAutoExplainChange: (next: boolean) => void;
  activeMove: MoveEntry | null;
  commentary: MoveCommentary | null;
  commentaryLoading: boolean;
  commentaryError: string | null;
  onRetryExplain: () => void;
  engineEvalText: string;
  enginePvText: string;
  onQuestionAsked?: () => void;
}

const QUICK_PROMPTS = [
  'What is my biggest threat right now?',
  'Which piece should I develop next?',
  'Explain the last move in simple words.',
];

export function CoachDrawer({
  open,
  onClose,
  fen,
  pgnSnippet,
  mode,
  onModeChange,
  autoExplain,
  onAutoExplainChange,
  activeMove,
  commentary,
  commentaryLoading,
  commentaryError,
  onRetryExplain,
  engineEvalText,
  enginePvText,
  onQuestionAsked,
}: CoachDrawerProps) {
  const [tab, setTab] = useState<'explain' | 'chat'>('explain');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const submitQuestion = async (textOverride?: string) => {
    const trimmed = (textOverride ?? question).trim();
    if (!trimmed || chatLoading) return;

    setQuestion('');
    setChatError(null);
    const userItem: ChatItem = { id: `u_${Date.now()}`, role: 'user', text: trimmed };
    const nextHistory = [...messages, userItem];
    setMessages(nextHistory);
    setChatLoading(true);
    onQuestionAsked?.();

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const result = await askCoachQuestion({
      fen,
      question: trimmed,
      mode,
      pgnSnippet,
      engineEval: engineEvalText !== '—' ? engineEvalText : '',
      enginePv: enginePvText,
      history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      signal: controller.signal,
    });

    setChatLoading(false);
    if (result.error) {
      if (result.error.code !== 'ABORTED') {
        setChatError(result.error.message);
      }
      return;
    }
    if (result.reply) {
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: result.reply! },
      ]);
    }
  };

  return (
    <aside className="w-full xl:w-[360px] shrink-0 flex flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Drawer Header */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
            Gemini Chess Coach
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Live explanation · {mode.charAt(0).toUpperCase() + mode.slice(1)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          aria-label="Collapse commentary drawer"
          title="Collapse commentary drawer"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switch & Tabs */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] space-y-2.5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[var(--bg-elevated)]">
          <button
            type="button"
            onClick={() => setTab('explain')}
            className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'explain'
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Move Explanation
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'chat'
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Ask Position
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
            {(['beginner', 'intermediate', 'advanced'] as CommentaryMode[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => onModeChange(level)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === level
                    ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {level === 'beginner' ? 'Beg' : level === 'intermediate' ? 'Int' : 'Adv'}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoExplain}
              onChange={(e) => onAutoExplainChange(e.target.checked)}
              className="accent-[#C9A25B]"
            />
            Auto-explain
          </label>
        </div>
      </div>

      {/* Body */}
      {tab === 'explain' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
          {!activeMove ? (
            <div className="py-8 text-center space-y-2">
              <Sparkles className="w-6 h-6 mx-auto text-[var(--accent-gold)] opacity-80" />
              <p className="font-medium text-[var(--text-primary)]">Ready to explain every move</p>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Make your first move on the board and Gemini will break down its purpose, strategy, tactics, threats, and beginner takeaway using live Stockfish analysis.
              </p>
            </div>
          ) : (
            <>
              <div className="pb-3 border-b border-[var(--border-hairline)]">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-mono-tabular text-base font-semibold text-[var(--text-primary)]">
                    {activeMove.moveNumber}.{activeMove.color === 'b' ? '..' : ''} {activeMove.san}
                  </p>
                  <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
                    {PIECE_NAMES[activeMove.piece]} · {activeMove.from}→{activeMove.to}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {activeMove.color === 'w' ? 'White' : 'Black'} moved the {PIECE_NAMES[activeMove.piece]} from{' '}
                  <span className="font-mono-tabular">{activeMove.from}</span> to{' '}
                  <span className="font-mono-tabular">{activeMove.to}</span>
                  {engineEvalText && engineEvalText !== '—' ? ` · Eval ${engineEvalText}` : ''}
                </p>
              </div>

              {commentaryLoading && (
                <div className="flex items-center gap-2.5 py-6 justify-center text-xs text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-gold)]" />
                  <span>Asking Gemini for a grounded explanation…</span>
                </div>
              )}

              {!commentaryLoading && commentaryError && (
                <div className="p-3.5 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] space-y-2">
                  <div className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                    <AlertCircle className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
                    <p className="leading-relaxed">{commentaryError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryExplain}
                    className="text-xs font-medium text-[var(--accent-gold)] hover:underline cursor-pointer"
                  >
                    Retry explanation
                  </button>
                </div>
              )}

              {!commentaryLoading && !commentaryError && !commentary && (
                <div className="py-4 text-center space-y-2">
                  <p className="text-xs text-[var(--text-muted)]">
                    Auto-explain is paused for this move.
                  </p>
                  <button
                    type="button"
                    onClick={onRetryExplain}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
                  >
                    Explain this move
                  </button>
                </div>
              )}

              {!commentaryLoading && commentary && (
                <div className="space-y-3.5 leading-relaxed">
                  <div>
                    <h3 className="text-xs font-semibold text-[var(--accent-gold)] mb-1">Purpose</h3>
                    <p className="text-[13px] text-[var(--text-primary)]">{commentary.purpose}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-1">Strategic Explanation</h3>
                    <p className="text-[13px] text-[var(--text-secondary)]">{commentary.strategicExplanation}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-1">Tactical Significance</h3>
                    <p className="text-[13px] text-[var(--text-secondary)]">{commentary.tacticalSignificance}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-1">Threats</h3>
                    <p className="text-[13px] text-[var(--text-secondary)]">{commentary.threats}</p>
                  </div>
                  <div className="pt-2.5 border-t border-[var(--border-hairline)]">
                    <h3 className="text-xs font-semibold text-[var(--status-success)] mb-1">Beginner Takeaway</h3>
                    <p className="text-[13px] text-[var(--text-primary)]">{commentary.beginnerTakeaway}</p>
                  </div>
                  {commentary.uncertaintyNote && (
                    <p className="text-[11px] text-[var(--text-muted)] italic">
                      Note: {commentary.uncertaintyNote}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-[260px] max-h-[520px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 && (
              <div className="space-y-2.5">
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Ask anything about the active position. Questions are sent with the live FEN and Stockfish evaluation.
                </p>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => submitQuestion(qp)}
                      className="text-left px-3 py-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`text-[13px] leading-relaxed rounded-md px-3 py-2 ${
                  m.role === 'user'
                    ? 'bg-[var(--accent-gold-soft)] text-[var(--text-primary)] ml-6'
                    : 'bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] mr-3'
                }`}
              >
                {m.text}
              </div>
            ))}

            {chatLoading && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-gold)]" />
                <span>Thinking…</span>
              </div>
            )}

            {chatError && (
              <div className="p-2.5 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] text-xs text-[var(--text-primary)]">
                {chatError}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuestion();
            }}
            className="p-3 border-t border-[var(--border-hairline)] flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about this position…"
              className="flex-1 min-w-0 px-3 py-2 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={!question.trim() || chatLoading}
              className="w-9 h-9 flex items-center justify-center rounded-md bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-45 cursor-pointer shrink-0"
              aria-label="Send question"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}
