import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Pause, Play, RefreshCw, Square, StepForward } from 'lucide-react';
import {
  applyChessMove,
  createChess,
  getGameOutcome,
  INITIAL_FEN,
  isValidFen,
  parseUciMove,
} from '@/src/engines/chess/chessRules';
import { stockfishService, type EngineStatus } from '@/src/engines/stockfish/stockfishService';
import { formatScore, type UciInfo } from '@/src/engines/stockfish/uciParser';
import { ChessBoard } from '@/src/components/chessboard/ChessBoard';
import { EvalBar } from '@/src/components/chessboard/EvalBar';
import { useAcademy } from '@/src/contexts/AcademyContext';

const PRESET_POSITIONS = [
  { label: 'Starting Position', fen: INITIAL_FEN },
  {
    label: 'Italian Opening',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
  },
  {
    label: 'Center Tension',
    fen: 'rnbqk2r/ppp2ppp/4pn2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R w KQkq - 2 5',
  },
  {
    label: 'King & Pawn Endgame',
    fen: '8/8/4k3/8/4P3/4K3/8/8 w - - 0 1',
  },
];

export function AILabPage() {
  const { preferences, unlockAchievement, notify } = useAcademy();
  const [fen, setFen] = useState(INITIAL_FEN);
  const [fenInput, setFenInput] = useState(INITIAL_FEN);
  const [depth, setDepth] = useState(8);
  const [engineInfo, setEngineInfo] = useState<UciInfo | null>(null);
  const [bestMove, setBestMove] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(stockfishService.getStatus());
  const [error, setError] = useState<string | null>(null);

  // AI vs AI state
  const [aiRunning, setAiRunning] = useState(false);
  const [whiteDepth, setWhiteDepth] = useState(4);
  const [blackDepth, setBlackDepth] = useState(4);
  const [moveLog, setMoveLog] = useState<string[]>([]);

  const aiRunningRef = useRef(aiRunning);
  const fenRef = useRef(fen);
  aiRunningRef.current = aiRunning;
  fenRef.current = fen;

  useEffect(() => {
    const unsub = stockfishService.subscribe((status, err) => {
      setEngineStatus(status);
      if (status === 'error' && err) setError(err);
    });
    return () => {
      unsub();
      setAiRunning(false);
      stockfishService.stop();
    };
  }, []);

  const runAnalysis = useCallback(
    async (targetFen = fen) => {
      setError(null);
      const side = targetFen.split(' ')[1] === 'b' ? 'b' : 'w';
      try {
        const res = await stockfishService.analyze({
          fen: targetFen,
          depth,
          sideToMove: side,
          onInfo: (info) => setEngineInfo(info),
        });
        setBestMove(res.bestMove);
        setEngineInfo(res.info);
        await unlockAchievement('engine_explorer');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to analyze position.';
        if (!/superseded|cancelled/i.test(msg)) {
          setError(msg);
        }
      }
    },
    [depth, fen, unlockAchievement]
  );

  const stepAiMove = useCallback(async (positionFen: string): Promise<string | null> => {
    const chess = createChess(positionFen);
    const outcome = getGameOutcome(chess);
    if (outcome.isOver) {
      setAiRunning(false);
      notify(`AI match finished: ${outcome.reason}`, 'info');
      return null;
    }

    const side = chess.turn();
    const targetDepth = side === 'w' ? whiteDepth : blackDepth;
    try {
      const res = await stockfishService.analyze({
        fen: positionFen,
        depth: targetDepth,
        sideToMove: side,
        onInfo: (info) => setEngineInfo(info),
      });
      if (!res.bestMove) {
        setAiRunning(false);
        return null;
      }
      const parsed = parseUciMove(res.bestMove);
      if (!parsed) return null;

      const applied = applyChessMove({
        fen: positionFen,
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
        ply: moveLog.length,
      });
      if (!applied.success || !applied.moveEntry) return null;

      setFen(applied.nextFen);
      setFenInput(applied.nextFen);
      setBestMove(res.bestMove);
      setEngineInfo(res.info);
      setMoveLog((prev) => [...prev, applied.moveEntry!.san]);
      return applied.nextFen;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stockfish AI move failed.';
      if (!/superseded|cancelled/i.test(msg)) {
        setError(msg);
        setAiRunning(false);
      }
      return null;
    }
  }, [blackDepth, moveLog.length, notify, whiteDepth]);

  useEffect(() => {
    if (!aiRunning) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || !aiRunningRef.current) return;
      await stepAiMove(fenRef.current);
    }, 550);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [aiRunning, fen, stepAiMove]);

  const loadFen = (nextFen: string) => {
    const trimmed = nextFen.trim();
    if (!isValidFen(trimmed)) {
      setError('Invalid FEN string. Please verify rank counts, turn, and castling fields.');
      return;
    }
    setAiRunning(false);
    stockfishService.stop();
    setError(null);
    setFen(trimmed);
    setFenInput(trimmed);
    setBestMove(null);
    setEngineInfo(null);
    setMoveLog([]);
  };

  const parsedBest = bestMove ? parseUciMove(bestMove) : null;

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          AI Laboratory
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Run Stockfish WebAssembly inside a dedicated Web Worker to inspect evaluations, principal variations, and AI-versus-AI sparring.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Board + Eval Bar */}
        <div className="lg:col-span-7 flex items-stretch gap-3 max-w-[680px]">
          <EvalBar info={engineInfo} className="hidden sm:flex" />
          <div className="flex-1 min-w-0">
            <ChessBoard
              fen={fen}
              interactive={!aiRunning}
              showCoordinates={preferences.showCoordinates}
              showLegalMoves={preferences.showLegalMoves}
              highlights={parsedBest ? { lastMove: { from: parsedBest.from, to: parsedBest.to } } : undefined}
              onMoveAttempt={(from, to, promotion) => {
                const applied = applyChessMove({ fen, from, to, promotion, ply: moveLog.length });
                if (!applied.success || !applied.moveEntry) return false;
                stockfishService.stop();
                setFen(applied.nextFen);
                setFenInput(applied.nextFen);
                setMoveLog((prev) => [...prev, applied.moveEntry!.san]);
                setBestMove(null);
                return true;
              }}
            />
          </div>
        </div>

        {/* Right: Engine Controls */}
        <div className="lg:col-span-5 space-y-5">
          {/* Live Evaluation Card */}
          <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Stockfish Inspector</h2>
              <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
                State: {engineStatus}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-[var(--border-hairline)] py-3">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Evaluation</p>
                <p className="font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                  {formatScore(engineInfo)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Best Move</p>
                <p className="font-mono-tabular text-lg font-semibold text-[var(--accent-gold)]">
                  {bestMove ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Depth</p>
                <p className="font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                  {engineInfo?.depth ?? 0}/{depth}
                </p>
              </div>
            </div>

            <div>
              <p className="text-[11px] text-[var(--text-muted)] mb-1">Principal Variation</p>
              <p className="font-mono-tabular text-xs text-[var(--text-secondary)] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] rounded px-3 py-2 min-h-[36px] break-words">
                {engineInfo?.pv.length ? engineInfo.pv.slice(0, 10).join(' ') : 'Click Analyze Position to calculate a real UCI line.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-secondary)]">Search Depth</span>
                <span className="font-mono-tabular text-[var(--accent-gold)]">{depth}</span>
              </div>
              <input
                type="range"
                min={1}
                max={16}
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                className="w-full accent-[#C9A25B]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => runAnalysis(fen)}
                disabled={aiRunning}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-45 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Analyze Position
              </button>
              <button
                type="button"
                onClick={() => stockfishService.stop()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
              <button
                type="button"
                onClick={() => stockfishService.restart().catch((err) => setError(String(err)))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Restart Engine
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] flex items-start gap-2 text-xs">
                <AlertCircle className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
                <p>{error}</p>
              </div>
            )}
          </section>

          {/* AI vs AI Sparring Foundation */}
          <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">AI vs. AI Sparring</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Watch two Stockfish instances play each other at chosen depths.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">White depth: {whiteDepth}</span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={whiteDepth}
                  onChange={(e) => setWhiteDepth(Number(e.target.value))}
                  className="w-full accent-[#C9A25B]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Black depth: {blackDepth}</span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={blackDepth}
                  onChange={(e) => setBlackDepth(Number(e.target.value))}
                  className="w-full accent-[#C9A25B]"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAiRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--accent-gold)] text-[var(--accent-gold)] cursor-pointer"
              >
                {aiRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {aiRunning ? 'Pause Match' : 'Start AI vs AI'}
              </button>
              <button
                type="button"
                onClick={() => stepAiMove(fen)}
                disabled={aiRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-45 cursor-pointer"
              >
                <StepForward className="w-3.5 h-3.5" /> Step 1 Move
              </button>
              <button
                type="button"
                onClick={() => loadFen(INITIAL_FEN)}
                className="px-3 py-2 rounded-md text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Reset Board
              </button>
            </div>
            {moveLog.length > 0 && (
              <p className="font-mono-tabular text-[11px] text-[var(--text-muted)] truncate">
                Moves: {moveLog.join(' ')}
              </p>
            )}
          </section>

          {/* Load Position by FEN */}
          <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Position Loader (FEN)</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={fenInput}
                onChange={(e) => setFenInput(e.target.value)}
                aria-label="FEN string"
                className="flex-1 min-w-0 px-3 py-2 rounded-md font-mono-tabular text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => loadFen(fenInput)}
                className="px-3.5 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-gold)] cursor-pointer shrink-0"
              >
                Load
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_POSITIONS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => loadFen(preset.fen)}
                  className="px-2.5 py-1 rounded text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-gold)] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
