import type { CommentaryMode, NavRoute } from '@/src/types/domain';
import type { CoachApiError } from './coachService';

export interface ChesterLiveContext {
  route: NavRoute;
  title: string;
  subtitle?: string;
  entityId?: string;
  fen?: string;
  pgnSnippet?: string;
  lastMove?: { from: string; to: string; san: string; by?: 'player' | 'opponent' | 'w' | 'b' } | null;
  opponentThreats?: string;
  puzzleState?: {
    theme: string;
    prompt: string;
    hint: string;
    solved: boolean;
    solutionSan?: string[];
  } | null;
  extraNotes?: string;
  quickPrompts?: string[];
}

export interface ChesterChatRequest {
  question: string;
  mode: CommentaryMode;
  context: ChesterLiveContext;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  allowSolutionReveal?: boolean;
  signal?: AbortSignal;
}

export async function askChester(
  req: ChesterChatRequest
): Promise<{ reply?: string; knowledgeUsed?: string[]; error?: CoachApiError }> {
  try {
    const res = await fetch('/api/chester/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: req.signal,
      body: JSON.stringify({
        question: req.question,
        mode: req.mode,
        allowSolutionReveal: Boolean(req.allowSolutionReveal),
        context: req.context,
        history: req.history.slice(-8),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      reply?: string;
      knowledgeUsed?: string[];
      code?: string;
      error?: string;
    };

    if (!res.ok || !data.reply) {
      return {
        error: {
          code: data.code ?? `HTTP_${res.status}`,
          message: data.error ?? 'Chester could not reply right now. Please try again.',
        },
      };
    }

    return {
      reply: data.reply,
      knowledgeUsed: data.knowledgeUsed ?? [],
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { error: { code: 'ABORTED', message: 'Request cancelled.' } };
    }
    return {
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach Chester on the Chess Academy server.',
      },
    };
  }
}
