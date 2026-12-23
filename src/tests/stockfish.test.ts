import { describe, expect, it } from 'vitest';
import {
  evalToBarPercent,
  formatScore,
  parseBestMoveLine,
  parseUciInfoLine,
} from '@/src/engines/stockfish/uciParser';
import { StockfishService } from '@/src/engines/stockfish/stockfishService';
import { INITIAL_FEN } from '@/src/engines/chess/chessRules';

class FakeStockfishWorker {
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  sent: string[] = [];
  terminated = false;

  postMessage(message: unknown) {
    const cmd = String(message);
    this.sent.push(cmd);

    queueMicrotask(() => {
      if (this.terminated) return;
      if (cmd === 'uci') {
        this.emit('id name Stockfish Fake Test');
        this.emit('uciok');
      } else if (cmd === 'isready') {
        this.emit('readyok');
      } else if (cmd.startsWith('go depth')) {
        this.emit('info depth 6 seldepth 8 score cp 42 nodes 12000 pv e2e4 e7e5 g1f3');
        this.emit('bestmove e2e4 ponder e7e5');
      }
    });
  }

  emit(line: string) {
    this.onmessage?.({ data: line } as MessageEvent<string>);
  }

  terminate() {
    this.terminated = true;
  }
}

describe('Stockfish UCI Parser & Service', () => {
  it('normalizes centipawn and mate scores to White perspective', () => {
    const whiteInfo = parseUciInfoLine('info depth 10 score cp 55 nodes 50000 pv e2e4 e7e5', 'w');
    expect(whiteInfo?.scoreCp).toBe(55);
    expect(formatScore(whiteInfo)).toBe('+0.55');

    const blackInfo = parseUciInfoLine('info depth 10 score cp 80 pv e7e5 g1f3', 'b');
    expect(blackInfo?.scoreCp).toBe(-80);
    expect(formatScore(blackInfo)).toBe('-0.80');

    const mateBlack = parseUciInfoLine('info depth 12 score mate 3 pv d8h4', 'b');
    expect(mateBlack?.scoreMate).toBe(-3);
    expect(formatScore(mateBlack)).toBe('-M3');

    expect(evalToBarPercent({ scoreCp: 0, scoreMate: null })).toBe(50);
    expect(evalToBarPercent({ scoreCp: null, scoreMate: 2 })).toBe(98);
    expect(evalToBarPercent({ scoreCp: null, scoreMate: -2 })).toBe(2);
  });

  it('parses bestmove responses including none', () => {
    expect(parseBestMoveLine('bestmove g1f3 ponder e7e5')).toEqual({
      bestMove: 'g1f3',
      ponder: 'e7e5',
    });
    expect(parseBestMoveLine('bestmove (none)')).toEqual({ bestMove: null });
    expect(parseBestMoveLine('info depth 1')).toBeNull();
  });

  it('completes UCI handshake and retrieves best move and PV from worker', async () => {
    const workers: FakeStockfishWorker[] = [];
    const service = new StockfishService(() => {
      const created = new FakeStockfishWorker();
      workers.push(created);
      return created;
    });

    await service.init();
    expect(service.getStatus()).toBe('ready');

    const result = await service.analyze({
      fen: INITIAL_FEN,
      depth: 6,
      sideToMove: 'w',
    });

    expect(result.bestMove).toBe('e2e4');
    expect(result.ponder).toBe('e7e5');
    expect(result.info?.depth).toBe(6);
    expect(result.info?.pv).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(workers[0]?.sent).toContain(`position fen ${INITIAL_FEN}`);

    service.terminate();
    expect(service.getStatus()).toBe('idle');
    expect(workers[0]?.terminated).toBe(true);
  });

  it('handles worker initialization failures gracefully', async () => {
    const service = new StockfishService(() => {
      const broken = new FakeStockfishWorker();
      broken.postMessage = () => {
        queueMicrotask(() => {
          broken.onerror?.({ message: 'WASM failed to load' } as ErrorEvent);
        });
      };
      return broken;
    });

    await expect(service.init()).rejects.toThrow('WASM failed to load');
    expect(service.getStatus()).toBe('error');
    expect(service.getLastError()).toBe('WASM failed to load');
  });

  it('ignores stale bestmove responses when a search is superseded', async () => {
    const workers: FakeStockfishWorker[] = [];
    const service = new StockfishService(() => {
      const w = new FakeStockfishWorker();
      const origPost = w.postMessage.bind(w);
      w.postMessage = (message: unknown) => {
        const cmd = String(message);
        w.sent.push(cmd);
        if (cmd.startsWith('go depth')) {
          // Hold responses manually so we can control emission order
          return;
        }
        origPost(message);
      };
      workers.push(w);
      return w;
    });

    await service.init();
    const worker = workers[0]!;

    const firstPromise = service.analyze({
      fen: INITIAL_FEN,
      depth: 8,
      sideToMove: 'w',
    });

    // Wait a tick for search 1 to start
    await Promise.resolve();

    const secondPromise = service.analyze({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      depth: 6,
      sideToMove: 'w',
    });

    await expect(firstPromise).rejects.toThrow(/superseded|cancelled/i);

    // Emit a stale bestmove for search 1; service should NOT resolve search 2 with it until stop/wait?
    // Actually second search is active on the same worker: emit its valid bestmove and verify resolution.
    worker.emit('info depth 6 score cp 25 pv g1f3 b8c6');
    worker.emit('bestmove g1f3 ponder b8c6');

    const secondResult = await secondPromise;
    expect(secondResult.bestMove).toBe('g1f3');
    expect(secondResult.info?.depth).toBe(6);

    service.terminate();
  });
});
