import type { EncyclopediaCategory, EncyclopediaEntry } from '@/src/types/domain';

export const ENCYCLOPEDIA_CATEGORY_LABELS: Record<EncyclopediaCategory, string> = {
  rules: 'Rules',
  tactics: 'Tactics',
  strategy: 'Strategy',
  endgames: 'Endgames',
  notation: 'Notation',
};

/**
 * Searchable Chess Encyclopedia reference entries with validated FEN diagrams.
 * Every FEN is checked by isValidFen() in our automated Vitest suite.
 */
export const ENCYCLOPEDIA_ENTRIES: EncyclopediaEntry[] = [
  {
    id: 'enc_check',
    term: 'Check',
    category: 'rules',
    shortDef: 'A direct attack on the opponent’s king.',
    explanation:
      'Whenever a piece attacks the enemy king, the king is in check. The player must immediately escape check by moving the king, blocking the attack with another piece, or capturing the attacking piece.',
    keyPoints: [
      'You can never leave your own king in check.',
      'A double check (from two pieces at once) can only be answered by moving the king.',
      'Check is written with a plus sign (+) in algebraic notation.',
    ],
    fen: '4k3/8/8/8/8/8/4R3/6K1 b - - 0 1',
    focusSquares: ['e2', 'e8'],
    relatedRoute: { route: 'academy', label: 'Open Academy Lessons' },
  },
  {
    id: 'enc_checkmate',
    term: 'Checkmate',
    category: 'rules',
    shortDef: 'A check from which the king has no legal escape.',
    explanation:
      'Checkmate ends the game immediately. The king is under attack and no legal move can capture the attacker, block the line, or step to safety.',
    keyPoints: [
      'Written with a hash symbol (#) in algebraic notation.',
      'Look for king escape squares before celebrating a check.',
      'Most checkmates combine at least two attacking pieces or trap the king behind its own pawns.',
    ],
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    focusSquares: ['d8', 'g8'],
    relatedRoute: { route: 'puzzles', label: 'Practice Mate Puzzles' },
  },
  {
    id: 'enc_stalemate',
    term: 'Stalemate',
    category: 'rules',
    shortDef: 'No legal moves available while NOT in check — the game is a draw.',
    explanation:
      'Stalemate occurs when the side to move has zero legal moves, yet their king is not currently attacked. Even if one player is far ahead in material, stalemate immediately splits the point.',
    keyPoints: [
      'When winning an endgame, always leave the enemy king a breathing square until you deliver checkmate.',
      'Trailing players can sometimes fight for stalemate as a clever defensive save.',
    ],
    fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
    focusSquares: ['h8', 'f7'],
    relatedRoute: { route: 'academy', label: 'Review Draw Rules' },
  },
  {
    id: 'enc_castling',
    term: 'Castling',
    category: 'rules',
    shortDef: 'A special one-turn move combining king safety and rook activation.',
    explanation:
      'Castling shifts the king two squares toward a rook and jumps that rook over to sit beside the king. It is the only move in chess where two pieces of the same color move on a single turn.',
    keyPoints: [
      'Neither the king nor the chosen rook may have moved earlier in the game.',
      'Squares between them must be empty, and the king cannot start in, cross, or land in check.',
      'Kingside castling is O-O; queenside castling is O-O-O.',
    ],
    fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
    focusSquares: ['e1', 'g1', 'c1'],
    highlightSquares: ['f1', 'd1'],
    relatedRoute: { route: 'openings', label: 'See Castling in Openings' },
  },
  {
    id: 'enc_en_passant',
    term: 'En Passant',
    category: 'rules',
    shortDef: 'A special pawn capture made “in passing.”',
    explanation:
      'If an enemy pawn advances two squares from its starting rank and lands directly beside your pawn, you may capture it diagonally as if it had only moved one square. This right expires immediately after one turn.',
    keyPoints: [
      'Only possible on the very next turn after the two-square advance.',
      'Your capturing pawn lands on the empty square the enemy pawn skipped over.',
      'Prevents pawns from sneaking past enemy pawns unchallenged.',
    ],
    fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
    focusSquares: ['e5', 'd5'],
    highlightSquares: ['d6'],
    relatedRoute: { route: 'academy', label: 'Review Pawn Rules' },
  },
  {
    id: 'enc_promotion',
    term: 'Pawn Promotion',
    category: 'rules',
    shortDef: 'Reaching the far rank transforms a pawn into a new piece.',
    explanation:
      'When a pawn reaches the eighth rank (first rank for Black), it must be promoted immediately into a queen, rook, bishop, or knight of the same color—even if you already have a queen on the board.',
    keyPoints: [
      'Promoting to a queen is best over 95% of the time.',
      'Underpromotion to a knight can occasionally win or deliver mate immediately.',
    ],
    fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
    focusSquares: ['a7', 'a8'],
    relatedRoute: { route: 'play', label: 'Play Endgames Live' },
  },
  {
    id: 'enc_fork',
    term: 'Fork',
    category: 'tactics',
    shortDef: 'A single piece attacking two or more enemy targets at once.',
    explanation:
      'A fork forces your opponent to choose which valuable target to save. Knights are legendary for forks because their jumping L-shape hits pieces that cannot easily attack back.',
    keyPoints: [
      'A “royal fork” checks the king while attacking the queen or rook.',
      'Watch for fork squares like c7, f7, e6, and d5.',
    ],
    fen: '3q1k2/8/8/8/3N4/8/8/6K1 w - - 0 1',
    focusSquares: ['d4', 'e6'],
    highlightSquares: ['d8', 'f8'],
    relatedRoute: { route: 'puzzles', label: 'Train Fork Puzzles' },
  },
  {
    id: 'enc_pin',
    term: 'Pin',
    category: 'tactics',
    shortDef: 'Restricting an enemy piece because moving it exposes something more valuable.',
    explanation:
      'Bishops, rooks, and queens create pins along diagonals, ranks, and files. An absolute pin targets the king (so moving the pinned piece is illegal); a relative pin targets a high-value piece like the queen.',
    keyPoints: [
      'Pile up attackers on a pinned piece—a popular saying is “PP on the PP.”',
      'Break pins early by interposing a pawn, unpinning the king, or trading off the pinner.',
    ],
    fen: '6k1/6pp/8/3q4/8/1P6/8/5BK1 w - - 0 1',
    focusSquares: ['c4', 'd5', 'g8'],
    relatedRoute: { route: 'puzzles', label: 'Train Pin Puzzles' },
  },
  {
    id: 'enc_skewer',
    term: 'Skewer',
    category: 'tactics',
    shortDef: 'The reverse of a pin: forcing a valuable piece to step aside to expose a target behind it.',
    explanation:
      'When you attack a king or queen and a rook or bishop stands directly behind it on the same line, the front piece must move away, handing over the piece behind.',
    keyPoints: [
      'Rook skewers along the back rank are common in endgames.',
      'Always double-check whether your king and rook share a dangerous diagonal or file.',
    ],
    fen: '4k2r/8/8/8/8/8/8/R5K1 w - - 0 1',
    focusSquares: ['a8', 'e8', 'h8'],
    relatedRoute: { route: 'puzzles', label: 'Train Skewer Puzzles' },
  },
  {
    id: 'enc_discovered_attack',
    term: 'Discovered Attack',
    category: 'tactics',
    shortDef: 'Moving one piece to uncover a surprise attack from a piece behind it.',
    explanation:
      'A discovered attack hits with two pieces at once: the piece that stepped out of the way and the long-range slider hidden behind it. Discovered checks are especially fierce.',
    keyPoints: [
      'Always scan enemy kings and queens sharing a line with your rooks, bishops, or queen.',
      'A moving knight creating a discovered check can capture freely on its way.',
    ],
    fen: '4k3/8/8/q3N3/8/8/8/4R1K1 w - - 0 1',
    focusSquares: ['e1', 'e5', 'c6'],
    highlightSquares: ['a5', 'e8'],
    relatedRoute: { route: 'puzzles', label: 'Practice Discovered Attacks' },
  },
  {
    id: 'enc_back_rank',
    term: 'Back-Rank Mate',
    category: 'tactics',
    shortDef: 'Delivering checkmate along the 1st or 8th rank against a trapped king.',
    explanation:
      'After castling kingside, pawns on f, g, and h shield the king—yet also build a cage if the back rank is left unguarded. A rook or queen invading that rank can end the game instantly.',
    keyPoints: [
      'Push h6/h3 or g6/g3 (“luft”) to create an escape square before endgame threats arrive.',
      'Never trade off your last back-rank defender without checking the opponent’s rooks.',
    ],
    fen: '3r2k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
    focusSquares: ['e8', 'g8'],
    relatedRoute: { route: 'guided', label: 'Watch Back-Rank Guide' },
  },
  {
    id: 'enc_center_control',
    term: 'Center Control',
    category: 'strategy',
    shortDef: 'Dominating e4, d4, e5, and d5 maximizes every piece’s mobility.',
    explanation:
      'A knight on the rim controls only 2 to 4 squares, whereas a knight in the center reaches 8. Claiming the four central squares gives faster attacks, smoother defense, and more space.',
    keyPoints: [
      'Open with e4 or d4 to contest the center from move one.',
      'Support central pawns with minor pieces instead of pushing too many pawns alone.',
    ],
    fen: 'rnbqkbnr/pppppppp/8/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 2',
    focusSquares: ['d4', 'e4', 'd5', 'e5'],
    relatedRoute: { route: 'openings', label: 'Explore Openings' },
  },
  {
    id: 'enc_tempo',
    term: 'Tempo',
    category: 'strategy',
    shortDef: 'A single move or unit of time in chess development.',
    explanation:
      'Developing a piece while forcing your opponent to answer a threat gains a tempo. Moving the same piece repeatedly in the opening without reason loses precious tempos.',
    keyPoints: [
      'Chase early queen raids with developing moves like Nc6 and Nf6.',
      'Every turn spent developing smoothly builds a lasting lead.',
    ],
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3',
    focusSquares: ['h5', 'c6'],
    relatedRoute: { route: 'guided', label: 'See Defending Scholar’s Mate' },
  },
  {
    id: 'enc_fianchetto',
    term: 'Fianchetto',
    category: 'strategy',
    shortDef: 'Developing a bishop to the long diagonal via g2/b2 or g7/b7.',
    explanation:
      'By advancing the knight pawn one square, a bishop claims the longest diagonal on the board (a1–h8 or a8–h1), exerting fierce pressure across the center while guarding the castled king.',
    keyPoints: [
      'Signature idea in the Sicilian Dragon and King’s Indian Defense.',
      'Guard your fianchettoed bishop carefully—losing it leaves weak color holes around the king.',
    ],
    fen: 'rn1qk2r/ppp1ppbp/3p1np1/8/2PPP3/2N2N2/PP3PPP/R1BQKB1R w KQkq - 2 6',
    focusSquares: ['g7'],
    highlightSquares: ['f6', 'e5', 'd4', 'c3', 'b2', 'a1'],
    relatedRoute: { route: 'openings', label: 'Study King’s Indian' },
  },
  {
    id: 'enc_pawn_chain',
    term: 'Pawn Chain',
    category: 'strategy',
    shortDef: 'Diagonal line of interlocking pawns defending one another.',
    explanation:
      'A pawn chain locks part of the board and signals where each side should attack. Strong players target the unprotected base pawn of the enemy chain rather than its tip.',
    keyPoints: [
      'In the French Defense, Black undermines White’s d4 base with c5 and Nc6.',
      'Pawns sitting on the same color square limit the bishop of that color.',
    ],
    fen: 'rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/8/PPP2PPP/RNBQKBNR w KQkq - 0 4',
    focusSquares: ['d4', 'e5'],
    highlightSquares: ['e6', 'd5'],
    relatedRoute: { route: 'openings', label: 'Open French Defense' },
  },
  {
    id: 'enc_passed_pawn',
    term: 'Passed Pawn',
    category: 'endgames',
    shortDef: 'A pawn with no enemy pawns left on its file or adjacent files to stop it.',
    explanation:
      'Passed pawns become super-weapons in the endgame because they threaten to march all the way to promotion, tying down enemy pieces just to blockade them.',
    keyPoints: [
      'Put your rook behind a passed pawn—both your own and your opponent’s.',
      'Create an outside passed pawn to deflect the enemy king away from the action.',
    ],
    fen: '8/8/5k2/2P5/8/5K2/8/8 w - - 0 1',
    focusSquares: ['c5', 'c8'],
    relatedRoute: { route: 'play', label: 'Practice Live Endgames' },
  },
  {
    id: 'enc_opposition',
    term: 'Opposition',
    category: 'endgames',
    shortDef: 'Two kings standing directly facing each other with one square between them.',
    explanation:
      'In king-and-pawn endgames, taking the opposition forces the rival king to step aside first, letting your king invade the key squares ahead of your pawn.',
    keyPoints: [
      'Count carefully—the player who moves into opposition gains the advantage.',
      'Odd-square spacing along the same file or rank controls the breakthrough.',
    ],
    fen: '4k3/8/4K3/4P3/8/8/8/8 b - - 0 1',
    focusSquares: ['e6', 'e8'],
    relatedRoute: { route: 'play', label: 'Test Opposition vs Stockfish' },
  },
  {
    id: 'enc_zugzwang',
    term: 'Zugzwang',
    category: 'endgames',
    shortDef: 'A situation where any legal move weakens a player’s position.',
    explanation:
      'From the German for “compulsion to move,” zugzwang rules king-and-pawn endgames. You cannot pass your turn in chess, so being forced to move can immediately lose the game.',
    keyPoints: [
      'Use waiting moves carefully to hand the turn back to your opponent.',
      'Most common in sparse endgames with very few pawn moves left.',
    ],
    fen: '8/8/8/4k3/8/4K3/4P3/8 b - - 0 1',
    focusSquares: ['e5', 'e3'],
    relatedRoute: { route: 'play', label: 'Practice Endgame Technique' },
  },
  {
    id: 'enc_san',
    term: 'Algebraic Notation (SAN)',
    category: 'notation',
    shortDef: 'The universal shorthand used to write down and study chess moves.',
    explanation:
      'Every move names the piece (K, Q, R, B, N; pawns omit a letter) followed by its destination square, like Nf3 or e4. Captures use “x”, checks use “+”, checkmate uses “#”, and castling uses O-O or O-O-O.',
    keyPoints: [
      'Files are lettered a–h left to right from White’s perspective.',
      'Ranks are numbered 1–8 bottom to top from White’s perspective.',
      'Example: Qxe5# means Queen captures on e5 with checkmate.',
    ],
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    focusSquares: ['e4'],
    relatedRoute: { route: 'play', label: 'Inspect Live Move History' },
  },
  {
    id: 'enc_pgn_fen',
    term: 'PGN & FEN Formats',
    category: 'notation',
    shortDef: 'Digital standards for storing full games (PGN) and single positions (FEN).',
    explanation:
      'PGN (Portable Game Notation) saves metadata plus every move in sequence so games can be shared and replayed anywhere. FEN (Forsyth-Edwards Notation) captures an exact board snapshot in one line of text.',
    keyPoints: [
      'Export any game in Play Chess as a .pgn file to save or analyze elsewhere.',
      'Copy FEN to paste an exact position into puzzles or the AI Coach.',
    ],
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    focusSquares: ['c4', 'f3'],
    relatedRoute: { route: 'history', label: 'View Saved Games' },
  },
];
