import type { GameSettings } from './setting-schema.js';
import type { PlayerToken } from './player.js';
import type { RoomState } from './room-state.js';

export type SocketAck<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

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
    ack: (result: SocketAck<{ playerToken: PlayerToken }>) => void,
  ) => void;
  'room:leave': () => void;
  'game:start': () => void;
  'game:action': (payload: { action: unknown }) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'game:host-state': (state: unknown) => void;
  'game:player-state': (state: unknown) => void;
  'game:results': (results: unknown) => void;
  'room:error': (error: { message: string }) => void;
}

export interface InterServerEvents {
  ping: () => void;
}

export interface SocketData {
  roomCode?: string;
  playerId?: string;
}

export interface SocketEvents {
  clientToServer: ClientToServerEvents;
  serverToClient: ServerToClientEvents;
}
