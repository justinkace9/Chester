import type { MoveEntry, PieceSymbol, VoiceProvider, VoiceStylePresetId } from '@/src/types/domain';
import { DEFAULT_GEMINI_VOICE, DEFAULT_VOICE_STYLE } from '@/src/data/voices/geminiVoices';
import { decodePcm16LeChunk, pcmAudioPlayer } from './pcmAudioPlayer';
import {
  clearPersistedVoiceCache,
  encodeFloat32ChunksAsWav,
  getPersistedVoiceClip,
  savePersistedVoiceClip,
} from './voiceAudioCache';

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export interface SpeechOptions {
  provider?: VoiceProvider;
  geminiVoice?: string;
  geminiStyle?: VoiceStylePresetId;
  rate?: number;
  volume?: number;
  voiceName?: string; // browser speech voice when provider === 'browser'
  signal?: AbortSignal;
  onStart?: () => void;
  onEnd?: () => void;
  onBufferingChange?: (buffering: boolean) => void;
  onEngineUsed?: (engine: 'gemini' | 'browser') => void;
  onError?: (message: string) => void;
}

export interface SpeechResult {
  ok: boolean;
  engine: 'gemini' | 'browser' | null;
  error?: string;
}

const CLIENT_BUFFER_CACHE_MAX = 140;
const clientAudioCache = new Map<string, AudioBuffer>();
const inflightPrefetches = new Map<string, Promise<AudioBuffer | null>>();

let activeStreamAbort: AbortController | null = null;
let lastKnownTtsHealth: boolean | null = null;

function makeCacheKey(voice: string, style: string, cleanedText: string): string {
  return `${voice}::${style}::${cleanedText}`;
}

function getCachedBuffer(key: string): AudioBuffer | null {
  const hit = clientAudioCache.get(key);
  if (!hit) return null;
  clientAudioCache.delete(key);
  clientAudioCache.set(key, hit);
  return hit;
}

function setCachedBuffer(key: string, buffer: AudioBuffer): void {
  if (clientAudioCache.has(key)) clientAudioCache.delete(key);
  clientAudioCache.set(key, buffer);
  if (clientAudioCache.size > CLIENT_BUFFER_CACHE_MAX) {
    const oldest = clientAudioCache.keys().next().value;
    if (oldest) clientAudioCache.delete(oldest);
  }
}

export function clearVoiceCache(): void {
  clientAudioCache.clear();
  inflightPrefetches.clear();
  prefetchQueue.clear();
  clearPersistedVoiceCache().catch(() => undefined);
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
}

export function isAnyVoiceSupported(): boolean {
  return typeof window !== 'undefined';
}

export async function checkGeminiTtsHealth(): Promise<boolean> {
  if (lastKnownTtsHealth === true) return true;
  try {
    const res = await fetch('/api/voice/catalog');
    if (!res.ok) {
      lastKnownTtsHealth = false;
      return false;
    }
    const data = (await res.json()) as { ttsConfigured?: boolean };
    lastKnownTtsHealth = Boolean(data.ttsConfigured);
    return lastKnownTtsHealth;
  } catch {
    return false;
  }
}

export function listAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  try {
    return window.speechSynthesis.getVoices().slice().sort((a, b) => {
      const aEn = a.lang.toLowerCase().startsWith('en') ? 0 : 1;
      const bEn = b.lang.toLowerCase().startsWith('en') ? 0 : 1;
      if (aEn !== bEn) return aEn - bEn;
      return a.name.localeCompare(b.name);
    });
  } catch {
    return [];
  }
}

export function stopSpeech(): void {
  if (activeStreamAbort) {
    activeStreamAbort.abort();
    activeStreamAbort = null;
  }
  pcmAudioPlayer.stop();
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser synthesis errors
    }
  }
}

export function pauseSpeech(): void {
  pcmAudioPlayer.pause();
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.pause();
    } catch {
      // Ignore browser synthesis errors
    }
  }
}

export function resumeSpeech(): void {
  pcmAudioPlayer.resume();
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // Ignore browser synthesis errors
    }
  }
}

export function isSpeechPaused(): boolean {
  return pcmAudioPlayer.isPaused();
}

/**
 * Cleans common chess algebraic notation fragments so voices pronounce moves naturally.
 */
export function prepareTextForSpeech(text: string): string {
  return text
    .replace(/\bO-O-O\b/g, 'castles queenside')
    .replace(/\bO-O\b/g, 'castles kingside')
    .replace(/\b0-0-0\b/g, 'castles queenside')
    .replace(/\b0-0\b/g, 'castles kingside')
    .replace(/\b1-0\b/g, 'one to zero')
    .replace(/\b0-1\b/g, 'zero to one')
    .replace(/\b1\/2-1\/2\b/g, 'draw')
    .replace(/([a-h][1-8])#/g, '$1 checkmate')
    .replace(/([a-h][1-8])\+/g, '$1 check')
    .replace(/\b([KQRBN])x([a-h][1-8])/g, (_, p: string, sq: string) => {
      const map: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
      return `${map[p] ?? p} captures ${sq}`;
    })
    .replace(/\b([a-h])x([a-h][1-8])/g, '$1 captures $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts an authoritative chess.js MoveEntry into a clear, beginner-friendly spoken sentence.
 */
export function formatMoveForSpeech(move: MoveEntry): string {
  const side = move.color === 'w' ? 'White' : 'Black';
  const piece = PIECE_NAMES[move.piece] ?? 'piece';
  let phrase = '';

  if (move.flags.includes('k')) {
    phrase = `${side} castles kingside`;
  } else if (move.flags.includes('q')) {
    phrase = `${side} castles queenside`;
  } else if (move.flags.includes('e')) {
    phrase = `${side}'s pawn on ${move.from} captures en passant on ${move.to}`;
  } else if (move.captured) {
    const capturedName = PIECE_NAMES[move.captured] ?? 'piece';
    phrase = `${side}'s ${piece} captures the ${capturedName} on ${move.to}`;
  } else {
    phrase = `${side} moves ${piece} from ${move.from} to ${move.to}`;
  }

  if (move.promotion) {
    const promoted = PIECE_NAMES[move.promotion] ?? 'queen';
    phrase += `, promoting to a ${promoted}`;
  }

  if (move.isCheckmate) {
    phrase += `. Checkmate! ${side} wins the game.`;
  } else if (move.isCheck) {
    phrase += ', check!';
  } else {
    phrase += '.';
  }

  return phrase;
}

/**
 * Pure bounded concurrency + deduplicated priority queue.
 * Exported directly for unit testing.
 */
export function createBoundedTaskQueue(maxConcurrency = 2) {
  const pending: Array<{ key: string; run: () => Promise<void> }> = [];
  const queuedKeys = new Set<string>();
  const activeKeys = new Set<string>();
  let running = 0;

  const pump = () => {
    while (running < maxConcurrency && pending.length > 0) {
      const next = pending.shift();
      if (!next) break;
      queuedKeys.delete(next.key);
      if (activeKeys.has(next.key)) continue;
      activeKeys.add(next.key);
      running += 1;
      Promise.resolve()
        .then(next.run)
        .catch(() => undefined)
        .finally(() => {
          activeKeys.delete(next.key);
          running -= 1;
          pump();
        });
    }
  };

  return {
    enqueue(key: string, run: () => Promise<void>, highPriority = false): boolean {
      if (activeKeys.has(key)) return false;
      if (queuedKeys.has(key)) {
        if (highPriority) {
          const idx = pending.findIndex((p) => p.key === key);
          if (idx > 0) {
            const [item] = pending.splice(idx, 1);
            pending.unshift(item);
          }
        }
        return false;
      }
      queuedKeys.add(key);
      if (highPriority) pending.unshift({ key, run });
      else pending.push({ key, run });
      pump();
      return true;
    },
    clear(): void {
      pending.length = 0;
      queuedKeys.clear();
    },
    getStats() {
      return { queued: pending.length, running };
    },
  };
}

const prefetchQueue = createBoundedTaskQueue(2);

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function waitMs(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(true), ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        resolve(false);
      },
      { once: true }
    );
  });
}

/**
 * Synchronous check for instant 0ms RAM cache readiness.
 */
export function isGeminiSpeechCached(
  text: string,
  opts: Pick<SpeechOptions, 'geminiVoice' | 'geminiStyle'> = {}
): boolean {
  const cleaned = prepareTextForSpeech(text);
  if (!cleaned) return false;
  const key = makeCacheKey(
    opts.geminiVoice || DEFAULT_GEMINI_VOICE,
    opts.geminiStyle || DEFAULT_VOICE_STYLE,
    cleaned
  );
  return clientAudioCache.has(key);
}

/**
 * Checks RAM or persistent IndexedDB cache without making a network request.
 */
export async function checkGeminiSpeechReady(
  text: string,
  opts: Pick<SpeechOptions, 'geminiVoice' | 'geminiStyle'> = {}
): Promise<boolean> {
  const cleaned = prepareTextForSpeech(text);
  if (!cleaned) return false;
  const key = makeCacheKey(
    opts.geminiVoice || DEFAULT_GEMINI_VOICE,
    opts.geminiStyle || DEFAULT_VOICE_STYLE,
    cleaned
  );
  if (clientAudioCache.has(key)) return true;
  const persisted = await getPersistedVoiceClip(key);
  if (!persisted) return false;
  const decoded = await pcmAudioPlayer.decodeWav(persisted);
  if (decoded) {
    setCachedBuffer(key, decoded);
    return true;
  }
  return false;
}

/**
 * Pre-fetches a single Gemini AI voice clip into RAM + persistent IndexedDB.
 * Deduplicates concurrent requests and retries transient failures once.
 */
export async function prefetchGeminiSpeech(
  text: string,
  opts: Pick<SpeechOptions, 'geminiVoice' | 'geminiStyle' | 'provider'> = {}
): Promise<AudioBuffer | null> {
  if (typeof window === 'undefined') return null;
  if (opts.provider === 'browser') return null;
  const cleaned = prepareTextForSpeech(text);
  if (!cleaned) return null;

  const voice = opts.geminiVoice || DEFAULT_GEMINI_VOICE;
  const style = opts.geminiStyle || DEFAULT_VOICE_STYLE;
  const key = makeCacheKey(voice, style, cleaned);

  const cached = getCachedBuffer(key);
  if (cached) return cached;

  const existingPromise = inflightPrefetches.get(key);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<AudioBuffer | null> => {
    try {
      // Check persistent IndexedDB cache before touching the network
      const persisted = await getPersistedVoiceClip(key);
      if (persisted) {
        const decoded = await pcmAudioPlayer.decodeWav(persisted);
        if (decoded) {
          setCachedBuffer(key, decoded);
          return decoded;
        }
      }

      for (let attempt = 0; attempt <= 1; attempt++) {
        const res = await fetch('/api/voice/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: cleaned, voice, style }),
        });
        if (res.ok) {
          lastKnownTtsHealth = true;
          const arr = await res.arrayBuffer();
          savePersistedVoiceClip(key, arr).catch(() => undefined);
          const decoded = await pcmAudioPlayer.decodeWav(arr);
          if (decoded) setCachedBuffer(key, decoded);
          return decoded;
        }
        if (!isRetryableStatus(res.status) || attempt === 1) {
          return null;
        }
        await waitMs(350);
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightPrefetches.delete(key);
    }
  })();

  inflightPrefetches.set(key, promise);
  return promise;
}

/**
 * Queues a batch of upcoming lines for background pre-warming through a bounded queue (max 2 concurrent)
 * so Guided Games, Openings, Academy lessons, and Tactics stay loaded ahead without rate-limit spikes.
 */
export function enqueueGeminiPrefetchBatch(
  texts: string[],
  opts: Pick<SpeechOptions, 'geminiVoice' | 'geminiStyle' | 'provider'> & {
    highPriorityFirst?: boolean;
    onItemReady?: (text: string) => void;
  } = {}
): void {
  if (typeof window === 'undefined' || opts.provider === 'browser') return;
  const voice = opts.geminiVoice || DEFAULT_GEMINI_VOICE;
  const style = opts.geminiStyle || DEFAULT_VOICE_STYLE;

  texts.forEach((rawText, idx) => {
    const cleaned = prepareTextForSpeech(rawText);
    if (!cleaned) return;
    const key = makeCacheKey(voice, style, cleaned);
    if (clientAudioCache.has(key)) {
      opts.onItemReady?.(rawText);
      return;
    }
    prefetchQueue.enqueue(
      key,
      async () => {
        const buf = await prefetchGeminiSpeech(rawText, {
          provider: opts.provider,
          geminiVoice: voice,
          geminiStyle: style,
        });
        if (buf) opts.onItemReady?.(rawText);
      },
      Boolean(opts.highPriorityFirst && idx === 0)
    );
  });
}

function speakWithBrowserOnly(text: string, opts: SpeechOptions = {}): Promise<SpeechResult> {
  const cleaned = prepareTextForSpeech(text);
  if (!cleaned || !isSpeechSupported()) {
    opts.onEnd?.();
    return Promise.resolve({ ok: true, engine: 'browser' });
  }

  return new Promise<SpeechResult>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      opts.onEnd?.();
      resolve({ ok: true, engine: 'browser' });
    };

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.rate = Math.max(0.6, Math.min(1.8, opts.rate ?? 1.0));
      utterance.volume = Math.max(0, Math.min(1, opts.volume ?? 1.0));

      if (opts.voiceName) {
        const match = window.speechSynthesis.getVoices().find((v) => v.name === opts.voiceName);
        if (match) utterance.voice = match;
      }

      utterance.onstart = () => {
        opts.onEngineUsed?.('browser');
        opts.onStart?.();
      };
      utterance.onend = () => finish();
      utterance.onerror = () => finish();

      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  });
}

async function readApiErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // Ignore non-JSON body
  }
  if (res.status === 503) {
    return 'Chester’s Gemini voice is not configured on the server yet.';
  }
  if (res.status === 429) {
    return 'Gemini voice is temporarily busy. Please tap Retry in a moment.';
  }
  return 'Could not load Chester’s Gemini voice right now. Please tap Retry.';
}

async function speakWithGeminiStrict(cleaned: string, opts: SpeechOptions): Promise<SpeechResult> {
  const voice = opts.geminiVoice || DEFAULT_GEMINI_VOICE;
  const style = opts.geminiStyle || DEFAULT_VOICE_STYLE;
  const key = makeCacheKey(voice, style, cleaned);

  // 1. Instant 0ms playback from RAM AudioBuffer cache
  const cached = getCachedBuffer(key);
  if (cached) {
    opts.onBufferingChange?.(false);
    opts.onEngineUsed?.('gemini');
    await pcmAudioPlayer.playBuffer(cached, {
      rate: opts.rate ?? 1.0,
      volume: opts.volume ?? 1.0,
      onStart: opts.onStart,
    });
    opts.onEnd?.();
    return { ok: true, engine: 'gemini' };
  }

  // 1b. Near-instant playback from persistent IndexedDB cache (survives page reloads)
  const persisted = await getPersistedVoiceClip(key);
  if (opts.signal?.aborted) return { ok: true, engine: 'gemini' };
  if (persisted) {
    const decoded = await pcmAudioPlayer.decodeWav(persisted);
    if (decoded) {
      setCachedBuffer(key, decoded);
      opts.onBufferingChange?.(false);
      opts.onEngineUsed?.('gemini');
      await pcmAudioPlayer.playBuffer(decoded, {
        rate: opts.rate ?? 1.0,
        volume: opts.volume ?? 1.0,
        onStart: opts.onStart,
      });
      opts.onEnd?.();
      return { ok: true, engine: 'gemini' };
    }
  }

  // 2. If a prefetch for this exact line is already in flight, reuse it (no duplicate call!)
  const pending = inflightPrefetches.get(key);
  if (pending) {
    opts.onBufferingChange?.(true);
    const prefetched = await pending;
    opts.onBufferingChange?.(false);
    if (opts.signal?.aborted) return { ok: true, engine: 'gemini' };
    if (prefetched) {
      opts.onEngineUsed?.('gemini');
      await pcmAudioPlayer.playBuffer(prefetched, {
        rate: opts.rate ?? 1.0,
        volume: opts.volume ?? 1.0,
        onStart: opts.onStart,
      });
      opts.onEnd?.();
      return { ok: true, engine: 'gemini' };
    }
  }

  // 3. Stream raw 24kHz PCM chunks from Gemini TTS with automatic transient retry (NO silent browser fallback!)
  const controller = new AbortController();
  activeStreamAbort = controller;
  const onExternalAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onExternalAbort, { once: true });

  opts.onBufferingChange?.(true);
  let lastError = 'Could not reach Chester’s Gemini voice right now. Please tap Retry.';

  try {
    const MAX_ATTEMPTS = 3;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      if (controller.signal.aborted) {
        opts.onBufferingChange?.(false);
        return { ok: true, engine: 'gemini' };
      }

      try {
        const res = await fetch('/api/voice/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: cleaned, voice, style }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          lastError = await readApiErrorMessage(res);
          if (res.status === 503 || res.status === 400 || res.status === 403 || !isRetryableStatus(res.status)) {
            opts.onBufferingChange?.(false);
            opts.onError?.(lastError);
            opts.onEnd?.();
            return { ok: false, engine: null, error: lastError };
          }
          if (attempt < MAX_ATTEMPTS - 1) {
            const okToContinue = await waitMs(300 * (attempt + 1), controller.signal);
            if (!okToContinue) return { ok: true, engine: 'gemini' };
            continue;
          }
          opts.onBufferingChange?.(false);
          opts.onError?.(lastError);
          opts.onEnd?.();
          return { ok: false, engine: null, error: lastError };
        }

        lastKnownTtsHealth = true;
        const sampleRate = Number(res.headers.get('X-Sample-Rate')) || 24000;
        const reader = res.body.getReader();
        const collectedFloatChunks: Float32Array[] = [];
        let carry: Uint8Array | null = null;
        let started = false;

        pcmAudioPlayer.resetStreamClock();

        while (true) {
          if (controller.signal.aborted) break;
          const { value, done } = await reader.read();
          if (done) break;
          if (!value || value.length === 0) continue;

          const decoded = decodePcm16LeChunk(value, carry);
          carry = decoded.remainder;

          if (decoded.samples.length > 0) {
            collectedFloatChunks.push(decoded.samples);
            if (!started) {
              started = true;
              opts.onBufferingChange?.(false);
              opts.onEngineUsed?.('gemini');
              opts.onStart?.();
            }
            pcmAudioPlayer.schedulePcmSamples(
              decoded.samples,
              sampleRate,
              opts.rate ?? 1.0,
              opts.volume ?? 1.0
            );
          }
        }

        opts.onBufferingChange?.(false);

        if (controller.signal.aborted) {
          pcmAudioPlayer.stop();
          return { ok: true, engine: 'gemini' };
        }

        if (!started) {
          if (attempt < MAX_ATTEMPTS - 1) {
            await waitMs(280, controller.signal);
            continue;
          }
          lastError = 'Gemini returned empty speech audio. Please tap Retry.';
          opts.onError?.(lastError);
          opts.onEnd?.();
          return { ok: false, engine: null, error: lastError };
        }

        // Persist completed stream into RAM + IndexedDB for instant repeat playback
        const cachedBuf = pcmAudioPlayer.buildCachedBuffer(collectedFloatChunks, sampleRate);
        if (cachedBuf) setCachedBuffer(key, cachedBuf);
        const wavBytes = encodeFloat32ChunksAsWav(collectedFloatChunks, sampleRate);
        if (wavBytes) savePersistedVoiceClip(key, wavBytes).catch(() => undefined);

        // Wait cleanly until the last scheduled PCM chunk finishes speaking
        const remainingMs = pcmAudioPlayer.getRemainingStreamMs();
        if (remainingMs > 20) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, remainingMs + 25);
            controller.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          });
        }

        opts.onEnd?.();
        return { ok: true, engine: 'gemini' };
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          opts.onBufferingChange?.(false);
          return { ok: true, engine: 'gemini' };
        }
        if (attempt < MAX_ATTEMPTS - 1) {
          const okToContinue = await waitMs(300 * (attempt + 1), controller.signal);
          if (!okToContinue) return { ok: true, engine: 'gemini' };
          continue;
        }
        opts.onBufferingChange?.(false);
        opts.onError?.(lastError);
        opts.onEnd?.();
        return { ok: false, engine: null, error: lastError };
      }
    }

    opts.onBufferingChange?.(false);
    opts.onError?.(lastError);
    opts.onEnd?.();
    return { ok: false, engine: null, error: lastError };
  } finally {
    opts.signal?.removeEventListener('abort', onExternalAbort);
    if (activeStreamAbort === controller) {
      activeStreamAbort = null;
    }
  }
}

/**
 * Unified speech function:
 * Uses strict Gemini AI studio voices (RAM -> IndexedDB -> dedup prefetch -> PCM stream + retry)
 * whenever provider is 'gemini', with NO silent downgrade to browser speech.
 * Browser speech is used ONLY when explicitly selected via provider === 'browser'.
 */
export async function speakText(text: string, opts: SpeechOptions = {}): Promise<SpeechResult> {
  const cleaned = prepareTextForSpeech(text);
  if (!cleaned) {
    opts.onEnd?.();
    return { ok: true, engine: opts.provider === 'browser' ? 'browser' : 'gemini' };
  }

  stopSpeech();

  const provider = opts.provider ?? 'gemini';
  if (provider === 'browser') {
    return speakWithBrowserOnly(cleaned, opts);
  }

  return speakWithGeminiStrict(cleaned, opts);
}
