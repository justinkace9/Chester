import type { ClockConfig, ClockState, PieceColor } from '@/src/types/domain';

export interface ClockPreset {
  id: string;
  label: string;
  minutes: number;
}

export const CLOCK_PRESETS: ClockPreset[] = [
  { id: 'none', label: 'No clock', minutes: 0 },
  { id: '1m', label: '1 min', minutes: 1 },
  { id: '3m', label: '3 min', minutes: 3 },
  { id: '5m', label: '5 min', minutes: 5 },
  { id: '10m', label: '10 min', minutes: 10 },
  { id: '15m', label: '15 min', minutes: 15 },
  { id: '30m', label: '30 min', minutes: 30 },
];

export const INCREMENT_OPTIONS = [0, 1, 2, 3, 5, 10] as const;

export function buildClockConfig(presetId: string, incrementSeconds = 0): ClockConfig | null {
  const preset = CLOCK_PRESETS.find((p) => p.id === presetId);
  if (!preset || preset.minutes <= 0) {
    return null;
  }
  const safeInc = Math.max(0, Math.min(60, Math.round(incrementSeconds)));
  return {
    presetId: preset.id,
    label: safeInc > 0 ? `${preset.minutes}+${safeInc}` : `${preset.minutes} min`,
    initialMs: preset.minutes * 60_000,
    incrementMs: safeInc * 1000,
  };
}

export function createClockState(config: ClockConfig | null): ClockState | null {
  if (!config || config.initialMs <= 0) {
    return null;
  }
  return {
    whiteRemainingMs: config.initialMs,
    blackRemainingMs: config.initialMs,
    activeColor: null, // Starts after White's first legal move
    lastTickAt: null,
    timedOutColor: null,
  };
}

/**
 * Pure timestamp-based clock tick. Resistant to background tab throttling
 * and interval drift, and strictly clamps values at 0.
 */
export function tickClock(state: ClockState | null, nowMs: number): ClockState | null {
  if (!state || !state.activeColor || state.lastTickAt === null || state.timedOutColor) {
    return state;
  }
  const elapsed = Math.max(0, nowMs - state.lastTickAt);
  if (elapsed === 0) return state;

  if (state.activeColor === 'w') {
    const remaining = Math.max(0, state.whiteRemainingMs - elapsed);
    return {
      ...state,
      whiteRemainingMs: remaining,
      lastTickAt: nowMs,
      timedOutColor: remaining === 0 ? 'w' : null,
      activeColor: remaining === 0 ? null : 'w',
    };
  }

  const remaining = Math.max(0, state.blackRemainingMs - elapsed);
  return {
    ...state,
    blackRemainingMs: remaining,
    lastTickAt: nowMs,
    timedOutColor: remaining === 0 ? 'b' : null,
    activeColor: remaining === 0 ? null : 'b',
  };
}

/**
 * Advances the clock after a valid move is made by `movedColor`:
 * 1) applies elapsed time to the moving side (if its clock was already running)
 * 2) grants increment if not timed out
 * 3) starts the opponent's clock
 */
export function switchClockAfterMove(
  state: ClockState | null,
  config: ClockConfig | null,
  movedColor: PieceColor,
  nowMs: number,
  gameOver: boolean
): ClockState | null {
  if (!state || !config) return null;

  const ticked = tickClock(state, nowMs)!;
  if (ticked.timedOutColor) {
    return ticked;
  }

  const increment = state.activeColor === movedColor ? config.incrementMs : 0;
  const nextWhite = movedColor === 'w' ? ticked.whiteRemainingMs + increment : ticked.whiteRemainingMs;
  const nextBlack = movedColor === 'b' ? ticked.blackRemainingMs + increment : ticked.blackRemainingMs;

  if (gameOver) {
    return {
      whiteRemainingMs: Math.max(0, nextWhite),
      blackRemainingMs: Math.max(0, nextBlack),
      activeColor: null,
      lastTickAt: null,
      timedOutColor: null,
    };
  }

  return {
    whiteRemainingMs: Math.max(0, nextWhite),
    blackRemainingMs: Math.max(0, nextBlack),
    activeColor: movedColor === 'w' ? 'b' : 'w',
    lastTickAt: nowMs,
    timedOutColor: null,
  };
}

export function stopClock(state: ClockState | null, nowMs: number): ClockState | null {
  if (!state) return null;
  const ticked = tickClock(state, nowMs)!;
  return {
    ...ticked,
    activeColor: null,
    lastTickAt: null,
  };
}

export function resumeClockTimestamp(state: ClockState | null, nowMs: number): ClockState | null {
  if (!state || !state.activeColor || state.timedOutColor) return state;
  return {
    ...state,
    lastTickAt: nowMs,
  };
}

export function isLowTime(remainingMs: number): boolean {
  return remainingMs > 0 && remainingMs <= 20_000;
}

export function formatClockMs(remainingMs: number): string {
  const safe = Math.max(0, remainingMs);
  if (safe < 10_000) {
    const secs = Math.floor(safe / 1000);
    const tenths = Math.floor((safe % 1000) / 100);
    return `0:0${secs}.${tenths}`;
  }
  const totalSeconds = Math.ceil(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatDurationSeconds(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
