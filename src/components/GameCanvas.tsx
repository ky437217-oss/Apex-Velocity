import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import type {
  CarConfig,
  RacerTelemetry,
  TrackId,
} from '../shared/types';
import { TRACKS } from '../shared/carSpecs';
import {
  buildCarMesh,
  disposeCarRig,
  updateCarRigVisuals,
  type CarMeshRig,
} from '../game/carBuilder';
import {
  buildTrackSceneObjects,
  getGridSpawnTransform,
  getTrackData,
} from '../game/trackGeometry';
import {
  buildAiOpponents,
  computeBotInput,
  createVehicleState,
  resetVehicleToTrack,
  resolveCarCollisions,
  stepVehiclePhysics,
  toTelemetry,
  type DriverInput,
  type LocalVehicleState,
} from '../game/raceEngine';
import { createTrackPickups, type TrackPickupsSystem } from '../game/pickups';
import { applyCsmToObject } from '../game/csmHelpers';
import { createProceduralHdriEnvMap } from '../game/hdriEnvironment';
import {
  createAtmosphereSkyDome,
  type AtmosphereSkySystem,
} from '../game/atmosphereSky';
import {
  createVolumetricCloudLayer,
  type VolumetricCloudSystem,
} from '../game/volumetricClouds';
import {
  createRaceParticleSystem,
  type RaceParticleSystem,
} from '../game/particleSystem';
import {
  createBrushedMetalMaps,
  createShowroomFloorPbrMaps,
} from '../game/pbrMaterials';
import type { RaceSoundEngine } from '../game/soundEngine';

export type CameraMode = 'chase' | 'far' | 'hood';

export interface HudSnapshot {
  speedKmh: number;
  gear: number;
  nitroPct: number;
  boosting: boolean;
  drifting: boolean;
  lap: number;
  totalLaps: number;
  rank: number;
  totalRacers: number;
  currentLapMs: number;
  bestLapMs: number | null;
  offTrack: boolean;
  boostPadActive: boolean;
  finished: boolean;
  coinsCollected: number;
  diamondsCollected: number;
  lastPickupKind: 'coin' | 'diamond' | null;
  lastPickupSeq: number;
  racers: RacerTelemetry[];
}

interface GameCanvasProps {
  mode: 'garage' | 'race';
  carConfig: CarConfig;
  trackId: TrackId;
  totalLaps: number;
  playerId: string;
  playerName: string;
  raceActive: boolean;
  isMultiplayer: boolean;
  isHost: boolean;
  playerGridIndex: number;
  fillBots: boolean;
  remoteRacersRef: React.MutableRefObject<RacerTelemetry[]>;
  cameraMode: CameraMode;
  touchInputRef: React.MutableRefObject<Partial<DriverInput>>;
  resetSignal: number;
  soundEngine: RaceSoundEngine;
  onHudUpdate: (hud: HudSnapshot) => void;
  onSendTelemetry?: (
    player: RacerTelemetry,
    bots: RacerTelemetry[]
  ) => void;
  onPickup?: (kind: 'coin' | 'diamond') => void;
  onSoloRaceFinished?: (
    results: RacerTelemetry[],
    pickups: { coins: number; diamonds: number }
  ) => void;
}

const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  mode,
  carConfig,
  trackId,
  totalLaps,
  playerId,
  playerName,
  raceActive,
  isMultiplayer,
  isHost,
  playerGridIndex,
  fillBots,
  remoteRacersRef,
  cameraMode,
  touchInputRef,
  resetSignal,
  soundEngine,
  onHudUpdate,
  onSendTelemetry,
  onPickup,
  onSoloRaceFinished,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Latest props stored in refs so WebGL lifecycle stays untouched across React re-renders
  const propsRef = useRef({
    mode,
    carConfig,
    trackId,
    totalLaps,
    playerId,
    playerName,
    raceActive,
    isMultiplayer,
    isHost,
    playerGridIndex,
    fillBots,
    cameraMode,
    resetSignal,
    soundEngine,
    onHudUpdate,
    onSendTelemetry,
    onPickup,
    onSoloRaceFinished,
  });
  propsRef.current = {
    mode,
    carConfig,
    trackId,
    totalLaps,
    playerId,
    playerName,
    raceActive,
    isMultiplayer,
    isHost,
    playerGridIndex,
    fillBots,
    cameraMode,
    resetSignal,
    soundEngine,
    onHudUpdate,
    onSendTelemetry,
    onPickup,
    onSoloRaceFinished,
  };

  const keysRef = useRef<Record<string, boolean>>({});
  const garageOrbitRef = useRef({ yaw: 0.72, pitch: 0.24, dragging: false, lastX: 0, lastY: 0 });
  const resetSeqRef = useRef(resetSignal);

  // Scene dynamic handles
  const rebuildTriggerRef = useRef<(() => void) | null>(null);
  const raceInitTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Trigger car mesh rebuild in garage when customization changes
  useEffect(() => {
    if (mode === 'garage') {
      rebuildTriggerRef.current?.();
    }
  }, [carConfig, mode]);

  // Trigger race initialization when entering race mode or changing track
  useEffect(() => {
    raceInitTriggerRef.current?.();
  }, [mode, trackId, isMultiplayer, playerGridIndex, fillBots]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d11);
    scene.fog = new THREE.FogExp2(0x0b0d11, 0.0028);

    const garageHdriTex = createProceduralHdriEnvMap(renderer, 'garage');
    let sunsetHdriTex: THREE.Texture | null = null;
    let nightHdriTex: THREE.Texture | null = null;
    scene.environment = garageHdriTex;

    const camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.2,
      1100
    );

    // 3-Point Warm/Cool Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e1b18, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(45, 70, 35);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 220;
    const d = 55;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-30, 22, -40);
    scene.add(rimLight);

    // Garage Showroom Group with PBR Materials & Studio Softboxes
    const garageGroup = new THREE.Group();
    scene.add(garageGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const showroomFloorMaps = createShowroomFloorPbrMaps(maxAniso);
    const turntableMaps = createBrushedMetalMaps();

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const overheadSoftbox = new THREE.RectAreaLight(0xf8fafc, 4.2, 6.2, 3.2);
      overheadSoftbox.position.set(0, 4.5, 0.4);
      overheadSoftbox.lookAt(0, 0.6, 0);
      garageGroup.add(overheadSoftbox);

      const rimSoftbox = new THREE.RectAreaLight(0x38bdf8, 2.6, 4.5, 1.8);
      rimSoftbox.position.set(-4.6, 2.2, -3.2);
      rimSoftbox.lookAt(0, 0.7, 0);
      garageGroup.add(rimSoftbox);
    }

    let garageReflector: Reflector | null = null;
    if (!isSoftwareGl) {
      const reflGeo = new THREE.PlaneGeometry(46, 46);
      garageReflector = new Reflector(reflGeo, {
        clipBias: 0.003,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x3b4860,
        multisample: 0,
      });
      garageReflector.rotation.x = -Math.PI / 2;
      garageReflector.position.y = 0.002;
      garageGroup.add(garageReflector);
    }

    const floorGeo = new THREE.PlaneGeometry(90, 90);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e131d,
      normalMap: showroomFloorMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: showroomFloorMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.24,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
      transparent: !isSoftwareGl,
      opacity: isSoftwareGl ? 1.0 : 0.72,
    });
    const garageFloor = new THREE.Mesh(floorGeo, floorMat);
    garageFloor.position.y = 0.012;
    garageFloor.receiveShadow = true;
    garageGroup.add(garageFloor);

    const turntablePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(4.02, 0.0),
      new THREE.Vector2(3.96, 0.04),
      new THREE.Vector2(3.86, 0.06),
      new THREE.Vector2(3.82, 0.12),
      new THREE.Vector2(3.74, 0.14),
      new THREE.Vector2(3.64, 0.14),
      new THREE.Vector2(3.61, 0.125),
      new THREE.Vector2(3.52, 0.125),
      new THREE.Vector2(3.49, 0.14),
      new THREE.Vector2(0.0, 0.14),
    ];
    const turntableGeo = new THREE.LatheGeometry(turntablePts, 96);
    turntableGeo.computeTangents();
    const turntableMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b212e,
      normalMap: turntableMaps.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: turntableMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.9,
      anisotropy: 0.85,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
    });
    const turntable = new THREE.Mesh(turntableGeo, turntableMat);
    turntable.position.y = 0;
    turntable.receiveShadow = true;
    garageGroup.add(turntable);

    const ringGeo = new THREE.TorusGeometry(3.565, 0.032, 16, 96);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.132;
    garageGroup.add(ringMesh);

    const overheadGeo = new THREE.TorusGeometry(2.72, 0.09, 18, 96);
    overheadGeo.rotateX(Math.PI / 2);
    const overheadMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
    });
    const overheadLightRing = new THREE.Mesh(overheadGeo, overheadMat);
    overheadLightRing.position.y = 4.6;
    garageGroup.add(overheadLightRing);

    // Race Root Group
    const raceGroup = new THREE.Group();
    scene.add(raceGroup);

    // Cascaded Shadow Maps (3 practical cascades across outdoor circuit) on GPU
    const csm = !isSoftwareGl
      ? new CSM({
          camera,
          parent: raceGroup,
          cascades: 3,
          maxFar: 260,
          mode: 'practical',
          shadowMapSize: 1024,
          shadowBias: -0.0004,
          lightDirection: new THREE.Vector3(-0.55, -0.58, -0.6).normalize(),
          lightIntensity: 2.35,
          lightNear: 1,
          lightFar: 420,
          lightMargin: 80,
        })
      : null;
    if (csm) {
      csm.fade = true;
      for (const l of csm.lights) {
        l.shadow.normalBias = 0.025;
        l.visible = false;
      }
    }

    // Dynamic Environment Reflections via CubeCamera for hero car clearcoat & chrome
    const cubeRenderTarget = !isSoftwareGl
      ? new THREE.WebGLCubeRenderTarget(128, {
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
        })
      : null;
    const cubeCamera = cubeRenderTarget
      ? new THREE.CubeCamera(0.45, 1080, cubeRenderTarget)
      : null;
    if (cubeCamera) {
      scene.add(cubeCamera);
    }

    let garageCarRig: CarMeshRig | null = null;
    let trackAssets: {
      group: THREE.Group;
      updateTrack: (
        time: number,
        cam: THREE.Camera,
        focusX: number,
        focusZ: number,
        onChunkLoaded?: (chunkRoot: THREE.Object3D) => void
      ) => void;
      disposables: Array<{ dispose: () => void }>;
    } | null = null;
    let atmosphereSky: AtmosphereSkySystem | null = null;
    let volumetricClouds: VolumetricCloudSystem | null = null;
    let particleSystem: RaceParticleSystem | null = null;
    let harborReflector: Reflector | null = null;
    let pickupsSystem: TrackPickupsSystem | null = null;
    let playerCarRig: CarMeshRig | null = null;
    let playerState: LocalVehicleState | null = null;
    let botVehicles: LocalVehicleState[] = [];
    const botRigs = new Map<string, CarMeshRig>();
    const remoteRigs = new Map<
      string,
      {
        rig: CarMeshRig;
        x: number;
        z: number;
        rotY: number;
        speed: number;
        steerAngle: number;
        boosting: boolean;
        drifting: boolean;
        carKey: string;
      }
    >();

    let raceElapsedMs = 0;
    let lastTelemetrySentAt = 0;
    let lastHudSentAt = 0;
    let soloFinishedDispatched = false;
    let coinsCollected = 0;
    let diamondsCollected = 0;
    let lastPickupKind: 'coin' | 'diamond' | null = null;
    let lastPickupSeq = 0;
    let frameCounter = 0;
    let cubeDirtyFrames = 2;

    const attachDynamicEnv = (rig: CarMeshRig) => {
      if (!cubeRenderTarget) return;
      for (const mat of rig.reflectiveMaterials) {
        mat.envMap = cubeRenderTarget.texture;
        mat.needsUpdate = true;
      }
    };

    const rebuildGarageCar = () => {
      if (garageCarRig) {
        turntable.remove(garageCarRig.root);
        disposeCarRig(garageCarRig);
        garageCarRig = null;
      }
      garageCarRig = buildCarMesh(propsRef.current.carConfig);
      garageCarRig.root.position.y = 0.07;
      attachDynamicEnv(garageCarRig);
      turntable.add(garageCarRig.root);
      cubeDirtyFrames = 2;
    };

    const clearRaceScene = () => {
      csm?.shaders.clear();
      if (atmosphereSky) {
        raceGroup.remove(atmosphereSky.mesh);
        atmosphereSky.dispose();
        atmosphereSky = null;
      }
      if (volumetricClouds) {
        raceGroup.remove(volumetricClouds.mesh);
        volumetricClouds.dispose();
        volumetricClouds = null;
      }
      if (particleSystem) {
        raceGroup.remove(particleSystem.group);
        particleSystem.dispose();
        particleSystem = null;
      }
      if (harborReflector) {
        raceGroup.remove(harborReflector);
        harborReflector.geometry.dispose();
        (harborReflector.material as THREE.Material).dispose();
        harborReflector.dispose();
        harborReflector = null;
      }
      if (trackAssets) {
        raceGroup.remove(trackAssets.group);
        for (const d of trackAssets.disposables) d.dispose();
        trackAssets = null;
      }
      if (pickupsSystem) {
        raceGroup.remove(pickupsSystem.group);
        pickupsSystem.dispose();
        pickupsSystem = null;
      }
      if (playerCarRig) {
        raceGroup.remove(playerCarRig.root);
        disposeCarRig(playerCarRig);
        playerCarRig = null;
      }
      for (const rig of botRigs.values()) {
        raceGroup.remove(rig.root);
        disposeCarRig(rig);
      }
      botRigs.clear();
      for (const entry of remoteRigs.values()) {
        raceGroup.remove(entry.rig.root);
        disposeCarRig(entry.rig);
      }
      remoteRigs.clear();
      botVehicles = [];
      playerState = null;
    };

    const initRaceScene = () => {
      const p = propsRef.current;
      if (p.mode !== 'race') {
        garageGroup.visible = true;
        raceGroup.visible = false;
        scene.environment = garageHdriTex;
        scene.background = new THREE.Color(0x0b0d11);
        scene.fog = new THREE.FogExp2(0x0b0d11, 0.022);
        keyLight.visible = true;
        keyLight.position.set(8, 12, 8);
        keyLight.target.position.set(0, 0.5, 0);
        keyLight.color.setHex(0xfff1d6);
        keyLight.intensity = 2.0;
        if (csm) {
          for (const l of csm.lights) l.visible = false;
        }
        hemiLight.color.setHex(0x93c5fd);
        hemiLight.groundColor.setHex(0x1e1b18);
        hemiLight.intensity = 0.85;
        rebuildGarageCar();
        return;
      }

      garageGroup.visible = false;
      raceGroup.visible = true;
      clearRaceScene();

      const trackMeta = TRACKS[p.trackId];
      const isNight = trackMeta.theme === 'night';
      const bgHex = isNight ? 0x070b14 : 0x261d1c;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, isNight ? 0.0028 : 0.0019);

      const sunDir = isNight
        ? new THREE.Vector3(-0.42, -0.78, -0.46).normalize()
        : new THREE.Vector3(-0.55, -0.58, -0.6).normalize();
      const sunColorHex = isNight ? 0xbae6fd : 0xffd7a8;
      const sunIntensity = isNight ? 1.65 : 2.35;

      if (isNight) {
        if (!nightHdriTex) {
          nightHdriTex = createProceduralHdriEnvMap(renderer, 'night', sunDir);
        }
        scene.environment = nightHdriTex;
      } else {
        if (!sunsetHdriTex) {
          sunsetHdriTex = createProceduralHdriEnvMap(renderer, 'sunset', sunDir);
        }
        scene.environment = sunsetHdriTex;
      }

      if (csm) {
        keyLight.visible = false;
        csm.lightDirection.copy(sunDir);
        csm.lightIntensity = sunIntensity;
        for (const l of csm.lights) {
          l.visible = true;
          l.color.setHex(sunColorHex);
          l.intensity = sunIntensity;
        }
      } else {
        keyLight.visible = true;
        keyLight.color.setHex(sunColorHex);
        keyLight.intensity = sunIntensity;
      }

      if (isNight) {
        hemiLight.color.setHex(0x38bdf8);
        hemiLight.groundColor.setHex(0x090d16);
        hemiLight.intensity = 0.95;
      } else {
        hemiLight.color.setHex(0xfdba74);
        hemiLight.groundColor.setHex(0x3b2a1e);
        hemiLight.intensity = 0.85;
      }

      atmosphereSky = createAtmosphereSkyDome(trackMeta.theme, sunDir);
      raceGroup.add(atmosphereSky.mesh);

      volumetricClouds = createVolumetricCloudLayer(
        trackMeta.theme,
        sunDir,
        isSoftwareGl
      );
      raceGroup.add(volumetricClouds.mesh);

      trackAssets = buildTrackSceneObjects(p.trackId, renderer, sunDir);
      applyCsmToObject(csm, trackAssets.group);
      raceGroup.add(trackAssets.group);

      if (isNight && !isSoftwareGl) {
        const bayReflGeo = new THREE.PlaneGeometry(760, 420);
        harborReflector = new Reflector(bayReflGeo, {
          clipBias: 0.003,
          textureWidth: 512,
          textureHeight: 512,
          color: 0x163554,
          multisample: 0,
        });
        harborReflector.rotation.x = -Math.PI / 2;
        harborReflector.position.set(0, -0.015, 420);
        raceGroup.add(harborReflector);
      }

      particleSystem = createRaceParticleSystem();
      raceGroup.add(particleSystem.group);

      pickupsSystem = createTrackPickups(getTrackData(p.trackId), isSoftwareGl);
      raceGroup.add(pickupsSystem.group);
      coinsCollected = 0;
      diamondsCollected = 0;
      lastPickupKind = null;
      lastPickupSeq = 0;

      playerState = createVehicleState({
        id: p.playerId,
        name: p.playerName,
        isBot: false,
        car: p.carConfig,
        trackId: p.trackId,
        gridIndex: p.playerGridIndex,
      });
      playerCarRig = buildCarMesh(p.carConfig);
      attachDynamicEnv(playerCarRig);
      applyCsmToObject(csm, playerCarRig.root);
      playerCarRig.root.position.set(playerState.x, 0, playerState.z);
      playerCarRig.root.rotation.y = playerState.rotY;
      raceGroup.add(playerCarRig.root);

      // Spawn AI bots in Solo mode OR when Multiplayer Host enabled fillBots
      const shouldSpawnBots = !p.isMultiplayer || (p.isHost && p.fillBots);
      if (shouldSpawnBots) {
        const botCount = p.isMultiplayer ? 3 : 4;
        const startSlot = p.isMultiplayer ? 3 : 1;
        botVehicles = buildAiOpponents(p.trackId, botCount, startSlot, p.carConfig);
        for (const bot of botVehicles) {
          const rig = buildCarMesh(bot.car);
          applyCsmToObject(csm, rig.root);
          rig.root.position.set(bot.x, 0, bot.z);
          rig.root.rotation.y = bot.rotY;
          raceGroup.add(rig.root);
          botRigs.set(bot.id, rig);
        }
      }

      // Snap camera behind player on grid
      const spawn = getGridSpawnTransform(getTrackData(p.trackId), p.playerGridIndex);
      camera.fov = 60;
      camera.updateProjectionMatrix();
      csm?.updateFrustums();
      camera.position.set(
        spawn.x - Math.sin(spawn.rotY) * 9.5,
        3.8,
        spawn.z - Math.cos(spawn.rotY) * 9.5
      );
      camera.lookAt(spawn.x, 1.0, spawn.z);

      raceElapsedMs = 0;
      soloFinishedDispatched = false;
      cubeDirtyFrames = 2;
    };

    rebuildTriggerRef.current = rebuildGarageCar;
    raceInitTriggerRef.current = initRaceScene;
    initRaceScene();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer orbit controls in Garage
    const dom = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.mode !== 'garage') return;
      garageOrbitRef.current.dragging = true;
      garageOrbitRef.current.lastX = e.clientX;
      garageOrbitRef.current.lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!garageOrbitRef.current.dragging || propsRef.current.mode !== 'garage') return;
      const dx = e.clientX - garageOrbitRef.current.lastX;
      const dy = e.clientY - garageOrbitRef.current.lastY;
      garageOrbitRef.current.lastX = e.clientX;
      garageOrbitRef.current.lastY = e.clientY;
      garageOrbitRef.current.yaw -= dx * 0.008;
      garageOrbitRef.current.pitch = Math.max(
        0.1,
        Math.min(0.68, garageOrbitRef.current.pitch + dy * 0.005)
      );
    };
    const onPointerUp = () => {
      garageOrbitRef.current.dragging = false;
    };
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      csm?.updateFrustums();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Animation loop
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const p = propsRef.current;
      frameCounter += 1;

      if (p.mode === 'garage') {
        if (!garageOrbitRef.current.dragging) {
          turntable.rotation.y += dt * 0.28;
        }
        const radius = 6.9;
        const yaw = garageOrbitRef.current.yaw;
        const pitch = garageOrbitRef.current.pitch;
        const targetCamX = Math.sin(yaw) * Math.cos(pitch) * radius;
        const targetCamY = 0.8 + Math.sin(pitch) * radius;
        const targetCamZ = Math.cos(yaw) * Math.cos(pitch) * radius;

        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 8, dt);
        camera.lookAt(0, 0.65, 0);
        if (camera.fov !== 46) {
          camera.fov = THREE.MathUtils.damp(camera.fov, 46, 6, dt);
          camera.updateProjectionMatrix();
        }
        p.soundEngine.silenceContinuous();

        if (cubeCamera && garageCarRig && (frameCounter % 3 === 0 || cubeDirtyFrames > 0)) {
          if (cubeDirtyFrames > 0) cubeDirtyFrames -= 1;
          const prevShadowAuto = renderer.shadowMap.autoUpdate;
          renderer.shadowMap.autoUpdate = false;
          garageCarRig.root.visible = false;
          if (garageReflector) garageReflector.visible = false;
          cubeCamera.position.set(0, 0.72, 0);
          cubeCamera.update(renderer, scene);
          if (garageReflector) garageReflector.visible = true;
          garageCarRig.root.visible = true;
          renderer.shadowMap.autoUpdate = prevShadowAuto;
        }
      } else if (playerState && playerCarRig) {
        const track = getTrackData(p.trackId);
        const keys = keysRef.current;
        const touch = touchInputRef.current;

        if (p.resetSignal !== resetSeqRef.current) {
          resetSeqRef.current = p.resetSignal;
          resetVehicleToTrack(playerState, track);
        }

        const rawInput: DriverInput = {
          throttle: Boolean(keys.KeyW || keys.ArrowUp || touch.throttle),
          brake: Boolean(keys.KeyS || keys.ArrowDown || touch.brake),
          left: Boolean(keys.KeyA || keys.ArrowLeft || touch.left),
          right: Boolean(keys.KeyD || keys.ArrowRight || touch.right),
          drift: Boolean(keys.Space || touch.drift),
          nitro: Boolean(keys.ShiftLeft || keys.ShiftRight || keys.KeyN || touch.nitro),
        };

        if (p.raceActive) {
          raceElapsedMs += dt * 1000;

          if (!playerState.finished) {
            stepVehiclePhysics(
              playerState,
              rawInput,
              track,
              dt,
              p.totalLaps,
              raceElapsedMs,
              (_completedLap, _lapTimeMs, isFinish) => {
                p.soundEngine.playLapChime(isFinish);
                if (!isFinish) {
                  pickupsSystem?.respawnAll();
                }
              }
            );
          } else {
            // Coast gently after crossing finish line
            const coastInput: DriverInput = {
              throttle: false,
              brake: playerState.speed > 18,
              left: false,
              right: false,
              drift: false,
              nitro: false,
            };
            stepVehiclePhysics(playerState, coastInput, track, dt, p.totalLaps, raceElapsedMs);
          }

          // Step local AI bots (Solo mode or Multiplayer Host)
          for (const bot of botVehicles) {
            const bInput = bot.finished
              ? { throttle: false, brake: true, left: false, right: false, drift: false, nitro: false }
              : computeBotInput(bot, track, playerState.totalProgress);
            stepVehiclePhysics(bot, bInput, track, dt, p.totalLaps, raceElapsedMs);
          }

          // Collisions among local vehicles
          resolveCarCollisions([playerState, ...botVehicles]);
        }

        // Animate & check 3D Coin / Diamond pickups
        if (pickupsSystem) {
          pickupsSystem.update(
            dt,
            elapsed,
            playerState.x,
            playerState.z,
            (kind) => {
              if (!p.raceActive || playerState?.finished) return;
              if (kind === 'coin') {
                coinsCollected += 1;
                playerState!.nitro = Math.min(
                  playerState!.stats.nitroCapacity,
                  playerState!.nitro + 8
                );
              } else {
                diamondsCollected += 1;
                playerState!.nitro = Math.min(
                  playerState!.stats.nitroCapacity,
                  playerState!.nitro + 24
                );
              }
              particleSystem?.emitPickupBurst(playerState!.x, playerState!.z, kind);
              lastPickupKind = kind;
              lastPickupSeq += 1;
              p.soundEngine.playPickup(kind);
              p.onPickup?.(kind);
            }
          );
        }

        // Emit player & ambient particles (drift smoke, nitro sparks, desert dust / harbor mist)
        if (particleSystem && p.raceActive) {
          if (playerState.drifting && playerState.speed > 10) {
            particleSystem.emitDriftSmoke(
              playerState.x,
              playerState.z,
              playerState.rotY,
              playerState.speed,
              1.0
            );
          }
          if ((playerState.boosting || playerState.boostPadTimer > 0) && frameCounter % 2 === 0) {
            particleSystem.emitNitroSparks(
              playerState.x,
              playerState.z,
              playerState.rotY,
              playerState.speed
            );
          }
          if (frameCounter % 4 === 0) {
            particleSystem.emitAmbientMote(
              playerState.x,
              playerState.z,
              TRACKS[p.trackId].theme === 'night'
            );
          }
        }

        // Update Player 3D Mesh
        playerCarRig.root.position.set(playerState.x, 0, playerState.z);
        playerCarRig.root.rotation.y = playerState.rotY;
        const speedSign = playerState.speed >= 0 ? 1 : -1;
        updateCarRigVisuals(playerCarRig, {
          wheelSpinDelta: playerState.speed * speedSign * dt * 2.5,
          steerAngle: playerState.steerAngle,
          boosting: playerState.boosting,
          braking: rawInput.brake && playerState.speed > 2,
          bodyRoll: -playerState.steerAngle * Math.min(1, playerState.speed / 45) * 0.14,
          bodyPitch: rawInput.throttle ? -0.025 : rawInput.brake ? 0.03 : 0,
          time: elapsed,
        });

        // Update Bot 3D Meshes & Particles
        for (const bot of botVehicles) {
          const rig = botRigs.get(bot.id);
          if (!rig) continue;
          rig.root.position.set(bot.x, 0, bot.z);
          rig.root.rotation.y = bot.rotY;
          updateCarRigVisuals(rig, {
            wheelSpinDelta: bot.speed * dt * 2.5,
            steerAngle: bot.steerAngle,
            boosting: bot.boosting,
            braking: false,
            bodyRoll: -bot.steerAngle * 0.1,
            bodyPitch: 0,
            time: elapsed,
          });
          if (particleSystem && p.raceActive) {
            if (bot.drifting && bot.speed > 12 && frameCounter % 2 === 0) {
              particleSystem.emitDriftSmoke(bot.x, bot.z, bot.rotY, bot.speed, 0.7);
            }
            if (bot.boosting && frameCounter % 3 === 0) {
              particleSystem.emitNitroSparks(bot.x, bot.z, bot.rotY, bot.speed);
            }
          }
        }

        // Sync & Smoothly Damp Remote Multiplayer Cars
        if (p.isMultiplayer) {
          const remoteList = remoteRacersRef.current;
          const activeRemoteIds = new Set<string>();
          for (const r of remoteList) {
            if (r.id === p.playerId) continue;
            if (p.isHost && r.isBot) continue; // Host renders its own local bot instances directly
            activeRemoteIds.add(r.id);

            const carKey = JSON.stringify(r.car);
            let entry = remoteRigs.get(r.id);
            if (!entry || entry.carKey !== carKey) {
              if (entry) {
                raceGroup.remove(entry.rig.root);
                disposeCarRig(entry.rig);
              }
              const rig = buildCarMesh(r.car);
              applyCsmToObject(csm, rig.root);
              rig.root.position.set(r.x, 0, r.z);
              rig.root.rotation.y = r.rotY;
              raceGroup.add(rig.root);
              entry = {
                rig,
                x: r.x,
                z: r.z,
                rotY: r.rotY,
                speed: r.speed,
                steerAngle: r.steerAngle,
                boosting: r.boosting,
                drifting: r.drifting,
                carKey,
              };
              remoteRigs.set(r.id, entry);
            }

            // Smooth exponential damping toward latest server snapshot
            entry.x = THREE.MathUtils.damp(entry.x, r.x, 14, dt);
            entry.z = THREE.MathUtils.damp(entry.z, r.z, 14, dt);
            let rotDiff = r.rotY - entry.rotY;
            while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
            while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
            entry.rotY += rotDiff * (1 - Math.exp(-14 * dt));
            entry.speed = r.speed;
            entry.steerAngle = r.steerAngle;
            entry.boosting = r.boosting;
            entry.drifting = r.drifting;

            entry.rig.root.position.set(entry.x, 0, entry.z);
            entry.rig.root.rotation.y = entry.rotY;
            updateCarRigVisuals(entry.rig, {
              wheelSpinDelta: entry.speed * dt * 2.5,
              steerAngle: entry.steerAngle,
              boosting: entry.boosting,
              braking: false,
              bodyRoll: -entry.steerAngle * 0.1,
              bodyPitch: 0,
              time: elapsed,
            });
            if (particleSystem && p.raceActive) {
              if (entry.drifting && entry.speed > 12 && frameCounter % 2 === 0) {
                particleSystem.emitDriftSmoke(entry.x, entry.z, entry.rotY, entry.speed, 0.7);
              }
              if (entry.boosting && frameCounter % 3 === 0) {
                particleSystem.emitNitroSparks(entry.x, entry.z, entry.rotY, entry.speed);
              }
            }
          }

          for (const [id, entry] of remoteRigs.entries()) {
            if (!activeRemoteIds.has(id)) {
              raceGroup.remove(entry.rig.root);
              disposeCarRig(entry.rig);
              remoteRigs.delete(id);
            }
          }
        }

        // Dynamic Chase Camera + Speed FOV surge
        _forwardVec.set(Math.sin(playerState.rotY), 0, Math.cos(playerState.rotY));
        const camMode = p.cameraMode;
        const distBack = camMode === 'far' ? 12.2 : camMode === 'hood' ? -0.4 : 8.4;
        const heightUp = camMode === 'far' ? 4.8 : camMode === 'hood' ? 1.48 : 3.2;
        const lookAhead = camMode === 'hood' ? 16 : 6.5;

        _camTargetPos.set(
          playerState.x - _forwardVec.x * distBack,
          heightUp,
          playerState.z - _forwardVec.z * distBack
        );
        _camLookAt.set(
          playerState.x + _forwardVec.x * lookAhead,
          camMode === 'hood' ? 1.2 : 1.0,
          playerState.z + _forwardVec.z * lookAhead
        );

        const camSmooth = camMode === 'hood' ? 28 : 11;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, camSmooth, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, camSmooth, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, camSmooth, dt);
        camera.lookAt(_camLookAt);

        const speedRatio = playerState.speed / playerState.stats.maxSpeedUnits;
        const targetFov = 58 + Math.min(18, speedRatio * 14 + (playerState.boosting ? 7 : 0));
        if (Math.abs(camera.fov - targetFov) > 0.15) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
          camera.updateProjectionMatrix();
          csm?.updateFrustums();
        }

        // Update streamed chunks, wind shader, foliage translucency, sky, clouds, and GPU particles
        trackAssets?.updateTrack(
          elapsed,
          camera,
          playerState.x,
          playerState.z,
          (chunkRoot) => applyCsmToObject(csm, chunkRoot)
        );
        atmosphereSky?.update(camera, elapsed);
        volumetricClouds?.update(camera, elapsed);
        particleSystem?.update(dt, renderer.getPixelRatio());

        // Update Cascaded Shadow Maps (GPU) or fallback single directional light
        if (csm) {
          csm.update();
        } else {
          keyLight.position.set(playerState.x + 40, 65, playerState.z + 30);
          keyLight.target.position.set(playerState.x, 0, playerState.z);
          keyLight.target.updateMatrixWorld();
        }

        // Update dynamic CubeCamera reflections around hero car
        if (cubeCamera && (frameCounter % 2 === 0 || cubeDirtyFrames > 0)) {
          if (cubeDirtyFrames > 0) cubeDirtyFrames -= 1;
          const prevShadowAuto = renderer.shadowMap.autoUpdate;
          renderer.shadowMap.autoUpdate = false;
          playerCarRig.root.visible = false;
          if (harborReflector) harborReflector.visible = false;
          cubeCamera.position.set(playerState.x, 0.74, playerState.z);
          cubeCamera.update(renderer, scene);
          if (harborReflector) harborReflector.visible = true;
          playerCarRig.root.visible = true;
          renderer.shadowMap.autoUpdate = prevShadowAuto;
        }

        // Update Web Audio engine/drift/boost
        p.soundEngine.updateDrivingAudio({
          speedRatio,
          throttle: rawInput.throttle,
          drifting: playerState.drifting,
          boosting: playerState.boosting,
          active: p.raceActive && !playerState.finished,
        });

        // Build standings list
        const nowMs = performance.now();
        let allRacers: RacerTelemetry[] = [];
        if (p.isMultiplayer && remoteRacersRef.current.length > 0) {
          // Merge local player smoothness into remote standings
          allRacers = remoteRacersRef.current.map((r) =>
            r.id === p.playerId ? toTelemetry(playerState!, r.rank) : r
          );
        } else {
          const combined = [playerState, ...botVehicles].sort((a, b) => {
            if (a.finished && b.finished) {
              return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
            }
            if (a.finished !== b.finished) return a.finished ? -1 : 1;
            return b.totalProgress - a.totalProgress;
          });
          allRacers = combined.map((v, idx) => toTelemetry(v, idx + 1));
        }

        const myRank =
          allRacers.find((r) => r.id === p.playerId)?.rank ?? 1;

        // Send WebSocket telemetry at 20Hz
        if (p.isMultiplayer && p.raceActive && nowMs - lastTelemetrySentAt > 50) {
          lastTelemetrySentAt = nowMs;
          const myTel = toTelemetry(playerState, myRank);
          const botTels = p.isHost
            ? botVehicles.map((b) => toTelemetry(b, 0))
            : [];
          p.onSendTelemetry?.(myTel, botTels);
        }

        // Update React HUD at ~15Hz so React renders stay super light
        if (nowMs - lastHudSentAt > 65) {
          lastHudSentAt = nowMs;
          const speedKmh = Math.round(playerState.speed * 4.1);
          const gear = Math.max(
            1,
            Math.min(7, 1 + Math.floor((speedKmh / Math.max(1, playerState.stats.topSpeedKmh)) * 6.2))
          );

          p.onHudUpdate({
            speedKmh,
            gear,
            nitroPct: Math.round((playerState.nitro / playerState.stats.nitroCapacity) * 100),
            boosting: playerState.boosting,
            drifting: playerState.drifting,
            lap: Math.min(p.totalLaps, playerState.lap),
            totalLaps: p.totalLaps,
            rank: myRank,
            totalRacers: Math.max(1, allRacers.length),
            currentLapMs: p.raceActive ? Math.max(0, raceElapsedMs - playerState.lapStartTime) : 0,
            bestLapMs: playerState.bestLapMs,
            offTrack: playerState.offTrack,
            boostPadActive: playerState.boostPadTimer > 0,
            finished: playerState.finished,
            coinsCollected,
            diamondsCollected,
            lastPickupKind,
            lastPickupSeq,
            racers: allRacers,
          });
        }

        // Solo mode completion trigger
        if (!p.isMultiplayer && playerState.finished && !soloFinishedDispatched) {
          soloFinishedDispatched = true;
          p.soundEngine.silenceContinuous();
          p.onSoloRaceFinished?.(allRacers, {
            coins: coinsCollected,
            diamonds: diamondsCollected,
          });
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      if (garageCarRig) disposeCarRig(garageCarRig);
      clearRaceScene();
      if (garageReflector) {
        garageReflector.geometry.dispose();
        (garageReflector.material as THREE.Material).dispose();
        garageReflector.dispose();
      }
      csm?.remove();
      csm?.dispose();
      cubeRenderTarget?.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      showroomFloorMaps.normalMap.dispose();
      showroomFloorMaps.roughnessMap.dispose();
      turntableGeo.dispose();
      turntableMat.dispose();
      turntableMaps.normalMap.dispose();
      turntableMaps.roughnessMap.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      overheadGeo.dispose();
      overheadMat.dispose();
      garageHdriTex.dispose();
      sunsetHdriTex?.dispose();
      nightHdriTex?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-[#0B0D11]">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0D11]/95 text-slate-200">
          <div className="max-w-sm border border-slate-800 bg-[#131720] p-6 text-center rounded-xl">
            <h3 className="font-display text-lg font-bold text-amber-400">
              Graphics Context Paused
            </h3>
            <p className="mt-2 text-sm text-slate-400">
              WebGL rendering was interrupted. Restoring the 3D scene automatically.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
