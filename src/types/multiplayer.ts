/**
 * Future-ready multiplayer domain contracts.
 * Online multiplayer is intentionally inactive in Phase 1.
 * These interfaces decouple local single-player controllers from a future
 * Firebase real-time synchronization transport so the chessboard and game
 * model will not need to be rebuilt when multiplayer launches.
 */

export type PlayerColor = 'white' | 'black' | 'spectator';

export interface Player {
  id: string;
  displayName: string;
  avatarId: string;
  academyRankLevel: number;
  isConnected: boolean;
  lastSeenAt: string;
}

export interface GameClock {
  initialSeconds: number;
  incrementSeconds: number;
  whiteRemainingMs: number;
  blackRemainingMs: number;
  activeColor: 'white' | 'black' | null;
  lastTickAt: string | null;
}

export interface MoveEvent {
  eventId: string;
  roomId: string;
  sequence: number;
  playerId: string;
  color: 'white' | 'black';
  san: string;
  uci: string;
  fenAfter: string;
  clockAfterWhiteMs?: number;
  clockAfterBlackMs?: number;
  createdAt: string;
}

export interface DrawOffer {
  id: string;
  roomId: string;
  offeredByPlayerId: string;
  offeredByColor: 'white' | 'black';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  resolvedAt?: string;
}

export interface ReconnectionState {
  status: 'connected' | 'reconnecting' | 'disconnected';
  attemptCount: number;
  lastError?: string;
  disconnectedAt?: string;
}

export interface GameState {
  roomId: string;
  fen: string;
  pgn: string;
  turn: 'white' | 'black';
  moveSequence: number;
  status: 'waiting' | 'active' | 'check' | 'checkmate' | 'stalemate' | 'draw' | 'resigned' | 'abandoned';
  winnerColor?: 'white' | 'black' | null;
  drawOffer: DrawOffer | null;
  clock: GameClock | null;
  updatedAt: string;
}

export interface RoomInvitation {
  id: string;
  roomId: string;
  invitedByPlayerId: string;
  inviteCode: string;
  expiresAt: string;
  acceptedByPlayerId?: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
}

export interface GameRoom {
  id: string;
  createdByPlayerId: string;
  whitePlayer: Player | null;
  blackPlayer: Player | null;
  spectatorIds: string[];
  state: GameState;
  createdAt: string;
  updatedAt: string;
}

export interface MultiplayerTransport {
  readonly kind: 'firebase_realtime' | 'websocket';
  createRoom(options: { host: Player; preferredColor: PlayerColor; clock?: GameClock }): Promise<GameRoom>;
  joinRoom(roomId: string, player: Player): Promise<GameRoom>;
  leaveRoom(roomId: string, playerId: string): Promise<void>;
  sendMove(roomId: string, move: Omit<MoveEvent, 'eventId' | 'createdAt'>): Promise<MoveEvent>;
  offerDraw(roomId: string, playerId: string): Promise<DrawOffer>;
  respondToDraw(offerId: string, accept: boolean): Promise<DrawOffer>;
  resign(roomId: string, playerId: string): Promise<void>;
  subscribe(roomId: string, onState: (state: GameState) => void, onReconnection?: (state: ReconnectionState) => void): () => void;
}
