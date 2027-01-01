import * as THREE from 'three';
import type { CarConfig, ComputedCarStats, RacerTelemetry, TrackId } from '../shared/types';
import { computeCarStats, DEFAULT_CAR_CONFIG } from '../shared/carSpecs';
import {
  getGridSpawnTransform,
  getTrackData,
  projectOntoTrack,
  type TrackData,
} from './trackGeometry';

export interface DriverInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  nitro: boolean;
}

export interface LocalVehicleState {
  id: string;
  name: string;
  isBot: boolean;
  car: CarConfig;
  stats: ComputedCarStats;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rotY: number;
  speed: number;
  steerAngle: number;
  lap: number;
  progress: number;
  prevT: number;
  sectorMask: number; // bitmask of sectors 1,2,3 visited this lap
  totalProgress: number;
  nitro: number;
  boosting: boolean;
  drifting: boolean;
  boostPadTimer: number;
  offTrack: boolean;
  lapStartTime: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  laneTarget: number; // for AI bots
  aiSkill: number; // for AI bots
}

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _vel = new THREE.Vector3();

export function createVehicleState(params: {
  id: string;
  name: string;
  isBot: boolean;
  car: CarConfig;
  trackId: TrackId;
  gridIndex: number;
  aiSkill?: number;
}): LocalVehicleState {
  const track = getTrackData(params.trackId);
  const spawn = getGridSpawnTransform(track, params.gridIndex);
  const stats = computeCarStats(params.car);

  return {
    id: params.id,
    name: params.name,
    isBot: params.isBot,
    car: params.car,
    stats,
    x: spawn.x,
    z: spawn.z,
    vx: 0,
    vz: 0,
    rotY: spawn.rotY,
    speed: 0,
    steerAngle: 0,
    lap: 1,
    progress: 0,
    prevT: spawn.t,
    sectorMask: 0,
    totalProgress: spawn.t - 1, // slightly behind start line (< 0)
    nitro: stats.nitroCapacity,
    boosting: false,
    drifting: false,
    boostPadTimer: 0,
    offTrack: false,
    lapStartTime: 0,
    bestLapMs: null,
    lastLapMs: null,
    finished: false,
    finishTimeMs: null,
    laneTarget: (params.gridIndex % 2 === 0 ? -1 : 1) * (2.2 + (params.gridIndex % 3) * 1.1),
    aiSkill: params.aiSkill ?? 0.9,
  };
}

export function stepVehiclePhysics(
  v: LocalVehicleState,
  input: DriverInput,
  track: TrackData,
  dt: number,
  totalLaps: number,
  raceElapsedMs: number,
  onLapEvent?: (lapCompleted: number, lapTimeMs: number, isFinish: boolean) => void
) {
  const safeDt = Math.min(dt, 0.05);
  const stats = v.stats;

  if (v.boostPadTimer > 0) {
    v.boostPadTimer = Math.max(0, v.boostPadTimer - safeDt);
  }

  const padActive = v.boostPadTimer > 0;
  const wantsNitro = input.nitro && v.nitro > 4 && !v.finished;
  v.boosting = wantsNitro || padActive;

  if (wantsNitro && !padActive) {
    v.nitro = Math.max(0, v.nitro - 26 * safeDt);
  } else {
    v.nitro = Math.min(stats.nitroCapacity, v.nitro + stats.nitroRecharge * safeDt);
  }

  const proj = projectOntoTrack(track, v.x, v.z, v.prevT);
  const halfRoad = track.roadWidth / 2;
  v.offTrack = proj.absLateral > halfRoad + 0.6;

  // Forward & right unit vectors from current heading rotY
  _forward.set(Math.sin(v.rotY), 0, Math.cos(v.rotY));
  _right.set(Math.cos(v.rotY), 0, -Math.sin(v.rotY));

  _vel.set(v.vx, 0, v.vz);
  let forwardSpeed = _vel.dot(_forward);
  let lateralSpeed = _vel.dot(_right);

  const surfaceFactor = v.offTrack ? 0.74 : 1.0;
  const boostMult = padActive ? 1.32 : wantsNitro ? stats.nitroPower : 1.0;
  const maxFwd = stats.maxSpeedUnits * surfaceFactor * boostMult;
  const maxRev = -stats.maxSpeedUnits * 0.34;

  // Throttle & Brake
  if (input.throttle) {
    const accel = stats.acceleration * (v.boosting ? 1.48 : 1.0) * (v.offTrack ? 0.75 : 1.0);
    forwardSpeed += accel * safeDt;
  } else if (input.brake) {
    if (forwardSpeed > 2) {
      forwardSpeed -= stats.acceleration * 1.95 * safeDt;
    } else {
      forwardSpeed -= stats.acceleration * 0.85 * safeDt;
    }
  } else {
    // Natural rolling drag
    forwardSpeed *= Math.exp(-1.15 * safeDt);
  }

  // Aerodynamic drag cap
  if (forwardSpeed > maxFwd) {
    forwardSpeed = THREE.MathUtils.lerp(forwardSpeed, maxFwd, 4 * safeDt);
  }
  if (forwardSpeed < maxRev) {
    forwardSpeed = maxRev;
  }

  // Steering & Drift
  const steerDir = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const targetSteer = steerDir * 0.44;
  v.steerAngle = THREE.MathUtils.damp(v.steerAngle, targetSteer, 14, safeDt);

  const speedNorm = Math.min(1, Math.abs(forwardSpeed) / 28);
  const isDrifting = input.drift && Math.abs(forwardSpeed) > 16 && steerDir !== 0;
  v.drifting = isDrifting;

  const turnRate =
    (1.95 * stats.handling + (isDrifting ? 0.72 : 0)) *
    speedNorm *
    (forwardSpeed >= 0 ? 1 : -1);

  v.rotY += steerDir * turnRate * safeDt;

  // Recompute forward/right after yaw rotation
  _forward.set(Math.sin(v.rotY), 0, Math.cos(v.rotY));
  _right.set(Math.cos(v.rotY), 0, -Math.sin(v.rotY));

  // Lateral tire grip damping (lower during drift for controlled slide)
  const lateralGrip = isDrifting
    ? 2.2 * stats.grip
    : 8.5 * stats.grip * (v.offTrack ? 0.65 : 1.0);
  lateralSpeed *= Math.exp(-lateralGrip * safeDt);

  // Reconstruct world velocity
  v.vx = _forward.x * forwardSpeed + _right.x * lateralSpeed;
  v.vz = _forward.z * forwardSpeed + _right.z * lateralSpeed;
  v.speed = Math.hypot(v.vx, v.vz);

  v.x += v.vx * safeDt;
  v.z += v.vz * safeDt;

  // Wall barrier containment
  const postProj = projectOntoTrack(track, v.x, v.z, proj.t);
  const wallLimit = halfRoad + 2.3;
  if (postProj.absLateral > wallLimit) {
    const sign = Math.sign(postProj.lateralDist);
    const excess = postProj.absLateral - wallLimit;
    v.x -= postProj.normal.x * sign * excess;
    v.z -= postProj.normal.z * sign * excess;

    // Reflect lateral velocity gently
    const vDotN = v.vx * postProj.normal.x + v.vz * postProj.normal.z;
    if (vDotN * sign > 0) {
      v.vx -= postProj.normal.x * vDotN * 1.25;
      v.vz -= postProj.normal.z * vDotN * 1.25;
      v.vx *= 0.86;
      v.vz *= 0.86;
    }
  }

  // Boost pad detection
  for (const pad of track.boostPads) {
    const dx = v.x - pad.position.x;
    const dz = v.z - pad.position.z;
    if (dx * dx + dz * dz < 16) {
      if (v.boostPadTimer < 0.8) {
        v.nitro = Math.min(stats.nitroCapacity, v.nitro + 22);
      }
      v.boostPadTimer = 1.35;
    }
  }

  // Sector checkpoints & Lap progression
  const newT = postProj.t;
  if (newT >= 0.15 && newT <= 0.35) v.sectorMask |= 1;
  if (newT >= 0.4 && newT <= 0.65) v.sectorMask |= 2;
  if (newT >= 0.7 && newT <= 0.92) v.sectorMask |= 4;

  // Crossing start/finish line forward (prevT > 0.82 -> newT < 0.18)
  if (v.prevT > 0.82 && newT < 0.18 && (v.sectorMask & 6) === 6) {
    const completedLap = v.lap;
    const lapTimeMs = Math.max(5000, raceElapsedMs - v.lapStartTime);
    v.lastLapMs = lapTimeMs;
    if (v.bestLapMs === null || lapTimeMs < v.bestLapMs) {
      v.bestLapMs = lapTimeMs;
    }
    v.lapStartTime = raceElapsedMs;
    v.sectorMask = 0;

    if (completedLap >= totalLaps && !v.finished) {
      v.finished = true;
      v.finishTimeMs = raceElapsedMs;
      v.lap = totalLaps + 1;
      onLapEvent?.(completedLap, lapTimeMs, true);
    } else {
      v.lap += 1;
      onLapEvent?.(completedLap, lapTimeMs, false);
    }
  }

  v.prevT = newT;
  v.progress = newT;
  if (v.finished) {
    v.totalProgress = totalLaps + 2;
  } else if (v.lap === 1 && v.sectorMask === 0 && newT > 0.8) {
    // Still behind start line on grid
    v.totalProgress = newT - 1;
  } else {
    v.totalProgress = v.lap - 1 + newT;
  }
}

export function computeBotInput(
  bot: LocalVehicleState,
  track: TrackData,
  playerTotalProgress: number
): DriverInput {
  const proj = projectOntoTrack(track, bot.x, bot.z, bot.prevT);
  const lookAheadT = (proj.t + 0.032) % 1;
  const targetPt = track.curve.getPointAt(lookAheadT).setY(0);
  const targetTan = track.curve.getTangentAt(lookAheadT).setY(0).normalize();
  const targetNorm = new THREE.Vector3(-targetTan.z, 0, targetTan.x).normalize();

  targetPt.addScaledVector(targetNorm, bot.laneTarget);

  const dx = targetPt.x - bot.x;
  const dz = targetPt.z - bot.z;
  const desiredYaw = Math.atan2(dx, dz);

  let angleDiff = desiredYaw - bot.rotY;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  const farLookT = (proj.t + 0.065) % 1;
  const farTan = track.curve.getTangentAt(farLookT).setY(0).normalize();
  const cornerDot = proj.tangent.dot(farTan);

  // Subtle rubber-banding so races stay competitive and exciting
  const gap = playerTotalProgress - bot.totalProgress;
  const shouldBoost =
    !bot.finished &&
    cornerDot > 0.94 &&
    Math.abs(angleDiff) < 0.16 &&
    (gap > 0.08 || (bot.nitro > 65 && bot.aiSkill > 0.9));

  const sharpCorner = cornerDot < 0.78 && bot.speed > bot.stats.maxSpeedUnits * 0.74;

  return {
    throttle: !sharpCorner,
    brake: sharpCorner,
    left: angleDiff > 0.06,
    right: angleDiff < -0.06,
    drift: Math.abs(angleDiff) > 0.42 && bot.speed > 34,
    nitro: shouldBoost,
  };
}

export function resolveCarCollisions(vehicles: LocalVehicleState[]) {
  const minDist = 2.65;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.0001 && distSq < minDistSq) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;

        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;
        if (velAlongNormal < 0) {
          const impulse = -0.65 * velAlongNormal;
          a.vx -= impulse * nx;
          a.vz -= impulse * nz;
          b.vx += impulse * nx;
          b.vz += impulse * nz;
        }
      }
    }
  }
}

export function buildAiOpponents(
  trackId: TrackId,
  count: number,
  startGridIndex: number,
  playerCar: CarConfig
): LocalVehicleState[] {
  const botRoster: Array<{
    name: string;
    chassis: CarConfig['chassis'];
    paintColor: string;
    accentColor: string;
    skill: number;
  }> = [
    { name: 'K. Takahashi', chassis: 'gt', paintColor: '#F59E0B', accentColor: '#0F172A', skill: 0.96 },
    { name: 'M. Rossi', chassis: 'coupe', paintColor: '#2563EB', accentColor: '#F8FAFC', skill: 0.92 },
    { name: 'L. Vance', chassis: 'interceptor', paintColor: '#059669', accentColor: '#F59E0B', skill: 0.89 },
    { name: 'S. Lindqvist', chassis: 'gt', paintColor: '#CBD5E1', accentColor: '#DC2626', skill: 0.86 },
    { name: 'R. Sato', chassis: 'coupe', paintColor: '#06B6D4', accentColor: '#F8FAFC', skill: 0.83 },
  ];

  // Match bot upgrades loosely around player's total upgrade tier so AI is competitive
  const avgLv = Math.max(
    1,
    Math.min(
      5,
      Math.round(
        (playerCar.upgrades.engine +
          playerCar.upgrades.turbo +
          playerCar.upgrades.tires +
          playerCar.upgrades.aero +
          playerCar.upgrades.transmission) /
          5
      )
    )
  );

  const list: LocalVehicleState[] = [];
  for (let i = 0; i < Math.min(count, botRoster.length); i++) {
    const spec = botRoster[i];
    const botLv = Math.max(1, Math.min(5, avgLv - (i % 2)));
    const car: CarConfig = {
      ...DEFAULT_CAR_CONFIG,
      chassis: spec.chassis,
      paintColor: spec.paintColor,
      accentColor: spec.accentColor,
      livery: i % 2 === 0 ? 'center_stripe' : 'twin_stripe',
      rimFinish: i % 2 === 0 ? 'carbon' : 'gold',
      carNumber: 12 + i * 7,
      upgrades: {
        engine: botLv,
        turbo: botLv,
        tires: botLv,
        aero: botLv,
        transmission: botLv,
      },
    };
    list.push(
      createVehicleState({
        id: `bot-${i + 1}`,
        name: spec.name,
        isBot: true,
        car,
        trackId,
        gridIndex: startGridIndex + i,
        aiSkill: spec.skill,
      })
    );
  }
  return list;
}

export function resetVehicleToTrack(v: LocalVehicleState, track: TrackData) {
  const proj = projectOntoTrack(track, v.x, v.z, v.prevT);
  v.x = proj.point.x;
  v.z = proj.point.z;
  v.vx = 0;
  v.vz = 0;
  v.speed = 0;
  v.rotY = Math.atan2(proj.tangent.x, proj.tangent.z);
}

export function toTelemetry(v: LocalVehicleState, rank: number): RacerTelemetry {
  return {
    id: v.id,
    name: v.name,
    isBot: v.isBot,
    car: v.car,
    x: v.x,
    z: v.z,
    rotY: v.rotY,
    speed: v.speed,
    steerAngle: v.steerAngle,
    lap: v.lap,
    progress: v.progress,
    totalProgress: v.totalProgress,
    boosting: v.boosting,
    drifting: v.drifting,
    finished: v.finished,
    finishTimeMs: v.finishTimeMs,
    bestLapMs: v.bestLapMs,
    rank,
  };
}
