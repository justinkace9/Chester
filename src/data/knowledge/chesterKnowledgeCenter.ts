import { ACADEMY_LESSONS } from '../curriculum/lessons';
import { ENCYCLOPEDIA_ENTRIES } from '../encyclopedia/encyclopediaEntries';
import { GUIDED_CLASSIC_GAMES } from '../guidedGames/classicGames';
import { OPENINGS_LIBRARY } from '../openings/openingsData';
import { PUZZLE_THEME_LABELS, TACTICAL_PUZZLES } from '../puzzles/tacticalPuzzles';

export type KnowledgeKind =
  | 'rule'
  | 'lesson'
  | 'puzzle'
  | 'opening'
  | 'classic_game'
  | 'encyclopedia';

export interface KnowledgeDoc {
  id: string;
  kind: KnowledgeKind;
  title: string;
  summary: string;
  keywords: string;
}

const CORE_RULES_DOCS: KnowledgeDoc[] = [
  {
    id: 'rule_piece_values',
    kind: 'rule',
    title: 'Piece Values & Material',
    summary: 'Pawn = 1, Knight = 3, Bishop = 3, Rook = 5, Queen = 9, King = priceless. Material counts guide trades, while piece activity and king safety often decide the game.',
    keywords: 'piece value points pawn knight bishop rook queen king material trade worth',
  },
  {
    id: 'rule_piece_movement',
    kind: 'rule',
    title: 'How Chess Pieces Move',
    summary: 'Pawns advance forward (1 square, or 2 from start) and capture diagonally. Knights jump in an L-shape over blockers. Bishops slide diagonally. Rooks slide along files and ranks. Queens combine rook and bishop power. Kings step 1 square in any direction.',
    keywords: 'how pieces move rules jump diagonal rank file straight',
  },
  {
    id: 'rule_special_moves',
    kind: 'rule',
    title: 'Special Rules: Castling, En Passant & Promotion',
    summary: 'Castling moves the king two squares toward an unmoved rook while the rook jumps beside it (not through or out of check). En passant captures a pawn that just jumped two squares past yours on the next move only. Promotion turns a pawn reaching the far rank into a queen, rook, bishop, or knight.',
    keywords: 'castling castle en passant promotion special rule',
  },
  {
    id: 'rule_check_mate_draw',
    kind: 'rule',
    title: 'Check, Checkmate, Stalemate & Draws',
    summary: 'Check attacks the king and must be answered (block, capture, or move the king). Checkmate is check with no legal escape. Stalemate occurs when the side to move has no legal moves and is not in check (draw). Draws also happen by insufficient material, threefold repetition, or the 50-move rule.',
    keywords: 'check checkmate stalemate draw repetition fifty move insufficient',
  },
  {
    id: 'rule_opening_principles',
    kind: 'rule',
    title: 'Core Opening Principles',
    summary: 'Control the center (e4, d4, e5, d5), develop knights and bishops quickly, castle early for king safety, avoid moving the same piece twice without reason, and connect your rooks.',
    keywords: 'opening principles center develop castle king safety beginner rules',
  },
  {
    id: 'rule_tactics_checklist',
    kind: 'rule',
    title: 'Forcing Moves Checklist (CCT)',
    summary: 'On every turn scan Checks, Captures, and Threats (CCT) first—for both yourself and your opponent. Many blunders vanish the moment you ask: what is my opponent threatening right now?',
    keywords: 'checks captures threats blunder tactic checklist cct opponent',
  },
];

let cachedDocs: KnowledgeDoc[] | null = null;

export function getKnowledgeCorpus(): KnowledgeDoc[] {
  if (cachedDocs) return cachedDocs;

  const lessonDocs: KnowledgeDoc[] = ACADEMY_LESSONS.map((l) => ({
    id: l.id,
    kind: 'lesson',
    title: l.title,
    summary: `${l.summary} Key points: ${l.keyPoints.join('; ')}.`,
    keywords: `${l.title} ${l.shortTitle} ${l.moduleId} ${l.summary} ${l.keyPoints.join(' ')}`.toLowerCase(),
  }));

  const encyclopediaDocs: KnowledgeDoc[] = ENCYCLOPEDIA_ENTRIES.map((e) => ({
    id: e.id,
    kind: 'encyclopedia',
    title: e.term,
    summary: `${e.shortDef} ${e.explanation} Key points: ${e.keyPoints.slice(0, 3).join('; ')}.`,
    keywords: `${e.term} ${e.category} ${e.shortDef} ${e.keyPoints.join(' ')}`.toLowerCase(),
  }));

  const openingDocs: KnowledgeDoc[] = OPENINGS_LIBRARY.map((o) => ({
    id: o.id,
    kind: 'opening',
    title: `${o.name} (ECO ${o.eco})`,
    summary: `${o.tagline} Key ideas: ${o.keyIdeas.slice(0, 3).join('; ')}. Trap to watch: ${o.commonTrap}`,
    keywords: `${o.name} ${o.eco} ${o.family} ${o.tagline} ${o.keyIdeas.join(' ')}`.toLowerCase(),
  }));

  const classicDocs: KnowledgeDoc[] = GUIDED_CLASSIC_GAMES.map((g) => ({
    id: g.id,
    kind: 'classic_game',
    title: `${g.title} (${g.players}, ${g.year})`,
    summary: `${g.subtitle} Takeaway: ${g.summaryTakeaway}`,
    keywords: `${g.title} ${g.subtitle} ${g.players} ${g.difficulty} ${g.summaryTakeaway}`.toLowerCase(),
  }));

  // Deliberately omit solutionSan from puzzle docs so Chester never accidentally spoils unsolved puzzles
  const puzzleDocs: KnowledgeDoc[] = TACTICAL_PUZZLES.map((p) => ({
    id: p.id,
    kind: 'puzzle',
    title: `${p.title} (${PUZZLE_THEME_LABELS[p.theme]})`,
    summary: `${p.prompt} Motif: ${PUZZLE_THEME_LABELS[p.theme]}. Hint concept: ${p.hint}`,
    keywords: `${p.title} ${p.theme} ${PUZZLE_THEME_LABELS[p.theme]} ${p.difficulty} ${p.prompt}`.toLowerCase(),
  }));

  cachedDocs = [
    ...CORE_RULES_DOCS,
    ...lessonDocs,
    ...encyclopediaDocs,
    ...openingDocs,
    ...classicDocs,
    ...puzzleDocs,
  ];
  return cachedDocs;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new',
  'now', 'old', 'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let', 'put',
  'say', 'she', 'too', 'use', 'what', 'when', 'where', 'which', 'while', 'with',
  'this', 'that', 'from', 'here', 'there', 'have', 'been', 'will', 'would',
  'could', 'should', 'does', 'doing', 'about', 'into', 'move', 'chess', 'explain',
  'please', 'tell', 'give', 'hint', 'help', 'chester',
]);

export function retrieveRelevantKnowledge(params: {
  question: string;
  route?: string;
  entityId?: string;
  activeTitle?: string;
  maxResults?: number;
}): KnowledgeDoc[] {
  const corpus = getKnowledgeCorpus();
  const maxResults = params.maxResults ?? 4;

  const tokenText = `${params.question} ${params.activeTitle ?? ''} ${params.route ?? ''}`.toLowerCase();
  const tokens = Array.from(
    new Set(
      tokenText
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
    )
  );

  const scored = corpus.map((doc) => {
    let score = 0;

    // Strong boost for the exact item currently open on screen
    if (params.entityId && doc.id === params.entityId) {
      score += 100;
    }

    // Gentle boost matching the active section
    if (params.route === 'puzzles' && doc.kind === 'puzzle') score += 3;
    if (params.route === 'openings' && doc.kind === 'opening') score += 3;
    if (params.route === 'guided' && doc.kind === 'classic_game') score += 3;
    if (params.route === 'academy' && doc.kind === 'lesson') score += 3;
    if (params.route === 'encyclopedia' && doc.kind === 'encyclopedia') score += 3;

    const titleLower = doc.title.toLowerCase();
    for (const token of tokens) {
      if (titleLower.includes(token)) score += 6;
      else if (doc.keywords.includes(token)) score += 2.5;
      else if (doc.summary.toLowerCase().includes(token)) score += 1;
    }

    // Always allow core rules to surface lightly when users ask "why", "rule", "can i"
    if (doc.kind === 'rule' && /\b(rule|legal|why|can i|allowed|value|worth|threat|blunder|check)\b/i.test(params.question)) {
      score += 4;
    }

    return { doc, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = scored.filter((s) => s.score > 0).slice(0, maxResults).map((s) => s.doc);

  // Fallback to core chess checklists if question is very general
  if (picked.length === 0) {
    return [CORE_RULES_DOCS[4], CORE_RULES_DOCS[5]];
  }
  return picked;
}

export function formatKnowledgeContext(docs: KnowledgeDoc[]): string {
  if (docs.length === 0) return '';
  return docs
    .map((d) => `[${d.kind.toUpperCase()}] ${d.title}: ${d.summary}`)
    .join('\n');
}
