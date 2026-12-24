import type { Player } from './player.js';

export type RoomStatus = 'lobby' | 'playing' | 'results';

export interface RoomState {
  code: string;
  status: RoomStatus;
  players: ReadonlyArray<Player>;
  minPlayers: number;
  activeGameId?: string;
}

export interface GameResult {
  playerId: string;
  playerName: string;
  score: number;
  rank: number;
}
