import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GEMINI_VOICE,
  DEFAULT_VOICE_STYLE,
  GEMINI_STUDIO_VOICES,
  isValidGeminiVoice,
  resolveStyleInstruction,
  VOICE_STYLE_PRESETS,
} from '@/src/data/voices/geminiVoices';
import { decodePcm16LeChunk } from '@/src/services/voice/pcmAudioPlayer';
import { GUIDED_CLASSIC_GAMES } from '@/src/data/guidedGames/classicGames';
import { TACTICAL_PUZZLES } from '@/src/data/puzzles/tacticalPuzzles';
import { OPENINGS_LIBRARY } from '@/src/data/openings/openingsData';
import { ENCYCLOPEDIA_ENTRIES } from '@/src/data/encyclopedia/encyclopediaEntries';
import { applyChessMove, INITIAL_FEN, isValidFen } from '@/src/engines/chess/chessRules';

describe('Phase 4 — Gemini AI Studio Voices', () => {
  it('exposes all 30 official Gemini TTS prebuilt voices with unique IDs', () => {
    expect(GEMINI_STUDIO_VOICES).toHaveLength(30);
    const ids = new Set(GEMINI_STUDIO_VOICES.map((v) => v.id));
    expect(ids.size).toBe(30);
    expect(isValidGeminiVoice(DEFAULT_GEMINI_VOICE)).toBe(true);
    expect(isValidGeminiVoice('FakeVoice')).toBe(false);
  });

  it('defines 5 coaching style presets and resolves instructions cleanly', () => {
    expect(VOICE_STYLE_PRESETS).toHaveLength(5);
    expect(resolveStyleInstruction(DEFAULT_VOICE_STYLE).length).toBeGreaterThan(20);
    expect(resolveStyleInstruction('nonexistent')).toBe(resolveStyleInstruction(DEFAULT_VOICE_STYLE));
  });

  it('decodes raw PCM 16-bit LE chunks including odd-byte carryover across stream boundaries', () => {
    // Two 16-bit signed LE samples: 16384 (~0.5) and -16384 (~-0.5)
    const full = new Int16Array([16384, -16384]);
    const bytes = new Uint8Array(full.buffer);

    // Split right in the middle of the second sample (3 bytes + 1 byte)
    const first = decodePcm16LeChunk(bytes.slice(0, 3), null);
    expect(first.samples.length).toBe(1);
    expect(first.samples[0]).toBeCloseTo(16384 / 32768, 4);
    expect(first.remainder?.length).toBe(1);

    const second = decodePcm16LeChunk(bytes.slice(3), first.remainder);
    expect(second.samples.length).toBe(1);
    expect(second.samples[0]).toBeCloseTo(-16384 / 32768, 4);
    expect(second.remainder).toBeNull();
  });
});

describe('Phase 4 — Authoritative chess.js Validation Across All Content', () => {
  it('replays every single move of all 8 Guided Classic Games legally', () => {
    expect(GUIDED_CLASSIC_GAMES).toHaveLength(8);
    for (const game of GUIDED_CLASSIC_GAMES) {
      let fen = game.initialFen ?? INITIAL_FEN;
      expect(isValidFen(fen), `${game.id} initial FEN invalid`).toBe(true);

      game.moves.forEach((m, idx) => {
        const applied = applyChessMove({ fen, san: m.san, ply: idx });
        expect(
          applied.success,
          `Guided game ${game.id} failed at ply ${idx + 1} (${m.san}) from ${fen}`
        ).toBe(true);
        fen = applied.nextFen;
      });
    }
  });

  it('validates every Tactical Puzzle FEN and full alternating SAN solution', () => {
    expect(TACTICAL_PUZZLES.length).toBeGreaterThanOrEqual(12);
    for (const pz of TACTICAL_PUZZLES) {
      expect(isValidFen(pz.fen), `Puzzle ${pz.id} FEN invalid`).toBe(true);
      let fen = pz.fen;
      pz.solutionSan.forEach((san, idx) => {
        const applied = applyChessMove({ fen, san, ply: idx });
        expect(
          applied.success,
          `Puzzle ${pz.id} failed at step ${idx + 1} (${san}) from ${fen}`
        ).toBe(true);
        fen = applied.nextFen;
      });
    }
  });

  it('validates every Opening main line and variation move through chess.js', () => {
    expect(OPENINGS_LIBRARY.length).toBeGreaterThanOrEqual(10);
    for (const op of OPENINGS_LIBRARY) {
      let fen = INITIAL_FEN;
      op.mainLine.forEach((m, idx) => {
        const applied = applyChessMove({ fen, san: m.san, ply: idx });
        expect(
          applied.success,
          `Opening ${op.id} main line failed at ply ${idx + 1} (${m.san})`
        ).toBe(true);
        fen = applied.nextFen;
      });

      for (const variation of op.variations) {
        let vFen = INITIAL_FEN;
        variation.moves.forEach((m, idx) => {
          const applied = applyChessMove({ fen: vFen, san: m.san, ply: idx });
          expect(
            applied.success,
            `Opening ${op.id} variation ${variation.id} failed at ply ${idx + 1} (${m.san})`
          ).toBe(true);
          vFen = applied.nextFen;
        });
      }
    }
  });

  it('validates every Chess Encyclopedia entry diagram FEN', () => {
    expect(ENCYCLOPEDIA_ENTRIES.length).toBeGreaterThanOrEqual(20);
    for (const entry of ENCYCLOPEDIA_ENTRIES) {
      expect(isValidFen(entry.fen), `Encyclopedia ${entry.id} FEN invalid`).toBe(true);
    }
  });
});
