import type { GeminiVoiceDefinition, VoiceStylePresetId } from '@/src/types/domain';

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const DEFAULT_GEMINI_VOICE = 'Charon';
export const DEFAULT_VOICE_STYLE: VoiceStylePresetId = 'warm_mentor';

export interface VoiceStylePreset {
  id: VoiceStylePresetId;
  label: string;
  description: string;
  instruction: string;
}

export const VOICE_STYLE_PRESETS: VoiceStylePreset[] = [
  {
    id: 'warm_mentor',
    label: 'Warm Mentor',
    description: 'Encouraging, patient, clear pace for beginners',
    instruction: 'Speak as a warm, encouraging chess mentor. Clear diction, calm steady pacing, friendly and reassuring tone.',
  },
  {
    id: 'grandmaster_analyst',
    label: 'Grandmaster Analyst',
    description: 'Composed, insightful, classic broadcast clarity',
    instruction: 'Speak as a composed grandmaster chess analyst. Crisp articulation, measured authority, thoughtful emphasis on key squares.',
  },
  {
    id: 'energetic_commentator',
    label: 'Energetic Commentator',
    description: 'Lively play-by-play excitement for tactics and mates',
    instruction: 'Speak as an enthusiastic, articulate chess commentator calling an exciting game. Upbeat tempo with natural emphasis on tactical breakthroughs.',
  },
  {
    id: 'calm_narrator',
    label: 'Calm Narrator',
    description: 'Soft, relaxed study narration for longer sessions',
    instruction: 'Speak as a calm, unhurried audiobook narrator in a quiet library study. Smooth, soothing, easy to listen to.',
  },
  {
    id: 'concise_caller',
    label: 'Concise Caller',
    description: 'Fast, crisp move announcements with zero fluff',
    instruction: 'Speak concisely and clearly like a brisk tournament move announcer. Clean, direct, minimal pauses.',
  },
];

export const VOICE_STYLE_MAP = new Map(VOICE_STYLE_PRESETS.map((p) => [p.id, p]));

/**
 * Complete catalog of all 30 official prebuilt Google Gemini studio voices.
 */
export const GEMINI_STUDIO_VOICES: GeminiVoiceDefinition[] = [
  { id: 'Zephyr', descriptor: 'Bright', group: 'bright', note: 'Crisp, radiant coaching tone' },
  { id: 'Puck', descriptor: 'Upbeat', group: 'bright', note: 'Playful and energetic delivery' },
  { id: 'Charon', descriptor: 'Informative', group: 'clear', note: 'Classic clear chess instructor' },
  { id: 'Kore', descriptor: 'Firm', group: 'firm', note: 'Confident, decisive guidance' },
  { id: 'Fenrir', descriptor: 'Excitable', group: 'bright', note: 'Dynamic tactical commentary' },
  { id: 'Leda', descriptor: 'Youthful', group: 'bright', note: 'Fresh and approachable' },
  { id: 'Orus', descriptor: 'Firm', group: 'firm', note: 'Grounded and authoritative' },
  { id: 'Aoede', descriptor: 'Breezy', group: 'warm', note: 'Light, effortless pacing' },
  { id: 'Callirrhoe', descriptor: 'Easy-going', group: 'warm', note: 'Relaxed study partner feel' },
  { id: 'Autonoe', descriptor: 'Bright', group: 'bright', note: 'Clear, upbeat explanations' },
  { id: 'Enceladus', descriptor: 'Breathy', group: 'warm', note: 'Intimate, gentle study voice' },
  { id: 'Iapetus', descriptor: 'Clear', group: 'clear', note: 'Sharp square & SAN clarity' },
  { id: 'Umbriel', descriptor: 'Easy-going', group: 'casual', note: 'Conversational and smooth' },
  { id: 'Algieba', descriptor: 'Smooth', group: 'warm', note: 'Silky, balanced narration' },
  { id: 'Despina', descriptor: 'Smooth', group: 'warm', note: 'Polished and soothing' },
  { id: 'Erinome', descriptor: 'Clear', group: 'clear', note: 'Articulate lesson reader' },
  { id: 'Algenib', descriptor: 'Gravelly', group: 'firm', note: 'Textured, dramatic storyteller' },
  { id: 'Rasalgethi', descriptor: 'Informative', group: 'clear', note: 'Structured, analytical pace' },
  { id: 'Laomedeia', descriptor: 'Upbeat', group: 'bright', note: 'Motivational puzzle coach' },
  { id: 'Achernar', descriptor: 'Soft', group: 'warm', note: 'Quiet, gentle delivery' },
  { id: 'Alnilam', descriptor: 'Firm', group: 'firm', note: 'Direct and focused tone' },
  { id: 'Schedar', descriptor: 'Even', group: 'clear', note: 'Balanced, unhurried rhythm' },
  { id: 'Gacrux', descriptor: 'Mature', group: 'firm', note: 'Seasoned mentor gravitas' },
  { id: 'Pulcherrima', descriptor: 'Forward', group: 'bright', note: 'Expressive and engaging' },
  { id: 'Achird', descriptor: 'Friendly', group: 'casual', note: 'Warm everyday study buddy' },
  { id: 'Zubenelgenubi', descriptor: 'Casual', group: 'casual', note: 'Natural, laid-back chat feel' },
  { id: 'Vindemiatrix', descriptor: 'Gentle', group: 'warm', note: 'Kind, encouraging feedback' },
  { id: 'Sadachbia', descriptor: 'Lively', group: 'bright', note: 'Spirited match commentary' },
  { id: 'Sadaltager', descriptor: 'Knowledgeable', group: 'clear', note: 'Deep encyclopedia narrator' },
  { id: 'Sulafat', descriptor: 'Warm', group: 'warm', note: 'Rich, welcoming academy voice' },
];

export const VALID_GEMINI_VOICE_IDS = new Set(GEMINI_STUDIO_VOICES.map((v) => v.id));

export function isValidGeminiVoice(name: string): boolean {
  return VALID_GEMINI_VOICE_IDS.has(name);
}

export function resolveStyleInstruction(styleId: string): string {
  return VOICE_STYLE_MAP.get(styleId as VoiceStylePresetId)?.instruction ?? VOICE_STYLE_PRESETS[0].instruction;
}
