import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ArrowUpRight, RotateCcw, Coins, Gem, Sparkles, Car } from 'lucide-react';
import type { CarConfig, CatalogCar, ChassisId, OwnedCar, UnderglowStyle, UpgradeKey } from '../shared/types';
import {
  ACCENT_SWATCHES,
  CHASSIS_PRESETS,
  DIAMOND_EXCHANGE_CR,
  LIVERY_STYLES,
  MAX_CAR_COLLECTION,
  PAINT_FINISHES,
  PAINT_SWATCHES,
  RIM_FINISHES,
  UNDERGLOW_OPTIONS,
  UPGRADE_SPECS,
  computeCarStats,
} from '../shared/carSpecs';
import { CollectionPanel } from './CollectionPanel';

interface GarageDockProps {
  car: CarConfig;
  cars: OwnedCar[];
  activeCarId: string;
  activeCarNickname: string;
  credits: number;
  coins: number;
  diamonds: number;
  unlockedUnderglows: UnderglowStyle[];
  driverName: string;
  onChangeDriverName: (name: string) => void;
  onPurchaseUpgrade: (key: UpgradeKey) => void;
  onUpdateCar: (patch: Partial<CarConfig>) => void;
  onSelectUnderglow: (style: UnderglowStyle) => void;
  onExchangeDiamond: () => void;
  onResetCarDefaults: () => void;
  onSelectCar: (id: string) => void;
  onBuyCatalogCar: (catalogCar: CatalogCar) => void;
  onCreateCustomCar: (chassis: ChassisId) => void;
  onCloneCar: (id: string) => void;
  onRenameCar: (id: string, nickname: string) => void;
  onSellCar: (id: string) => void;
}

type DockTab = 'collection' | 'upgrades' | 'styling' | 'vault' | 'chassis';

export const GarageDock: React.FC<GarageDockProps> = ({
  car,
  cars,
  activeCarId,
  activeCarNickname,
  credits,
  coins,
  diamonds,
  unlockedUnderglows,
  driverName,
  onChangeDriverName,
  onPurchaseUpgrade,
  onUpdateCar,
  onSelectUnderglow,
  onExchangeDiamond,
  onResetCarDefaults,
  onSelectCar,
  onBuyCatalogCar,
  onCreateCustomCar,
  onCloneCar,
  onRenameCar,
  onSellCar,
}) => {
  const [tab, setTab] = useState<DockTab>('upgrades');
  const [collapsed, setCollapsed] = useState(false);

  const stats = computeCarStats(car);
  const preset = CHASSIS_PRESETS[car.chassis];

  return (
    <>
      {/* Top-Left Compact Spec Card (no backdrop-blur over WebGL) */}
      <div className="pointer-events-auto fixed left-6 top-20 z-10 w-80 rounded-xl border border-slate-800 bg-[#0B0D11]/92 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
              <span>Active Build</span>
              <button
                type="button"
                onClick={() => {
                  setCollapsed(false);
                  setTab('collection');
                }}
                className="font-mono-tabular text-[11px] font-semibold text-amber-400 hover:text-amber-300 transition-colors"
              >
                {cars.length}/{MAX_CAR_COLLECTION} Cars
              </button>
            </div>
            <h2 className="truncate font-display text-lg font-bold text-white leading-snug">
              {activeCarNickname || preset.name}
            </h2>
          </div>
          <div className="text-right">
            <div className="text-xs font-medium text-slate-400">Rating</div>
            <div className="font-mono-tabular text-base font-bold text-amber-400">
              PI {stats.overallRating}
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-3 text-xs">
          <div>
            <div className="text-slate-400">Top Speed</div>
            <div className="font-mono-tabular font-semibold text-white mt-0.5">
              {stats.topSpeedKmh} km/h
            </div>
          </div>
          <div>
            <div className="text-slate-400">Handling</div>
            <div className="font-mono-tabular font-semibold text-white mt-0.5">
              {(stats.handling * 100).toFixed(0)} pts
            </div>
          </div>
          <div>
            <div className="text-slate-400">Nitro</div>
            <div className="font-mono-tabular font-semibold text-cyan-300 mt-0.5">
              +{Math.round((stats.nitroPower - 1) * 100)}%
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-3 text-xs">
          <div>
            <div className="text-[11px] text-slate-400">Credits</div>
            <div className="font-mono-tabular font-bold text-amber-400 mt-0.5">
              {credits.toLocaleString()} CR
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Gem className="h-3 w-3 text-cyan-400" />
              <span>Diamonds</span>
            </div>
            <div className="font-mono-tabular font-bold text-cyan-400 mt-0.5">
              {diamonds}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Coins className="h-3 w-3 text-amber-300" />
              <span>Coins</span>
            </div>
            <div className="font-mono-tabular font-bold text-slate-200 mt-0.5">
              {coins}
            </div>
          </div>
        </div>

        <div className="mt-3 border-t border-slate-800/80 pt-3">
          <label className="block text-[11px] text-slate-400 mb-1">Driver Name</label>
          <input
            type="text"
            maxLength={18}
            value={driverName}
            onChange={(e) => onChangeDriverName(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-[#131720] px-2.5 py-1 text-xs font-medium text-white focus:border-amber-500 focus:outline-none"
            placeholder="Enter driver name"
          />
        </div>
      </div>

      {/* Collapsible Bottom Control Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex flex-col items-center px-4">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="pointer-events-auto mb-2 flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B0D11]/95 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:border-amber-500/60 hover:text-white transition-colors"
        >
          {collapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-amber-400" />
              <span>Show Garage Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-amber-400" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!collapsed && (
          <div className="pointer-events-auto w-full max-w-[960px] rounded-xl border border-slate-800 bg-[#0B0D11]/94 p-4">
            {/* Dock Header Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#131720] p-1">
                <button
                  onClick={() => setTab('collection')}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'collection'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Car className="h-3.5 w-3.5" />
                  <span>
                    Collection ({cars.length}/{MAX_CAR_COLLECTION})
                  </span>
                </button>
                <button
                  onClick={() => setTab('upgrades')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'upgrades'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Performance Upgrades
                </button>
                <button
                  onClick={() => setTab('styling')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'styling'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Paint & Livery
                </button>
                <button
                  onClick={() => setTab('vault')}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'vault'
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-cyan-300 hover:text-white'
                  }`}
                >
                  <Gem className="h-3.5 w-3.5" />
                  <span>Diamond Vault</span>
                </button>
                <button
                  onClick={() => setTab('chassis')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'chassis'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Chassis Class
                </button>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span>Drag 3D viewport to orbit</span>
                <button
                  onClick={onResetCarDefaults}
                  className="flex items-center gap-1 text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Visuals</span>
                </button>
              </div>
            </div>

            {/* Tab 0: Car Collection & 30-Car Dealership */}
            {tab === 'collection' && (
              <CollectionPanel
                cars={cars}
                activeCarId={activeCarId}
                activeChassis={car.chassis}
                credits={credits}
                diamonds={diamonds}
                onSelectCar={onSelectCar}
                onBuyCatalogCar={onBuyCatalogCar}
                onCreateCustomCar={onCreateCustomCar}
                onCloneCar={onCloneCar}
                onRenameCar={onRenameCar}
                onSellCar={onSellCar}
              />
            )}

            {/* Tab 1: Performance Upgrades */}
            {tab === 'upgrades' && (
              <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {UPGRADE_SPECS.map((spec) => {
                  const lv = car.upgrades[spec.key];
                  const isMax = lv >= spec.maxLevel;
                  const isDiamondStage = lv === 5;
                  const nextCreditCost = lv < 5 ? spec.costs[lv - 1] : 0;
                  const canAfford = !isMax && (isDiamondStage ? diamonds >= spec.diamondOverclockCost : credits >= nextCreditCost);

                  return (
                    <div
                      key={spec.key}
                      className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#131720] p-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{spec.label}</span>
                          <span
                            className={`font-mono-tabular text-[11px] font-semibold ${
                              lv === 6 ? 'text-cyan-400' : 'text-amber-400'
                            }`}
                          >
                            Lv {lv}/{spec.maxLevel}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 leading-snug">
                          {spec.partName}
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-cyan-400">
                          {spec.effectSummary}
                        </div>

                        {/* Level segment bars (5 amber + 1 cyan Pro Overclock) */}
                        <div className="mt-2.5 flex gap-1">
                          {Array.from({ length: spec.maxLevel }).map((_, i) => (
                            <div
                              key={i}
                              className={`h-1.5 flex-1 rounded-sm ${
                                i < lv
                                  ? i === 5
                                    ? 'bg-cyan-400'
                                    : 'bg-amber-400'
                                  : 'bg-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <button
                        disabled={isMax || !canAfford}
                        onClick={() => onPurchaseUpgrade(spec.key)}
                        className={`mt-3 flex w-full items-center justify-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isMax
                            ? 'bg-cyan-500/15 text-cyan-300 cursor-default'
                            : canAfford
                              ? isDiamondStage
                                ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                              : 'bg-slate-800/80 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {isMax ? (
                          <span>Pro Maxed</span>
                        ) : isDiamondStage ? (
                          <>
                            <Gem className="h-3 w-3" />
                            <span>Overclock · {spec.diamondOverclockCost}</span>
                          </>
                        ) : (
                          <>
                            <span>Upgrade</span>
                            <span className="font-mono-tabular">· {nextCreditCost} CR</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab 2: Paint & Livery */}
            {tab === 'styling' && (
              <div className="mt-3.5 grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-2">Body Color</div>
                  <div className="flex flex-wrap gap-2">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onUpdateCar({ paintColor: sw.hex })}
                        className={`h-7 w-7 rounded-md border-2 transition-transform hover:scale-105 ${
                          car.paintColor === sw.hex
                            ? 'border-amber-400 ring-2 ring-amber-400/30'
                            : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                  <div className="text-xs font-semibold text-slate-300 mt-3 mb-2">
                    Finish &amp; Clearcoat
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PAINT_FINISHES.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => onUpdateCar({ paintFinish: f.id })}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          car.paintFinish === f.id
                            ? 'bg-slate-100 text-slate-950 font-semibold'
                            : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Clearcoat Flake</span>
                    <span className="font-mono-tabular font-semibold text-amber-400">
                      {Math.round(car.flakeIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={car.flakeIntensity}
                    onChange={(e) =>
                      onUpdateCar({ flakeIntensity: Number(e.target.value) })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-2">
                    Accent & Calipers
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        title={sw.name}
                        onClick={() => onUpdateCar({ accentColor: sw.hex })}
                        className={`h-7 w-7 rounded-md border-2 transition-transform hover:scale-105 ${
                          car.accentColor === sw.hex
                            ? 'border-amber-400 ring-2 ring-amber-400/30'
                            : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                  <div className="text-xs font-semibold text-slate-300 mt-3 mb-2">
                    Race Number
                  </div>
                  <div className="flex items-center gap-2">
                    {[7, 14, 23, 44, 77, 99].map((num) => (
                      <button
                        key={num}
                        onClick={() => onUpdateCar({ carNumber: num })}
                        className={`rounded-md px-2.5 py-1 font-mono-tabular text-xs font-bold transition-colors ${
                          car.carNumber === num
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-2">
                    Livery Pattern
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {LIVERY_STYLES.map((l) => (
                      <button
                        key={l.id}
                        onClick={() => onUpdateCar({ livery: l.id })}
                        className={`rounded-md px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                          car.livery === l.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-2">
                    Wheel Rim Finish
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {RIM_FINISHES.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => onUpdateCar({ rimFinish: r.id })}
                        className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                          car.rimFinish === r.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-slate-600 shrink-0"
                          style={{ backgroundColor: r.hex }}
                        />
                        <span>{r.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2b: Diamond Vault */}
            {tab === 'vault' && (
              <div className="mt-3.5 grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Underbody Neon Kits (Unlock with Diamonds)</span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      Collect Diamonds on track apexes or podium finishes
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {UNDERGLOW_OPTIONS.map((ug) => {
                      const owned =
                        ug.id === 'none' || unlockedUnderglows.includes(ug.id);
                      const equipped = car.underglow === ug.id;
                      const canUnlock = !owned && diamonds >= ug.diamondCost;

                      return (
                        <button
                          key={ug.id}
                          disabled={!owned && !canUnlock}
                          onClick={() => onSelectUnderglow(ug.id)}
                          className={`flex flex-col items-start justify-between rounded-lg border p-2.5 text-left transition-colors ${
                            equipped
                              ? 'border-cyan-400 bg-cyan-500/15'
                              : owned
                                ? 'border-slate-700 bg-[#131720] hover:border-slate-600'
                                : canUnlock
                                  ? 'border-cyan-500/40 bg-[#131720] hover:border-cyan-400'
                                  : 'border-slate-800 bg-[#131720]/60 opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-3.5 w-3.5 rounded-full border border-slate-600"
                              style={{ backgroundColor: ug.hex }}
                            />
                            <span className="text-xs font-semibold text-white">
                              {ug.label}
                            </span>
                          </div>
                          <div className="mt-2.5 text-[11px] font-mono-tabular font-semibold">
                            {equipped ? (
                              <span className="text-cyan-300">Equipped</span>
                            ) : owned ? (
                              <span className="text-slate-300">Owned</span>
                            ) : (
                              <span className="flex items-center gap-1 text-cyan-400">
                                <Gem className="h-3 w-3" />
                                <span>{ug.diamondCost}</span>
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#131720] p-3.5">
                  <div>
                    <div className="text-xs font-bold text-white">
                      Diamond Credit Exchange
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                      Convert 1 rare Diamond into {DIAMOND_EXCHANGE_CR} Race Credits to accelerate your standard part upgrades.
                    </p>
                  </div>
                  <button
                    disabled={diamonds < 1}
                    onClick={onExchangeDiamond}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md bg-cyan-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 transition-colors"
                  >
                    <Gem className="h-3.5 w-3.5" />
                    <span>Trade 1 Diamond → +{DIAMOND_EXCHANGE_CR} CR</span>
                  </button>
                </div>
              </div>
            )}

            {/* Tab 3: Chassis Class */}
            {tab === 'chassis' && (
              <div className="mt-3.5 grid grid-cols-1 md:grid-cols-3 gap-3">
                {(['coupe', 'gt', 'interceptor'] as ChassisId[]).map((cid) => {
                  const cp = CHASSIS_PRESETS[cid];
                  const selected = car.chassis === cid;
                  return (
                    <button
                      key={cid}
                      onClick={() => onUpdateCar({ chassis: cid })}
                      className={`rounded-lg border p-3.5 text-left transition-colors ${
                        selected
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-800 bg-[#131720] hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white">
                          {cp.name}
                        </span>
                        <span className="text-xs font-semibold text-amber-400">
                          {selected ? 'Equipped' : 'Select'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{cp.tagline}</p>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] font-mono-tabular text-slate-300">
                        <div>Speed {cp.baseSpeed}</div>
                        <div>Accel {cp.baseAccel}</div>
                        <div>Grip {Math.round(cp.baseHandling * 100)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};
