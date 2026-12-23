import type { CommentaryMode, MoveCommentary, MoveEntry } from '@/src/types/domain';
import { PIECE_NAMES } from '@/src/engines/chess/chessRules';

export interface CoachApiError {
  code: string;
  message: string;
}

export interface ExplainMoveRequest {
  move: MoveEntry;
  mode: CommentaryMode;
  pgnSnippet: string;
  engineEval?: string;
  engineBestMove?: string;
  enginePv?: string;
  signal?: AbortSignal;
}

export async function checkAiHealth(): Promise<{ ok: boolean; aiConfigured: boolean; model?: string }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ok: false, aiConfigured: false };
    return (await res.json()) as { ok: boolean; aiConfigured: boolean; model?: string };
  } catch {
    return { ok: false, aiConfigured: false };
  }
}

export async function explainMoveWithGemini(
  req: ExplainMoveRequest
): Promise<{ commentary?: MoveCommentary; error?: CoachApiError }> {
  const isCastling = req.move.flags.includes('k')
    ? 'kingside'
    : req.move.flags.includes('q')
      ? 'queenside'
      : '';

  try {
    const res = await fetch('/api/coach/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: req.signal,
      body: JSON.stringify({
        fen: req.move.afterFen,
        beforeFen: req.move.beforeFen,
        san: req.move.san,
        piece: PIECE_NAMES[req.move.piece],
        origin: req.move.from,
        destination: req.move.to,
        color: req.move.color,
        moveNumber: req.move.moveNumber,
        mode: req.mode,
        pgnSnippet: req.pgnSnippet,
        capturedPiece: req.move.captured ? PIECE_NAMES[req.move.captured] : '',
        isCheck: req.move.isCheck,
        isCheckmate: req.move.isCheckmate,
        isCastling,
        isEnPassant: req.move.flags.includes('e'),
        promotion: req.move.promotion ? PIECE_NAMES[req.move.promotion] : '',
        engineEval: req.engineEval ?? '',
        engineBestMove: req.engineBestMove ?? '',
        enginePv: req.enginePv ?? '',
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      commentary?: Omit<MoveCommentary, 'mode' | 'generatedAt'>;
      code?: string;
      error?: string;
    };

    if (!res.ok || !data.commentary) {
      return {
        error: {
          code: data.code ?? `HTTP_${res.status}`,
          message: data.error ?? 'Unable to generate move explanation right now.',
        },
      };
    }

    return {
      commentary: {
        ...data.commentary,
        mode: req.mode,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { error: { code: 'ABORTED', message: 'Request cancelled.' } };
    }
    return {
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the Chess Academy coaching server.',
      },
    };
  }
}

export async function askCoachQuestion(params: {
  fen: string;
  question: string;
  mode: CommentaryMode;
  pgnSnippet: string;
  engineEval?: string;
  enginePv?: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  signal?: AbortSignal;
}): Promise<{ reply?: string; error?: CoachApiError }> {
  try {
    const res = await fetch('/api/coach/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        fen: params.fen,
        question: params.question,
        mode: params.mode,
        pgnSnippet: params.pgnSnippet,
        engineEval: params.engineEval ?? '',
        enginePv: params.enginePv ?? '',
        history: params.history,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      reply?: string;
      code?: string;
      error?: string;
    };

    if (!res.ok || !data.reply) {
      return {
        error: {
          code: data.code ?? `HTTP_${res.status}`,
          message: data.error ?? 'Unable to get a coach reply right now.',
        },
      };
    }

    return { reply: data.reply };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { error: { code: 'ABORTED', message: 'Request cancelled.' } };
    }
    return {
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the Chess Academy coaching server.',
      },
    };
  }
}
