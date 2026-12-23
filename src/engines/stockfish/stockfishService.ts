import type { PieceColor } from '@/src/types/domain';
import { parseBestMoveLine, parseUciInfoLine, type UciInfo } from './uciParser';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'searching' | 'error';

export interface SearchResult {
  bestMove: string | null;
  ponder?: string;
  info: UciInfo | null;
}

const DEFAULT_WORKER_URL = '/engine/stockfish-19-lite-single.js';

interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export class StockfishService {
  private worker: WorkerLike | null = null;
  private status: EngineStatus = 'idle';
  private initPromise: Promise<void> | null = null;
  private lastError: string | null = null;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private activeSearchReject: ((reason?: unknown) => void) | null = null;
  private activeSearchId = 0;
  private listeners = new Set<(status: EngineStatus, error: string | null) => void>();
  private readonly workerFactory: () => WorkerLike;

  constructor(workerFactory?: () => WorkerLike) {
    this.workerFactory =
      workerFactory ??
      (() => {
        if (typeof Worker === 'undefined') {
          throw new Error('Web Workers are not supported in this environment.');
        }
        return new Worker(DEFAULT_WORKER_URL);
      });
  }

  getStatus(): EngineStatus {
    return this.status;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  subscribe(listener: (status: EngineStatus, error: string | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.status, this.lastError);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setStatus(status: EngineStatus, error: string | null = null): void {
    this.status = status;
    this.lastError = error;
    for (const listener of this.listeners) {
      listener(status, error);
    }
  }

  async init(timeoutMs = 15000): Promise<void> {
    if (this.status === 'ready' || this.status === 'searching') {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.setStatus('initializing', null);

    this.initPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      let sawUciOk = false;

      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.initPromise = null;
        this.terminateWorkerOnly();
        this.setStatus('error', message);
        reject(new Error(message));
      };

      const timer = setTimeout(() => {
        fail('Stockfish initialization timed out. Try restarting the engine.');
      }, timeoutMs);

      try {
        const worker = this.workerFactory();
        this.worker = worker;

        worker.onerror = (event) => {
          fail(event.message || 'Failed to load Stockfish WebAssembly worker.');
        };

        worker.onmessage = (event) => {
          const line = typeof event.data === 'string' ? event.data.trim() : '';
          if (!line) return;

          if (!settled) {
            if (line === 'uciok') {
              sawUciOk = true;
              worker.postMessage('isready');
              return;
            }
            if (line === 'readyok' && sawUciOk) {
              settled = true;
              clearTimeout(timer);
              this.initPromise = null;
              this.setStatus('ready', null);
              resolve();
            }
          }
        };

        worker.postMessage('uci');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to start Stockfish engine.';
        fail(message);
      }
    });

    return this.initPromise;
  }

  async analyze(params: {
    fen: string;
    depth: number;
    sideToMove: PieceColor;
    onInfo?: (info: UciInfo) => void;
    timeoutMs?: number;
  }): Promise<SearchResult> {
    await this.init();
    if (!this.worker) {
      throw new Error('Stockfish worker is unavailable.');
    }

    this.cancelActiveSearch();
    const searchId = ++this.activeSearchId;

    const safeDepth = Math.max(1, Math.min(18, Math.round(params.depth)));
    const timeoutMs = params.timeoutMs ?? Math.max(8000, safeDepth * 2200);

    return new Promise<SearchResult>((resolve, reject) => {
      let latestInfo: UciInfo | null = null;
      let done = false;

      const finish = (err?: unknown, result?: SearchResult) => {
        if (done) return;
        done = true;
        if (this.activeTimer) {
          clearTimeout(this.activeTimer);
          this.activeTimer = null;
        }
        if (this.activeSearchId === searchId) {
          this.activeSearchReject = null;
          if (this.status === 'searching') {
            this.setStatus('ready', null);
          }
        }
        if (err) {
          reject(err);
        } else if (result) {
          resolve(result);
        }
      };

      this.activeSearchReject = (reason) => finish(reason ?? new Error('Search cancelled.'));

      this.activeTimer = setTimeout(() => {
        if (this.activeSearchId !== searchId) return;
        try {
          this.worker?.postMessage('stop');
        } catch {
          // Ignore
        }
        finish(new Error(`Stockfish search timed out at depth ${safeDepth}.`));
      }, timeoutMs);

      this.worker!.onmessage = (event) => {
        // Ignore stale output emitted after a newer search started or this search was cancelled
        if (done || this.activeSearchId !== searchId) return;
        const line = typeof event.data === 'string' ? event.data.trim() : '';
        if (!line) return;

        if (line.startsWith('info ')) {
          const parsed = parseUciInfoLine(line, params.sideToMove);
          if (parsed) {
            latestInfo = parsed;
            params.onInfo?.(parsed);
          }
          return;
        }

        if (line.startsWith('bestmove ')) {
          const best = parseBestMoveLine(line);
          finish(undefined, {
            bestMove: best?.bestMove ?? null,
            ponder: best?.ponder,
            info: latestInfo,
          });
        }
      };

      this.setStatus('searching', null);
      this.worker!.postMessage(`position fen ${params.fen}`);
      this.worker!.postMessage(`go depth ${safeDepth}`);
    });
  }

  stop(): void {
    this.activeSearchId += 1;
    if (this.worker && this.status === 'searching') {
      try {
        this.worker.postMessage('stop');
      } catch {
        // Ignore post-terminate calls
      }
    }
    this.cancelActiveSearch();
    if (this.status === 'searching') {
      this.setStatus('ready', null);
    }
  }

  async restart(): Promise<void> {
    this.terminate();
    await this.init();
  }

  terminate(): void {
    this.activeSearchId += 1;
    this.cancelActiveSearch();
    this.terminateWorkerOnly();
    this.initPromise = null;
    this.setStatus('idle', null);
  }

  private cancelActiveSearch(): void {
    if (this.activeTimer) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.activeSearchReject) {
      const rejectFn = this.activeSearchReject;
      this.activeSearchReject = null;
      rejectFn(new Error('Search superseded by a newer request.'));
    }
  }

  private terminateWorkerOnly(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore
      }
      this.worker = null;
    }
  }
}

export const stockfishService = new StockfishService();
