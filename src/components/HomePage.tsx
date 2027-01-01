import React from 'react';
import { ArrowRight, Car, Flag, Play, Trophy, Users } from 'lucide-react';
import type { CarConfig, TrackId } from '../shared/types';
import {
  CHASSIS_PRESETS,
  MAX_CAR_COLLECTION,
  TRACKS,
  computeCarStats,
} from '../shared/carSpecs';

export type HomeNavTarget = 'garage' | 'multiplayer' | 'solo' | 'records';

interface HomePageProps {
  driverName: string;
  car: CarConfig;
  carNickname: string;
  fleetCount: number;
  credits: number;
  diamonds: number;
  wins: number;
  races: number;
  selectedTrackId: TrackId;
  onSelectTrack: (trackId: TrackId) => void;
  onQuickRace: () => void;
  onNavigate: (tab: HomeNavTarget) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  driverName,
  car,
  carNickname,
  fleetCount,
  credits,
  diamonds,
  wins,
  races,
  selectedTrackId,
  onSelectTrack,
  onQuickRace,
  onNavigate,
}) => {
  const stats = computeCarStats(car);
  const preset = CHASSIS_PRESETS[car.chassis];
  const activeTrack = TRACKS[selectedTrackId];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-y-auto pt-16 pb-5 px-6 sm:px-10">
      {/* Subtle left-side contrast scrim leaving the 3D showroom car visible on the right */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-0 w-full max-w-3xl bg-gradient-to-r from-[#0B0D11]/95 via-[#0B0D11]/75 to-transparent"
      />

      <div className="relative z-10 flex min-h-full flex-col justify-between gap-6">
        {/* Main Hero Split Area */}
        <div className="my-auto flex w-full max-w-[1320px] mx-auto items-center justify-between gap-8">
        <div className="pointer-events-auto max-w-xl py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400">
            <span>{driverName}</span>
            <span aria-hidden="true">·</span>
            <span>2 Circuits</span>
            <span aria-hidden="true">·</span>
            <span>30-Car Fleet</span>
            <span aria-hidden="true">·</span>
            <span>Live Multiplayer</span>
          </div>

          <h1
            className="mt-3 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl leading-[1.08]"
            style={{ textWrap: 'balance' }}
          >
            Build, tune, and race your dream fleet.
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
            Sculpt metallic clearcoat liveries, upgrade twin-turbo powertrains, and collect up to {MAX_CAR_COLLECTION} cars. Hit the canyon straights of Circuit Solaris or the wet neon turns of Osaka Harbor.
          </p>

          {/* Primary & Secondary Actions */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={onQuickRace}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Race {activeTrack.name}</span>
            </button>

            <button
              onClick={() => onNavigate('garage')}
              className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#131720]/95 px-5 py-3 text-sm font-semibold text-white hover:border-amber-500/70 transition-colors whitespace-nowrap shrink-0"
            >
              <Car className="h-4 w-4 text-amber-400" />
              <span>Open Garage</span>
            </button>

            <button
              onClick={() => onNavigate('multiplayer')}
              className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0B0D11]/90 px-4 py-3 text-sm font-semibold text-slate-200 hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="h-4 w-4 text-cyan-400" />
              <span>Multiplayer</span>
            </button>
          </div>

          {/* Hairline-separated Career & Active Build Summary */}
          <div className="mt-7 grid grid-cols-2 gap-4 border-t border-slate-800/90 pt-5 sm:grid-cols-4">
            <div>
              <div className="text-xs text-slate-400">Active Car</div>
              <div className="mt-0.5 truncate text-sm font-bold text-white">
                {carNickname || preset.name}
              </div>
              <div className="font-mono-tabular text-xs font-semibold text-amber-400">
                PI {stats.overallRating} · {stats.topSpeedKmh} km/h
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Collection</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                {fleetCount} / {MAX_CAR_COLLECTION}
              </div>
              <div className="text-xs text-slate-400">Cars Owned</div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Garage Wallet</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-bold text-amber-400">
                {credits.toLocaleString()} CR
              </div>
              <div className="font-mono-tabular text-xs font-semibold text-cyan-400">
                {diamonds} Diamonds
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Career Record</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                {wins} Wins
              </div>
              <div className="font-mono-tabular text-xs text-slate-400">
                {races} Races Run
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Feature & Circuit Quick-Launch Strip */}
      <div className="pointer-events-auto relative z-10 mx-auto grid w-full max-w-[1320px] grid-cols-1 gap-3 md:grid-cols-3">
        {/* Card 1: Circuit Switcher */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B0D11]/92 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flag className="h-4 w-4 text-amber-400" />
              <span className="font-display text-sm font-bold text-white">
                Featured Circuits
              </span>
            </div>
            <button
              onClick={() => onNavigate('solo')}
              className="flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
            >
              <span>Solo Setup</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {(['solaris_gp', 'neon_harbor'] as TrackId[]).map((tid) => {
              const tr = TRACKS[tid];
              const active = selectedTrackId === tid;
              return (
                <button
                  key={tid}
                  onClick={() => onSelectTrack(tid)}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-amber-500 bg-amber-500/12'
                      : 'border-slate-800 bg-[#131720] hover:border-slate-700'
                  }`}
                >
                  <div className="truncate text-xs font-bold text-white">
                    {tr.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {tr.theme === 'night' ? 'Night Harbor' : 'Desert Sunset'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Card 2: Garage & 30-Car Fleet */}
        <button
          type="button"
          onClick={() => onNavigate('garage')}
          className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B0D11]/92 p-4 text-left hover:border-slate-600 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Car className="h-4 w-4 text-amber-400" />
              <span className="font-display text-sm font-bold text-white">
                30-Car Garage &amp; Tuning
              </span>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Browse 30 signature dealership builds, customize clearcoat flake paint, install 6-stage upgrades, and manage your fleet.
          </p>
        </button>

        {/* Card 3: Multiplayer & Lap Records */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B0D11]/92 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-cyan-400" />
              <span className="font-display text-sm font-bold text-white">
                Multiplayer &amp; Records
              </span>
            </div>
            <span className="text-[11px] text-slate-400">Live Lobbies</span>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Create private room codes, race up to 6 drivers online, or chase fastest lap times.
          </p>

          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => onNavigate('multiplayer')}
              className="flex-1 rounded-md border border-slate-700 bg-[#131720] px-3 py-1.5 text-xs font-semibold text-white hover:border-cyan-400/60 transition-colors whitespace-nowrap"
            >
              Join Lobby
            </button>
            <button
              onClick={() => onNavigate('records')}
              className="flex-1 rounded-md border border-slate-800 bg-[#131720] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap"
            >
              Lap Records
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
