import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { cards } from '../../frontend/js/cards.js';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = fileURLToPath(new URL('../../frontend/', import.meta.url));
const MAX_PLAYERS = 8;
const ROOM_CLEANUP_DELAY = 30 * 60 * 1000;
const rooms = new Map();

app.use(cors());
app.use(express.json());
app.use(express.static(FRONTEND_DIR));

const io = new Server(httpServer, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

function shuffle(items) {
    const result = [...items];

    for (let index = result.length - 1; index > 0; index--) {
        const otherIndex = Math.floor(Math.random() * (index + 1));
        [result[index], result[otherIndex]] =
            [result[otherIndex], result[index]];
    }

    return result;
}

function createRoomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;

    do {
        code = Array.from({ length: 6 }, () =>
            alphabet[Math.floor(Math.random() * alphabet.length)]
        ).join('');
    } while (rooms.has(code));

    return code;
}

function cleanName(value) {
    return typeof value === 'string' ? value.trim().slice(0, 24) : '';
}

function getRoomState(room, playerId) {
    const player = room.players.find(candidate => candidate.id === playerId);

    return {
        code: room.code,
        status: room.status,
        hostPlayerId: room.hostPlayerId,
        isHost: playerId === room.hostPlayerId,
        self: player ? {
            id: player.id,
            name: player.name,
            board: player.board,
            marked: player.marked
        } : null,
        players: room.players.map(candidate => ({
            id: candidate.id,
            name: candidate.name,
            connected: Boolean(candidate.socketId),
            markedCount: candidate.marked.length,
            isHost: candidate.id === room.hostPlayerId
        })),
        currentCard: room.drawnCards.at(-1) || null,
        drawnCards: room.drawnCards,
        remaining: room.status === 'waiting' ? cards.length : room.deck.length,
        winnerName: room.winnerName || null
    };
}

function broadcastRoom(room) {
    for (const player of room.players) {
        if (player.socketId) {
            io.to(player.socketId).emit(
                'room-state',
                getRoomState(room, player.id)
            );
        }
    }
}

function scheduleRoomCleanup(room) {
    if (room.cleanupTimeout || room.players.some(player => player.socketId)) return;

    room.cleanupTimeout = setTimeout(() => {
        rooms.delete(room.code);
    }, ROOM_CLEANUP_DELAY);
    room.cleanupTimeout.unref?.();
}

function sendError(socket, acknowledgement, message) {
    if (typeof acknowledgement === 'function') {
        acknowledgement({ ok: false, error: message });
    } else {
        socket.emit('game-error', message);
    }
}

function getConnectedRoom(socket, acknowledgement) {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.find(
        candidate => candidate.id === socket.data.playerId
    );

    if (!room || !player || player.socketId !== socket.id) {
        sendError(socket, acknowledgement, 'No estás conectado a una sala.');
        return null;
    }

    return { room, player };
}

function connectPlayer(socket, room, player) {
    if (room.cleanupTimeout) {
        clearTimeout(room.cleanupTimeout);
        room.cleanupTimeout = null;
    }

    player.socketId = socket.id;
    if (!room.hostPlayerId) room.hostPlayerId = player.id;
    socket.data.roomCode = room.code;
    socket.data.playerId = player.id;
    socket.join(room.code);
    broadcastRoom(room);
}

function createPlayer(name) {
    return {
        id: randomUUID(),
        name,
        board: shuffle(cards).slice(0, 16),
        marked: [],
        socketId: null
    };
}

app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        mensaje: 'API de NeuroLotería funcionando'
    });
});

io.on('connection', socket => {
    socket.on('create-room', (payload = {}, acknowledgement) => {
        const name = cleanName(payload?.name);

        if (!name) {
            sendError(socket, acknowledgement, 'Escribe tu nombre para crear una sala.');
            return;
        }

        const room = {
            code: createRoomCode(),
            hostPlayerId: null,
            players: [],
            deck: [],
            drawnCards: [],
            status: 'waiting',
            winnerName: null,
            cleanupTimeout: null
        };
        const player = createPlayer(name);
        room.hostPlayerId = player.id;
        room.players.push(player);
        rooms.set(room.code, room);
        connectPlayer(socket, room, player);

        acknowledgement?.({
            ok: true,
            code: room.code,
            playerToken: player.id
        });
    });

    socket.on('join-room', (payload = {}, acknowledgement) => {
        const name = cleanName(payload?.name);
        const code = typeof payload?.code === 'string'
            ? payload.code.trim().toUpperCase()
            : '';
        const room = rooms.get(code);

        if (!name) {
            sendError(socket, acknowledgement, 'Escribe tu nombre para unirte.');
            return;
        }

        if (!room) {
            sendError(socket, acknowledgement, 'No existe una sala con ese código.');
            return;
        }

        const playerToken = typeof payload?.playerToken === 'string'
            ? payload.playerToken
            : '';
        let player = room.players.find(candidate => candidate.id === playerToken);

        if (player && player.socketId && player.socketId !== socket.id) {
            sendError(socket, acknowledgement, 'Ese jugador ya está conectado.');
            return;
        }

        if (!player) {
            if (room.status !== 'waiting') {
                sendError(socket, acknowledgement, 'La partida ya comenzó.');
                return;
            }

            if (room.players.length >= MAX_PLAYERS) {
                sendError(socket, acknowledgement, 'La sala está llena (máximo 8 jugadores).');
                return;
            }

            player = createPlayer(name);
            room.players.push(player);
        }

        connectPlayer(socket, room, player);
        acknowledgement?.({
            ok: true,
            code: room.code,
            playerToken: player.id
        });
    });

    socket.on('start-game', acknowledgement => {
        const connection = getConnectedRoom(socket, acknowledgement);
        if (!connection) return;

        const { room, player } = connection;
        if (player.id !== room.hostPlayerId) {
            sendError(socket, acknowledgement, 'Solo quien creó la sala puede iniciar la partida.');
            return;
        }

        if (room.status !== 'waiting') {
            sendError(socket, acknowledgement, 'La partida ya fue iniciada.');
            return;
        }

        if (room.players.filter(candidate => candidate.socketId).length < 2) {
            sendError(socket, acknowledgement, 'Se necesitan al menos 2 jugadores conectados.');
            return;
        }

        room.status = 'playing';
        room.deck = shuffle(cards);
        broadcastRoom(room);
        acknowledgement?.({ ok: true });
    });

    socket.on('draw-card', acknowledgement => {
        const connection = getConnectedRoom(socket, acknowledgement);
        if (!connection) return;

        const { room, player } = connection;
        if (player.id !== room.hostPlayerId) {
            sendError(socket, acknowledgement, 'Solo quien creó la sala puede sacar cartas.');
            return;
        }

        if (room.status !== 'playing') {
            sendError(socket, acknowledgement, 'Inicia la partida antes de sacar cartas.');
            return;
        }

        if (room.deck.length === 0) {
            sendError(socket, acknowledgement, 'Se terminaron las cartas.');
            return;
        }

        room.drawnCards.push(room.deck.pop());
        broadcastRoom(room);
        acknowledgement?.({ ok: true });
    });

    socket.on('leave-room', acknowledgement => {
        const connection = getConnectedRoom(socket, acknowledgement);
        if (!connection) return;

        const { room, player } = connection;
        room.players = room.players.filter(candidate => candidate.id !== player.id);
        socket.leave(room.code);
        socket.data.roomCode = null;
        socket.data.playerId = null;

        if (room.hostPlayerId === player.id) {
            const nextHost = room.players.find(candidate => candidate.socketId)
                || room.players[0];
            room.hostPlayerId = nextHost?.id || null;
        }

        if (room.players.length === 0) {
            if (room.cleanupTimeout) clearTimeout(room.cleanupTimeout);
            rooms.delete(room.code);
        } else {
            broadcastRoom(room);
            scheduleRoomCleanup(room);
        }

        acknowledgement?.({ ok: true });
    });

    socket.on('mark-card', (payload = {}, acknowledgement) => {
        const connection = getConnectedRoom(socket, acknowledgement);
        if (!connection) return;

        const { room, player } = connection;
        if (room.status !== 'playing') {
            sendError(socket, acknowledgement, 'La partida no está en curso.');
            return;
        }

        const cardId = Number(payload?.cardId);
        const wasDrawn = room.drawnCards.some(card => card.id === cardId);
        const belongsToPlayer = player.board.some(card => card.id === cardId);

        if (!wasDrawn || !belongsToPlayer || player.marked.includes(cardId)) {
            sendError(socket, acknowledgement, 'Esa carta no se puede marcar.');
            return;
        }

        player.marked.push(cardId);

        if (player.marked.length === player.board.length) {
            room.status = 'finished';
            room.winnerName = player.name;
        }

        broadcastRoom(room);
        acknowledgement?.({ ok: true });
    });

    socket.on('disconnect', () => {
        const room = rooms.get(socket.data.roomCode);
        const player = room?.players.find(
            candidate => candidate.id === socket.data.playerId
        );

        if (!room || !player || player.socketId !== socket.id) return;

        player.socketId = null;
        if (room.hostPlayerId === player.id) {
            const nextHost = room.players.find(candidate => candidate.socketId);
            if (nextHost) room.hostPlayerId = nextHost.id;
        }

        broadcastRoom(room);

        scheduleRoomCleanup(room);
    });
});

httpServer.listen(PORT, () => {
    console.log(`NeuroLotería funcionando en http://localhost:${PORT}`);
});
