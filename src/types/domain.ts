export type NavRoute =
  | 'dashboard'
  | 'academy'
  | 'guided'
  | 'videos'
  | 'play'
  | 'lab'
  | 'puzzles'
  | 'openings'
  | 'encyclopedia'
  | 'coach'
  | 'achievements'
  | 'progress'
  | 'history'
  | 'settings';

export type ThemeMode = 'dark' | 'light';
export type BoardThemeId = 'slate_walnut' | 'club_forest' | 'obsidian_stone';
export type CommentaryMode = 'beginner' | 'intermediate' | 'advanced';
export type PieceColor = 'w' | 'b';
export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type GameMode = 'vs_stockfish' | 'practice' | 'local_two_player' | 'ai_vs_ai' | 'local_free';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
export type GameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'insufficient_material'
  | 'draw_agreement'
  | 'resignation'
  | 'timeout';

export interface ClockConfig {
  presetId: string;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export interface ClockState {
  whiteRemainingMs: number;
  blackRemainingMs: number;
  activeColor: PieceColor | null;
  lastTickAt: number | null;
  timedOutColor: PieceColor | null;
}

export interface UserProfile {
  id: string;
  schemaVersion: number;
  displayName: string;
  avatarId: 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
  createdAt: string;
  updatedAt: string;
  lastActiveDate: string; // YYYY-MM-DD
  currentStreak: number;
  longestStreak: number;
  totalStudyMinutes: number;
  isGuest: boolean;
}

export type VoiceProvider = 'gemini' | 'browser';
export type GeminiVoiceTone = 'warm' | 'clear' | 'bright' | 'firm' | 'casual';
export type VoiceStylePresetId =
  | 'warm_mentor'
  | 'grandmaster_analyst'
  | 'energetic_commentator'
  | 'calm_narrator'
  | 'concise_caller';

export interface GeminiVoiceDefinition {
  id: string;
  descriptor: string;
  group: GeminiVoiceTone;
  note: string;
}

export interface UserPreferences {
  theme: ThemeMode;
  boardTheme: BoardThemeId;
  commentaryMode: CommentaryMode;
  autoExplainMoves: boolean;
  defaultEngineDepth: number;
  defaultClockPresetId: string;
  defaultIncrementSeconds: number;
  autoFlipLocal: boolean;
  soundEnabled: boolean;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showMoveArrows: boolean;
  showGhostPiece: boolean;
  showBoardVision: boolean;
  sidebarCollapsed: boolean;
  coachDrawerOpen: boolean;
  voiceEnabled: boolean;
  voiceProvider: VoiceProvider;
  geminiVoiceName: string;
  geminiVoiceStyle: VoiceStylePresetId;
  prefetchEnabled: boolean;
  autoSpeakMoves: boolean;
  autoSpeakCommentary: boolean;
  speechRate: number;
  speechVolume: number;
  preferredVoiceName: string;
}

export interface AcademyRank {
  level: number;
  title: string;
  minXp: number;
  maxXp: number | null;
  description: string;
}

export interface XPTransaction {
  id: string;
  dedupKey: string;
  amount: number;
  reason: string;
  category: 'lesson' | 'quiz' | 'exercise' | 'game' | 'achievement' | 'challenge' | 'video' | 'puzzle' | 'opening';
  createdAt: string;
}

export interface MoveCommentary {
  moveNumber: number;
  piece: string;
  origin: string;
  destination: string;
  san: string;
  purpose: string;
  strategicExplanation: string;
  tacticalSignificance: string;
  threats: string;
  beginnerTakeaway: string;
  uncertaintyNote?: string;
  mode: CommentaryMode;
  generatedAt: string;
}

export interface MoveEntry {
  id: string;
  ply: number;
  moveNumber: number;
  color: PieceColor;
  piece: PieceSymbol;
  from: string;
  to: string;
  san: string;
  lan: string;
  beforeFen: string;
  afterFen: string;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  flags: string;
  isCheck: boolean;
  isCheckmate: boolean;
  engineEval?: string;
  commentary?: MoveCommentary;
  timestamp: string;
}

export interface GameRecord {
  id: string;
  schemaVersion: number;
  title: string;
  mode: GameMode;
  playerColor: PieceColor;
  whitePlayerName?: string;
  blackPlayerName?: string;
  engineDepth: number;
  blackEngineDepth?: number;
  clockConfig?: ClockConfig | null;
  clockState?: ClockState | null;
  durationSeconds?: number;
  status: 'active' | 'completed';
  result: GameResult;
  resultReason?: string;
  endReason?: GameEndReason;
  initialFen: string;
  currentFen: string;
  pgn: string;
  moves: MoveEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LessonDemo {
  label: string;
  description: string;
  fen: string;
  focusSquare?: string;
  highlightSquares?: string[];
  captureSquares?: string[];
  illegalTargetSquare?: string;
  illegalReason?: string;
}

export interface LessonExercise {
  prompt: string;
  fen: string;
  sourceSquare?: string;
  targetSquares: string[];
  forbiddenSquares?: string[];
  successFeedback: string;
  hint: string;
  requireCapture?: boolean;
  type: 'select_square' | 'make_move';
}

export interface LessonDefinition {
  id: string;
  moduleId: 'intro' | 'pieces';
  order: number;
  title: string;
  shortTitle: string;
  durationMinutes: number;
  xpReward: number;
  summary: string;
  keyPoints: string[];
  pieceSymbol?: PieceSymbol;
  demos: LessonDemo[];
  exercise?: LessonExercise;
  quiz: QuizQuestion[];
}

export interface LessonProgressRecord {
  id: string; // lessonId
  lessonId: string;
  completed: boolean;
  exerciseCompleted: boolean;
  bestQuizScore: number | null;
  attempts: number;
  completedAt?: string;
  updatedAt: string;
}

export interface QuizResultRecord {
  id: string;
  lessonId: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  passed: boolean;
  createdAt: string;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: 'learning' | 'gameplay' | 'consistency' | 'mastery';
  xpReward: number;
  icon: 'compass' | 'book' | 'shield' | 'crown' | 'flame' | 'swords' | 'sparkles' | 'trophy' | 'target' | 'brain';
}

export interface AchievementRecord {
  id: string; // achievementId
  achievementId: string;
  unlockedAt: string;
}

export interface LearningStats {
  totalXp: number;
  lessonsCompleted: number;
  totalLessons: number;
  introCompleted: number;
  piecesCompleted: number;
  quizzesPassed: number;
  averageQuizScore: number;
  gamesPlayed: number;
  gamesWon: number;
  totalMovesPlayed: number;
  achievementsUnlocked: number;
  totalAchievements: number;
  currentStreak: number;
}

export type VideoCategory = 'foundations' | 'openings' | 'tactics' | 'endgames' | 'classics' | 'custom';

export interface VideoRecord {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  category: VideoCategory;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  durationLabel: string;
  summary: string;
  watched: boolean;
  note: string;
  isCustom: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GuidedGameMove {
  san: string;
  narration: string;
  focusSquare?: string;
}

export interface GuidedGameDefinition {
  id: string;
  title: string;
  subtitle: string;
  players: string;
  year: string;
  difficulty: 'beginner' | 'intermediate';
  theme: string;
  introNarration: string;
  summaryTakeaway: string;
  result: GameResult;
  initialFen?: string;
  moves: GuidedGameMove[];
}

export type PuzzleTheme =
  | 'mate_in_1'
  | 'mate_in_2'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'back_rank'
  | 'discovered_attack'
  | 'hanging_piece';

export interface PuzzleDefinition {
  id: string;
  title: string;
  theme: PuzzleTheme;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  rating: number;
  fen: string;
  prompt: string;
  hint: string;
  /** Alternating SAN moves: index 0 = player move, 1 = auto opponent reply, 2 = player move, ... */
  solutionSan: string[];
  explanation: string;
  xpReward: number;
}

export interface PuzzleProgressRecord {
  id: string; // puzzleId
  puzzleId: string;
  solved: boolean;
  attempts: number;
  hintsUsed: number;
  bestAttemptCorrect: boolean;
  solvedAt?: string;
  updatedAt: string;
}

export interface OpeningMove {
  san: string;
  narration: string;
  focusSquare?: string;
}

export interface OpeningVariation {
  id: string;
  name: string;
  description: string;
  moves: OpeningMove[];
}

export interface OpeningDefinition {
  id: string;
  name: string;
  eco: string;
  family: string;
  difficulty: 'beginner' | 'intermediate';
  colorPerspective: PieceColor;
  tagline: string;
  introNarration: string;
  keyIdeas: string[];
  commonTrap: string;
  mainLine: OpeningMove[];
  variations: OpeningVariation[];
  xpReward: number;
}

export interface OpeningProgressRecord {
  id: string; // openingId
  openingId: string;
  studied: boolean;
  practicedCount: number;
  studiedAt?: string;
  updatedAt: string;
}

export type EncyclopediaCategory = 'rules' | 'tactics' | 'strategy' | 'endgames' | 'notation';

export interface EncyclopediaEntry {
  id: string;
  term: string;
  category: EncyclopediaCategory;
  shortDef: string;
  explanation: string;
  keyPoints: string[];
  fen: string;
  focusSquares?: string[];
  highlightSquares?: string[];
  relatedRoute?: { route: NavRoute; label: string; lessonId?: string };
}

export interface ExportBundleV1 {
  format: 'chess-academy-backup';
  schemaVersion: 1;
  exportedAt: string;
  profile: UserProfile;
  preferences: UserPreferences;
  lessons: LessonProgressRecord[];
  quizzes: QuizResultRecord[];
  games: GameRecord[];
  xp: XPTransaction[];
  achievements: AchievementRecord[];
  videos?: VideoRecord[];
  puzzles?: PuzzleProgressRecord[];
  openings?: OpeningProgressRecord[];
}
