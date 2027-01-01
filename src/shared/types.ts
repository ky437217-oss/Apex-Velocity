export type ChassisId = 'coupe' | 'gt' | 'interceptor';
export type PaintFinish = 'gloss' | 'metallic' | 'pearl' | 'matte';
export type LiveryStyle = 'none' | 'center_stripe' | 'twin_stripe' | 'apex_number';
export type RimFinish = 'alloy' | 'bronze' | 'carbon' | 'gold';
export type UnderglowStyle = 'none' | 'cyan' | 'amber' | 'emerald' | 'crimson';
export type TrackId = 'solaris_gp' | 'neon_harbor';
export type UpgradeKey = 'engine' | 'turbo' | 'tires' | 'aero' | 'transmission';

export interface UpgradeLevels {
  engine: number; // 1..6 (6 = Diamond Overclock)
  turbo: number; // 1..6
  tires: number; // 1..6
  aero: number; // 1..6
  transmission: number; // 1..6
}

export interface CarConfig {
  chassis: ChassisId;
  paintColor: string;
  accentColor: string;
  paintFinish: PaintFinish;
  flakeIntensity: number; // 0..1.5 clearcoat flake density/sparkle
  livery: LiveryStyle;
  rimFinish: RimFinish;
  underglow: UnderglowStyle;
  carNumber: number;
  upgrades: UpgradeLevels;
}

export interface ComputedCarStats {
  topSpeedKmh: number;
  maxSpeedUnits: number; // world units / sec
  acceleration: number;
  handling: number;
  grip: number;
  nitroPower: number;
  nitroCapacity: number;
  nitroRecharge: number;
  downforce: number;
  overallRating: number;
}

export interface OwnedCar {
  id: string;
  nickname: string;
  catalogId?: string;
  createdAt: number;
  config: CarConfig;
}

export interface CatalogCar {
  id: string;
  name: string;
  series: string;
  priceCredits: number;
  priceDiamonds?: number;
  config: CarConfig;
}

export interface PlayerProfile {
  id: string;
  name: string;
  credits: number;
  coins: number;
  diamonds: number;
  wins: number;
  races: number;
  car: CarConfig;
}

export type RoomStatus = 'LOBBY' | 'COUNTDOWN' | 'RACING' | 'FINISHED';

export interface RoomPlayer {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  car: CarConfig;
  gridIndex: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

export interface RoomSummary {
  id: string;
  code: string;
  name: string;
  trackId: TrackId;
  laps: number;
  maxPlayers: number;
  playerCount: number;
  status: RoomStatus;
  fillBots: boolean;
  hostName: string;
}

export interface RoomState {
  id: string;
  code: string;
  name: string;
  trackId: TrackId;
  laps: number;
  maxPlayers: number;
  fillBots: boolean;
  hostId: string;
  status: RoomStatus;
  countdownRemaining: number;
  raceStartTime: number | null;
  players: RoomPlayer[];
  chat: ChatMessage[];
}

export interface RacerTelemetry {
  id: string;
  name: string;
  isBot: boolean;
  car: CarConfig;
  x: number;
  z: number;
  rotY: number;
  speed: number;
  steerAngle: number;
  lap: number;
  progress: number; // 0..1 along spline
  totalProgress: number;
  boosting: boolean;
  drifting: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  rank: number;
}

export interface RaceResultEntry {
  id: string;
  name: string;
  isBot: boolean;
  rank: number;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  creditsEarned: number;
  diamondsEarned: number;
  coinsCollected?: number;
  diamondsCollected?: number;
  chassis: ChassisId;
}

export interface LapRecord {
  id: string;
  driverName: string;
  trackId: TrackId;
  chassis: ChassisId;
  lapTimeMs: number;
  date: string;
}
