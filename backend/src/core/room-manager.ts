import { randomInt, randomUUID } from 'node:crypto';
import type {
  GameResult,
  GameSettings,
  Player,
  PlayerToken,
  RoomState,
} from '@partybox/shared/types';
import type { GameRegistry } from './game-registry.js';
import type { GameEngine } from '../games/base-game.js';

interface RoomPlayer extends Player {
  playerToken: PlayerToken;
  socketId?: string;
}

interface Room {
  code: string;
  status: RoomState['status'];
  activeGameId?: string;
  settings: GameSettings;
  hostSocketId: string;
  players: Map<string, RoomPlayer>;
  playerIdsByToken: Map<PlayerToken, string>;
  game?: GameEngine;
  results?: ReadonlyArray<GameResult>;
}

export type RoomManagerEvent =
  | { type: 'game-updated'; roomCode: string }
  | { type: 'game-finished'; roomCode: string; results: ReadonlyArray<GameResult> };

const ROOM_CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly listeners = new Set<(event: RoomManagerEvent) => void>();

  constructor(private readonly games: GameRegistry) {}

  subscribe(listener: (event: RoomManagerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  createRoom(gameId: string, settings: GameSettings, hostSocketId: string): string {
    const game = this.games.createGame(gameId);
    const normalizedSettings = this.games.normalizeSettings(gameId, settings);
    const code = this.generateRoomCode();

    this.rooms.set(code, {
      code,
      status: 'lobby',
      activeGameId: game.id,
      settings: normalizedSettings,
      hostSocketId,
      players: new Map(),
      playerIdsByToken: new Map(),
    });

    return code;
  }

  joinRoom(
    roomCode: string,
    name: string,
    avatar: string,
    suppliedToken: PlayerToken | undefined,
    socketId: string,
  ): { playerToken: PlayerToken; playerId: string } {
    const room = this.getRoom(roomCode);
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 24) {
      throw new Error('A név 1–24 karakter hosszú lehet.');
    }
    if (!avatar || avatar.length > 16) {
      throw new Error('Válassz egy avatart.');
    }

    const existingPlayerId = suppliedToken
      ? room.playerIdsByToken.get(suppliedToken)
      : undefined;
    if (existingPlayerId) {
      const player = room.players.get(existingPlayerId);
      if (!player) {
        throw new Error('A játékos munkamenete nem található.');
      }
      player.socketId = socketId;
      player.isConnected = true;
      return { playerToken: player.playerToken, playerId: player.id };
    }

    if (room.status !== 'lobby') {
      throw new Error('A játék már elkezdődött, új játékos nem csatlakozhat.');
    }

    const game = this.games.createGame(room.activeGameId ?? '');
    if (room.players.size >= game.maxPlayers) {
      throw new Error('A szoba megtelt.');
    }

    const playerToken = randomUUID();
    const playerId = randomUUID();
    const player: RoomPlayer = {
      id: playerId,
      name: cleanName,
      avatar,
      score: 0,
      isConnected: true,
      playerToken,
      socketId,
    };
    room.players.set(playerId, player);
    room.playerIdsByToken.set(playerToken, playerId);
    return { playerToken, playerId };
  }

  startGame(roomCode: string, socketId: string): void {
    const room = this.getHostRoom(roomCode, socketId);
    if (room.status === 'playing') {
      throw new Error('A játék már folyamatban van.');
    }

    const game = this.games.createGame(room.activeGameId ?? '');
    const players = [...room.players.values()]
      .filter((player) => player.isConnected)
      .map((player) => this.toPublicPlayer(player));
    if (players.length < game.minPlayers || players.length > game.maxPlayers) {
      throw new Error(`A játékhoz ${game.minPlayers}–${game.maxPlayers} játékos szükséges.`);
    }

    room.game?.dispose();
    room.game = game;
    room.status = 'playing';
    room.results = undefined;
    game.init(players, room.settings, {
      onStateChanged: () => this.publish({ type: 'game-updated', roomCode }),
      onGameEnded: () => this.completeGame(room),
    });
  }

  handleAction(roomCode: string, playerId: string, action: unknown): void {
    const room = this.getRoom(roomCode);
    if (room.status !== 'playing' || !room.game) {
      throw new Error('Jelenleg nincs folyamatban játék.');
    }
    if (!room.players.has(playerId)) {
      throw new Error('A játékos nem található ebben a szobában.');
    }
    room.game.handleAction(playerId, action);
  }

  closeRoom(roomCode: string, socketId: string): void {
    const room = this.getHostRoom(roomCode, socketId);
    room.game?.dispose();
    this.rooms.delete(roomCode);
  }

  markDisconnected(roomCode: string, playerId: string, socketId: string): boolean {
    const room = this.rooms.get(roomCode);
    const player = room?.players.get(playerId);
    if (!room || !player || player.socketId !== socketId) {
      return false;
    }
    player.isConnected = false;
    player.socketId = undefined;
    return true;
  }

  getRoomState(roomCode: string): RoomState {
    const room = this.getRoom(roomCode);
    return {
      code: room.code,
      status: room.status,
      activeGameId: room.activeGameId,
      players: [...room.players.values()].map((player) => this.toPublicPlayer(player)),
    };
  }

  getHostSocketId(roomCode: string): string {
    return this.getRoom(roomCode).hostSocketId;
  }

  getConnectedPlayers(roomCode: string): ReadonlyArray<{ playerId: string; socketId: string }> {
    return [...this.getRoom(roomCode).players.values()]
      .filter((player): player is RoomPlayer & { socketId: string } => Boolean(player.socketId))
      .map((player) => ({ playerId: player.id, socketId: player.socketId }));
  }

  getHostGameState(roomCode: string): unknown {
    return this.getRoom(roomCode).game?.getHostState();
  }

  getPlayerGameState(roomCode: string, playerId: string): unknown {
    return this.getRoom(roomCode).game?.getPlayerState(playerId);
  }

  getResults(roomCode: string): ReadonlyArray<GameResult> | undefined {
    return this.getRoom(roomCode).results;
  }

  private getRoom(roomCode: string): Room {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new Error('A szoba nem található.');
    }
    return room;
  }

  private getHostRoom(roomCode: string, socketId: string): Room {
    const room = this.getRoom(roomCode);
    if (room.hostSocketId !== socketId) {
      throw new Error('Ehhez a művelethez a házigazda jogosultsága szükséges.');
    }
    return room;
  }

  private completeGame(room: Room): void {
    if (room.status !== 'playing' || !room.game) {
      return;
    }
    room.status = 'results';
    room.results = room.game.getResults();
    room.game.dispose();
    this.publish({
      type: 'game-finished',
      roomCode: room.code,
      results: room.results,
    });
  }

  private publish(event: RoomManagerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private toPublicPlayer(player: RoomPlayer): Player {
    return {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      score: player.score,
      isConnected: player.isConnected,
    };
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = Array.from(
        { length: 4 },
        () => ROOM_CODE_CHARACTERS[randomInt(ROOM_CODE_CHARACTERS.length)],
      ).join('');
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Nem sikerült szabad szobakódot létrehozni.');
  }
}
