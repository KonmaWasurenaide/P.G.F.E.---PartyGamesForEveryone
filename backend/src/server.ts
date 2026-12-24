import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@partybox/shared/types';
import { GameRegistry } from './core/game-registry.js';
import { RoomManager } from './core/room-manager.js';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env') });

const port = Number(process.env['PORT'] ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('A PORT értéke érvénytelen.');
}

const app = express();
const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(
  httpServer,
  { cors: { origin: true } },
);
const games = new GameRegistry();
const rooms = new RoomManager(games);

app.get('/api/games', (_request, response) => {
  response.json(games.listGames());
});

app.get('/api/config', (_request, response) => {
  response.json({ publicHostUrl: process.env['PUBLIC_HOST_URL'] ?? '' });
});

app.use('/api', (_request, response) => {
  response.status(404).json({ error: 'Az API-végpont nem található.' });
});

function failureMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  console.error('Nem várt szerverhiba:', error);
  return 'Váratlan szerverhiba történt.';
}

function emitRoomState(roomCode: string): void {
  io.to(roomCode).emit('room:state', rooms.getRoomState(roomCode));
}

function emitGameViews(roomCode: string): void {
  io.to(rooms.getHostSocketId(roomCode)).emit(
    'game:host-state',
    rooms.getHostGameState(roomCode),
  );
  for (const player of rooms.getConnectedPlayers(roomCode)) {
    io.to(player.socketId).emit(
      'game:player-state',
      rooms.getPlayerGameState(roomCode, player.playerId),
    );
  }
}

rooms.subscribe((event) => {
  if (event.type === 'room-updated') {
    emitRoomState(event.roomCode);
    return;
  }
  if (event.type === 'game-updated') {
    emitRoomState(event.roomCode);
    emitGameViews(event.roomCode);
    return;
  }
  emitRoomState(event.roomCode);
  io.to(event.roomCode).emit('game:results', event.results);
});

io.on('connection', (socket) => {
  socket.on('room:create', async (payload, ack) => {
    try {
      const roomCode = rooms.createRoom(payload.gameId, payload.settings, socket.id);
      await socket.join(roomCode);
      socket.data.roomCode = roomCode;
      socket.data.isHost = true;
      ack({ ok: true, data: { roomCode } });
      emitRoomState(roomCode);
    } catch (error) {
      ack({ ok: false, error: failureMessage(error) });
    }
  });

  socket.on('room:join', async (payload, ack) => {
    try {
      const roomCode = payload.roomCode.trim().toUpperCase();
      const joined = rooms.joinRoom(
        roomCode,
        payload.name,
        payload.avatar,
        payload.playerToken,
        socket.id,
      );
      await socket.join(roomCode);
      if (joined.replacedSocketId) {
        const replacedSocket = io.sockets.sockets.get(joined.replacedSocketId);
        if (replacedSocket) {
          replacedSocket.emit('room:removed', {
            message: 'Ezt a játékosfiókot egy másik böngésző használja.',
          });
          await replacedSocket.leave(roomCode);
          replacedSocket.data.roomCode = undefined;
          replacedSocket.data.playerId = undefined;
        }
      }
      socket.data.roomCode = roomCode;
      socket.data.playerId = joined.playerId;
      socket.data.isHost = false;
      ack({
        ok: true,
        data: { playerToken: joined.playerToken, playerId: joined.playerId },
      });
      emitRoomState(roomCode);

      const state = rooms.getRoomState(roomCode);
      if (state.status === 'playing') {
        socket.emit('game:player-state', rooms.getPlayerGameState(roomCode, joined.playerId));
      } else if (state.status === 'results') {
        const results = rooms.getResults(roomCode);
        if (results) {
          socket.emit('game:results', results);
        }
      }
    } catch (error) {
      ack({ ok: false, error: failureMessage(error) });
    }
  });

  socket.on('room:player:remove', async (payload, ack) => {
    if (!payload || typeof payload.playerId !== 'string') {
      ack({ ok: false, error: 'Érvénytelen játékosazonosító.' });
      return;
    }
    const roomCode = socket.data.roomCode;
    if (!roomCode) {
      ack({ ok: false, error: 'Nincs aktív szoba.' });
      return;
    }
    try {
      const removed = rooms.removePlayer(roomCode, payload.playerId, socket.id);
      if (removed.socketId) {
        const removedSocket = io.sockets.sockets.get(removed.socketId);
        if (removedSocket) {
          removedSocket.emit('room:removed', {
            message: 'A házigazda eltávolította ezt a játékost a szobából.',
          });
          await removedSocket.leave(roomCode);
          removedSocket.data.roomCode = undefined;
          removedSocket.data.playerId = undefined;
        }
      }
      emitRoomState(roomCode);
      ack({ ok: true, data: null });
    } catch (error) {
      ack({ ok: false, error: failureMessage(error) });
    }
  });

  socket.on('room:leave', async () => {
    const { roomCode, playerId } = socket.data;
    if (roomCode && playerId && rooms.markDisconnected(roomCode, playerId, socket.id, true)) {
      await socket.leave(roomCode);
      socket.data.roomCode = undefined;
      socket.data.playerId = undefined;
      emitRoomState(roomCode);
    }
  });

  socket.on('room:close', async () => {
    const roomCode = socket.data.roomCode;
    if (!roomCode || !socket.data.isHost) {
      socket.emit('room:error', { message: 'Ehhez a művelethez házigazda-jogosultság kell.' });
      return;
    }
    try {
      rooms.closeRoom(roomCode, socket.id);
      io.to(roomCode).except(socket.id).emit('room:error', {
        message: 'A házigazda bezárta a szobát.',
      });
      const roomSockets = await io.in(roomCode).fetchSockets();
      await io.in(roomCode).socketsLeave(roomCode);
      for (const roomSocket of roomSockets) {
        roomSocket.data.roomCode = undefined;
        roomSocket.data.playerId = undefined;
        roomSocket.data.isHost = undefined;
      }
    } catch (error) {
      socket.emit('room:error', { message: failureMessage(error) });
    }
  });

  socket.on('game:start', (ack) => {
    const roomCode = socket.data.roomCode;
    if (!roomCode) {
      ack({ ok: false, error: 'Nincs aktív szoba.' });
      return;
    }
    try {
      rooms.startGame(roomCode, socket.id);
      ack({ ok: true, data: null });
    } catch (error) {
      ack({ ok: false, error: failureMessage(error) });
    }
  });

  socket.on('game:control', (payload, ack) => {
    const roomCode = socket.data.roomCode;
    if (!roomCode) {
      ack({ ok: false, error: 'Nincs aktív szoba.' });
      return;
    }
    if (
      !payload ||
      !['START', 'NEXT', 'NEXT_ROUND', 'REPLAY'].includes(payload.command)
    ) {
      ack({ ok: false, error: 'Érvénytelen játékvezérlő-parancs.' });
      return;
    }
    try {
      rooms.controlGame(roomCode, socket.id, payload.command);
      ack({ ok: true, data: null });
    } catch (error) {
      ack({ ok: false, error: failureMessage(error) });
    }
  });

  socket.on('game:action', ({ action }) => {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) {
      socket.emit('room:error', { message: 'Csatlakozz egy játékosként a szobához.' });
      return;
    }
    try {
      rooms.handleAction(roomCode, playerId, action);
    } catch (error) {
      socket.emit('room:error', { message: failureMessage(error) });
    }
  });

  socket.on('disconnect', () => {
    const { roomCode, playerId } = socket.data;
    if (roomCode && playerId && rooms.markDisconnected(roomCode, playerId, socket.id)) {
      emitRoomState(roomCode);
    }
  });
});

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`PartyBox backend elindult: http://localhost:${port}`);
});
