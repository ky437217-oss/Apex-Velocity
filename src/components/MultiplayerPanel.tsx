import React, { useState } from 'react';
import {
  Users,
  Plus,
  RefreshCw,
  Copy,
  Check,
  Play,
  Send,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import type { RoomState, RoomSummary, TrackId } from '../shared/types';
import { CHASSIS_PRESETS, TRACKS, computeCarStats } from '../shared/carSpecs';

interface MultiplayerPanelProps {
  wsConnected: boolean;
  playerId: string;
  playerName: string;
  rooms: RoomSummary[];
  loadingRooms: boolean;
  currentRoom: RoomState | null;
  errorMsg: string | null;
  onRefreshRooms: () => void;
  onCreateRoom: (params: {
    roomName: string;
    trackId: TrackId;
    laps: number;
    fillBots: boolean;
  }) => void;
  onJoinRoom: (codeOrId: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateRoomConfig: (patch: { trackId?: TrackId; laps?: number; fillBots?: boolean }) => void;
  onSendChat: (text: string) => void;
  onStartRace: () => void;
}

export const MultiplayerPanel: React.FC<MultiplayerPanelProps> = ({
  wsConnected,
  playerId,
  playerName,
  rooms,
  loadingRooms,
  currentRoom,
  errorMsg,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateRoomConfig,
  onSendChat,
  onStartRace,
}) => {
  const [roomName, setRoomName] = useState(`${playerName}'s Lobby`);
  const [trackId, setTrackId] = useState<TrackId>('solaris_gp');
  const [laps, setLaps] = useState<number>(3);
  const [fillBots, setFillBots] = useState<boolean>(true);
  const [joinCode, setJoinCode] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  if (currentRoom) {
    const isHost = currentRoom.hostId === playerId;
    const selfPlayer = currentRoom.players.find((p) => p.id === playerId);
    const trackMeta = TRACKS[currentRoom.trackId];

    return (
      <div className="pointer-events-auto fixed inset-x-0 top-16 bottom-6 z-10 mx-auto max-w-5xl px-4 sm:px-6 overflow-y-auto">
        <div className="rounded-xl border border-slate-800 bg-[#0B0D11]/95 p-6">
          {/* Lobby Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl font-bold text-white">
                  {currentRoom.name}
                </h2>
                <button
                  onClick={() => handleCopyCode(currentRoom.code)}
                  className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#131720] px-2.5 py-1 font-mono-tabular text-xs font-bold text-amber-400 hover:border-amber-500 transition-colors"
                >
                  <span>Code: {currentRoom.code}</span>
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <div className="mt-1 text-xs text-slate-400">
                <span>{trackMeta.name}</span>
                <span className="mx-2">·</span>
                <span>{currentRoom.laps} Laps</span>
                <span className="mx-2">·</span>
                <span>
                  {currentRoom.players.length}/{currentRoom.maxPlayers} Drivers
                </span>
                <span className="mx-2">·</span>
                <span>{currentRoom.fillBots ? 'AI Rivals Enabled' : 'PvP Only'}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={onLeaveRoom}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:border-red-500/60 hover:text-red-300 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Leave Room</span>
              </button>

              {!isHost && selfPlayer && (
                <button
                  onClick={() => onToggleReady(!selfPlayer.ready)}
                  className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                    selfPlayer.ready
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {selfPlayer.ready ? 'Ready for Grid' : 'Mark Ready'}
                </button>
              )}

              {isHost && (
                <button
                  onClick={onStartRace}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Start Race</span>
                </button>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Lobby Grid: Drivers & Track Settings + Chat */}
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Driver Roster */}
            <div className="lg:col-span-2 space-y-3">
              <div className="text-xs font-semibold text-slate-400">
                Starting Grid Lineup
              </div>
              <div className="space-y-2.5">
                {currentRoom.players.map((p, idx) => {
                  const stats = computeCarStats(p.car);
                  const chassisName = CHASSIS_PRESETS[p.car.chassis]?.name ?? 'Apex Coupe';
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#131720] px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono-tabular text-xs font-bold text-slate-500 w-5">
                          #{idx + 1}
                        </span>
                        <span
                          className="h-5 w-5 rounded border border-slate-600 shrink-0"
                          style={{ backgroundColor: p.car.paintColor }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-white">
                              {p.name}
                            </span>
                            {p.id === currentRoom.hostId && (
                              <span className="text-[11px] font-medium text-amber-400">
                                Host
                              </span>
                            )}
                            {p.id === playerId && (
                              <span className="text-[11px] text-cyan-400">(You)</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {chassisName} · PI {stats.overallRating} · {stats.topSpeedKmh} km/h
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0">
                        <span
                          className={`text-xs font-semibold ${
                            p.ready ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {p.ready ? 'Ready' : 'In Pits'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Host Track Configuration */}
              {isHost && (
                <div className="mt-5 rounded-lg border border-slate-800 bg-[#131720] p-4">
                  <div className="text-xs font-semibold text-white mb-3">
                    Race Settings
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Circuit
                      </label>
                      <select
                        value={currentRoom.trackId}
                        onChange={(e) =>
                          onUpdateRoomConfig({ trackId: e.target.value as TrackId })
                        }
                        className="w-full rounded-md border border-slate-700 bg-[#0B0D11] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="solaris_gp">Circuit Solaris</option>
                        <option value="neon_harbor">Neon Harbor Docks</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Race Laps
                      </label>
                      <select
                        value={currentRoom.laps}
                        onChange={(e) =>
                          onUpdateRoomConfig({ laps: Number(e.target.value) })
                        }
                        className="w-full rounded-md border border-slate-700 bg-[#0B0D11] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value={2}>2 Laps (Sprint)</option>
                        <option value={3}>3 Laps (Standard)</option>
                        <option value={5}>5 Laps (Endurance)</option>
                      </select>
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pb-1.5">
                        <input
                          type="checkbox"
                          checked={currentRoom.fillBots}
                          onChange={(e) =>
                            onUpdateRoomConfig({ fillBots: e.target.checked })
                          }
                          className="accent-amber-500 h-4 w-4"
                        />
                        <span>Include AI Rivals</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Room Chat */}
            <div className="flex flex-col rounded-lg border border-slate-800 bg-[#131720] p-4 h-[340px]">
              <div className="text-xs font-semibold text-white mb-2">Pit Radio Chat</div>
              <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
                {currentRoom.chat.length === 0 ? (
                  <div className="text-slate-500 py-8 text-center">
                    Share room code <strong className="text-amber-400">{currentRoom.code}</strong> with friends or start the race anytime.
                  </div>
                ) : (
                  currentRoom.chat.map((c) => (
                    <div key={c.id} className="leading-relaxed">
                      <span className="font-semibold text-amber-400">{c.sender}: </span>
                      <span className="text-slate-200">{c.text}</span>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (chatDraft.trim()) {
                    onSendChat(chatDraft.trim());
                    setChatDraft('');
                  }
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  maxLength={120}
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Message lobby..."
                  className="flex-1 rounded-md border border-slate-700 bg-[#0B0D11] px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-md bg-slate-800 px-3 py-1.5 text-slate-200 hover:bg-amber-500 hover:text-slate-950 transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto fixed inset-x-0 top-16 bottom-6 z-10 mx-auto max-w-5xl px-4 sm:px-6 overflow-y-auto">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Create Room Form */}
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-[#0B0D11]/95 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">
              Host Multiplayer Room
            </h2>
            <span
              className={`text-xs font-medium ${
                wsConnected ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {wsConnected ? 'Server Online' : 'Connecting...'}
            </span>
          </div>

          <div className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Room Name
              </label>
              <input
                type="text"
                maxLength={28}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#131720] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Circuit
              </label>
              <select
                value={trackId}
                onChange={(e) => setTrackId(e.target.value as TrackId)}
                className="w-full rounded-lg border border-slate-700 bg-[#131720] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="solaris_gp">Circuit Solaris — Mojave GP</option>
                <option value="neon_harbor">Neon Harbor Docks — Night Street</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Laps
                </label>
                <select
                  value={laps}
                  onChange={(e) => setLaps(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#131720] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value={2}>2 Laps</option>
                  <option value={3}>3 Laps</option>
                  <option value={5}>5 Laps</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fillBots}
                    onChange={(e) => setFillBots(e.target.checked)}
                    className="accent-amber-500 h-4 w-4"
                  />
                  <span>Add AI Rivals</span>
                </label>
              </div>
            </div>

            <button
              disabled={!wsConnected}
              onClick={() =>
                onCreateRoom({
                  roomName: roomName.trim() || `${playerName}'s Lobby`,
                  trackId,
                  laps,
                  fillBots,
                })
              }
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Create Room</span>
            </button>
          </div>

          <div className="mt-6 border-t border-slate-800 pt-5">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Join via 4-Letter Room Code
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. X7K2"
                className="flex-1 rounded-lg border border-slate-700 bg-[#131720] px-3 py-2 font-mono-tabular text-sm uppercase text-white focus:border-amber-500 focus:outline-none"
              />
              <button
                disabled={!wsConnected || !joinCode.trim()}
                onClick={() => onJoinRoom(joinCode.trim())}
                className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-white disabled:opacity-50 transition-colors"
              >
                Join
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Active Public Rooms Browser */}
        <div className="lg:col-span-3 rounded-xl border border-slate-800 bg-[#0B0D11]/95 p-5 flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-400" />
              <h2 className="font-display text-lg font-bold text-white">
                Live Multiplayer Rooms
              </h2>
            </div>
            <button
              onClick={onRefreshRooms}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto min-h-[240px]">
            {rooms.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 py-14 px-4 text-center">
                <ShieldCheck className="h-8 w-8 text-slate-600 mb-2" />
                <div className="text-sm font-semibold text-slate-300">
                  No open lobbies right now
                </div>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Create a room on the left and share the 4-letter code—or open a second browser tab to race yourself live.
                </p>
              </div>
            ) : (
              rooms.map((r) => {
                const track = TRACKS[r.trackId];
                const joinable = r.status === 'LOBBY' && r.playerCount < r.maxPlayers;
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#131720] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="font-semibold text-sm text-white truncate">
                          {r.name}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-amber-400">
                          {r.code}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {track.name} · {r.laps} Laps · {r.playerCount}/{r.maxPlayers} Drivers ·{' '}
                        {r.status === 'LOBBY' ? 'Open' : 'In Race'}
                      </div>
                    </div>

                    <button
                      disabled={!joinable || !wsConnected}
                      onClick={() => onJoinRoom(r.code)}
                      className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 transition-colors shrink-0"
                    >
                      {r.status !== 'LOBBY'
                        ? 'Racing'
                        : r.playerCount >= r.maxPlayers
                          ? 'Full'
                          : 'Join'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
