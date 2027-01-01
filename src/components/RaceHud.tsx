import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, RotateCcw, Volume2, VolumeX, LogOut, Flame, Coins, Gem } from 'lucide-react';
import type { HudSnapshot, CameraMode } from './GameCanvas';
import type { TrackId } from '../shared/types';
import type { DriverInput } from '../game/raceEngine';
import { getTrackData } from '../game/trackGeometry';

interface RaceHudProps {
  hud: HudSnapshot;
  trackId: TrackId;
  playerId: string;
  countdownRemaining: number;
  raceActive: boolean;
  cameraMode: CameraMode;
  muted: boolean;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onResetCar: () => void;
  onLeaveRace: () => void;
  touchInputRef: React.MutableRefObject<Partial<DriverInput>>;
}

export function formatLapTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export const RaceHud: React.FC<RaceHudProps> = ({
  hud,
  trackId,
  playerId,
  countdownRemaining,
  raceActive,
  cameraMode,
  muted,
  onCycleCamera,
  onToggleMute,
  onResetCar,
  onLeaveRace,
  touchInputRef,
}) => {
  const minimapData = useMemo(() => {
    const track = getTrackData(trackId);
    const pts = track.samples.filter((_, idx) => idx % 6 === 0).map((s) => s.point);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const pad = 25;
    const width = maxX - minX + pad * 2;
    const height = maxZ - minZ + pad * 2;
    const pathD =
      pts
        .map((p, idx) => {
          const sx = ((p.x - minX + pad) / width) * 140;
          const sy = ((p.z - minZ + pad) / height) * 140;
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z';
    return { minX, minZ, pad, width, height, pathD };
  }, [trackId]);

  const [pickupFlash, setPickupFlash] = useState<'coin' | 'diamond' | null>(null);
  const [showGoCue, setShowGoCue] = useState(false);
  const raceWasActiveRef = useRef(false);

  // Show GO! only on the inactive -> active edge. The timer is always cleared
  // when the race stops or this HUD unmounts, so it cannot stick on screen.
  useEffect(() => {
    if (!raceActive) {
      raceWasActiveRef.current = false;
      setShowGoCue(false);
      return;
    }

    if (raceWasActiveRef.current) return;
    raceWasActiveRef.current = true;
    setShowGoCue(true);

    const timeoutId = window.setTimeout(() => setShowGoCue(false), 900);
    return () => window.clearTimeout(timeoutId);
  }, [raceActive]);

  useEffect(() => {
    if (hud.lastPickupSeq > 0 && hud.lastPickupKind) {
      setPickupFlash(hud.lastPickupKind);
      const t = window.setTimeout(() => setPickupFlash(null), 1100);
      return () => clearTimeout(t);
    }
  }, [hud.lastPickupSeq, hud.lastPickupKind]);

  const setTouch = (key: keyof DriverInput, active: boolean) => {
    touchInputRef.current[key] = active;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 select-none">
      {/* Top Row: Position/Lap Left — Controls & Minimap Right */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-5 rounded-xl border border-slate-800/90 bg-[#0B0D11]/90 px-5 py-3">
          <div>
            <div className="text-[11px] font-medium text-slate-400">Position</div>
            <div className="font-display text-3xl font-extrabold text-amber-400 font-mono-tabular leading-tight">
              P{hud.rank}
              <span className="text-base font-semibold text-slate-500">/{hud.totalRacers}</span>
            </div>
          </div>
          <div className="h-9 w-px bg-slate-800" />
          <div>
            <div className="text-[11px] font-medium text-slate-400">Lap</div>
            <div className="font-display text-2xl font-bold text-white font-mono-tabular leading-tight">
              {hud.lap}
              <span className="text-base text-slate-500">/{hud.totalLaps}</span>
            </div>
          </div>
          <div className="h-9 w-px bg-slate-800 hidden sm:block" />
          <div className="hidden sm:block">
            <div className="text-[11px] font-medium text-slate-400">
              Current · Best Lap
            </div>
            <div className="font-mono-tabular text-sm font-semibold text-slate-100 mt-0.5">
              <span>{formatLapTime(hud.currentLapMs)}</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-cyan-400">{formatLapTime(hud.bestLapMs)}</span>
            </div>
          </div>
          <div className="h-9 w-px bg-slate-800" />
          <div className="flex items-center gap-4">
            <div>
              <div className="flex items-center gap-1 text-[11px] font-medium text-amber-300">
                <Coins className="h-3 w-3" />
                <span>Coins</span>
              </div>
              <div className="font-mono-tabular text-base font-bold text-amber-400 mt-0.5">
                {hud.coinsCollected}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-[11px] font-medium text-cyan-300">
                <Gem className="h-3 w-3" />
                <span>Diamonds</span>
              </div>
              <div className="font-mono-tabular text-base font-bold text-cyan-400 mt-0.5">
                {hud.diamondsCollected}
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right Action Bar + Track Minimap */}
        <div className="flex flex-col items-end gap-3">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-800/90 bg-[#0B0D11]/90 p-1.5">
            <button
              onClick={onCycleCamera}
              title="Switch Camera (C)"
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="h-3.5 w-3.5 text-amber-400" />
              <span className="capitalize">{cameraMode}</span>
            </button>
            <button
              onClick={onResetCar}
              title="Reset to Track (R)"
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
              <span className="hidden md:inline">Recover</span>
            </button>
            <button
              onClick={onToggleMute}
              title="Toggle Audio (M)"
              className="rounded-lg p-2 text-slate-200 hover:bg-slate-800 transition-colors"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-slate-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-cyan-400" />
              )}
            </button>
            <button
              onClick={onLeaveRace}
              className="flex items-center gap-1.5 rounded-lg bg-slate-800/90 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-red-500/20 hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Exit</span>
            </button>
          </div>

          {/* Minimap */}
          <div className="hidden sm:block rounded-xl border border-slate-800/90 bg-[#0B0D11]/90 p-2.5">
            <svg width="140" height="140" viewBox="0 0 140 140">
              <path
                d={minimapData.pathD}
                fill="none"
                stroke="#334155"
                strokeWidth="5"
                strokeLinejoin="round"
              />
              {hud.racers.map((r) => {
                const sx =
                  ((r.x - minimapData.minX + minimapData.pad) / minimapData.width) * 140;
                const sy =
                  ((r.z - minimapData.minZ + minimapData.pad) / minimapData.height) * 140;
                const isSelf = r.id === playerId;
                return (
                  <circle
                    key={r.id}
                    cx={sx}
                    cy={sy}
                    r={isSelf ? 4.5 : 3.2}
                    fill={isSelf ? '#F59E0B' : r.isBot ? '#94A3B8' : '#06B6D4'}
                    stroke="#0B0D11"
                    strokeWidth="1.2"
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Center Countdown / Track Alerts */}
      <div className="flex flex-col items-center justify-center">
        {!raceActive && countdownRemaining > 0 && (
          <div className="rounded-2xl border border-amber-500/40 bg-[#0B0D11]/92 px-10 py-6 text-center">
            <div className="text-xs font-medium text-amber-400">Starting Grid Ready</div>
            <div className="font-display text-7xl font-extrabold text-white mt-1 font-mono-tabular">
              {countdownRemaining}
            </div>
          </div>
        )}

        {raceActive && showGoCue && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none rounded-2xl border border-emerald-400/70 bg-slate-950/90 px-12 py-6 text-center shadow-[0_0_55px_rgba(16,185,129,0.35)]"
            style={{ animation: 'apex-go-cue 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
          >
            <div className="font-display text-7xl font-extrabold tracking-[0.16em] text-emerald-300">
              GO!
            </div>
            <div className="mt-1 text-[10px] font-bold tracking-[0.3em] text-slate-300">
              FULL THROTTLE
            </div>
          </div>
        )}

        {raceActive && pickupFlash && (
          <div
            className={`mb-2 rounded-lg border px-4 py-1.5 text-xs font-bold ${
              pickupFlash === 'diamond'
                ? 'border-cyan-400/60 bg-[#0B0D11]/92 text-cyan-300'
                : 'border-amber-400/60 bg-[#0B0D11]/92 text-amber-300'
            }`}
          >
            {pickupFlash === 'diamond'
              ? '+1 Diamond · +100 CR · +24% Nitro'
              : '+1 Gold Coin · +25 CR · +8% Nitro'}
          </div>
        )}

        {raceActive && hud.boostPadActive && (
          <div className="rounded-lg border border-cyan-500/50 bg-[#0B0D11]/90 px-4 py-1.5 text-xs font-semibold text-cyan-300">
            Boost Strip Engaged
          </div>
        )}

        {raceActive && hud.offTrack && !hud.boostPadActive && (
          <div className="rounded-lg border border-amber-500/50 bg-[#0B0D11]/90 px-4 py-1.5 text-xs font-semibold text-amber-300">
            Off Track · Reduced Grip
          </div>
        )}
      </div>

      {/* Bottom Row: Controls Help + Touch Controls Left — Speedometer & Nitro Right */}
      <div className="flex items-end justify-between gap-4">
        {/* Desktop Controls Strip + Mobile Touch Buttons */}
        <div className="pointer-events-auto">
          <div className="hidden md:flex items-center gap-4 rounded-xl border border-slate-800/90 bg-[#0B0D11]/90 px-4 py-2.5 text-xs text-slate-300">
            <span>
              <strong className="text-white">WASD / Arrows</strong> Drive
            </span>
            <span className="text-slate-600">·</span>
            <span>
              <strong className="text-white">Shift</strong> Nitro
            </span>
            <span className="text-slate-600">·</span>
            <span>
              <strong className="text-white">Space</strong> Drift
            </span>
            <span className="text-slate-600">·</span>
            <span>
              <strong className="text-white">C</strong> Camera
            </span>
            <span className="text-slate-600">·</span>
            <span>
              <strong className="text-white">R</strong> Recover
            </span>
          </div>

          {/* Touch-friendly Steering & Pedals on mobile/tablet */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onPointerDown={() => setTouch('left', true)}
              onPointerUp={() => setTouch('left', false)}
              onPointerLeave={() => setTouch('left', false)}
              className="h-14 w-14 rounded-xl border border-slate-700 bg-[#0B0D11]/90 font-display text-lg font-bold text-white active:bg-amber-500 active:text-slate-950"
            >
              ◀
            </button>
            <button
              onPointerDown={() => setTouch('right', true)}
              onPointerUp={() => setTouch('right', false)}
              onPointerLeave={() => setTouch('right', false)}
              className="h-14 w-14 rounded-xl border border-slate-700 bg-[#0B0D11]/90 font-display text-lg font-bold text-white active:bg-amber-500 active:text-slate-950"
            >
              ▶
            </button>
          </div>
        </div>

        <div className="flex items-end gap-3">
          {/* Touch pedals on mobile */}
          <div className="pointer-events-auto flex md:hidden items-center gap-2">
            <button
              onPointerDown={() => setTouch('brake', true)}
              onPointerUp={() => setTouch('brake', false)}
              onPointerLeave={() => setTouch('brake', false)}
              className="h-14 px-4 rounded-xl border border-slate-700 bg-[#0B0D11]/90 text-xs font-bold text-red-400 active:bg-red-500 active:text-white"
            >
              Brake
            </button>
            <button
              onPointerDown={() => setTouch('nitro', true)}
              onPointerUp={() => setTouch('nitro', false)}
              onPointerLeave={() => setTouch('nitro', false)}
              className="h-14 px-4 rounded-xl border border-cyan-700 bg-[#0B0D11]/90 text-xs font-bold text-cyan-300 active:bg-cyan-500 active:text-slate-950"
            >
              Nitro
            </button>
            <button
              onPointerDown={() => setTouch('throttle', true)}
              onPointerUp={() => setTouch('throttle', false)}
              onPointerLeave={() => setTouch('throttle', false)}
              className="h-14 px-5 rounded-xl border border-amber-500 bg-amber-500 text-xs font-bold text-slate-950 active:bg-amber-400"
            >
              Gas
            </button>
          </div>

          {/* Digital Speedometer + Nitro Gauge */}
          <div className="pointer-events-auto min-w-[210px] rounded-xl border border-slate-800/90 bg-[#0B0D11]/92 px-5 py-3.5">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <div className="font-display text-4xl font-extrabold text-white font-mono-tabular leading-none">
                  {hud.speedKmh}
                </div>
                <div className="text-[11px] font-medium text-slate-400 mt-1">KM/H</div>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-medium text-slate-400">Gear</div>
                <div className="font-display text-2xl font-bold text-amber-400 font-mono-tabular">
                  {hud.gear}
                </div>
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] font-medium mb-1">
                <span className="flex items-center gap-1 text-cyan-300">
                  <Flame className="h-3 w-3" />
                  Nitro Boost
                </span>
                <span className="font-mono-tabular text-slate-300">{hud.nitroPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-75 ${
                    hud.boosting ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                  style={{ width: `${hud.nitroPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
