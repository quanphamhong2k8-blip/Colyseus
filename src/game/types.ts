import type * as THREE from 'three';

export type WeaponId = 'rifle' | 'pistol' | 'knife' | 'awp';

export type CrosshairColor = '#4ade80' | '#38bdf8' | '#ef4444' | '#facc15';

export interface CrosshairConfig {
  color: CrosshairColor;
  thickness: number; // 1..4 px
  size: number; // 6..16 px
}

export interface WeaponSpec {
  id: WeaponId;
  slot: 1 | 2 | 3 | 4;
  name: string;
  shortName: string;
  automatic: boolean;
  fireInterval: number; // seconds
  damageBody: number;
  headshotMult: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number; // seconds
  maxSpeed: number; // m/s
  baseSpread: number; // radians
  moveSpreadFactor: number;
  jumpSpread: number;
  recoilPitch: number; // radians kick per shot
  recoilYaw: number;
  recoilSpreadStep: number;
  recoilDecay: number;
  range: number;
}

export interface WeaponRuntimeState {
  mag: number;
  reserve: number;
}

export interface AABBCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'wall' | 'crate' | 'floor' | 'ramp' | 'pillar';
}

export interface RadarBlock {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'wall' | 'crate' | 'pillar' | 'platform';
}

export interface RadarBotBlip {
  id: string;
  x: number;
  z: number;
  spotted: boolean;
  firingRecently: boolean;
  alive: boolean;
}

export interface KillfeedEntry {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  killerIsPlayer: boolean;
  timestamp: number;
}

export interface MultiKillState {
  count: number;
  label: string;
  timestamp: number;
}

export interface PlayerScore {
  id: string;
  name: string;
  kills: number;
  deaths: number;
  alive: boolean;
}

export type GameMode = 'bots' | 'online';

export type OnlineStatus =
  | 'idle'
  | 'connecting'
  | 'waiting'
  | 'countdown'
  | 'playing'
  | 'disconnected';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat';

export interface HudSnapshot {
  mode: GameMode;
  phase: GamePhase;
  onlineStatus: OnlineStatus;
  roomCode: string;
  pingMs: number;
  countdownSec: number;
  opponentConnected: boolean;
  rematchRequestedByMe: boolean;
  rematchRequestedByOpponent: boolean;
  pointerLocked: boolean;
  hp: number;
  armor: number;
  activeWeapon: WeaponId;
  ammoMag: number;
  ammoReserve: number;
  smokeCount: number;
  flashCount: number;
  isScoped: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isCrouching: boolean;
  isWalking: boolean;
  speedNorm: number;
  crosshairGap: number; // px
  kills: number;
  deaths: number;
  roundsWon: number;
  roundsLost: number;
  botsAlive: number;
  totalBots: number;
  roundTimeLeft: number;
  hitMarker: 'none' | 'body' | 'head';
  headshotBanner: number; // timestamp
  multiKill: MultiKillState | null;
  damageFlash: number; // 0..1
  damageAngle: number;
  flashAlpha: number; // 0..1 white flashbang blind
  killfeed: KillfeedEntry[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  radarBots: RadarBotBlip[];
  scoreboard: PlayerScore[];
  fps: number;
}

export interface HitboxTarget {
  botId?: string;
  remoteId?: string;
  zone: 'head' | 'body';
  mesh: THREE.Object3D;
}
