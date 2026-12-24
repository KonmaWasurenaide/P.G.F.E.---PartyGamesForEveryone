import { Injectable, signal } from '@angular/core';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  GameResult,
  GameSettings,
  GameControlCommand,
  RoomState,
  ServerToClientEvents,
  SocketAck,
} from '@partybox/shared/types';

@Injectable({ providedIn: 'root' })
export class SocketService {
  readonly connected = signal(false);
  readonly roomState = signal<RoomState | null>(null);
  readonly hostGameState = signal<unknown>(null);
  readonly playerGameState = signal<unknown>(null);
  readonly results = signal<ReadonlyArray<GameResult> | null>(null);
  readonly error = signal<string | null>(null);
  readonly removedReason = signal<string | null>(null);

  private readonly socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();

  constructor() {
    this.socket.on('connect', () => this.connected.set(true));
    this.socket.on('disconnect', () => this.connected.set(false));
    this.socket.on('room:state', (state) => {
      this.roomState.set(state);
      if (state.status === 'playing') {
        this.results.set(null);
      }
    });
    this.socket.on('room:removed', ({ message }) => {
      this.removedReason.set(message);
      this.roomState.set(null);
      this.playerGameState.set(null);
      this.results.set(null);
    });
    this.socket.on('game:host-state', (state) => this.hostGameState.set(state));
    this.socket.on('game:player-state', (state) => this.playerGameState.set(state));
    this.socket.on('game:results', (results) => this.results.set(results));
    this.socket.on('room:error', ({ message }) => this.error.set(message));
  }

  clearError(): void {
    this.error.set(null);
  }

  clearRemovedReason(): void {
    this.removedReason.set(null);
  }

  createRoom(gameId: string, settings: GameSettings): Promise<{ roomCode: string }> {
    this.clearError();
    return new Promise((resolve, reject) => {
      this.socket.timeout(5_000).emit(
        'room:create',
        { gameId, settings },
        (error, result) => this.resolveAck(error, result, resolve, reject),
      );
    });
  }

  joinRoom(payload: {
    roomCode: string;
    name: string;
    avatar: string;
    playerToken?: string;
  }): Promise<{ playerToken: string; playerId: string }> {
    this.clearError();
    return new Promise((resolve, reject) => {
      this.socket.timeout(5_000).emit(
        'room:join',
        payload,
        (error, result) => this.resolveAck(error, result, resolve, reject),
      );
    });
  }

  removePlayer(playerId: string): Promise<null> {
    this.clearError();
    return new Promise((resolve, reject) => {
      this.socket.timeout(5_000).emit(
        'room:player:remove',
        { playerId },
        (error, result) => this.resolveAck(error, result, resolve, reject),
      );
    });
  }

  startGame(): Promise<null> {
    return this.acknowledgedAction();
  }

  controlGame(command: GameControlCommand): Promise<null> {
    this.clearError();
    return new Promise((resolve, reject) => {
      this.socket.timeout(5_000).emit(
        'game:control',
        { command },
        (error, result) => this.resolveAck(error, result, resolve, reject),
      );
    });
  }

  submitAction(action: unknown): void {
    this.socket.emit('game:action', { action });
  }

  closeRoom(): void {
    this.socket.emit('room:close');
    this.roomState.set(null);
    this.hostGameState.set(null);
    this.playerGameState.set(null);
    this.results.set(null);
    this.clearError();
  }

  private acknowledgedAction(): Promise<null> {
    this.clearError();
    return new Promise((resolve, reject) => {
      this.socket.timeout(5_000).emit('game:start', (error, result) => {
        this.resolveAck(error, result, resolve, reject);
      });
    });
  }

  private resolveAck<T>(
    timeoutError: Error | null,
    result: SocketAck<T> | undefined,
    resolve: (value: T) => void,
    reject: (reason: Error) => void,
  ): void {
    if (timeoutError) {
      reject(new Error('A szerver nem válaszolt időben.'));
      return;
    }
    if (!result) {
      reject(new Error('A szerver üres választ küldött.'));
      return;
    }
    if (!result.ok) {
      this.error.set(result.error);
      reject(new Error(result.error));
      return;
    }
    resolve(result.data);
  }
}
