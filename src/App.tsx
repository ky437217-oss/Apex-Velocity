import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flag, Trophy, Play } from 'lucide-react';
import type {
  CarConfig,
  CatalogCar,
  ChassisId,
  LapRecord,
  OwnedCar,
  RaceResultEntry,
  RacerTelemetry,
  RoomState,
  RoomSummary,
  TrackId,
  UnderglowStyle,
  UpgradeKey,
} from './shared/types';
import {
  CHASSIS_PRESETS,
  CLONE_CAR_COST,
  COIN_CREDIT_VALUE,
  CUSTOM_CAR_SLOT_COST,
  DEFAULT_CAR_CONFIG,
  DIAMOND_CREDIT_VALUE,
  DIAMOND_EXCHANGE_CR,
  MAX_CAR_COLLECTION,
  TRACKS,
  UNDERGLOW_OPTIONS,
  UPGRADE_SPECS,
  estimateCarSellValue,
  sanitizeCarConfig,
} from './shared/carSpecs';
import { GameCanvas, type CameraMode, type HudSnapshot } from './components/GameCanvas';
import { HomePage } from './components/HomePage';
import { GarageDock } from './components/GarageDock';
import { MultiplayerPanel } from './components/MultiplayerPanel';
import { RaceHud, formatLapTime } from './components/RaceHud';
import { RaceSummaryModal } from './components/RaceSummaryModal';
import { RaceSoundEngine } from './game/soundEngine';
import type { DriverInput } from './game/raceEngine';

type AppTab = 'home' | 'garage' | 'multiplayer' | 'solo' | 'records';

const STORAGE_KEY = 'apex_velocity_profile_v1';

interface StoredProfile {
  name: string;
  credits: number;
  coins: number;
  diamonds: number;
  unlockedUnderglows: UnderglowStyle[];
  wins: number;
  races: number;
  activeCarId: string;
  cars: OwnedCar[];
}

function createOwnedCarId(): string {
  return `car_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createStarterCar(config: CarConfig): OwnedCar {
  const preset = CHASSIS_PRESETS[config.chassis] || CHASSIS_PRESETS.coupe;
  return {
    id: 'starter_car_1',
    nickname: preset.name,
    createdAt: Date.now(),
    config,
  };
}

function sanitizeOwnedCars(rawCars: unknown, fallbackCar: unknown): OwnedCar[] {
  if (Array.isArray(rawCars) && rawCars.length > 0) {
    const out: OwnedCar[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < rawCars.length && out.length < MAX_CAR_COLLECTION; i++) {
      const item = rawCars[i] as Partial<OwnedCar> | null;
      if (!item || typeof item !== 'object') continue;
      const cfg = sanitizeCarConfig(item.config);
      let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `car_${i + 1}`;
      while (seen.has(id)) id = `${id}_${i}`;
      seen.add(id);
      const preset = CHASSIS_PRESETS[cfg.chassis] || CHASSIS_PRESETS.coupe;
      const nickname =
        typeof item.nickname === 'string' && item.nickname.trim()
          ? item.nickname.trim().slice(0, 24)
          : preset.name;
      out.push({
        id,
        nickname,
        catalogId: typeof item.catalogId === 'string' ? item.catalogId : undefined,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        config: cfg,
      });
    }
    if (out.length > 0) return out;
  }
  return [createStarterCar(sanitizeCarConfig(fallbackCar))];
}

function loadProfile(): StoredProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const cars = sanitizeOwnedCars(parsed.cars, parsed.car);
      const activeId =
        typeof parsed.activeCarId === 'string' &&
        cars.some((c) => c.id === parsed.activeCarId)
          ? parsed.activeCarId
          : cars[0].id;
      return {
        name:
          typeof parsed.name === 'string' && parsed.name.trim()
            ? parsed.name.trim().slice(0, 18)
            : 'Apex Driver',
        credits:
          typeof parsed.credits === 'number' && Number.isFinite(parsed.credits)
            ? Math.max(0, Math.round(parsed.credits))
            : 2500,
        coins:
          typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)
            ? Math.max(0, Math.round(parsed.coins))
            : 0,
        diamonds:
          typeof parsed.diamonds === 'number' && Number.isFinite(parsed.diamonds)
            ? Math.max(0, Math.round(parsed.diamonds))
            : 10,
        unlockedUnderglows: Array.isArray(parsed.unlockedUnderglows)
          ? parsed.unlockedUnderglows
          : ['none'],
        wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
        races: typeof parsed.races === 'number' ? parsed.races : 0,
        activeCarId: activeId,
        cars,
      };
    }
  } catch {
    // fallback
  }
  const starter = createStarterCar({ ...DEFAULT_CAR_CONFIG, upgrades: { ...DEFAULT_CAR_CONFIG.upgrades } });
  return {
    name: 'Apex Driver',
    credits: 2500,
    coins: 0,
    diamonds: 10,
    unlockedUnderglows: ['none'],
    wins: 0,
    races: 0,
    activeCarId: starter.id,
    cars: [starter],
  };
}

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  gear: 1,
  nitroPct: 100,
  boosting: false,
  drifting: false,
  lap: 1,
  totalLaps: 3,
  rank: 1,
  totalRacers: 1,
  currentLapMs: 0,
  bestLapMs: null,
  offTrack: false,
  boostPadActive: false,
  finished: false,
  coinsCollected: 0,
  diamondsCollected: 0,
  lastPickupKind: null,
  lastPickupSeq: 0,
  racers: [],
};

export default function App() {
  const [profile, setProfile] = useState<StoredProfile>(loadProfile);
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  const activeOwnedCar = useMemo(
    () =>
      profile.cars.find((c) => c.id === profile.activeCarId) ?? profile.cars[0],
    [profile.cars, profile.activeCarId]
  );
  const activeCarConfig = activeOwnedCar.config;
  const [inRace, setInRace] = useState(false);

  // Solo setup state
  const [soloTrackId, setSoloTrackId] = useState<TrackId>('solaris_gp');
  const [soloLaps, setSoloLaps] = useState<number>(3);

  // Race runtime state
  const [raceTrackId, setRaceTrackId] = useState<TrackId>('solaris_gp');
  const [raceLaps, setRaceLaps] = useState<number>(3);
  const [isMultiplayerRace, setIsMultiplayerRace] = useState(false);
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [raceActive, setRaceActive] = useState(false);
  const [raceResults, setRaceResults] = useState<RaceResultEntry[] | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [muted, setMuted] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  // Multiplayer WebSocket state
  const [wsConnected, setWsConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string>('local-driver');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<RoomState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  // Records state
  const [recordsTrack, setRecordsTrack] = useState<TrackId>('solaris_gp');
  const [records, setRecords] = useState<LapRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const remoteRacersRef = useRef<RacerTelemetry[]>([]);
  const touchInputRef = useRef<Partial<DriverInput>>({});
  const soundEngine = useMemo(() => new RaceSoundEngine(), []);
  const soloCountdownTimerRef = useRef<number | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const activeCarRef = useRef(activeCarConfig);
  activeCarRef.current = activeCarConfig;
  const playerIdRef = useRef(playerId);
  playerIdRef.current = playerId;
  const sessionPickupsRef = useRef({ coins: 0, diamonds: 0 });

  // Persist profile to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage quota errors
    }
  }, [profile]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (soloCountdownTimerRef.current) clearInterval(soloCountdownTimerRef.current);
      soundEngine.dispose();
    };
  }, [soundEngine]);

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = await res.json();
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
      }
    } catch {
      // ignore fetch transient error
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const fetchRecords = useCallback(async (track: TrackId) => {
    setLoadingRecords(true);
    try {
      const res = await fetch(`/api/leaderboard?track=${track}`);
      if (res.ok) {
        const data = await res.json();
        setRecords(Array.isArray(data.records) ? data.records : []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'multiplayer' && !currentRoom) {
      fetchRooms();
    } else if (activeTab === 'records') {
      fetchRecords(recordsTrack);
    }
  }, [activeTab, currentRoom, recordsTrack, fetchRooms, fetchRecords]);

  // Persistent WebSocket Connection with Auto-Reconnect
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;

    function connect() {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setMpError(null);
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const type = msg.type;
        if (type === 'session:init' && typeof msg.playerId === 'string') {
          playerIdRef.current = msg.playerId;
          setPlayerId(msg.playerId);
        } else if (type === 'room:joined' || type === 'room:state') {
          const room = msg.room as RoomState;
          setCurrentRoom(room);
          setMpError(null);
          if (room.status === 'COUNTDOWN') {
            setRaceTrackId(room.trackId);
            setRaceLaps(room.laps);
            setIsMultiplayerRace(true);
            setRaceResults(null);
            setRaceActive(false);
            setCountdownRemaining(room.countdownRemaining || 3);
            sessionPickupsRef.current = { coins: 0, diamonds: 0 };
            remoteRacersRef.current = [];
            setInRace(true);
            soundEngine.resume();
            soundEngine.playCountdownBeep(false);
          } else if (room.status === 'LOBBY') {
            setInRace(false);
            setRaceActive(false);
            setRaceResults(null);
          }
        } else if (type === 'room:left') {
          setCurrentRoom(null);
          setInRace(false);
          setRaceActive(false);
        } else if (type === 'race:countdown') {
          const rem = Number(msg.remaining || 0);
          setCountdownRemaining(rem);
          soundEngine.playCountdownBeep(false);
        } else if (type === 'race:start') {
          setCountdownRemaining(0);
          setRaceActive(true);
          soundEngine.playCountdownBeep(true);
        } else if (type === 'race:tick') {
          if (Array.isArray(msg.racers)) {
            remoteRacersRef.current = msg.racers as RacerTelemetry[];
          }
        } else if (type === 'race:finished') {
          const rawResults = (msg.results || []) as RaceResultEntry[];
          const results = rawResults.map((r) =>
            r.id === playerIdRef.current
              ? {
                  ...r,
                  coinsCollected: sessionPickupsRef.current.coins,
                  diamondsCollected: sessionPickupsRef.current.diamonds,
                }
              : r
          );
          const room = msg.room as RoomState | undefined;
          if (room) setCurrentRoom(room);
          setRaceActive(false);
          setRaceResults(results);
          soundEngine.silenceContinuous();

          const mine = results.find((r) => r.id === playerIdRef.current);
          if (mine) {
            setProfile((prev) => ({
              ...prev,
              credits: prev.credits + mine.creditsEarned,
              diamonds: prev.diamonds + (mine.diamondsEarned || 0),
              wins: prev.wins + (mine.rank === 1 ? 1 : 0),
              races: prev.races + 1,
            }));
          }
        } else if (type === 'error' && typeof msg.message === 'string') {
          setMpError(msg.message);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    }

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [soundEngine]);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // Keyboard shortcuts during race (C camera, M mute, R recover)
  useEffect(() => {
    if (!inRace) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyC') {
        setCameraMode((prev) =>
          prev === 'chase' ? 'far' : prev === 'far' ? 'hood' : 'chase'
        );
      } else if (e.code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          soundEngine.setMuted(next);
          return next;
        });
      } else if (e.code === 'KeyR') {
        setResetSignal((s) => s + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inRace, soundEngine]);

  // Garage actions
  const handlePurchaseUpgrade = (key: UpgradeKey) => {
    const spec = UPGRADE_SPECS.find((s) => s.key === key);
    if (!spec) return;
    const lv = activeCarConfig.upgrades[key];
    if (lv >= spec.maxLevel) return;

    const isDiamondStage = lv === 5;
    if (isDiamondStage) {
      if (profile.diamonds < spec.diamondOverclockCost) return;
    } else {
      const cost = spec.costs[lv - 1];
      if (profile.credits < cost) return;
    }

    soundEngine.playUpgradeClick();
    const updatedCar: CarConfig = {
      ...activeCarConfig,
      upgrades: {
        ...activeCarConfig.upgrades,
        [key]: lv + 1,
      },
    };
    setProfile((prev) => ({
      ...prev,
      credits: isDiamondStage ? prev.credits : prev.credits - spec.costs[lv - 1],
      diamonds: isDiamondStage ? prev.diamonds - spec.diamondOverclockCost : prev.diamonds,
      cars: prev.cars.map((c) =>
        c.id === activeOwnedCar.id ? { ...c, config: updatedCar } : c
      ),
    }));
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: updatedCar });
    }
  };

  const handleSelectUnderglow = (style: UnderglowStyle) => {
    const opt = UNDERGLOW_OPTIONS.find((u) => u.id === style);
    if (!opt) return;
    const alreadyOwned =
      style === 'none' || profile.unlockedUnderglows.includes(style);
    if (!alreadyOwned && profile.diamonds < opt.diamondCost) return;

    soundEngine.playUpgradeClick();
    const updatedCar = sanitizeCarConfig({ ...activeCarConfig, underglow: style });
    setProfile((prev) => ({
      ...prev,
      diamonds: alreadyOwned ? prev.diamonds : prev.diamonds - opt.diamondCost,
      unlockedUnderglows: alreadyOwned
        ? prev.unlockedUnderglows
        : [...prev.unlockedUnderglows, style],
      cars: prev.cars.map((c) =>
        c.id === activeOwnedCar.id ? { ...c, config: updatedCar } : c
      ),
    }));
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: updatedCar });
    }
  };

  const handleExchangeDiamond = () => {
    if (profile.diamonds < 1) return;
    soundEngine.playPickup('coin');
    setProfile((prev) => ({
      ...prev,
      diamonds: prev.diamonds - 1,
      credits: prev.credits + DIAMOND_EXCHANGE_CR,
    }));
  };

  const handleUpdateCar = (patch: Partial<CarConfig>) => {
    soundEngine.playTone(480, 0.06, 'sine', 0.05);
    const updatedCar = sanitizeCarConfig({ ...activeCarConfig, ...patch });
    setProfile((prev) => ({
      ...prev,
      cars: prev.cars.map((c) =>
        c.id === activeOwnedCar.id ? { ...c, config: updatedCar } : c
      ),
    }));
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: updatedCar });
    }
  };

  const handleResetVisuals = () => {
    handleUpdateCar({
      paintColor: DEFAULT_CAR_CONFIG.paintColor,
      accentColor: DEFAULT_CAR_CONFIG.accentColor,
      paintFinish: DEFAULT_CAR_CONFIG.paintFinish,
      flakeIntensity: DEFAULT_CAR_CONFIG.flakeIntensity,
      livery: DEFAULT_CAR_CONFIG.livery,
      rimFinish: DEFAULT_CAR_CONFIG.rimFinish,
      underglow: 'none',
      carNumber: DEFAULT_CAR_CONFIG.carNumber,
    });
  };

  const handleSelectCar = (id: string) => {
    const target = profile.cars.find((c) => c.id === id);
    if (!target) return;
    soundEngine.playTone(540, 0.08, 'triangle', 0.06);
    setProfile((prev) => ({ ...prev, activeCarId: id }));
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: target.config });
    }
  };

  const handleBuyCatalogCar = (catalogCar: CatalogCar) => {
    if (profile.cars.length >= MAX_CAR_COLLECTION) return;
    const diamondCost = catalogCar.priceDiamonds ?? 0;
    if (profile.credits < catalogCar.priceCredits || profile.diamonds < diamondCost) {
      return;
    }

    soundEngine.playUpgradeClick();
    const newCar: OwnedCar = {
      id: createOwnedCarId(),
      nickname: catalogCar.name,
      catalogId: catalogCar.id,
      createdAt: Date.now(),
      config: sanitizeCarConfig({
        ...catalogCar.config,
        upgrades: { ...catalogCar.config.upgrades },
      }),
    };
    setProfile((prev) => {
      if (prev.cars.length >= MAX_CAR_COLLECTION) return prev;
      return {
        ...prev,
        credits: prev.credits - catalogCar.priceCredits,
        diamonds: prev.diamonds - diamondCost,
        activeCarId: newCar.id,
        cars: [...prev.cars, newCar],
      };
    });
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: newCar.config });
    }
  };

  const handleCreateCustomCar = (chassis: ChassisId) => {
    if (profile.cars.length >= MAX_CAR_COLLECTION) return;
    if (profile.credits < CUSTOM_CAR_SLOT_COST) return;

    soundEngine.playUpgradeClick();
    const preset = CHASSIS_PRESETS[chassis] || CHASSIS_PRESETS.coupe;
    const newCar: OwnedCar = {
      id: createOwnedCarId(),
      nickname: `${preset.name} #${profile.cars.length + 1}`.slice(0, 24),
      createdAt: Date.now(),
      config: sanitizeCarConfig({
        ...DEFAULT_CAR_CONFIG,
        chassis,
        carNumber: Math.min(99, profile.cars.length + 1),
        upgrades: { ...DEFAULT_CAR_CONFIG.upgrades },
      }),
    };
    setProfile((prev) => {
      if (prev.cars.length >= MAX_CAR_COLLECTION) return prev;
      return {
        ...prev,
        credits: prev.credits - CUSTOM_CAR_SLOT_COST,
        activeCarId: newCar.id,
        cars: [...prev.cars, newCar],
      };
    });
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: newCar.config });
    }
  };

  const handleCloneCar = (id: string) => {
    if (profile.cars.length >= MAX_CAR_COLLECTION) return;
    if (profile.credits < CLONE_CAR_COST) return;
    const src = profile.cars.find((c) => c.id === id);
    if (!src) return;

    soundEngine.playUpgradeClick();
    const clone: OwnedCar = {
      id: createOwnedCarId(),
      nickname: `${src.nickname} Spec`.slice(0, 24),
      catalogId: src.catalogId,
      createdAt: Date.now(),
      config: sanitizeCarConfig({
        ...src.config,
        upgrades: { ...src.config.upgrades },
      }),
    };
    setProfile((prev) => {
      if (prev.cars.length >= MAX_CAR_COLLECTION) return prev;
      return {
        ...prev,
        credits: prev.credits - CLONE_CAR_COST,
        activeCarId: clone.id,
        cars: [...prev.cars, clone],
      };
    });
    if (currentRoom) {
      sendWs({ type: 'room:update_car', car: clone.config });
    }
  };

  const handleRenameCar = (id: string, nickname: string) => {
    const clean = nickname.trim().slice(0, 24);
    if (!clean) return;
    setProfile((prev) => ({
      ...prev,
      cars: prev.cars.map((c) => (c.id === id ? { ...c, nickname: clean } : c)),
    }));
  };

  const handleSellCar = (id: string) => {
    if (profile.cars.length <= 1) return;
    const target = profile.cars.find((c) => c.id === id);
    if (!target) return;

    soundEngine.playPickup('coin');
    const refund = estimateCarSellValue(target.config);
    const remaining = profile.cars.filter((c) => c.id !== id);
    const nextActive =
      profile.activeCarId === id ? remaining[0] : activeOwnedCar;

    setProfile((prev) => ({
      ...prev,
      credits: prev.credits + refund,
      activeCarId: nextActive.id,
      cars: prev.cars.filter((c) => c.id !== id),
    }));
    if (currentRoom && profile.activeCarId === id) {
      sendWs({ type: 'room:update_car', car: nextActive.config });
    }
  };

  // Start Solo Race
  const startSoloRace = (track: TrackId, laps: number) => {
    if (soloCountdownTimerRef.current) {
      clearInterval(soloCountdownTimerRef.current);
      soloCountdownTimerRef.current = null;
    }
    soundEngine.resume();
    sessionPickupsRef.current = { coins: 0, diamonds: 0 };
    setRaceTrackId(track);
    setRaceLaps(laps);
    setIsMultiplayerRace(false);
    setRaceResults(null);
    setHud(INITIAL_HUD);
    setRaceActive(false);
    setCountdownRemaining(3);
    setInRace(true);

    let rem = 3;
    soundEngine.playCountdownBeep(false);
    soloCountdownTimerRef.current = window.setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        if (soloCountdownTimerRef.current) {
          clearInterval(soloCountdownTimerRef.current);
          soloCountdownTimerRef.current = null;
        }
        setCountdownRemaining(0);
        setRaceActive(true);
        soundEngine.playCountdownBeep(true);
      } else {
        setCountdownRemaining(rem);
        soundEngine.playCountdownBeep(false);
      }
    }, 1000);
  };

  const handlePickup = useCallback((kind: 'coin' | 'diamond') => {
    if (kind === 'coin') {
      sessionPickupsRef.current.coins += 1;
      setProfile((prev) => ({
        ...prev,
        coins: prev.coins + 1,
        credits: prev.credits + COIN_CREDIT_VALUE,
      }));
    } else {
      sessionPickupsRef.current.diamonds += 1;
      setProfile((prev) => ({
        ...prev,
        diamonds: prev.diamonds + 1,
        credits: prev.credits + DIAMOND_CREDIT_VALUE,
      }));
    }
  }, []);

  const handleSoloRaceFinished = useCallback(
    (racers: RacerTelemetry[], pickups: { coins: number; diamonds: number }) => {
      setRaceActive(false);
      const results: RaceResultEntry[] = racers.map((r) => {
        const reward =
          r.isBot
            ? 0
            : r.rank === 1
              ? 1000
              : r.rank === 2
                ? 700
                : r.rank === 3
                  ? 480
                  : 300;
        const diamondsEarned = r.isBot ? 0 : r.rank === 1 ? 2 : r.rank <= 3 ? 1 : 0;
        return {
          id: r.id,
          name: r.name,
          isBot: r.isBot,
          rank: r.rank,
          finishTimeMs: r.finishTimeMs,
          bestLapMs: r.bestLapMs,
          creditsEarned: reward,
          diamondsEarned,
          coinsCollected: r.id === playerId ? pickups.coins : undefined,
          diamondsCollected: r.id === playerId ? pickups.diamonds : undefined,
          chassis: r.car.chassis,
        };
      });

      const mine = results.find((r) => r.id === playerId);
      if (mine) {
        setProfile((prev) => ({
          ...prev,
          credits: prev.credits + mine.creditsEarned,
          diamonds: prev.diamonds + mine.diamondsEarned,
          wins: prev.wins + (mine.rank === 1 ? 1 : 0),
          races: prev.races + 1,
        }));
        if (mine.bestLapMs) {
          fetch('/api/leaderboard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              driverName: profileRef.current.name,
              trackId: raceTrackId,
              chassis: activeCarRef.current.chassis,
              lapTimeMs: mine.bestLapMs,
            }),
          }).catch(() => {});
        }
      }
      setRaceResults(results);
    },
    [playerId, raceTrackId]
  );

  const handleSendTelemetry = useCallback(
    (player: RacerTelemetry, bots: RacerTelemetry[]) => {
      sendWs({
        type: 'race:telemetry',
        x: player.x,
        z: player.z,
        rotY: player.rotY,
        speed: player.speed,
        steerAngle: player.steerAngle,
        lap: player.lap,
        progress: player.progress,
        finished: player.finished,
        finishTimeMs: player.finishTimeMs,
        bestLapMs: player.bestLapMs,
        boosting: player.boosting,
        drifting: player.drifting,
        bots: bots.map((b) => ({
          id: b.id,
          name: b.name,
          car: b.car,
          x: b.x,
          z: b.z,
          rotY: b.rotY,
          speed: b.speed,
          steerAngle: b.steerAngle,
          lap: b.lap,
          progress: b.progress,
          totalProgress: b.totalProgress,
          boosting: b.boosting,
          drifting: b.drifting,
          finished: b.finished,
        })),
      });
    },
    [sendWs]
  );

  const handleLeaveRace = () => {
    if (soloCountdownTimerRef.current) {
      clearInterval(soloCountdownTimerRef.current);
      soloCountdownTimerRef.current = null;
    }
    soundEngine.silenceContinuous();
    setInRace(false);
    setRaceActive(false);
    setRaceResults(null);
    if (isMultiplayerRace && currentRoom) {
      sendWs({ type: 'room:leave' });
      setCurrentRoom(null);
    }
  };

  const myGridIndex = useMemo(() => {
    if (!isMultiplayerRace || !currentRoom) return 0;
    const found = currentRoom.players.find((p) => p.id === playerId);
    return found ? found.gridIndex : 0;
  }, [isMultiplayerRace, currentRoom, playerId]);

  const isHost = Boolean(currentRoom && currentRoom.hostId === playerId);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0D11] text-slate-100">
      {/* Persistent 3D WebGL Viewport */}
      <GameCanvas
        mode={inRace ? 'race' : 'garage'}
        carConfig={activeCarConfig}
        trackId={inRace ? raceTrackId : soloTrackId}
        totalLaps={raceLaps}
        playerId={playerId}
        playerName={profile.name}
        raceActive={raceActive}
        isMultiplayer={isMultiplayerRace}
        isHost={isHost}
        playerGridIndex={myGridIndex}
        fillBots={isMultiplayerRace ? Boolean(currentRoom?.fillBots) : true}
        remoteRacersRef={remoteRacersRef}
        cameraMode={cameraMode}
        touchInputRef={touchInputRef}
        resetSignal={resetSignal}
        soundEngine={soundEngine}
        onHudUpdate={setHud}
        onSendTelemetry={handleSendTelemetry}
        onPickup={handlePickup}
        onSoloRaceFinished={handleSoloRaceFinished}
      />

      {/* Pre-Race Navigation Header (3-Zone Top Bar Contract) */}
      {!inRace && (
        <header className="pointer-events-auto fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between gap-8 border-b border-slate-800/90 bg-[#0B0D11]/95 px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('home');
            }}
            className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Apex Velocity
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
            {(
              [
                ['home', 'Home'],
                ['garage', 'Garage'],
                ['multiplayer', 'Multiplayer'],
                ['solo', 'Solo Race'],
                ['records', 'Records'],
              ] as Array<[AppTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === id
                    ? 'text-amber-400 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
                {activeTab === id && (
                  <span className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-amber-400" />
                )}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              onClick={() => startSoloRace(soloTrackId, soloLaps)}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              Quick Race
            </button>
          </div>
        </header>
      )}

      {/* Home Landing Showroom */}
      {!inRace && activeTab === 'home' && (
        <HomePage
          driverName={profile.name}
          car={activeCarConfig}
          carNickname={activeOwnedCar.nickname}
          fleetCount={profile.cars.length}
          credits={profile.credits}
          diamonds={profile.diamonds}
          wins={profile.wins}
          races={profile.races}
          selectedTrackId={soloTrackId}
          onSelectTrack={setSoloTrackId}
          onQuickRace={() => startSoloRace(soloTrackId, soloLaps)}
          onNavigate={(tab) => setActiveTab(tab)}
        />
      )}

      {/* Garage Mode */}
      {!inRace && activeTab === 'garage' && (
        <GarageDock
          car={activeCarConfig}
          cars={profile.cars}
          activeCarId={activeOwnedCar.id}
          activeCarNickname={activeOwnedCar.nickname}
          credits={profile.credits}
          coins={profile.coins}
          diamonds={profile.diamonds}
          unlockedUnderglows={profile.unlockedUnderglows}
          driverName={profile.name}
          onChangeDriverName={(name) =>
            setProfile((prev) => ({ ...prev, name: name.slice(0, 18) }))
          }
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onUpdateCar={handleUpdateCar}
          onSelectUnderglow={handleSelectUnderglow}
          onExchangeDiamond={handleExchangeDiamond}
          onResetCarDefaults={handleResetVisuals}
          onSelectCar={handleSelectCar}
          onBuyCatalogCar={handleBuyCatalogCar}
          onCreateCustomCar={handleCreateCustomCar}
          onCloneCar={handleCloneCar}
          onRenameCar={handleRenameCar}
          onSellCar={handleSellCar}
        />
      )}

      {/* Multiplayer Hub / Lobby */}
      {!inRace && activeTab === 'multiplayer' && (
        <MultiplayerPanel
          wsConnected={wsConnected}
          playerId={playerId}
          playerName={profile.name}
          rooms={rooms}
          loadingRooms={loadingRooms}
          currentRoom={currentRoom}
          errorMsg={mpError}
          onRefreshRooms={fetchRooms}
          onCreateRoom={(params) =>
            sendWs({
              type: 'room:create',
              playerName: profile.name,
              car: activeCarConfig,
              ...params,
            })
          }
          onJoinRoom={(codeOrId) =>
            sendWs({
              type: 'room:join',
              playerName: profile.name,
              car: activeCarConfig,
              codeOrId,
            })
          }
          onLeaveRoom={() => {
            sendWs({ type: 'room:leave' });
            setCurrentRoom(null);
          }}
          onToggleReady={(ready) =>
            sendWs({
              type: 'room:ready',
              ready,
              playerName: profile.name,
              car: activeCarConfig,
            })
          }
          onUpdateRoomConfig={(patch) => sendWs({ type: 'room:config', ...patch })}
          onSendChat={(text) => sendWs({ type: 'room:chat', text })}
          onStartRace={() => sendWs({ type: 'room:start' })}
        />
      )}

      {/* Solo Race Track Selector */}
      {!inRace && activeTab === 'solo' && (
        <div className="pointer-events-auto fixed inset-x-0 top-20 z-10 mx-auto max-w-4xl px-4 sm:px-6">
          <div className="rounded-xl border border-slate-800 bg-[#0B0D11]/95 p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Solo Championship Sprint
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Test your upgraded build against 4 AI rivals and earn Race Credits for your garage.
                </p>
              </div>
              <div className="text-right font-mono-tabular text-xs text-slate-300">
                <div>{profile.wins} Wins · {profile.races} Races</div>
                <div className="text-amber-400 font-bold mt-0.5">
                  {profile.credits.toLocaleString()} CR
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {(['solaris_gp', 'neon_harbor'] as TrackId[]).map((tid) => {
                const tr = TRACKS[tid];
                const selected = soloTrackId === tid;
                return (
                  <button
                    key={tid}
                    onClick={() => setSoloTrackId(tid)}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      selected
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-800 bg-[#131720] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-bold text-white">
                        {tr.name}
                      </span>
                      <span className="text-xs font-medium text-amber-400">
                        {tr.difficulty}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">{tr.location}</div>
                    <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">
                      {tr.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-400">Race Distance:</span>
                {[2, 3, 5].map((l) => (
                  <button
                    key={l}
                    onClick={() => setSoloLaps(l)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      soloLaps === l
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-[#131720] text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {l} Laps
                  </button>
                ))}
              </div>

              <button
                onClick={() => startSoloRace(soloTrackId, soloLaps)}
                className="flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Solo Race</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Track Lap Records Leaderboard */}
      {!inRace && activeTab === 'records' && (
        <div className="pointer-events-auto fixed inset-x-0 top-20 bottom-6 z-10 mx-auto max-w-4xl px-4 sm:px-6 overflow-y-auto">
          <div className="rounded-xl border border-slate-800 bg-[#0B0D11]/95 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-5 w-5 text-amber-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  Official Lap Records
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-[#131720] p-1">
                {(['solaris_gp', 'neon_harbor'] as TrackId[]).map((tid) => (
                  <button
                    key={tid}
                    onClick={() => setRecordsTrack(tid)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      recordsTrack === tid
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {TRACKS[tid].name}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              {loadingRecords ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading track telemetry...
                </div>
              ) : records.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  No lap records recorded for this circuit yet.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-2.5 font-medium">Pos</th>
                      <th className="py-2.5 font-medium">Driver</th>
                      <th className="py-2.5 font-medium">Chassis</th>
                      <th className="py-2.5 text-right font-medium">Best Lap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {records.map((rec, idx) => (
                      <tr key={rec.id} className="hover:bg-slate-800/30">
                        <td className="py-3 font-mono-tabular font-bold text-amber-400 w-14">
                          {idx + 1}
                        </td>
                        <td className="py-3 font-semibold text-white">{rec.driverName}</td>
                        <td className="py-3 text-xs text-slate-400">
                          {CHASSIS_PRESETS[rec.chassis]?.name ?? rec.chassis}
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-bold text-cyan-400">
                          {formatLapTime(rec.lapTimeMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active Race HUD */}
      {inRace && (
        <RaceHud
          hud={hud}
          trackId={raceTrackId}
          playerId={playerId}
          countdownRemaining={countdownRemaining}
          raceActive={raceActive}
          cameraMode={cameraMode}
          muted={muted}
          onCycleCamera={() =>
            setCameraMode((prev) =>
              prev === 'chase' ? 'far' : prev === 'far' ? 'hood' : 'chase'
            )
          }
          onToggleMute={() =>
            setMuted((prev) => {
              const next = !prev;
              soundEngine.setMuted(next);
              return next;
            })
          }
          onResetCar={() => setResetSignal((s) => s + 1)}
          onLeaveRace={handleLeaveRace}
          touchInputRef={touchInputRef}
        />
      )}

      {/* Post-Race Results Overlay */}
      {inRace && raceResults && (
        <RaceSummaryModal
          results={raceResults}
          playerId={playerId}
          isMultiplayer={isMultiplayerRace}
          isHost={isHost}
          onRematch={() => {
            if (isMultiplayerRace) {
              sendWs({ type: 'room:rematch' });
            } else {
              startSoloRace(raceTrackId, raceLaps);
            }
          }}
          onReturnGarage={() => {
            setInRace(false);
            setRaceResults(null);
            setActiveTab('garage');
            if (isMultiplayerRace && currentRoom) {
              sendWs({ type: 'room:leave' });
              setCurrentRoom(null);
            }
          }}
        />
      )}

      {/* Quick corner badge when in Multiplayer Lobby inside Garage */}
      {!inRace && currentRoom && activeTab !== 'multiplayer' && (
        <button
          onClick={() => setActiveTab('multiplayer')}
          className="pointer-events-auto fixed right-6 bottom-6 z-20 flex items-center gap-2 rounded-lg border border-amber-500/50 bg-[#0B0D11]/95 px-4 py-2 text-xs font-semibold text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-colors"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>In Room {currentRoom.code} · Return to Lobby</span>
        </button>
      )}
    </div>
  );
}
