import type {
  CarConfig,
  CatalogCar,
  ChassisId,
  ComputedCarStats,
  LiveryStyle,
  PaintFinish,
  RimFinish,
  TrackId,
  UnderglowStyle,
  UpgradeKey,
  UpgradeLevels,
} from './types';

export const COIN_CREDIT_VALUE = 25;
export const DIAMOND_CREDIT_VALUE = 100;
export const DIAMOND_EXCHANGE_CR = 250;
export const MAX_CAR_COLLECTION = 30;
export const CUSTOM_CAR_SLOT_COST = 1000;
export const CLONE_CAR_COST = 1000;

export interface ChassisPreset {
  id: ChassisId;
  name: string;
  tagline: string;
  baseSpeed: number;
  baseAccel: number;
  baseHandling: number;
  baseNitro: number;
  length: number;
  width: number;
  height: number;
}

export const CHASSIS_PRESETS: Record<ChassisId, ChassisPreset> = {
  coupe: {
    id: 'coupe',
    name: 'Apex V8 Coupe',
    tagline: 'Balanced agility and crisp corner-exit poise',
    baseSpeed: 64,
    baseAccel: 34,
    baseHandling: 1.0,
    baseNitro: 1.0,
    length: 4.5,
    width: 2.05,
    height: 1.18,
  },
  gt: {
    id: 'gt',
    name: 'Solstice GT-R',
    tagline: 'Wide-body aero prototype built for sweeping apexes',
    baseSpeed: 67,
    baseAccel: 32,
    baseHandling: 1.08,
    baseNitro: 1.05,
    length: 4.75,
    width: 2.2,
    height: 1.08,
  },
  interceptor: {
    id: 'interceptor',
    name: 'Valkyrie V10',
    tagline: 'Raw straight-line thrust with heavy twin-turbo torque',
    baseSpeed: 69,
    baseAccel: 36,
    baseHandling: 0.92,
    baseNitro: 1.12,
    length: 4.65,
    width: 2.12,
    height: 1.14,
  },
};

export interface UpgradeSpec {
  key: UpgradeKey;
  label: string;
  partName: string;
  effectSummary: string;
  maxLevel: number;
  costs: number[]; // cost to upgrade FROM level 1->2, 2->3, 3->4, 4->5
  diamondOverclockCost: number; // cost in Diamonds for Lv 5->6 Pro Overclock
}

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'engine',
    label: 'Engine Block',
    partName: 'Forged Pistons & ECU Tune',
    effectSummary: '+Top Speed & Mid-Range Pull',
    maxLevel: 6,
    costs: [450, 850, 1400, 2200],
    diamondOverclockCost: 5,
  },
  {
    key: 'turbo',
    label: 'Twin-Turbo & Nitro',
    partName: 'Variable Boost & N2O Purge',
    effectSummary: '+Boost Power & Faster Recharge',
    maxLevel: 6,
    costs: [400, 800, 1350, 2100],
    diamondOverclockCost: 5,
  },
  {
    key: 'tires',
    label: 'Tires & Suspension',
    partName: 'Semi-Slick Compound & Coilovers',
    effectSummary: '+Corner Grip & Drift Recovery',
    maxLevel: 6,
    costs: [380, 750, 1250, 1950],
    diamondOverclockCost: 4,
  },
  {
    key: 'aero',
    label: 'Aero & Downforce',
    partName: 'Carbon Splitter & GT Wing',
    effectSummary: '+High-Speed Turn Stability',
    maxLevel: 6,
    costs: [350, 700, 1200, 1850],
    diamondOverclockCost: 4,
  },
  {
    key: 'transmission',
    label: 'Gearbox & Chassis',
    partName: '7-Speed Sequential & Carbon Tub',
    effectSummary: '+Launch Acceleration & Shifting',
    maxLevel: 6,
    costs: [420, 820, 1300, 2000],
    diamondOverclockCost: 5,
  },
];

export interface PaintSwatch {
  name: string;
  hex: string;
}

export const PAINT_SWATCHES: PaintSwatch[] = [
  { name: 'Rosso Corsa', hex: '#DC2626' },
  { name: 'Papaya Amber', hex: '#F59E0B' },
  { name: 'Electric Cobalt', hex: '#2563EB' },
  { name: 'Glacier Silver', hex: '#CBD5E1' },
  { name: 'Obsidian Carbon', hex: '#1E293B' },
  { name: 'British Emerald', hex: '#059669' },
  { name: 'Apex Cyan', hex: '#06B6D4' },
  { name: 'Pearl White', hex: '#F8FAFC' },
];

export const ACCENT_SWATCHES: PaintSwatch[] = [
  { name: 'Signal Amber', hex: '#F59E0B' },
  { name: 'Pure White', hex: '#F8FAFC' },
  { name: 'Apex Red', hex: '#EF4444' },
  { name: 'Volt Cyan', hex: '#22D3EE' },
  { name: 'Stealth Black', hex: '#0F172A' },
  { name: 'Acid Lime', hex: '#84CC16' },
];

export const PAINT_FINISHES: Array<{ id: PaintFinish; label: string }> = [
  { id: 'metallic', label: 'Metallic Flake' },
  { id: 'pearl', label: 'Pearl Clearcoat' },
  { id: 'gloss', label: 'Gloss Clearcoat' },
  { id: 'matte', label: 'Satin Matte' },
];

export const LIVERY_STYLES: Array<{ id: LiveryStyle; label: string }> = [
  { id: 'none', label: 'Clean Body' },
  { id: 'center_stripe', label: 'Center GT Stripe' },
  { id: 'twin_stripe', label: 'Twin Le Mans' },
  { id: 'apex_number', label: 'Factory Team' },
];

export const RIM_FINISHES: Array<{ id: RimFinish; label: string; hex: string }> = [
  { id: 'alloy', label: 'Brushed Alloy', hex: '#CBD5E1' },
  { id: 'carbon', label: 'Satin Carbon', hex: '#1E293B' },
  { id: 'bronze', label: 'Forged Bronze', hex: '#B45309' },
  { id: 'gold', label: 'Anodized Gold', hex: '#EAB308' },
];

export const UNDERGLOW_OPTIONS: Array<{
  id: UnderglowStyle;
  label: string;
  hex: string;
  diamondCost: number;
}> = [
  { id: 'none', label: 'Off', hex: '#1E293B', diamondCost: 0 },
  { id: 'cyan', label: 'Ice Diamond', hex: '#22D3EE', diamondCost: 3 },
  { id: 'amber', label: 'Solar Gold', hex: '#F59E0B', diamondCost: 3 },
  { id: 'emerald', label: 'Nitro Emerald', hex: '#10B981', diamondCost: 4 },
  { id: 'crimson', label: 'Apex Crimson', hex: '#EF4444', diamondCost: 4 },
];

export interface TrackMetadata {
  id: TrackId;
  name: string;
  location: string;
  difficulty: string;
  description: string;
  roadWidth: number;
  defaultLaps: number;
  parLapMs: number;
  theme: 'sunset' | 'night';
}

export const TRACKS: Record<TrackId, TrackMetadata> = {
  solaris_gp: {
    id: 'solaris_gp',
    name: 'Circuit Solaris',
    location: 'Mojave High Desert',
    difficulty: 'Fast & Flowing',
    description: 'Sweeping high-speed bends, canyon elevation changes, and long DRS straights.',
    roadWidth: 20,
    defaultLaps: 3,
    parLapMs: 32000,
    theme: 'sunset',
  },
  neon_harbor: {
    id: 'neon_harbor',
    name: 'Neon Harbor Docks',
    location: 'Osaka Bay Industrial Port',
    difficulty: 'Technical Street',
    description: 'Wet night-time asphalt, tight 90-degree dock hairpins, and lit chicane walls.',
    roadWidth: 18,
    defaultLaps: 3,
    parLapMs: 36000,
    theme: 'night',
  },
};

export const DEFAULT_UPGRADES: UpgradeLevels = {
  engine: 1,
  turbo: 1,
  tires: 1,
  aero: 1,
  transmission: 1,
};

export const DEFAULT_CAR_CONFIG: CarConfig = {
  chassis: 'coupe',
  paintColor: '#DC2626',
  accentColor: '#F59E0B',
  paintFinish: 'metallic',
  flakeIntensity: 0.85,
  livery: 'center_stripe',
  rimFinish: 'carbon',
  underglow: 'none',
  carNumber: 7,
  upgrades: { ...DEFAULT_UPGRADES },
};

export function clampUpgradeLevel(v: unknown): number {
  const n = typeof v === 'number' ? Math.round(v) : 1;
  return Math.max(1, Math.min(6, n));
}

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

export function sanitizeCarConfig(raw: unknown): CarConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<CarConfig>;
  const chassis: ChassisId =
    obj.chassis === 'gt' || obj.chassis === 'interceptor' ? obj.chassis : 'coupe';
  const paintFinish: PaintFinish =
    obj.paintFinish === 'gloss' ||
    obj.paintFinish === 'matte' ||
    obj.paintFinish === 'pearl'
      ? obj.paintFinish
      : 'metallic';
  const flakeIntensity =
    typeof obj.flakeIntensity === 'number' && Number.isFinite(obj.flakeIntensity)
      ? Math.max(0, Math.min(1.5, Math.round(obj.flakeIntensity * 20) / 20))
      : DEFAULT_CAR_CONFIG.flakeIntensity;
  const livery: LiveryStyle =
    obj.livery === 'none' ||
    obj.livery === 'twin_stripe' ||
    obj.livery === 'apex_number'
      ? obj.livery
      : 'center_stripe';
  const rimFinish: RimFinish =
    obj.rimFinish === 'alloy' || obj.rimFinish === 'bronze' || obj.rimFinish === 'gold'
      ? obj.rimFinish
      : 'carbon';
  const underglow: UnderglowStyle =
    obj.underglow === 'cyan' ||
    obj.underglow === 'amber' ||
    obj.underglow === 'emerald' ||
    obj.underglow === 'crimson'
      ? obj.underglow
      : 'none';

  const rawUpgrades = (obj.upgrades && typeof obj.upgrades === 'object'
    ? obj.upgrades
    : {}) as Partial<UpgradeLevels>;

  return {
    chassis,
    paintColor: sanitizeHexColor(obj.paintColor, DEFAULT_CAR_CONFIG.paintColor),
    accentColor: sanitizeHexColor(obj.accentColor, DEFAULT_CAR_CONFIG.accentColor),
    paintFinish,
    flakeIntensity,
    livery,
    rimFinish,
    underglow,
    carNumber:
      typeof obj.carNumber === 'number' && Number.isFinite(obj.carNumber)
        ? Math.max(1, Math.min(99, Math.round(obj.carNumber)))
        : 7,
    upgrades: {
      engine: clampUpgradeLevel(rawUpgrades.engine),
      turbo: clampUpgradeLevel(rawUpgrades.turbo),
      tires: clampUpgradeLevel(rawUpgrades.tires),
      aero: clampUpgradeLevel(rawUpgrades.aero),
      transmission: clampUpgradeLevel(rawUpgrades.transmission),
    },
  };
}

export function computeCarStats(car: CarConfig): ComputedCarStats {
  const preset = CHASSIS_PRESETS[car.chassis] || CHASSIS_PRESETS.coupe;
  const u = car.upgrades;

  // World units/sec: ~64..92 units/sec (looks fast and readable on ~800m circuit)
  const maxSpeedUnits =
    preset.baseSpeed + (u.engine - 1) * 4.5 + (u.aero - 1) * 1.1;
  const topSpeedKmh = Math.round(maxSpeedUnits * 4.1); // ~262 km/h stock up to ~358 km/h maxed

  const acceleration =
    preset.baseAccel + (u.transmission - 1) * 3.8 + (u.engine - 1) * 2.2;

  const handling =
    preset.baseHandling * (1 + (u.tires - 1) * 0.085 + (u.aero - 1) * 0.055);

  const grip = 0.78 + (u.tires - 1) * 0.05 + (u.aero - 1) * 0.035;

  const nitroPower = preset.baseNitro * (1.26 + (u.turbo - 1) * 0.055);
  const nitroCapacity = 100 + (u.turbo - 1) * 18;
  const nitroRecharge = 9 + (u.turbo - 1) * 2.8;
  const downforce = 1 + (u.aero - 1) * 0.22;

  const totalUpgradeLevels =
    u.engine + u.turbo + u.tires + u.aero + u.transmission;
  const overallRating = Math.round(
    620 + (totalUpgradeLevels - 5) * 18 + (preset.baseSpeed - 64) * 3
  );

  return {
    topSpeedKmh,
    maxSpeedUnits,
    acceleration,
    handling,
    grip,
    nitroPower,
    nitroCapacity,
    nitroRecharge,
    downforce,
    overallRating,
  };
}

export function estimateCarSellValue(car: CarConfig): number {
  const baseByChassis: Record<ChassisId, number> = {
    coupe: 500,
    gt: 900,
    interceptor: 1100,
  };
  let invested = 0;
  for (const spec of UPGRADE_SPECS) {
    const lv = Math.max(1, Math.min(6, car.upgrades[spec.key]));
    for (let step = 1; step < lv && step <= 4; step++) {
      invested += spec.costs[step - 1];
    }
    if (lv >= 6) {
      invested += 1200;
    }
  }
  return baseByChassis[car.chassis] + Math.round(invested * 0.45);
}

function makeUpgrades(
  engine: number,
  turbo: number,
  tires: number,
  aero: number,
  transmission: number
): UpgradeLevels {
  return { engine, turbo, tires, aero, transmission };
}

/**
 * 30 curated factory, track-day, and Pro Overclock builds across all 3 chassis classes.
 */
export const CAR_CATALOG: CatalogCar[] = [
  // ── 1-10: Apex V8 Coupe Series ─────────────────────────────────────────────
  {
    id: 'cat_01_rosso_corsa',
    name: 'Apex V8 Rosso Corsa',
    series: 'Factory Coupe',
    priceCredits: 950,
    config: {
      chassis: 'coupe',
      paintColor: '#DC2626',
      accentColor: '#F59E0B',
      paintFinish: 'metallic',
      flakeIntensity: 0.85,
      livery: 'center_stripe',
      rimFinish: 'carbon',
      underglow: 'none',
      carNumber: 7,
      upgrades: makeUpgrades(1, 1, 1, 1, 1),
    },
  },
  {
    id: 'cat_02_glacier_club',
    name: 'Glacier Clubsport',
    series: 'Track Day',
    priceCredits: 1200,
    config: {
      chassis: 'coupe',
      paintColor: '#CBD5E1',
      accentColor: '#EF4444',
      paintFinish: 'gloss',
      flakeIntensity: 0.45,
      livery: 'twin_stripe',
      rimFinish: 'alloy',
      underglow: 'none',
      carNumber: 14,
      upgrades: makeUpgrades(2, 1, 2, 1, 1),
    },
  },
  {
    id: 'cat_03_papaya_sprint',
    name: 'Papaya Sprint S',
    series: 'Track Day',
    priceCredits: 1450,
    config: {
      chassis: 'coupe',
      paintColor: '#F59E0B',
      accentColor: '#0F172A',
      paintFinish: 'pearl',
      flakeIntensity: 1.0,
      livery: 'center_stripe',
      rimFinish: 'carbon',
      underglow: 'none',
      carNumber: 23,
      upgrades: makeUpgrades(2, 2, 2, 1, 2),
    },
  },
  {
    id: 'cat_04_british_emerald',
    name: 'Emerald Heritage V8',
    series: 'Grand Tourer',
    priceCredits: 1750,
    config: {
      chassis: 'coupe',
      paintColor: '#059669',
      accentColor: '#F8FAFC',
      paintFinish: 'metallic',
      flakeIntensity: 0.95,
      livery: 'apex_number',
      rimFinish: 'gold',
      underglow: 'none',
      carNumber: 44,
      upgrades: makeUpgrades(2, 2, 3, 2, 2),
    },
  },
  {
    id: 'cat_05_cobalt_drift',
    name: 'Cobalt Touge Spec',
    series: 'Street Tuned',
    priceCredits: 2100,
    config: {
      chassis: 'coupe',
      paintColor: '#2563EB',
      accentColor: '#22D3EE',
      paintFinish: 'metallic',
      flakeIntensity: 1.1,
      livery: 'twin_stripe',
      rimFinish: 'bronze',
      underglow: 'cyan',
      carNumber: 19,
      upgrades: makeUpgrades(3, 2, 3, 2, 3),
    },
  },
  {
    id: 'cat_06_ivory_rs',
    name: 'Ivory Cup RS',
    series: 'Factory Team',
    priceCredits: 2600,
    config: {
      chassis: 'coupe',
      paintColor: '#F8FAFC',
      accentColor: '#EF4444',
      paintFinish: 'pearl',
      flakeIntensity: 0.9,
      livery: 'apex_number',
      rimFinish: 'alloy',
      underglow: 'none',
      carNumber: 11,
      upgrades: makeUpgrades(3, 3, 3, 3, 2),
    },
  },
  {
    id: 'cat_07_stealth_coupe',
    name: 'Obsidian Nightfall',
    series: 'Midnight Club',
    priceCredits: 3200,
    config: {
      chassis: 'coupe',
      paintColor: '#1E293B',
      accentColor: '#F59E0B',
      paintFinish: 'matte',
      flakeIntensity: 0.3,
      livery: 'center_stripe',
      rimFinish: 'gold',
      underglow: 'amber',
      carNumber: 66,
      upgrades: makeUpgrades(4, 3, 3, 3, 4),
    },
  },
  {
    id: 'cat_08_volt_coupe',
    name: 'Apex Cyan Works',
    series: 'Pro Cup',
    priceCredits: 4100,
    config: {
      chassis: 'coupe',
      paintColor: '#06B6D4',
      accentColor: '#84CC16',
      paintFinish: 'metallic',
      flakeIntensity: 1.25,
      livery: 'apex_number',
      rimFinish: 'carbon',
      underglow: 'emerald',
      carNumber: 77,
      upgrades: makeUpgrades(4, 4, 4, 4, 4),
    },
  },
  {
    id: 'cat_09_crimson_evo',
    name: 'Crimson Apex Evo',
    series: 'Pro Cup',
    priceCredits: 5400,
    config: {
      chassis: 'coupe',
      paintColor: '#DC2626',
      accentColor: '#F8FAFC',
      paintFinish: 'pearl',
      flakeIntensity: 1.35,
      livery: 'twin_stripe',
      rimFinish: 'gold',
      underglow: 'crimson',
      carNumber: 88,
      upgrades: makeUpgrades(5, 4, 5, 4, 5),
    },
  },
  {
    id: 'cat_10_coupe_overclock',
    name: 'Apex V8 Black Series',
    series: 'Diamond Vault',
    priceCredits: 6200,
    priceDiamonds: 4,
    config: {
      chassis: 'coupe',
      paintColor: '#1E293B',
      accentColor: '#22D3EE',
      paintFinish: 'metallic',
      flakeIntensity: 1.5,
      livery: 'apex_number',
      rimFinish: 'carbon',
      underglow: 'cyan',
      carNumber: 1,
      upgrades: makeUpgrades(6, 5, 6, 5, 6),
    },
  },

  // ── 11-20: Solstice GT-R Series ────────────────────────────────────────────
  {
    id: 'cat_11_solaris_base',
    name: 'Solstice GT-R',
    series: 'GT Aero',
    priceCredits: 1650,
    config: {
      chassis: 'gt',
      paintColor: '#2563EB',
      accentColor: '#F8FAFC',
      paintFinish: 'metallic',
      flakeIntensity: 0.9,
      livery: 'center_stripe',
      rimFinish: 'alloy',
      underglow: 'none',
      carNumber: 12,
      upgrades: makeUpgrades(1, 1, 2, 2, 1),
    },
  },
  {
    id: 'cat_12_amber_gt',
    name: 'Solaris Sunburst GT',
    series: 'GT Aero',
    priceCredits: 2150,
    config: {
      chassis: 'gt',
      paintColor: '#F59E0B',
      accentColor: '#F8FAFC',
      paintFinish: 'pearl',
      flakeIntensity: 1.1,
      livery: 'twin_stripe',
      rimFinish: 'carbon',
      underglow: 'none',
      carNumber: 27,
      upgrades: makeUpgrades(2, 2, 2, 3, 2),
    },
  },
  {
    id: 'cat_13_silver_lemans',
    name: 'Silverstone Le Mans',
    series: 'Endurance',
    priceCredits: 2750,
    config: {
      chassis: 'gt',
      paintColor: '#CBD5E1',
      accentColor: '#22D3EE',
      paintFinish: 'metallic',
      flakeIntensity: 0.8,
      livery: 'apex_number',
      rimFinish: 'bronze',
      underglow: 'none',
      carNumber: 24,
      upgrades: makeUpgrades(3, 2, 3, 3, 2),
    },
  },
  {
    id: 'cat_14_osaka_bay',
    name: 'Osaka Bay GT-R',
    series: 'Midnight Club',
    priceCredits: 3400,
    config: {
      chassis: 'gt',
      paintColor: '#06B6D4',
      accentColor: '#0F172A',
      paintFinish: 'gloss',
      flakeIntensity: 0.7,
      livery: 'center_stripe',
      rimFinish: 'carbon',
      underglow: 'cyan',
      carNumber: 35,
      upgrades: makeUpgrades(3, 3, 3, 4, 3),
    },
  },
  {
    id: 'cat_15_emerald_apex',
    name: 'Viridian Downforce',
    series: 'Endurance',
    priceCredits: 4200,
    config: {
      chassis: 'gt',
      paintColor: '#059669',
      accentColor: '#84CC16',
      paintFinish: 'metallic',
      flakeIntensity: 1.2,
      livery: 'twin_stripe',
      rimFinish: 'bronze',
      underglow: 'emerald',
      carNumber: 42,
      upgrades: makeUpgrades(4, 3, 4, 4, 3),
    },
  },
  {
    id: 'cat_16_pearl_monza',
    name: 'Pearl Monza Prototipo',
    series: 'Factory Team',
    priceCredits: 4950,
    config: {
      chassis: 'gt',
      paintColor: '#F8FAFC',
      accentColor: '#DC2626',
      paintFinish: 'pearl',
      flakeIntensity: 1.3,
      livery: 'apex_number',
      rimFinish: 'gold',
      underglow: 'crimson',
      carNumber: 51,
      upgrades: makeUpgrades(4, 4, 4, 5, 4),
    },
  },
  {
    id: 'cat_17_matte_spectre',
    name: 'Spectre Carbon GT3',
    series: 'Pro Cup',
    priceCredits: 5900,
    config: {
      chassis: 'gt',
      paintColor: '#1E293B',
      accentColor: '#EF4444',
      paintFinish: 'matte',
      flakeIntensity: 0.25,
      livery: 'none',
      rimFinish: 'carbon',
      underglow: 'crimson',
      carNumber: 9,
      upgrades: makeUpgrades(5, 4, 5, 5, 4),
    },
  },
  {
    id: 'cat_18_crimson_gt_works',
    name: 'Scuderia Solaris',
    series: 'Pro Cup',
    priceCredits: 6900,
    config: {
      chassis: 'gt',
      paintColor: '#DC2626',
      accentColor: '#F59E0B',
      paintFinish: 'metallic',
      flakeIntensity: 1.4,
      livery: 'apex_number',
      rimFinish: 'gold',
      underglow: 'amber',
      carNumber: 16,
      upgrades: makeUpgrades(5, 5, 5, 5, 5),
    },
  },
  {
    id: 'cat_19_cobalt_hyper_gt',
    name: 'Sapphire Prototype R',
    series: 'Diamond Vault',
    priceCredits: 7600,
    priceDiamonds: 5,
    config: {
      chassis: 'gt',
      paintColor: '#2563EB',
      accentColor: '#22D3EE',
      paintFinish: 'pearl',
      flakeIntensity: 1.45,
      livery: 'twin_stripe',
      rimFinish: 'alloy',
      underglow: 'cyan',
      carNumber: 8,
      upgrades: makeUpgrades(6, 5, 6, 6, 5),
    },
  },
  {
    id: 'cat_20_solstice_apex_final',
    name: 'Solstice GT-R Ultima',
    series: 'Diamond Vault',
    priceCredits: 9200,
    priceDiamonds: 8,
    config: {
      chassis: 'gt',
      paintColor: '#F59E0B',
      accentColor: '#0F172A',
      paintFinish: 'metallic',
      flakeIntensity: 1.5,
      livery: 'apex_number',
      rimFinish: 'carbon',
      underglow: 'amber',
      carNumber: 99,
      upgrades: makeUpgrades(6, 6, 6, 6, 6),
    },
  },

  // ── 21-30: Valkyrie V10 Interceptor Series ─────────────────────────────────
  {
    id: 'cat_21_valkyrie_stock',
    name: 'Valkyrie V10',
    series: 'Hyper V10',
    priceCredits: 1950,
    config: {
      chassis: 'interceptor',
      paintColor: '#1E293B',
      accentColor: '#F59E0B',
      paintFinish: 'metallic',
      flakeIntensity: 0.9,
      livery: 'none',
      rimFinish: 'alloy',
      underglow: 'none',
      carNumber: 3,
      upgrades: makeUpgrades(1, 2, 1, 1, 2),
    },
  },
  {
    id: 'cat_22_cobalt_v10',
    name: 'Interceptor Blue Bolt',
    series: 'Hyper V10',
    priceCredits: 2550,
    config: {
      chassis: 'interceptor',
      paintColor: '#2563EB',
      accentColor: '#F8FAFC',
      paintFinish: 'gloss',
      flakeIntensity: 0.65,
      livery: 'center_stripe',
      rimFinish: 'alloy',
      underglow: 'none',
      carNumber: 21,
      upgrades: makeUpgrades(2, 2, 2, 2, 2),
    },
  },
  {
    id: 'cat_23_redline_v10',
    name: 'Redline Bi-Turbo',
    series: 'Street Tuned',
    priceCredits: 3250,
    config: {
      chassis: 'interceptor',
      paintColor: '#DC2626',
      accentColor: '#0F172A',
      paintFinish: 'metallic',
      flakeIntensity: 1.15,
      livery: 'twin_stripe',
      rimFinish: 'carbon',
      underglow: 'crimson',
      carNumber: 33,
      upgrades: makeUpgrades(3, 3, 2, 2, 3),
    },
  },
  {
    id: 'cat_24_glacier_rocket',
    name: 'Glacier Mach V10',
    series: 'Speed Record',
    priceCredits: 4050,
    config: {
      chassis: 'interceptor',
      paintColor: '#CBD5E1',
      accentColor: '#F59E0B',
      paintFinish: 'pearl',
      flakeIntensity: 1.1,
      livery: 'center_stripe',
      rimFinish: 'bronze',
      underglow: 'amber',
      carNumber: 47,
      upgrades: makeUpgrades(4, 4, 3, 3, 3),
    },
  },
  {
    id: 'cat_25_emerald_venom',
    name: 'Venom Emerald V10',
    series: 'Midnight Club',
    priceCredits: 4900,
    config: {
      chassis: 'interceptor',
      paintColor: '#059669',
      accentColor: '#22D3EE',
      paintFinish: 'metallic',
      flakeIntensity: 1.3,
      livery: 'none',
      rimFinish: 'gold',
      underglow: 'emerald',
      carNumber: 55,
      upgrades: makeUpgrades(4, 4, 4, 3, 4),
    },
  },
  {
    id: 'cat_26_papaya_missile',
    name: 'Solar Flare V10',
    series: 'Speed Record',
    priceCredits: 5800,
    config: {
      chassis: 'interceptor',
      paintColor: '#F59E0B',
      accentColor: '#EF4444',
      paintFinish: 'pearl',
      flakeIntensity: 1.35,
      livery: 'apex_number',
      rimFinish: 'carbon',
      underglow: 'amber',
      carNumber: 68,
      upgrades: makeUpgrades(5, 5, 4, 4, 4),
    },
  },
  {
    id: 'cat_27_cyan_harbor_v10',
    name: 'Harbor Phantom V10',
    series: 'Midnight Club',
    priceCredits: 6750,
    config: {
      chassis: 'interceptor',
      paintColor: '#06B6D4',
      accentColor: '#F8FAFC',
      paintFinish: 'metallic',
      flakeIntensity: 1.25,
      livery: 'twin_stripe',
      rimFinish: 'alloy',
      underglow: 'cyan',
      carNumber: 72,
      upgrades: makeUpgrades(5, 5, 4, 5, 5),
    },
  },
  {
    id: 'cat_28_pearl_titan',
    name: 'White Lightning V10',
    series: 'Pro Cup',
    priceCredits: 7900,
    config: {
      chassis: 'interceptor',
      paintColor: '#F8FAFC',
      accentColor: '#22D3EE',
      paintFinish: 'pearl',
      flakeIntensity: 1.4,
      livery: 'center_stripe',
      rimFinish: 'gold',
      underglow: 'cyan',
      carNumber: 84,
      upgrades: makeUpgrades(5, 5, 5, 5, 5),
    },
  },
  {
    id: 'cat_29_crimson_valkyrie_xx',
    name: 'Valkyrie XX Track',
    series: 'Diamond Vault',
    priceCredits: 8800,
    priceDiamonds: 6,
    config: {
      chassis: 'interceptor',
      paintColor: '#DC2626',
      accentColor: '#F59E0B',
      paintFinish: 'matte',
      flakeIntensity: 0.4,
      livery: 'apex_number',
      rimFinish: 'gold',
      underglow: 'crimson',
      carNumber: 91,
      upgrades: makeUpgrades(6, 6, 5, 5, 6),
    },
  },
  {
    id: 'cat_30_apex_omega',
    name: 'Valkyrie Omega Final',
    series: 'Diamond Vault',
    priceCredits: 10500,
    priceDiamonds: 10,
    config: {
      chassis: 'interceptor',
      paintColor: '#1E293B',
      accentColor: '#84CC16',
      paintFinish: 'pearl',
      flakeIntensity: 1.5,
      livery: 'twin_stripe',
      rimFinish: 'gold',
      underglow: 'emerald',
      carNumber: 0 + 1,
      upgrades: makeUpgrades(6, 6, 6, 6, 6),
    },
  },
];

