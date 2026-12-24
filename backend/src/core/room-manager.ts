import { randomInt, randomUUID } from 'node:crypto';
import type {
  GameResult,
  GameControlCommand,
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
  minPlayers: number;
  settings: GameSettings;
  hostSocketId: string;
  players: Map<string, RoomPlayer>;
  playerIdsByToken: Map<PlayerToken, string>;
  game?: GameEngine;
  results?: ReadonlyArray<GameResult>;
  vipTransferTimer?: ReturnType<typeof setTimeout>;
}

export type RoomManagerEvent =
  | { type: 'room-updated'; roomCode: string }
  | { type: 'game-updated'; roomCode: string }
  | { type: 'game-finished'; roomCode: string; results: ReadonlyArray<GameResult> };

const ROOM_CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const VIP_DISCONNECT_GRACE_MS = 30_000;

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
      minPlayers: game.minPlayers,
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
  ): { playerToken: PlayerToken; playerId: string; replacedSocketId?: string } {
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
      if (player.isVip) {
        this.clearVipTransferTimer(room);
      }
      const replacedSocketId = player.socketId;
      player.socketId = socketId;
      player.isConnected = true;
      return {
        playerToken: player.playerToken,
        playerId: player.id,
        ...(replacedSocketId && replacedSocketId !== socketId ? { replacedSocketId } : {}),
      };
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
      isVip: ![...room.players.values()].some((existing) => existing.isVip),
      playerToken,
      socketId,
    };
    room.players.set(playerId, player);
    room.playerIdsByToken.set(playerToken, playerId);
    return { playerToken, playerId };
  }

  removePlayer(
    roomCode: string,
    playerId: string,
    hostSocketId: string,
  ): { socketId?: string } {
    const room = this.getHostRoom(roomCode, hostSocketId);
    if (room.status !== 'lobby') {
      throw new Error('Játékost csak a váróteremből lehet eltávolítani.');
    }
    const player = room.players.get(playerId);
    if (!player) {
      throw new Error('A játékos már nincs a szobában.');
    }
    const socketId = player.socketId;
    room.playerIdsByToken.delete(player.playerToken);
    room.players.delete(playerId);
    if (player.isVip) {
      this.transferVip(room);
    }
    return { socketId };
  }

  startGame(roomCode: string, socketId: string): void {
    const room = this.getRoom(roomCode);
    this.assertRoomLeader(room, socketId);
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
    this.clearVipTransferTimer(room);
    room.game?.dispose();
    this.rooms.delete(roomCode);
  }

  controlGame(roomCode: string, socketId: string, command: GameControlCommand): void {
    const room = this.getRoom(roomCode);
    this.assertRoomLeader(room, socketId);
    if (command === 'START' || command === 'REPLAY') {
      this.startGame(roomCode, socketId);
      return;
    }
    if (room.status !== 'playing' || !room.game) {
      throw new Error('Jelenleg nincs folyamatban játék.');
    }
    if (command !== 'NEXT' && command !== 'NEXT_ROUND') {
      throw new Error('Érvénytelen játékvezérlő-parancs.');
    }
    if (!room.game.handleControlCommand) {
      throw new Error('Ez a játék nem támogatja ezt a vezérlőparancsot.');
    }
    room.game.handleControlCommand(command);
  }

  markDisconnected(
    roomCode: string,
    playerId: string,
    socketId: string,
    leaving = false,
  ): boolean {
    const room = this.rooms.get(roomCode);
    const player = room?.players.get(playerId);
    if (!room || !player || player.socketId !== socketId) {
      return false;
    }
    player.isConnected = false;
    player.socketId = undefined;
    if (player.isVip) {
      if (leaving) {
        this.transferVip(room);
      } else {
        this.scheduleVipTransfer(room, playerId);
      }
    }
    return true;
  }

  getRoomState(roomCode: string): RoomState {
    const room = this.getRoom(roomCode);
    return {
      code: room.code,
      status: room.status,
      minPlayers: room.minPlayers,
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

  private assertRoomLeader(room: Room, socketId: string): void {
    if (room.hostSocketId === socketId) {
      return;
    }
    const player = [...room.players.values()].find(
      (candidate) =>
        candidate.socketId === socketId && candidate.isConnected && candidate.isVip,
    );
    if (!player) {
      throw new Error('Ehhez a művelethez a házigazda vagy a VIP jogosultsága szükséges.');
    }
  }

  private scheduleVipTransfer(room: Room, playerId: string): void {
    this.clearVipTransferTimer(room);
    room.vipTransferTimer = setTimeout(() => {
      room.vipTransferTimer = undefined;
      const vip = room.players.get(playerId);
      if (!vip?.isVip || vip.isConnected || this.rooms.get(room.code) !== room) {
        return;
      }
      this.transferVip(room);
      this.publish({ type: 'room-updated', roomCode: room.code });
    }, VIP_DISCONNECT_GRACE_MS);
  }

  private transferVip(room: Room): void {
    this.clearVipTransferTimer(room);
    const nextVip = [...room.players.values()].find((player) => player.isConnected);
    for (const player of room.players.values()) {
      player.isVip = player === nextVip;
    }
  }

  private clearVipTransferTimer(room: Room): void {
    if (room.vipTransferTimer) {
      clearTimeout(room.vipTransferTimer);
      room.vipTransferTimer = undefined;
    }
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
      isVip: player.isVip,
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
