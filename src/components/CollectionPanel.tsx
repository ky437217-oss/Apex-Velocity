import React, { useState } from 'react';
import {
  Check,
  Copy,
  Gem,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type { CatalogCar, ChassisId, OwnedCar } from '../shared/types';
import {
  CAR_CATALOG,
  CHASSIS_PRESETS,
  CLONE_CAR_COST,
  CUSTOM_CAR_SLOT_COST,
  MAX_CAR_COLLECTION,
  computeCarStats,
  estimateCarSellValue,
} from '../shared/carSpecs';

interface CollectionPanelProps {
  cars: OwnedCar[];
  activeCarId: string;
  activeChassis: ChassisId;
  credits: number;
  diamonds: number;
  onSelectCar: (id: string) => void;
  onBuyCatalogCar: (catalogCar: CatalogCar) => void;
  onCreateCustomCar: (chassis: ChassisId) => void;
  onCloneCar: (id: string) => void;
  onRenameCar: (id: string, nickname: string) => void;
  onSellCar: (id: string) => void;
}

type CollectionSubTab = 'garage' | 'catalog';
type CatalogFilter = 'all' | ChassisId;

export const CollectionPanel: React.FC<CollectionPanelProps> = ({
  cars,
  activeCarId,
  activeChassis,
  credits,
  diamonds,
  onSelectCar,
  onBuyCatalogCar,
  onCreateCustomCar,
  onCloneCar,
  onRenameCar,
  onSellCar,
}) => {
  const [subTab, setSubTab] = useState<CollectionSubTab>('garage');
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);

  const isFull = cars.length >= MAX_CAR_COLLECTION;
  const capacityPct = Math.min(100, Math.round((cars.length / MAX_CAR_COLLECTION) * 100));

  const filteredCatalog =
    catalogFilter === 'all'
      ? CAR_CATALOG
      : CAR_CATALOG.filter((item) => item.config.chassis === catalogFilter);

  const beginRename = (car: OwnedCar) => {
    setEditingId(car.id);
    setDraftName(car.nickname);
  };

  const commitRename = (id: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenameCar(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <div className="mt-3.5">
      {/* Header Bar: Sub-tabs + 30-Slot Capacity + Quick Custom Add */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSubTab('garage')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'garage'
                ? 'bg-slate-100 text-slate-950'
                : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
            }`}
          >
            My Garage ({cars.length}/{MAX_CAR_COLLECTION})
          </button>
          <button
            onClick={() => setSubTab('catalog')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'catalog'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>30-Car Dealership</span>
          </button>

          {subTab === 'catalog' && (
            <div className="ml-1 flex items-center gap-1 rounded-md bg-[#131720] p-0.5">
              {(
                [
                  ['all', 'All (30)'],
                  ['coupe', 'Coupe'],
                  ['gt', 'GT-R'],
                  ['interceptor', 'V10'],
                ] as Array<[CatalogFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setCatalogFilter(key)}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    catalogFilter === key
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Slots</span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all ${
                  isFull ? 'bg-rose-500' : 'bg-amber-400'
                }`}
                style={{ width: `${capacityPct}%` }}
              />
            </div>
            <span
              className={`font-mono-tabular text-[11px] font-bold ${
                isFull ? 'text-rose-400' : 'text-slate-300'
              }`}
            >
              {cars.length}/{MAX_CAR_COLLECTION}
            </span>
          </div>

          <button
            disabled={isFull || credits < CUSTOM_CAR_SLOT_COST}
            onClick={() => onCreateCustomCar(activeChassis)}
            className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {isFull
                ? 'Garage Full (30/30)'
                : `New Custom · ${CUSTOM_CAR_SLOT_COST.toLocaleString()} CR`}
            </span>
          </button>
        </div>
      </div>

      {/* View 1: Owned Garage Collection */}
      {subTab === 'garage' && (
        <div className="grid max-h-[215px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {cars.map((car) => {
            const isActive = car.id === activeCarId;
            const stats = computeCarStats(car.config);
            const preset = CHASSIS_PRESETS[car.config.chassis];
            const sellValue = estimateCarSellValue(car.config);
            const isEditing = editingId === car.id;
            const isConfirmingSell = confirmSellId === car.id;

            return (
              <div
                key={car.id}
                className={`flex flex-col justify-between rounded-lg border p-3 transition-colors ${
                  isActive
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-slate-800 bg-[#131720] hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex h-7 w-7 shrink-0 overflow-hidden rounded border border-slate-700">
                        <span
                          className="h-full w-4"
                          style={{ backgroundColor: car.config.paintColor }}
                        />
                        <span
                          className="h-full w-3"
                          style={{ backgroundColor: car.config.accentColor }}
                        />
                      </div>
                      <div className="min-w-0">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(car.id);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              maxLength={24}
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onBlur={() => commitRename(car.id)}
                              className="w-32 rounded border border-amber-500 bg-[#0B0D11] px-1.5 py-0.5 text-xs font-semibold text-white focus:outline-none"
                            />
                          </form>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-white">
                              {car.nickname}
                            </span>
                            <button
                              type="button"
                              title="Rename car"
                              onClick={() => beginRename(car)}
                              className="text-slate-500 hover:text-slate-200 transition-colors shrink-0"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400">
                          {preset.name} · #{car.config.carNumber}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-xs font-bold text-amber-400">
                        PI {stats.overallRating}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-400">
                        {stats.topSpeedKmh} km/h
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-slate-800/80 pt-2.5">
                  <button
                    disabled={isActive}
                    onClick={() => {
                      setConfirmSellId(null);
                      onSelectCar(car.id);
                    }}
                    className={`flex-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isActive
                        ? 'bg-amber-500/20 text-amber-300 cursor-default'
                        : 'bg-slate-100 text-slate-950 hover:bg-white'
                    }`}
                  >
                    {isActive ? 'Equipped' : 'Drive'}
                  </button>

                  <button
                    type="button"
                    title={
                      isFull
                        ? 'Garage full (30/30)'
                        : `Clone build (${CLONE_CAR_COST.toLocaleString()} CR)`
                    }
                    disabled={isFull || credits < CLONE_CAR_COST}
                    onClick={() => onCloneCar(car.id)}
                    className="flex items-center gap-1 rounded border border-slate-700 bg-[#0B0D11] px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Clone</span>
                  </button>

                  <button
                    type="button"
                    disabled={cars.length <= 1}
                    title={
                      cars.length <= 1
                        ? 'Keep at least 1 car in garage'
                        : `Sell for +${sellValue.toLocaleString()} CR`
                    }
                    onClick={() => {
                      if (isConfirmingSell) {
                        setConfirmSellId(null);
                        onSellCar(car.id);
                      } else {
                        setConfirmSellId(car.id);
                      }
                    }}
                    onMouseLeave={() => {
                      if (isConfirmingSell) setConfirmSellId(null);
                    }}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      isConfirmingSell
                        ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                        : 'border-slate-700 bg-[#0B0D11] text-slate-300 hover:border-rose-500/60 hover:text-rose-300'
                    }`}
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{isConfirmingSell ? `+${sellValue}` : 'Sell'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View 2: 30-Car Signature Dealership Catalog */}
      {subTab === 'catalog' && (
        <div className="grid max-h-[215px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCatalog.map((item) => {
            const stats = computeCarStats(item.config);
            const preset = CHASSIS_PRESETS[item.config.chassis];
            const alreadyOwned = cars.some((c) => c.catalogId === item.id);
            const needDiamonds = item.priceDiamonds ?? 0;
            const canAfford =
              credits >= item.priceCredits && diamonds >= needDiamonds;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#131720] p-3 hover:border-slate-700 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex h-7 w-7 shrink-0 overflow-hidden rounded border border-slate-700">
                        <span
                          className="h-full w-4"
                          style={{ backgroundColor: item.config.paintColor }}
                        />
                        <span
                          className="h-full w-3"
                          style={{ backgroundColor: item.config.accentColor }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {preset.name} · {item.series}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-xs font-bold text-amber-400">
                        PI {stats.overallRating}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-400">
                        {stats.topSpeedKmh} km/h
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                  {alreadyOwned ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                      <Check className="h-3 w-3" />
                      <span>In Garage</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      #{item.config.carNumber} · {item.config.paintFinish}
                    </span>
                  )}

                  <button
                    disabled={isFull || !canAfford}
                    onClick={() => onBuyCatalogCar(item)}
                    className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      isFull
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : canAfford
                          ? needDiamonds > 0
                            ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span>
                      {isFull
                        ? 'Full (30/30)'
                        : `${item.priceCredits.toLocaleString()} CR`}
                    </span>
                    {!isFull && needDiamonds > 0 && (
                      <span className="flex items-center gap-0.5 font-mono-tabular">
                        + <Gem className="h-3 w-3" /> {needDiamonds}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
