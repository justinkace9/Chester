import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createHash } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_GEMINI_VOICE,
  DEFAULT_VOICE_STYLE,
  GEMINI_STUDIO_VOICES,
  GEMINI_TTS_MODEL,
  isValidGeminiVoice,
  resolveStyleInstruction,
  VOICE_STYLE_PRESETS,
} from './src/data/voices/geminiVoices';
import {
  formatKnowledgeContext,
  retrieveRelevantKnowledge,
} from './src/data/knowledge/chesterKnowledgeCenter';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

const GEMINI_MODEL = 'gemini-helium';

const FEN_REGEX = /^[pnbrqkPNBRQK1-8/]+ [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/;
const SQUARE_REGEX = /^[a-h][1-8]$/;
const VALID_MODES = new Set(['beginner', 'intermediate', 'advanced']);
const VALID_COLORS = new Set(['w', 'b']);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Dedicated module-scope audioAi client using v1beta (required for Gemini 3.8 TTS).
const audioAi = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Two-tier bounded server-side WAV cache (RAM LRU + persistent disk cache)
// so Chester's voice clips start instantaneously even after server restarts.
const MAX_TTS_CACHE_ENTRIES = 160;
const MAX_DISK_TTS_FILES = 240;
const DISK_TTS_CACHE_DIR = path.join(__dirname, '.cache', 'voice-wav');
const ttsWavCache = new Map<string, Buffer>();
const inflightTtsSynthesis = new Map<string, Promise<Buffer>>();

function ensureDiskCacheDir(): void {
  try {
    if (!fs.existsSync(DISK_TTS_CACHE_DIR)) {
      fs.mkdirSync(DISK_TTS_CACHE_DIR, { recursive: true });
    }
  } catch {
    // Ignore disk cache directory errors on read-only environments
  }
}

function getDiskCachePath(key: string): string {
  const safeKey = key.replace(/[^a-f0-9]/gi, '');
  return path.join(DISK_TTS_CACHE_DIR, `${safeKey}.wav`);
}

function pruneDiskCacheIfNeeded(): void {
  try {
    if (!fs.existsSync(DISK_TTS_CACHE_DIR)) return;
    const files = fs
      .readdirSync(DISK_TTS_CACHE_DIR)
      .filter((name) => name.endsWith('.wav'))
      .map((name) => {
        const full = path.join(DISK_TTS_CACHE_DIR, name);
        const stat = fs.statSync(full);
        return { full, mtimeMs: stat.mtimeMs };
      });
    if (files.length <= MAX_DISK_TTS_FILES) return;
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const excess = files.length - MAX_DISK_TTS_FILES;
    for (let i = 0; i < excess; i++) {
      try {
        fs.unlinkSync(files[i].full);
      } catch {
        // Ignore single file removal error
      }
    }
  } catch {
    // Ignore prune errors
  }
}

function getTtsCacheKey(voice: string, style: string, text: string): string {
  return createHash('sha256').update(`${voice}|${style}|${text}`).digest('hex').slice(0, 24);
}

function setTtsCache(key: string, wavBuffer: Buffer): void {
  if (ttsWavCache.has(key)) ttsWavCache.delete(key);
  ttsWavCache.set(key, wavBuffer);
  if (ttsWavCache.size > MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsWavCache.keys().next().value;
    if (oldestKey) ttsWavCache.delete(oldestKey);
  }
  try {
    ensureDiskCacheDir();
    const target = getDiskCachePath(key);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, wavBuffer);
    fs.renameSync(tmp, target);
    pruneDiskCacheIfNeeded();
  } catch {
    // Ignore disk write errors — memory cache still active
  }
}

function getTtsCache(key: string): Buffer | null {
  const hit = ttsWavCache.get(key);
  if (hit) {
    ttsWavCache.delete(key);
    ttsWavCache.set(key, hit);
    return hit;
  }
  try {
    const filePath = getDiskCachePath(key);
    if (fs.existsSync(filePath)) {
      const diskBuf = fs.readFileSync(filePath);
      if (diskBuf.length > 44) {
        ttsWavCache.set(key, diskBuf);
        return diskBuf;
      }
    }
  } catch {
    // Ignore disk read error
  }
  return null;
}

function isTransientTtsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; code?: number | string; message?: string };
  const status = typeof e.status === 'number' ? e.status : typeof e.code === 'number' ? e.code : 0;
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  const msg = typeof e.message === 'string' ? e.message : '';
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED|ECONNRESET|fetch failed|timeout/i.test(msg);
}

async function withTtsRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientTtsError(err)) throw err;
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
    }
  }
}

function wrapPcm16AsWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function extractApiError(err: unknown): { status: number; code: string; message: string } {
  const fallback = {
    status: 502,
    code: 'AI_ERROR',
    message: 'Unable to reach Gemini right now. Please try again in a moment.',
  };

  if (!err || typeof err !== 'object') return fallback;
  const e = err as { status?: number; code?: number | string; message?: string };
  const status = typeof e.status === 'number' ? e.status : typeof e.code === 'number' ? e.code : 502;
  const rawMessage = typeof e.message === 'string' ? e.message : '';

  if (status === 400 && /API_KEY_INVALID|invalid api key/i.test(rawMessage)) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'Gemini API key appears invalid. Please verify it in Settings > Secrets.',
    };
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Gemini API access was denied. Please check your key in Settings > Secrets.',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Gemini quota was reached temporarily. Please wait briefly or check your key in Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    code: 'AI_UPSTREAM_ERROR',
    message: rawMessage.slice(0, 220) || fallback.message,
  };
}

const EXPLAIN_SCHEMA = {
  type: 'object',
  properties: {
    moveNumber: { type: 'integer', description: 'Full move number (e.g., 1, 2, 3).' },
    piece: { type: 'string', description: 'Full piece name (Pawn, Knight, Bishop, Rook, Queen, King).' },
    origin: { type: 'string', description: 'Origin square coordinate (e.g., g1).' },
    destination: { type: 'string', description: 'Destination square coordinate (e.g., f3).' },
    san: { type: 'string', description: 'Standard algebraic notation of the move.' },
    purpose: { type: 'string', description: 'Concise 1-2 sentence summary of why this move was played.' },
    strategicExplanation: { type: 'string', description: 'Strategic impact such as development, center control, king safety, or pawn structure.' },
    tacticalSignificance: { type: 'string', description: 'Tactical ideas present (pins, forks, checks, captures, hanging pieces) or state clearly if none exist.' },
    threats: { type: 'string', description: 'Immediate threats created or answered by this move, or state none clearly if quiet.' },
    beginnerTakeaway: { type: 'string', description: 'One actionable lesson the learner can remember for future games.' },
    uncertaintyNote: { type: 'string', description: 'Short note if engine evaluation is missing or position is inconclusive; otherwise empty string.' },
  },
  required: [
    'moveNumber',
    'piece',
    'origin',
    'destination',
    'san',
    'purpose',
    'strategicExplanation',
    'tacticalSignificance',
    'threats',
    'beginnerTakeaway',
    'uncertaintyNote',
  ],
} as const;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Ensure WASM binary is served with the proper MIME type
  app.use('/engine', (_req, res, next) => {
    if (_req.path.endsWith('.wasm')) {
      res.setHeader('Content-Type', 'application/wasm');
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      ok: true,
      aiConfigured,
      ttsConfigured: aiConfigured && Boolean(audioAi),
      model: GEMINI_MODEL,
      ttsModel: GEMINI_TTS_MODEL,
    });
  });

  app.get('/api/voice/catalog', (_req: Request, res: Response) => {
    res.json({
      ttsConfigured: Boolean(audioAi),
      model: GEMINI_TTS_MODEL,
      defaultVoice: DEFAULT_GEMINI_VOICE,
      defaultStyle: DEFAULT_VOICE_STYLE,
      voices: GEMINI_STUDIO_VOICES,
      styles: VOICE_STYLE_PRESETS,
    });
  });

  app.post('/api/voice/synthesize', async (req: Request, res: Response) => {
    if (!audioAi) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'Gemini TTS is unavailable because GEMINI_API_KEY is not configured.',
      });
      return;
    }

    const body = req.body ?? {};
    const text = cleanString(body.text, 900);
    const requestedVoice = cleanString(body.voice, 40) || DEFAULT_GEMINI_VOICE;
    const styleId = cleanString(body.style, 40) || DEFAULT_VOICE_STYLE;

    if (!text) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Text is required for speech synthesis.' });
      return;
    }
    if (!isValidGeminiVoice(requestedVoice)) {
      res.status(400).json({ code: 'INVALID_VOICE', error: `Unsupported Gemini voice: ${requestedVoice}` });
      return;
    }

    const styleInstruction = resolveStyleInstruction(styleId);
    const cacheKey = getTtsCacheKey(requestedVoice, styleId, text);
    const cached = getTtsCache(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Voice-Cache', 'HIT');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(cached);
      return;
    }

    try {
      let pending = inflightTtsSynthesis.get(cacheKey);
      if (!pending) {
        pending = withTtsRetry(async () => {
          const interaction = await audioAi.interactions.create({
            model: GEMINI_TTS_MODEL,
            input: [
              {
                type: 'text',
                text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: styleInstruction,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'en-US',
                  voice: requestedVoice,
                },
              ],
            },
            store: false,
          });
          const base64Audio = interaction.output_audio?.data;
          if (!base64Audio) {
            throw Object.assign(new Error('Gemini returned empty speech audio.'), { status: 502 });
          }
          const wav = Buffer.from(base64Audio, 'base64');
          setTtsCache(cacheKey, wav);
          return wav;
        }, 1);
        inflightTtsSynthesis.set(cacheKey, pending);
        pending.finally(() => {
          if (inflightTtsSynthesis.get(cacheKey) === pending) {
            inflightTtsSynthesis.delete(cacheKey);
          }
        });
      }

      const wavBuffer = await pending;
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Voice-Cache', 'MISS');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(wavBuffer);
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({ code: apiErr.code, error: apiErr.message });
    }
  });

  app.post('/api/voice/stream', async (req: Request, res: Response) => {
    if (!audioAi) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'Gemini TTS is unavailable because GEMINI_API_KEY is not configured.',
      });
      return;
    }

    const body = req.body ?? {};
    const text = cleanString(body.text, 900);
    const requestedVoice = cleanString(body.voice, 40) || DEFAULT_GEMINI_VOICE;
    const styleId = cleanString(body.style, 40) || DEFAULT_VOICE_STYLE;

    if (!text) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Text is required for speech streaming.' });
      return;
    }
    if (!isValidGeminiVoice(requestedVoice)) {
      res.status(400).json({ code: 'INVALID_VOICE', error: `Unsupported Gemini voice: ${requestedVoice}` });
      return;
    }

    const styleInstruction = resolveStyleInstruction(styleId);
    const cacheKey = getTtsCacheKey(requestedVoice, styleId, text);
    const cached = getTtsCache(cacheKey);
    if (cached && cached.length > 44) {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Sample-Rate', '24000');
      res.setHeader('X-Voice-Cache', 'HIT');
      res.send(cached.subarray(44));
      return;
    }

    const abortSignal = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortSignal.abort();
      }
    });

    try {
      const stream = await withTtsRetry(
        () =>
          audioAi.interactions.create({
            model: GEMINI_TTS_MODEL,
            input: [
              {
                type: 'text',
                text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: styleInstruction,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'en-US',
                  voice: requestedVoice,
                },
              ],
            },
            stream: true,
            store: false,
          }),
        1
      );

      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Sample-Rate', '24000');
      res.setHeader('X-Voice-Cache', 'MISS');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.flushHeaders?.();

      const collected: Buffer[] = [];
      let aborted = false;

      for await (const event of stream) {
        if (abortSignal.signal.aborted || res.destroyed) {
          aborted = true;
          break;
        }
        if (event.event_type === 'step.delta' && event.delta.type === 'audio' && event.delta.data) {
          const chunk = Buffer.from(event.delta.data, 'base64');
          collected.push(chunk);
          res.write(chunk);
        }
      }

      if (!aborted && collected.length > 0) {
        const pcmFull = Buffer.concat(collected);
        setTtsCache(cacheKey, wrapPcm16AsWav(pcmFull, 24000, 1));
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (!res.headersSent) {
        const apiErr = extractApiError(err);
        res.status(apiErr.status).json({ code: apiErr.code, error: apiErr.message });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/coach/explain', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable live move explanations.',
      });
      return;
    }

    const body = req.body ?? {};
    const fen = cleanString(body.fen, 120);
    const san = cleanString(body.san, 20);
    const piece = cleanString(body.piece, 20);
    const origin = cleanString(body.origin, 4).toLowerCase();
    const destination = cleanString(body.destination, 4).toLowerCase();
    const color = cleanString(body.color, 2);
    const mode = cleanString(body.mode, 20) || 'beginner';
    const moveNumber = Number.isInteger(body.moveNumber) && body.moveNumber > 0 && body.moveNumber < 500
      ? body.moveNumber
      : 1;
    const beforeFen = cleanString(body.beforeFen, 120);
    const pgnSnippet = cleanString(body.pgnSnippet, 600);
    const capturedPiece = cleanString(body.capturedPiece, 20);
    const isCheck = Boolean(body.isCheck);
    const isCheckmate = Boolean(body.isCheckmate);
    const isCastling = cleanString(body.isCastling, 20);
    const isEnPassant = Boolean(body.isEnPassant);
    const promotion = cleanString(body.promotion, 10);
    const engineEval = cleanString(body.engineEval, 40);
    const engineBestMove = cleanString(body.engineBestMove, 20);
    const enginePv = cleanString(body.enginePv, 240);

    if (!FEN_REGEX.test(fen) || !SQUARE_REGEX.test(origin) || !SQUARE_REGEX.test(destination) || !san) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Invalid chess move payload provided.' });
      return;
    }
    if (!VALID_MODES.has(mode) || !VALID_COLORS.has(color)) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Invalid commentary mode or piece color.' });
      return;
    }

    const sideName = color === 'w' ? 'White' : 'Black';
    const levelInstructions =
      mode === 'beginner'
        ? 'Write for a complete chess beginner. Avoid unexplained jargon. Use short, encouraging, concrete sentences.'
        : mode === 'intermediate'
          ? 'Write for a developing club player. Mention positional themes, piece coordination, and concrete threats concisely.'
          : 'Write for an advanced learner. Focus on structural imbalances, concrete lines, prophylaxis, and accurate evaluation references.';

    const systemInstruction = [
      'You are the Chess Academy instructor. You EXPLAIN moves; you NEVER invent legality, threats, or tactics not supported by the FEN and provided engine evaluation.',
      levelInstructions,
      'Always keep moveNumber, piece, origin, destination, and san identical to the provided move data.',
      'If engine evaluation is missing or inconclusive, explicitly state that in uncertaintyNote instead of fabricating an evaluation score.',
      'If a move is quiet with no immediate threat, clearly say there is no direct tactical threat.',
      'Keep each field crisp (1 to 3 sentences max).',
    ].join(' ');

    const userPrompt = [
      `Move to explain: Move ${moveNumber}, ${sideName} played ${piece} from ${origin} to ${destination} (SAN: ${san}).`,
      `Position BEFORE move (FEN): ${beforeFen || 'not provided'}`,
      `Position AFTER move (FEN): ${fen}`,
      `Recent game notation: ${pgnSnippet || san}`,
      `Special flags: captured=${capturedPiece || 'none'}, check=${isCheck}, checkmate=${isCheckmate}, castling=${isCastling || 'none'}, enPassant=${isEnPassant}, promotion=${promotion || 'none'}.`,
      `Stockfish evaluation (if available): ${engineEval || 'unavailable'}`,
      `Stockfish best alternative/continuation (if available): ${engineBestMove || 'unavailable'}`,
      `Stockfish principal variation: ${enginePv || 'unavailable'}`,
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXPLAIN_SCHEMA,
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ code: 'EMPTY_RESPONSE', error: 'Gemini returned an empty explanation.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({
        commentary: {
          moveNumber,
          piece,
          origin,
          destination,
          san,
          purpose: cleanString(parsed.purpose, 500),
          strategicExplanation: cleanString(parsed.strategicExplanation, 600),
          tacticalSignificance: cleanString(parsed.tacticalSignificance, 600),
          threats: cleanString(parsed.threats, 400),
          beginnerTakeaway: cleanString(parsed.beginnerTakeaway, 400),
          uncertaintyNote: cleanString(parsed.uncertaintyNote, 300),
        },
      });
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({ code: apiErr.code, error: apiErr.message });
    }
  });

  app.post('/api/coach/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to chat with the AI Chess Coach.',
      });
      return;
    }

    const body = req.body ?? {};
    const fen = cleanString(body.fen, 120);
    const question = cleanString(body.question, 600);
    const mode = cleanString(body.mode, 20) || 'beginner';
    const pgnSnippet = cleanString(body.pgnSnippet, 800);
    const engineEval = cleanString(body.engineEval, 40);
    const enginePv = cleanString(body.enginePv, 240);
    const history = Array.isArray(body.history) ? body.history.slice(-6) : [];

    if (!FEN_REGEX.test(fen) || !question) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Please provide a valid board position and question.' });
      return;
    }
    if (!VALID_MODES.has(mode)) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Invalid coaching mode.' });
      return;
    }

    const sanitizedHistory = history
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as { role?: unknown; text?: unknown };
        const role = rec.role === 'assistant' ? 'Coach' : 'Student';
        const text = cleanString(rec.text, 500);
        return text ? `${role}: ${text}` : null;
      })
      .filter(Boolean)
      .join('\n');

    const systemInstruction = [
      'You are the personal AI Chess Coach at Chess Academy.',
      `Adapt your explanation to a ${mode} learner (default beginner: plain language, warm, concise, crystal clear).`,
      'Ground every observation strictly in the provided FEN, game notation, and Stockfish evaluation.',
      'Do NOT invent illegal moves or pretend to calculate deeper than Stockfish. If uncertain, say so plainly.',
      'Keep replies concise (2 to 4 short sentences or 3 concise bullets). Never use markdown code blocks or raw HTML.',
    ].join(' ');

    const userPrompt = [
      `Current board position (FEN): ${fen}`,
      `Moves so far: ${pgnSnippet || 'Starting position'}`,
      `Stockfish evaluation: ${engineEval || 'unavailable'}`,
      `Stockfish best line: ${enginePv || 'unavailable'}`,
      sanitizedHistory ? `Recent conversation:\n${sanitizedHistory}` : '',
      `Student question: ${question}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ code: 'EMPTY_RESPONSE', error: 'Gemini returned an empty reply.' });
        return;
      }
      res.json({ reply });
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({ code: apiErr.code, error: apiErr.message });
    }
  });

  app.post('/api/chester/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to talk with Chester.',
      });
      return;
    }

    const body = req.body ?? {};
    const question = cleanString(body.question, 700);
    const mode = cleanString(body.mode, 20) || 'beginner';
    const allowSolutionReveal = Boolean(body.allowSolutionReveal);
    const rawContext = (body.context && typeof body.context === 'object' ? body.context : {}) as Record<string, unknown>;
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

    if (!question) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Please type or speak a question for Chester.' });
      return;
    }
    if (!VALID_MODES.has(mode)) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Invalid coaching level.' });
      return;
    }

    const route = cleanString(rawContext.route, 32) || 'dashboard';
    const title = cleanString(rawContext.title, 140) || 'Chess Academy';
    const subtitle = cleanString(rawContext.subtitle, 240);
    const entityId = cleanString(rawContext.entityId, 128);
    const fen = cleanString(rawContext.fen, 120);
    const safeFen = fen && FEN_REGEX.test(fen) ? fen : '';
    const pgnSnippet = cleanString(rawContext.pgnSnippet, 800);
    const opponentThreats = cleanString(rawContext.opponentThreats, 500);
    const extraNotes = cleanString(rawContext.extraNotes, 600);

    const lastMoveObj =
      rawContext.lastMove && typeof rawContext.lastMove === 'object'
        ? (rawContext.lastMove as Record<string, unknown>)
        : null;
    const lastMoveLine = lastMoveObj
      ? `${cleanString(lastMoveObj.san, 20)} (from ${cleanString(lastMoveObj.from, 4)} to ${cleanString(lastMoveObj.to, 4)})`
      : '';

    const puzzleObj =
      rawContext.puzzleState && typeof rawContext.puzzleState === 'object'
        ? (rawContext.puzzleState as Record<string, unknown>)
        : null;

    const puzzleSolved = Boolean(puzzleObj?.solved);
    const userAskedToReveal =
      allowSolutionReveal || /\b(tell me the answer|give me the answer|reveal|show the move|solution|what is the exact move)\b/i.test(question);

    const relevantDocs = retrieveRelevantKnowledge({
      question,
      route,
      entityId,
      activeTitle: title,
      maxResults: 4,
    });
    const knowledgeBlock = formatKnowledgeContext(relevantDocs);

    const sanitizedHistory = history
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as { role?: unknown; text?: unknown };
        const role = rec.role === 'assistant' ? 'Chester' : 'Student';
        const text = cleanString(rec.text, 500);
        return text ? `${role}: ${text}` : null;
      })
      .filter(Boolean)
      .join('\n');

    const puzzleGuardrail =
      puzzleObj && !puzzleSolved && !userAskedToReveal
        ? 'IMPORTANT: The student is actively solving a tactical puzzle. Give a helpful, progressive nudge about the piece, square, or threat WITHOUT naming the exact winning move SAN unless they explicitly ask for the answer.'
        : '';

    const systemInstruction = [
      'You are Chester, the friendly, razor-sharp AI chess companion built right into Chess Academy.',
      'You can see which page the student is studying, the current chessboard FEN, recent moves, opponent threats, and curated entries from the Chess Academy Knowledge Center.',
      `Adapt your coaching to a ${mode} learner: warm, clear, encouraging, spoken-friendly sentences (great when read aloud by AI voice).`,
      'Ground every tactical, positional, and rules claim strictly in the provided FEN, last move, opponent threat facts, and Knowledge Center notes. Never invent illegal moves.',
      puzzleGuardrail,
      'Keep replies concise (2 to 4 crisp sentences). Avoid markdown symbols, asterisks, code blocks, or raw HTML so your voice sounds completely natural when spoken.',
    ]
      .filter(Boolean)
      .join(' ');

    const userPrompt = [
      `Current screen: ${route} — ${title}${subtitle ? ` (${subtitle})` : ''}`,
      safeFen ? `Live board FEN: ${safeFen}` : '',
      lastMoveLine ? `Last move played: ${lastMoveLine}` : '',
      pgnSnippet ? `Moves so far: ${pgnSnippet}` : '',
      opponentThreats ? `Opponent threat / possibility scan: ${opponentThreats}` : '',
      puzzleObj
        ? `Active tactical puzzle: theme=${cleanString(puzzleObj.theme, 60)}, solved=${puzzleSolved}, prompt="${cleanString(puzzleObj.prompt, 260)}", hint="${cleanString(puzzleObj.hint, 260)}"${puzzleSolved || userAskedToReveal ? `, solution=${Array.isArray(puzzleObj.solutionSan) ? puzzleObj.solutionSan.join(' ') : ''}` : ''}`
        : '',
      extraNotes ? `Page study notes: ${extraNotes}` : '',
      knowledgeBlock ? `Chess Academy Knowledge Center matches:\n${knowledgeBlock}` : '',
      sanitizedHistory ? `Recent conversation:\n${sanitizedHistory}` : '',
      `Student asks: ${question}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ code: 'EMPTY_RESPONSE', error: 'Chester returned an empty reply.' });
        return;
      }

      res.json({
        reply,
        knowledgeUsed: relevantDocs.map((d) => d.title),
      });
    } catch (err) {
      const apiErr = extractApiError(err);
      res.status(apiErr.status).json({ code: apiErr.code, error: apiErr.message });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname);
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Chess Academy server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Chess Academy server:', err);
  process.exit(1);
});
