import React from 'react';
import { Trophy, RotateCcw, Wrench } from 'lucide-react';
import type { RaceResultEntry } from '../shared/types';
import { CHASSIS_PRESETS } from '../shared/carSpecs';
import { formatLapTime } from './RaceHud';

interface RaceSummaryModalProps {
  results: RaceResultEntry[];
  playerId: string;
  isMultiplayer: boolean;
  isHost: boolean;
  onRematch: () => void;
  onReturnGarage: () => void;
}

export const RaceSummaryModal: React.FC<RaceSummaryModalProps> = ({
  results,
  playerId,
  isMultiplayer,
  isHost,
  onRematch,
  onReturnGarage,
}) => {
  const selfResult = results.find((r) => r.id === playerId);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0B0D11]/88 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-800 bg-[#131720] p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="text-xs font-medium text-amber-400">Checkered Flag</div>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              {selfResult?.rank === 1
                ? 'Victory · 1st Place'
                : selfResult
                  ? `Finished P${selfResult.rank}`
                  : 'Race Complete'}
            </h2>
          </div>

          {selfResult && (
            <div className="flex items-center gap-3">
              {(selfResult.coinsCollected ?? 0) > 0 || (selfResult.diamondsCollected ?? 0) > 0 ? (
                <div className="rounded-lg border border-slate-700 bg-[#0B0D11]/80 px-3.5 py-2 text-right text-xs">
                  <div className="text-[11px] text-slate-400">Track Pickups</div>
                  <div className="font-mono-tabular font-semibold text-slate-200 mt-0.5">
                    <span className="text-amber-300">{selfResult.coinsCollected ?? 0} Coins</span>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-cyan-300">{selfResult.diamondsCollected ?? 0} Diamonds</span>
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-right">
                <div className="text-[11px] text-amber-300">Podium Purse</div>
                <div className="font-mono-tabular text-lg font-bold text-amber-400">
                  +{selfResult.creditsEarned.toLocaleString()} CR
                  {selfResult.diamondsEarned > 0 && (
                    <span className="ml-2 text-sm text-cyan-300">
                      +{selfResult.diamondsEarned} Diamonds
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 space-y-2 max-h-[320px] overflow-y-auto">
          {results.map((r) => {
            const isSelf = r.id === playerId;
            return (
              <div
                key={r.id}
                className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-2.5 text-sm ${
                  isSelf
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-slate-800 bg-[#0B0D11]/70'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-display text-base font-bold font-mono-tabular w-7 ${
                      r.rank === 1 ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {r.rank === 1 ? (
                      <Trophy className="h-4 w-4 text-amber-400 inline" />
                    ) : (
                      `P${r.rank}`
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {r.name}
                      {r.isBot ? (
                        <span className="ml-2 text-[11px] font-normal text-slate-400">AI</span>
                      ) : null}
                    </div>
                    <div className="text-xs text-slate-400">
                      {CHASSIS_PRESETS[r.chassis]?.name ?? 'Apex Coupe'}
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono-tabular text-xs shrink-0">
                  <div className="font-semibold text-white">
                    {r.finishTimeMs ? formatLapTime(r.finishTimeMs) : 'Running'}
                  </div>
                  {r.bestLapMs && (
                    <div className="text-cyan-400">Best {formatLapTime(r.bestLapMs)}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-4">
          <button
            onClick={onReturnGarage}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <Wrench className="h-3.5 w-3.5 text-amber-400" />
            <span>Back to Garage</span>
          </button>

          {(!isMultiplayer || isHost) && (
            <button
              onClick={onRematch}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isMultiplayer ? 'Return to Room Lobby' : 'Race Again'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
