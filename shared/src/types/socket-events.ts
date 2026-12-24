import type { GameSettings } from './setting-schema.js';
import type { PlayerToken } from './player.js';
import type { GameResult, RoomState } from './room-state.js';

export type SocketAck<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type GameControlCommand = 'START' | 'NEXT' | 'NEXT_ROUND' | 'REPLAY';

export interface ClientToServerEvents {
  'room:create': (
    payload: { gameId: string; settings: GameSettings },
    ack: (result: SocketAck<{ roomCode: string }>) => void,
  ) => void;
  'room:join': (
    payload: {
      roomCode: string;
      name: string;
      avatar: string;
      playerToken?: PlayerToken;
    },
    ack: (result: SocketAck<{ playerToken: PlayerToken; playerId: string }>) => void,
  ) => void;
  'room:player:remove': (
    payload: { playerId: string },
    ack: (result: SocketAck<null>) => void,
  ) => void;
  'room:leave': () => void;
  'room:close': () => void;
  'game:start': (ack: (result: SocketAck<null>) => void) => void;
  'game:control': (
    payload: { command: GameControlCommand },
    ack: (result: SocketAck<null>) => void,
  ) => void;
  'game:action': (payload: { action: unknown }) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'room:removed': (payload: { message: string }) => void;
  'game:host-state': (state: unknown) => void;
  'game:player-state': (state: unknown) => void;
  'game:results': (results: ReadonlyArray<GameResult>) => void;
  'room:error': (error: { message: string }) => void;
}

export interface InterServerEvents {
  ping: () => void;
}

export interface SocketData {
  roomCode?: string;
  playerId?: string;
  isHost?: boolean;
}

export interface SocketEvents {
  clientToServer: ClientToServerEvents;
  serverToClient: ServerToClientEvents;
}
