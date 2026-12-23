import React, { useMemo, useState } from 'react';
import { Copy, Download, Play, Search, Trash2 } from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { normalizeGameMode } from '@/src/repositories/AcademyRepository';
import { formatDurationSeconds } from '@/src/engines/chess/chessClock';
import { exportPgn } from '@/src/engines/chess/pgnService';
import type { GameRecord } from '@/src/types/domain';

function formatModeLabel(game: GameRecord): string {
  const mode = normalizeGameMode(game.mode);
  if (mode === 'vs_stockfish') return `vs AI (d${game.engineDepth})`;
  if (mode === 'local_two_player') return 'Local 2P';
  if (mode === 'ai_vs_ai') return 'AI vs AI';
  return 'Practice';
}

function formatEndReason(reason?: string): string {
  if (!reason) return '';
  return reason.replace(/_/g, ' ');
}

export function GameHistoryPage() {
  const { games, openSavedGame, deleteGame, setRoute, notify } = useAcademy();
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'vs_stockfish' | 'local_two_player' | 'practice' | 'ai_vs_ai'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (modeFilter !== 'all' && normalizeGameMode(g.mode) !== modeFilter) return false;
      if (!q) return true;
      const haystack = [
        g.title,
        g.whitePlayerName || '',
        g.blackPlayerName || '',
        g.result,
        g.resultReason || '',
        g.endReason || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [games, modeFilter, search, statusFilter]);

  const getPgnForGame = (game: GameRecord) =>
    game.pgn ||
    exportPgn(game.moves, {
      event: game.title,
      white: game.whitePlayerName || 'White',
      black: game.blackPlayerName || 'Black',
      date: game.createdAt,
      result: game.result,
      initialFen: game.initialFen,
    });

  const copyPgn = async (game: GameRecord) => {
    try {
      await navigator.clipboard.writeText(getPgnForGame(game));
      notify('PGN copied to clipboard.', 'success');
    } catch {
      notify('Unable to copy PGN.', 'danger');
    }
  };

  const downloadPgn = (game: GameRecord) => {
    const content = getPgnForGame(game);
    const blob = new Blob([content], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeSlug = game.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'game';
    link.download = `${safeSlug}.pgn`;
    link.click();
    URL.revokeObjectURL(url);
    notify('PGN file downloaded.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Game History
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            All games stored locally in IndexedDB with full move history, SAN, PGN, clocks, and saved commentary.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRoute('play')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" /> New Game
        </button>
      </div>

      {games.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, player, result…"
              aria-label="Search saved games"
              className="w-full pl-8 pr-3 py-2 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            />
          </div>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as typeof modeFilter)}
            aria-label="Filter by mode"
            className="px-3 py-2 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          >
            <option value="all">All modes</option>
            <option value="vs_stockfish">vs. AI</option>
            <option value="local_two_player">Local 2P</option>
            <option value="practice">Practice</option>
            <option value="ai_vs_ai">AI vs AI</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter by status"
            className="px-3 py-2 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          >
            <option value="all">All statuses</option>
            <option value="active">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      )}

      {games.length === 0 ? (
        <div className="py-16 text-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5">
          <p className="font-display text-lg text-[var(--text-primary)]">No games saved yet</p>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
            Play against Stockfish, Local 2P, or explore the Practice Board. Every move is saved automatically so you can resume or review at any time.
          </p>
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="py-12 text-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">No games match your filters</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setModeFilter('all');
              setStatusFilter('all');
            }}
            className="text-xs text-[var(--accent-gold)] hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[760px]">
            <thead className="border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
              <tr>
                <th className="py-3 px-4 font-medium">Game</th>
                <th className="py-3 px-4 font-medium">Mode</th>
                <th className="py-3 px-4 font-medium">Clock / Time</th>
                <th className="py-3 px-4 font-medium">Moves</th>
                <th className="py-3 px-4 font-medium">Result</th>
                <th className="py-3 px-4 font-medium">Updated</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredGames.map((game) => (
                <tr key={game.id} className="hover:bg-[var(--bg-elevated)]/60">
                  <td className="py-3 px-4">
                    <p className="font-medium text-[var(--text-primary)] text-xs sm:text-sm">{game.title}</p>
                    {(game.whitePlayerName || game.blackPlayerName) && (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {game.whitePlayerName || 'White'} vs {game.blackPlayerName || 'Black'}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                    {formatModeLabel(game)}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-[var(--text-secondary)]">
                    <div>{game.clockConfig ? game.clockConfig.label : 'Untimed'}</div>
                    {typeof game.durationSeconds === 'number' && game.durationSeconds > 0 && (
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {formatDurationSeconds(game.durationSeconds)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {game.moves.length} ply
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <p className="font-mono-tabular text-[var(--accent-gold)]">
                      {game.status === 'active' ? 'In progress' : game.result}
                    </p>
                    {game.endReason && (
                      <p className="text-[10px] text-[var(--text-muted)] capitalize">
                        {formatEndReason(game.endReason)}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text-muted)] font-mono-tabular">
                    {new Date(game.updatedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {pendingDeleteId === game.id ? (
                      <div className="inline-flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteGame(game.id);
                            setPendingDeleteId(null);
                          }}
                          className="px-2.5 py-1 rounded bg-[var(--status-danger)] text-white font-medium cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="px-2.5 py-1 rounded border border-[var(--border-strong)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openSavedGame(game.id)}
                          className="px-2.5 py-1 rounded text-xs font-medium border border-[var(--border-strong)] hover:border-[var(--accent-gold)] cursor-pointer"
                        >
                          {game.status === 'active' ? 'Resume' : 'Review'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyPgn(game)}
                          className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          title="Copy PGN"
                          aria-label="Copy PGN"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadPgn(game)}
                          className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          title="Download PGN"
                          aria-label="Download PGN"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(game.id)}
                          className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] cursor-pointer"
                          title="Delete game"
                          aria-label="Delete game"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
