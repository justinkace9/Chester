import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearVoiceCache,
  createBoundedTaskQueue,
  isGeminiSpeechCached,
  speakText,
} from '@/src/services/voice/speechService';

describe('Phase 7 — Bounded Deduplicated Priority Prefetch Queue', () => {
  it('enforces max concurrency, deduplicates keys, and promotes high-priority items', async () => {
    const queue = createBoundedTaskQueue(2);
    const started: string[] = [];
    let currentRunning = 0;
    let maxObserved = 0;
    const resolvers = new Map<string, () => void>();

    const makeTask = (id: string) => () =>
      new Promise<void>((resolve) => {
        started.push(id);
        currentRunning += 1;
        maxObserved = Math.max(maxObserved, currentRunning);
        resolvers.set(id, () => {
          currentRunning -= 1;
          resolve();
        });
      });

    expect(queue.enqueue('a', makeTask('a'))).toBe(true);
    expect(queue.enqueue('b', makeTask('b'))).toBe(true);
    expect(queue.enqueue('c', makeTask('c'))).toBe(true);
    expect(queue.enqueue('d', makeTask('d'))).toBe(true);
    // Duplicate active key rejected
    expect(queue.enqueue('a', makeTask('a'))).toBe(false);
    // Duplicate queued key promoted when highPriority = true
    expect(queue.enqueue('d', makeTask('d'), true)).toBe(false);

    // Wait a tick for microtasks
    await Promise.resolve();
    expect(started).toEqual(['a', 'b']);
    expect(maxObserved).toBe(2);

    // Finish 'a'; 'd' should start ahead of 'c' because it was promoted
    resolvers.get('a')?.();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toEqual(['a', 'b', 'd']);

    resolvers.get('b')?.();
    resolvers.get('d')?.();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toEqual(['a', 'b', 'd', 'c']);
    resolvers.get('c')?.();
    await new Promise((r) => setTimeout(r, 10));
    expect(maxObserved).toBe(2);
    expect(queue.getStats()).toEqual({ queued: 0, running: 0 });
  });
});

describe('Phase 7 — Strict Gemini Voice Mode & Error Handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearVoiceCache();
    vi.unstubAllGlobals();
  });

  it('never falls back silently to browser speech when Gemini returns 503', async () => {
    const browserSpeakSpy = vi.fn();
    vi.stubGlobal('window', {
      speechSynthesis: {
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        speak: browserSpeakSpy,
        getVoices: () => [],
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'Gemini TTS unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const onError = vi.fn();
    const res = await speakText('Opening move e4 claims the center.', {
      provider: 'gemini',
      geminiVoice: 'Charon',
      geminiStyle: 'warm_mentor',
      onError,
    });

    expect(res.ok).toBe(false);
    expect(res.engine).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toContain('Gemini TTS unavailable');
    expect(browserSpeakSpy).not.toHaveBeenCalled();
  });

  it('reports false synchronously for uncached clips', () => {
    expect(isGeminiSpeechCached('Uncached test narration line 123', { geminiVoice: 'Charon' })).toBe(
      false
    );
  });

  it('retries transient 500 errors instead of giving up on the first hiccup', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Temporary upstream hiccup' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Still busy' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Persistent failure' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    vi.stubGlobal('fetch', fetchMock);
    const onError = vi.fn();

    const res = await speakText('Knight jumps to f3 attacking e5.', {
      provider: 'gemini',
      geminiVoice: 'Charon',
      geminiStyle: 'warm_mentor',
      onError,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(res.ok).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
