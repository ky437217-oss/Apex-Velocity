import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import type {
  CarConfig,
  LapRecord,
  RaceResultEntry,
  RacerTelemetry,
  RoomPlayer,
  RoomState,
  RoomSummary,
  TrackId,
} from './src/shared/types';
import {
  DEFAULT_CAR_CONFIG,
  TRACKS,
  sanitizeCarConfig,
} from './src/shared/carSpecs';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const LEADERBOARD_FILE = path.resolve(DATA_DIR, 'leaderboard.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadLeaderboard(): LapRecord[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(LEADERBOARD_FILE)) {
      const seed: LapRecord[] = [
        {
          id: 'seed-1',
          driverName: 'K. Takahashi',
          trackId: 'solaris_gp',
          chassis: 'gt',
          lapTimeMs: 31420,
          date: new Date().toISOString(),
        },
        {
          id: 'seed-2',
          driverName: 'M. Rossi',
          trackId: 'solaris_gp',
          chassis: 'coupe',
          lapTimeMs: 32890,
          date: new Date().toISOString(),
        },
        {
          id: 'seed-3',
          driverName: 'S. Lindqvist',
          trackId: 'neon_harbor',
          chassis: 'interceptor',
          lapTimeMs: 35640,
          date: new Date().toISOString(),
        },
      ];
      fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(seed, null, 2), 'utf-8');
      return seed;
    }
    const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLeaderboard(records: LapRecord[]) {
  try {
    ensureDataDir();
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(records, null, 2), 'utf-8');
  } catch {
    // Non-fatal persistence fallback
  }
}

let leaderboardRecords: LapRecord[] = loadLeaderboard();

function recordLapTime(
  driverName: string,
  trackId: TrackId,
  chassis: CarConfig['chassis'],
  lapTimeMs: number
) {
  if (!Number.isFinite(lapTimeMs) || lapTimeMs < 10000 || lapTimeMs > 300000) {
    return;
  }
  const cleanName = sanitizeText(driverName, 18) || 'Driver';
  const entry: LapRecord = {
    id: crypto.randomUUID(),
    driverName: cleanName,
    trackId,
    chassis,
    lapTimeMs: Math.round(lapTimeMs),
    date: new Date().toISOString(),
  };

  const trackRecords = leaderboardRecords
    .filter((r) => r.trackId === trackId)
    .concat(entry)
    .sort((a, b) => a.lapTimeMs - b.lapTimeMs)
    .slice(0, 20);

  const otherRecords = leaderboardRecords.filter((r) => r.trackId !== trackId);
  leaderboardRecords = [...trackRecords, ...otherRecords];
  saveLeaderboard(leaderboardRecords);
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

interface InternalRoom extends RoomState {
  sockets: Map<string, WebSocket>;
  telemetry: Map<string, RacerTelemetry>;
  tickTimer: NodeJS.Timeout | null;
  countdownTimer: NodeJS.Timeout | null;
  graceFinishTimer: NodeJS.Timeout | null;
  lastActivity: number;
}

const rooms = new Map<string, InternalRoom>();
const socketMeta = new Map<
  WebSocket,
  { playerId: string; roomId: string | null; lastChatAt: number }
>();

function toPublicRoomState(room: InternalRoom): RoomState {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    trackId: room.trackId,
    laps: room.laps,
    maxPlayers: room.maxPlayers,
    fillBots: room.fillBots,
    hostId: room.hostId,
    status: room.status,
    countdownRemaining: room.countdownRemaining,
    raceStartTime: room.raceStartTime,
    players: room.players,
    chat: room.chat.slice(-30),
  };
}

function toRoomSummary(room: InternalRoom): RoomSummary {
  const host = room.players.find((p) => p.id === room.hostId);
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    trackId: room.trackId,
    laps: room.laps,
    maxPlayers: room.maxPlayers,
    playerCount: room.players.filter((p) => p.connected).length,
    status: room.status,
    fillBots: room.fillBots,
    hostName: host?.name || 'Host',
  };
}

function broadcastToRoom(room: InternalRoom, message: unknown) {
  const payload = JSON.stringify(message);
  for (const ws of room.sockets.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function sendJson(ws: WebSocket, message: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function clearRoomTimers(room: InternalRoom) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.graceFinishTimer) {
    clearTimeout(room.graceFinishTimer);
    room.graceFinishTimer = null;
  }
}

function finalizeRace(room: InternalRoom) {
  if (room.status === 'FINISHED' || room.status === 'LOBBY') return;
  clearRoomTimers(room);
  room.status = 'FINISHED';

  const sorted = Array.from(room.telemetry.values()).sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.totalProgress - a.totalProgress;
  });

  const results: RaceResultEntry[] = sorted.map((r, idx) => {
    const rank = idx + 1;
    const baseReward =
      rank === 1 ? 1200 : rank === 2 ? 850 : rank === 3 ? 600 : 350;
    const humanBonus = room.players.length > 1 ? 200 : 0;
    const creditsEarned = r.isBot ? 0 : baseReward + humanBonus;
    const diamondsEarned = r.isBot ? 0 : rank === 1 ? 2 : rank <= 3 ? 1 : 0;

    if (!r.isBot && r.bestLapMs) {
      recordLapTime(r.name, room.trackId, r.car.chassis, r.bestLapMs);
    }

    return {
      id: r.id,
      name: r.name,
      isBot: r.isBot,
      rank,
      finishTimeMs: r.finishTimeMs,
      bestLapMs: r.bestLapMs,
      creditsEarned,
      diamondsEarned,
      chassis: r.car.chassis,
    };
  });

  broadcastToRoom(room, {
    type: 'race:finished',
    results,
    room: toPublicRoomState(room),
  });
}

function startRaceCountdown(room: InternalRoom) {
  if (room.status !== 'LOBBY') return;
  clearRoomTimers(room);
  room.status = 'COUNTDOWN';
  room.countdownRemaining = 3;
  room.telemetry.clear();

  // Assign grid slots
  room.players.forEach((p, idx) => {
    p.gridIndex = idx;
    room.telemetry.set(p.id, {
      id: p.id,
      name: p.name,
      isBot: false,
      car: p.car,
      x: 0,
      z: 0,
      rotY: 0,
      speed: 0,
      steerAngle: 0,
      lap: 1,
      progress: 0,
      totalProgress: 0,
      boosting: false,
      drifting: false,
      finished: false,
      finishTimeMs: null,
      bestLapMs: null,
      rank: idx + 1,
    });
  });

  broadcastToRoom(room, {
    type: 'room:state',
    room: toPublicRoomState(room),
  });

  room.countdownTimer = setInterval(() => {
    room.countdownRemaining -= 1;
    if (room.countdownRemaining <= 0) {
      if (room.countdownTimer) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
      }
      room.status = 'RACING';
      room.raceStartTime = Date.now();
      broadcastToRoom(room, {
        type: 'race:start',
        room: toPublicRoomState(room),
      });

      // Authoritative 20Hz state broadcast
      room.tickTimer = setInterval(() => {
        const list = Array.from(room.telemetry.values()).sort((a, b) => {
          if (a.finished && b.finished) {
            return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
          }
          if (a.finished !== b.finished) return a.finished ? -1 : 1;
          return b.totalProgress - a.totalProgress;
        });
        list.forEach((entry, idx) => {
          entry.rank = idx + 1;
        });
        broadcastToRoom(room, {
          type: 'race:tick',
          racers: list,
          elapsedMs: room.raceStartTime ? Date.now() - room.raceStartTime : 0,
        });
      }, 50);
    } else {
      broadcastToRoom(room, {
        type: 'race:countdown',
        remaining: room.countdownRemaining,
      });
    }
  }, 1000);
}

function removePlayerFromRoom(playerId: string, roomId: string) {
  const room = rooms.get(roomId);
  if (!room) return;

  room.sockets.delete(playerId);
  room.players = room.players.filter((p) => p.id !== playerId);

  if (room.players.length === 0) {
    clearRoomTimers(room);
    rooms.delete(roomId);
    return;
  }

  if (room.hostId === playerId) {
    room.hostId = room.players[0].id;
  }

  if (room.status === 'RACING') {
    room.telemetry.delete(playerId);
    const allDone =
      room.players.length > 0 &&
      room.players.every((p) => room.telemetry.get(p.id)?.finished);
    if (allDone) {
      finalizeRace(room);
      return;
    }
  }

  broadcastToRoom(room, {
    type: 'room:state',
    room: toPublicRoomState(room),
  });
}

function createRoom(params: {
  hostId: string;
  hostName: string;
  hostCar: CarConfig;
  name: string;
  trackId: TrackId;
  laps: number;
  maxPlayers: number;
  fillBots: boolean;
}): InternalRoom {
  let code = generateRoomCode();
  while (Array.from(rooms.values()).some((r) => r.code === code)) {
    code = generateRoomCode();
  }
  const id = crypto.randomUUID();
  const trackId: TrackId = TRACKS[params.trackId] ? params.trackId : 'solaris_gp';
  const laps = [2, 3, 5].includes(params.laps) ? params.laps : 3;
  const maxPlayers = Math.max(2, Math.min(6, Math.round(params.maxPlayers || 6)));

  const room: InternalRoom = {
    id,
    code,
    name: sanitizeText(params.name, 28) || `${params.hostName}'s Circuit`,
    trackId,
    laps,
    maxPlayers,
    fillBots: Boolean(params.fillBots),
    hostId: params.hostId,
    status: 'LOBBY',
    countdownRemaining: 0,
    raceStartTime: null,
    players: [
      {
        id: params.hostId,
        name: sanitizeText(params.hostName, 18) || 'Driver',
        ready: true,
        connected: true,
        car: sanitizeCarConfig(params.hostCar),
        gridIndex: 0,
      },
    ],
    chat: [],
    sockets: new Map(),
    telemetry: new Map(),
    tickTimer: null,
    countdownTimer: null,
    graceFinishTimer: null,
    lastActivity: Date.now(),
  };

  rooms.set(id, room);
  return room;
}

// Cleanup stale idle rooms periodically
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    if (
      room.sockets.size === 0 ||
      (room.status === 'LOBBY' && now - room.lastActivity > 1000 * 60 * 30)
    ) {
      clearRoomTimers(room);
      rooms.delete(id);
    }
  }
}, 60000);

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const list: RoomSummary[] = Array.from(rooms.values())
      .filter((r) => r.players.some((p) => p.connected))
      .map(toRoomSummary);
    res.json({ rooms: list });
  });

  app.get('/api/leaderboard', (req, res) => {
    const track = req.query.track;
    const records =
      track === 'solaris_gp' || track === 'neon_harbor'
        ? leaderboardRecords.filter((r) => r.trackId === track)
        : leaderboardRecords;
    res.json({
      records: [...records].sort((a, b) => a.lapTimeMs - b.lapTimeMs).slice(0, 30),
    });
  });

  app.post('/api/leaderboard', (req, res) => {
    const { driverName, trackId, chassis, lapTimeMs } = req.body ?? {};
    if (trackId !== 'solaris_gp' && trackId !== 'neon_harbor') {
      res.status(400).json({ error: 'Invalid trackId' });
      return;
    }
    const cleanChassis =
      chassis === 'gt' || chassis === 'interceptor' ? chassis : 'coupe';
    const ms = Number(lapTimeMs);
    if (!Number.isFinite(ms) || ms < 10000 || ms > 300000) {
      res.status(400).json({ error: 'Invalid lap time' });
      return;
    }
    recordLapTime(String(driverName || 'Driver'), trackId, cleanChassis, ms);
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = crypto.randomUUID();
    socketMeta.set(ws, { playerId, roomId: null, lastChatAt: 0 });
    sendJson(ws, { type: 'session:init', playerId });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;

      const type = msg.type;

      if (type === 'room:create') {
        if (meta.roomId) {
          removePlayerFromRoom(meta.playerId, meta.roomId);
          meta.roomId = null;
        }
        const room = createRoom({
          hostId: meta.playerId,
          hostName: sanitizeText(msg.playerName, 18) || 'Driver',
          hostCar: sanitizeCarConfig(msg.car ?? DEFAULT_CAR_CONFIG),
          name: sanitizeText(msg.roomName, 28),
          trackId: (msg.trackId as TrackId) || 'solaris_gp',
          laps: Number(msg.laps || 3),
          maxPlayers: Number(msg.maxPlayers || 6),
          fillBots: msg.fillBots !== false,
        });
        room.sockets.set(meta.playerId, ws);
        meta.roomId = room.id;
        sendJson(ws, { type: 'room:joined', room: toPublicRoomState(room) });
        return;
      }

      if (type === 'room:join') {
        const codeOrId = sanitizeText(msg.codeOrId, 40).toUpperCase();
        const target = Array.from(rooms.values()).find(
          (r) => r.code === codeOrId || r.id.toUpperCase() === codeOrId
        );
        if (!target) {
          sendJson(ws, { type: 'error', message: 'Room not found. Check the room code.' });
          return;
        }
        if (target.status !== 'LOBBY') {
          sendJson(ws, { type: 'error', message: 'Race already in progress in this room.' });
          return;
        }
        if (target.players.length >= target.maxPlayers) {
          sendJson(ws, { type: 'error', message: 'Room is full.' });
          return;
        }

        if (meta.roomId) {
          removePlayerFromRoom(meta.playerId, meta.roomId);
        }

        const newPlayer: RoomPlayer = {
          id: meta.playerId,
          name: sanitizeText(msg.playerName, 18) || 'Driver',
          ready: false,
          connected: true,
          car: sanitizeCarConfig(msg.car ?? DEFAULT_CAR_CONFIG),
          gridIndex: target.players.length,
        };
        target.players.push(newPlayer);
        target.sockets.set(meta.playerId, ws);
        target.lastActivity = Date.now();
        meta.roomId = target.id;

        sendJson(ws, { type: 'room:joined', room: toPublicRoomState(target) });
        broadcastToRoom(target, {
          type: 'room:state',
          room: toPublicRoomState(target),
        });
        return;
      }

      if (type === 'room:leave') {
        if (meta.roomId) {
          removePlayerFromRoom(meta.playerId, meta.roomId);
          meta.roomId = null;
        }
        sendJson(ws, { type: 'room:left' });
        return;
      }

      const room = meta.roomId ? rooms.get(meta.roomId) : undefined;
      if (!room) return;
      room.lastActivity = Date.now();

      if (type === 'room:ready') {
        const player = room.players.find((p) => p.id === meta.playerId);
        if (player && room.status === 'LOBBY') {
          player.ready = Boolean(msg.ready);
          if (msg.car) player.car = sanitizeCarConfig(msg.car);
          if (msg.playerName) {
            player.name = sanitizeText(msg.playerName, 18) || player.name;
          }
          broadcastToRoom(room, {
            type: 'room:state',
            room: toPublicRoomState(room),
          });
        }
        return;
      }

      if (type === 'room:update_car') {
        const player = room.players.find((p) => p.id === meta.playerId);
        if (player && room.status === 'LOBBY') {
          player.car = sanitizeCarConfig(msg.car);
          broadcastToRoom(room, {
            type: 'room:state',
            room: toPublicRoomState(room),
          });
        }
        return;
      }

      if (type === 'room:config') {
        if (room.hostId === meta.playerId && room.status === 'LOBBY') {
          if (msg.trackId === 'solaris_gp' || msg.trackId === 'neon_harbor') {
            room.trackId = msg.trackId;
          }
          if ([2, 3, 5].includes(Number(msg.laps))) {
            room.laps = Number(msg.laps);
          }
          if (typeof msg.fillBots === 'boolean') {
            room.fillBots = msg.fillBots;
          }
          broadcastToRoom(room, {
            type: 'room:state',
            room: toPublicRoomState(room),
          });
        }
        return;
      }

      if (type === 'room:chat') {
        const now = Date.now();
        if (now - meta.lastChatAt < 350) return;
        meta.lastChatAt = now;
        const text = sanitizeText(msg.text, 120);
        if (!text) return;
        const player = room.players.find((p) => p.id === meta.playerId);
        room.chat.push({
          id: crypto.randomUUID(),
          sender: player?.name || 'Driver',
          text,
          timestamp: now,
        });
        if (room.chat.length > 40) room.chat = room.chat.slice(-40);
        broadcastToRoom(room, {
          type: 'room:state',
          room: toPublicRoomState(room),
        });
        return;
      }

      if (type === 'room:start') {
        if (room.hostId === meta.playerId && room.status === 'LOBBY') {
          startRaceCountdown(room);
        }
        return;
      }

      if (type === 'room:rematch') {
        if (room.status === 'FINISHED' && room.hostId === meta.playerId) {
          clearRoomTimers(room);
          room.status = 'LOBBY';
          room.raceStartTime = null;
          room.telemetry.clear();
          room.players.forEach((p) => {
            p.ready = p.id === room.hostId;
          });
          broadcastToRoom(room, {
            type: 'room:state',
            room: toPublicRoomState(room),
          });
        }
        return;
      }

      if (type === 'race:telemetry' && room.status === 'RACING') {
        const prev = room.telemetry.get(meta.playerId);
        if (!prev) return;

        const lap = Math.max(1, Math.min(room.laps + 1, Math.round(Number(msg.lap || 1))));
        const progress = Math.max(0, Math.min(1, Number(msg.progress || 0)));

        // Prevent backward lap cheats
        const nextTotal = lap + progress;
        const safeLap =
          lap >= prev.lap && lap <= prev.lap + 1 ? lap : prev.lap;
        const safeTotal = Math.max(prev.totalProgress - 0.15, safeLap + progress);

        const finished = Boolean(msg.finished) || safeLap > room.laps;
        const finishTimeMs =
          finished && !prev.finished
            ? room.raceStartTime
              ? Date.now() - room.raceStartTime
              : Number(msg.finishTimeMs || 0)
            : prev.finishTimeMs;

        let bestLapMs = prev.bestLapMs;
        const reportedBest = Number(msg.bestLapMs);
        if (
          Number.isFinite(reportedBest) &&
          reportedBest >= 10000 &&
          reportedBest <= 300000 &&
          (bestLapMs === null || reportedBest < bestLapMs)
        ) {
          bestLapMs = Math.round(reportedBest);
        }

        room.telemetry.set(meta.playerId, {
          ...prev,
          x: Number(msg.x) || 0,
          z: Number(msg.z) || 0,
          rotY: Number(msg.rotY) || 0,
          speed: Number(msg.speed) || 0,
          steerAngle: Number(msg.steerAngle) || 0,
          lap: safeLap,
          progress,
          totalProgress: safeTotal,
          boosting: Boolean(msg.boosting),
          drifting: Boolean(msg.drifting),
          finished,
          finishTimeMs,
          bestLapMs,
        });

        // Update bot telemetry submitted by host
        if (room.hostId === meta.playerId && Array.isArray(msg.bots)) {
          for (const b of msg.bots.slice(0, 5)) {
            if (!b || typeof b.id !== 'string') continue;
            const botId = sanitizeText(b.id, 32);
            const existingBot = room.telemetry.get(botId);
            const botFinished = Boolean(b.finished) || Number(b.lap) > room.laps;
            const botFinishTime =
              botFinished && !existingBot?.finished
                ? room.raceStartTime
                  ? Date.now() - room.raceStartTime
                  : null
                : existingBot?.finishTimeMs ?? null;

            room.telemetry.set(botId, {
              id: botId,
              name: sanitizeText(b.name, 18) || 'Rival AI',
              isBot: true,
              car: sanitizeCarConfig(b.car ?? DEFAULT_CAR_CONFIG),
              x: Number(b.x) || 0,
              z: Number(b.z) || 0,
              rotY: Number(b.rotY) || 0,
              speed: Number(b.speed) || 0,
              steerAngle: Number(b.steerAngle) || 0,
              lap: Math.max(1, Math.round(Number(b.lap || 1))),
              progress: Math.max(0, Math.min(1, Number(b.progress || 0))),
              totalProgress: Number(b.totalProgress || 0),
              boosting: Boolean(b.boosting),
              drifting: Boolean(b.drifting),
              finished: botFinished,
              finishTimeMs: botFinishTime,
              bestLapMs: null,
              rank: existingBot?.rank ?? 6,
            });
          }
        }

        // Check if all human players finished or start grace timer
        const humanIds = room.players.map((p) => p.id);
        const humansFinished = humanIds.filter(
          (id) => room.telemetry.get(id)?.finished
        );

        if (humansFinished.length === humanIds.length && humanIds.length > 0) {
          finalizeRace(room);
        } else if (humansFinished.length > 0 && !room.graceFinishTimer) {
          room.graceFinishTimer = setTimeout(() => {
            finalizeRace(room);
          }, 20000);
        }
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (meta?.roomId) {
        removePlayerFromRoom(meta.playerId, meta.roomId);
      }
      socketMeta.delete(ws);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Velocity server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
