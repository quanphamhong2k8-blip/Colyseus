import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { BotManager } from './bots';
import { GrenadeKind, GrenadeSystem } from './grenades';
import { ArenaMapData, buildDesertArena } from './map';
import { NetEvent, ScoreboardEntry, SlotPayload, SoloNetClient } from './net';
import { EffectsPool } from './pools';
import { RemoteOpponentActor } from './remotePlayer';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  AABBCollider,
  GameMode,
  GamePhase,
  HitboxTarget,
  HudSnapshot,
  KillfeedEntry,
  MultiKillState,
  OnlineStatus,
  RadarBlock,
  RadarBotBlip,
  WeaponId,
  WeaponRuntimeState,
} from './types';
import { buildWeaponViewModels, ViewModelRig, WEAPON_SPECS } from './weapons';

// Pre-allocated module-scope math helpers (Zero GC inside tick loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wishDir = new THREE.Vector3();
const _shootOrigin = new THREE.Vector3();
const _shootDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _endPoint = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _botToPlayer = new THREE.Vector3();
const _playerBodyCenter = new THREE.Vector3();
const _toFlash = new THREE.Vector3();
const _botEye = new THREE.Vector3();
const _botForward = new THREE.Vector3();
const _netOrigin = new THREE.Vector3();
const _netDir = new THREE.Vector3();
const _remoteTargetEye = new THREE.Vector3();

const PLAYER_RADIUS = 0.42;
const STAND_EYE_HEIGHT = 1.7;
const CROUCH_EYE_HEIGHT = 1.12;
const GRAVITY = 22.0;
const JUMP_VELOCITY = 7.4;
const BASE_FOV = 75;
const SCOPED_FOV = 34;

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: PointerLockControls;
  private isSoftwareGl: boolean;

  private textures: ProceduralTextureSet;
  private mapData: ArenaMapData;
  private botManager: BotManager;
  private viewModel: ViewModelRig;
  private pool: EffectsPool;
  private grenades: GrenadeSystem;
  public sound: SoundEngine;

  private envRT: THREE.WebGLRenderTarget;
  private raycaster = new THREE.Raycaster();
  private allShootables: THREE.Object3D[] = [];

  // Game Mode & Online Multiplayer State
  private mode: GameMode = 'bots';
  private onlineStatus: OnlineStatus = 'idle';
  private roomCode = '';
  private netClient: SoloNetClient | null = null;
  private remoteOpponent: RemoteOpponentActor | null = null;
  private remotePlayers = new Map<string, RemoteOpponentActor>();
  private remoteHitboxes: HitboxTarget[] = [];
  private mySlot = 0;
  private mySpawn = { x: 0, z: 70, yaw: Math.PI };
  private scoreboard: ScoreboardEntry[] = [];
  private countdownTimer = 0;
  private rematchRequestedByMe = false;
  private rematchRequestedByOpponent = false;
  private onNetErrorCb?: (msg: string | null) => void;

  // Game Loop State
  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  // Player State
  private phase: GamePhase = 'menu';
  private playerPos = new THREE.Vector3();
  private playerVel = new THREE.Vector3();
  private eyeHeight = STAND_EYE_HEIGHT;
  private onGround = true;
  private hp = 100;
  private armor = 100;
  private kills = 0;
  private deaths = 0;
  private roundsWon = 0;
  private roundsLost = 0;
  private roundTimeLeft = 120;
  private roundKillStreak = 0;

  // Input State
  private keys: Record<string, boolean> = {};
  private mouseDown = false;
  private mouseJustPressed = false;
  private mouseSwayX = 0;
  private mouseSwayY = 0;
  private sensitivity = 1.0;

  // Weapon, Scope, Grenades & Recoil State
  private activeWeapon: WeaponId = 'rifle';
  private weaponStates: Record<WeaponId, WeaponRuntimeState> = {
    rifle: { mag: 30, reserve: 90 },
    pistol: { mag: 12, reserve: 36 },
    knife: { mag: 0, reserve: 0 },
    awp: { mag: 5, reserve: 20 },
  };
  private smokeCount = 2;
  private flashCount = 2;
  private isScoped = false;
  private currentFov = BASE_FOV;

  private fireTimer = 0;
  private reloadTimer = 0;
  private isReloading = false;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private recoilBloom = 0;
  private kickbackZ = 0;
  private kickbackPitch = 0;
  private knifeSwingTimer = 0;
  private muzzleFlashTimer = 0;
  private bobPhase = 0;
  private footstepTimer = 0;

  // Camera Punch (Hit/Fire/Damage feel)
  private punchPitch = 0;
  private punchRoll = 0;

  // Feedback & HUD State
  private hitMarker: 'none' | 'body' | 'head' = 'none';
  private hitMarkerTimer = 0;
  private headshotBanner = 0;
  private multiKill: MultiKillState | null = null;
  private damageFlash = 0;
  private damageAngle = 0;
  private flashAlpha = 0;
  private killfeed: KillfeedEntry[] = [];
  private killfeedSeq = 1;
  private hudEmitTimer = 0;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextLostCb?: (lost: boolean) => void;

  // Bound event listeners
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onContextLost?: (lost: boolean) => void,
    onNetError?: (msg: string | null) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextLostCb = onContextLost;
    this.onNetErrorCb = onNetError;
    this.sound = new SoundEngine();

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLostCb?.(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.onContextLostCb?.(false);
    });

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xdcc29e);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.Fog(0xdcc29e, 90, 260);

    this.camera = new THREE.PerspectiveCamera(
      BASE_FOV,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.06,
      220,
    );
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0xb88b58, 0.72);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.45);
    sun.position.set(28, 46, 22);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 180;
      const d = 90;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xc7dcf5, 0.35);
    rim.position.set(-24, 18, -28);
    this.scene.add(rim);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.mapData = buildDesertArena(this.scene, this.textures, !this.isSoftwareGl);
    this.botManager = new BotManager(this.scene, this.mapData.botSpawns, this.textures);
    this.pool = new EffectsPool(this.scene);
    this.grenades = new GrenadeSystem(this.scene);

    this.viewModel = buildWeaponViewModels();
    this.camera.add(this.viewModel.root);

    this.allShootables = [
      ...this.mapData.raycastWalls,
      ...this.botManager.hitboxTargets.map((t) => t.mesh),
    ];

    this.controls = new PointerLockControls(this.camera, canvas);
    this.controls.pointerSpeed = this.sensitivity;

    this.controls.addEventListener('lock', () => {
      if (this.phase === 'menu' || this.phase === 'paused') {
        this.phase = 'playing';
      }
      this.emitHud();
    });

    this.controls.addEventListener('unlock', () => {
      this.mouseDown = false;
      this.keys = {};
      this.setScoped(false, true);
      if (this.phase === 'playing') {
        // In online waiting/countdown, keep HUD visible without forcing pause screen
        if (
          this.mode === 'online' &&
          (this.onlineStatus === 'waiting' || this.onlineStatus === 'countdown')
        ) {
          this.emitHud();
          return;
        }
        this.phase = 'paused';
        this.emitHud();
      }
    });

    this.resetRound(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = (e) => this.handleMouseUp(e);
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onContextMenuBound = (e) => e.preventDefault();

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('wheel', this.onWheelBound, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenuBound);

    this.emitHud();
    this.startLoop();
  }

  public getRadarGeometry(): { blocks: RadarBlock[]; halfSize: number } {
    return {
      blocks: this.mapData.radarBlocks,
      halfSize: this.mapData.arenaHalfSize,
    };
  }

  public setSensitivity(val: number): void {
    this.sensitivity = Math.max(0.2, Math.min(3.0, val));
    this.controls.pointerSpeed = this.isScoped ? this.sensitivity * 0.44 : this.sensitivity;
  }

  public startOrResume(): void {
    this.sound.unlock();
    if (this.mode === 'online') {
      if (this.phase === 'victory' || this.phase === 'defeat') {
        return;
      }
      this.phase = 'playing';
      this.tryLockPointer();
      this.emitHud();
      return;
    }

    if (this.phase === 'victory' || this.phase === 'defeat') {
      this.resetRound(false);
    }
    this.phase = 'playing';
    this.tryLockPointer();
    this.emitHud();
  }

  public restartMatch(): void {
    this.sound.unlock();
    if (this.mode === 'online') {
      this.requestRematch();
      return;
    }
    this.resetRound(false);
    this.phase = 'playing';
    this.tryLockPointer();
    this.emitHud();
  }

  public startOfflineBots(): void {
    this.sound.unlock();
    this.leaveOnlineRoom(false);
    this.mode = 'bots';
    this.onlineStatus = 'idle';
    this.kills = 0;
    this.deaths = 0;
    this.roundsWon = 0;
    this.roundsLost = 0;
    this.rebuildShootables();
    this.resetRound(false);
    this.phase = 'playing';
    this.tryLockPointer();
    this.emitHud();
  }

  public async joinOnlineRoom(rawCode: string, createNew: boolean, quickMatch = false): Promise<void> {
    this.sound.unlock();
    const code = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
    if (!quickMatch && code.length < 3) {
      this.onNetErrorCb?.('Vui lòng nhập mã phòng 3–6 ký tự');
      return;
    }

    this.onNetErrorCb?.(null);
    this.leaveOnlineRoom(false);

    this.mode = 'online';
    this.onlineStatus = 'connecting';
    this.roomCode = quickMatch ? 'ĐANG GHÉP' : code;
    this.kills = 0;
    this.deaths = 0;
    this.scoreboard = [];
    this.roundsWon = 0;
    this.roundsLost = 0;
    this.rematchRequestedByMe = false;
    this.rematchRequestedByOpponent = false;
    this.countdownTimer = 0;

    // Hide offline AI bots when entering online multiplayer.
    for (const bot of this.botManager.bots) {
      bot.alive = false;
      bot.root.visible = false;
    }
    this.rebuildShootables();
    this.emitHud();

    const client = new SoloNetClient({
      onSlot: (payload) => {
        this.mySlot = payload.slot;
        this.mySpawn = {
          x: payload.x ?? 0,
          z: payload.z ?? (payload.slot === 0 ? 70 : -70),
          yaw: payload.yaw ?? (payload.slot === 0 ? Math.PI : 0),
        };
        this.roomCode = payload.code || code;
        this.resetRound(false);
        this.phase = 'playing';
        if (this.remotePlayers.size > 0) {
          this.startOnlineCountdown();
        } else {
          this.onlineStatus = 'waiting';
          this.emitHud();
        }
      },
      onRemoteJoined: (id, snap) => {
        this.ensureRemoteOpponent(id, snap.x, snap.z, snap.r);
        if (this.onlineStatus === 'waiting') this.startOnlineCountdown();
      },
      onScores: (scores) => {
        this.scoreboard = scores;
        const self = scores.find((entry) => entry.id === client.myId);
        if (self) {
          this.kills = self.kills;
          this.deaths = self.deaths;
        }
        this.emitHud();
      },
      onRemoteState: () => {},
      onRemoteEvent: (ev) => this.handleRemoteEvent(ev),
      onRemoteLeave: (id) => {
        this.removeRemoteOpponent(id);
        if (this.mode === 'online' && this.remotePlayers.size === 0) {
          this.onlineStatus = 'waiting';
          this.phase = 'playing';
          if (this.controls.isLocked) this.controls.unlock();
          this.killfeed = [
            {
              id: this.killfeedSeq++,
              killer: 'Hệ thống',
              victim: 'Người chơi đã rời phòng',
              weapon: 'INFO',
              headshot: false,
              killerIsPlayer: false,
              timestamp: performance.now(),
            },
            ...this.killfeed,
          ].slice(0, 5);
          this.emitHud();
        }
      },
      onDisconnected: (reason) => {
        if (this.mode === 'online') {
          this.onlineStatus = 'disconnected';
          this.phase = 'menu';
          if (this.controls.isLocked) this.controls.unlock();
          this.onNetErrorCb?.(reason);
          this.emitHud();
        }
      },
    });

    this.netClient = client;

    try {
      await client.connect(code, createNew, quickMatch);
    } catch (err) {
      this.netClient?.disconnect();
      this.netClient = null;
      this.mode = 'bots';
      this.onlineStatus = 'idle';
      this.phase = 'menu';
      const msg = err instanceof Error ? err.message : 'Không thể kết nối phòng đấu';
      this.onNetErrorCb?.(`Lỗi kết nối: ${msg}`);
      this.emitHud();
    }
  }

  public leaveOnlineRoom(returnToMenu = true): void {
    if (this.netClient) {
      this.netClient.disconnect();
      this.netClient = null;
    }
    this.removeRemoteOpponent();
    this.mode = 'bots';
    this.onlineStatus = 'idle';
    this.roomCode = '';
    this.countdownTimer = 0;
    this.rematchRequestedByMe = false;
    this.rematchRequestedByOpponent = false;
    this.rebuildShootables();
    if (returnToMenu) {
      if (this.controls.isLocked) this.controls.unlock();
      this.resetRound(true);
      this.phase = 'menu';
      this.emitHud();
    }
  }

  public requestRematch(): void {
    if (this.mode !== 'online' || !this.netClient?.connected) return;
    if (!this.remoteOpponent) {
      this.onlineStatus = 'waiting';
      this.phase = 'playing';
      this.emitHud();
      return;
    }
    this.rematchRequestedByMe = true;
    this.netClient.sendEvent({ k: 'rr' });
    if (this.rematchRequestedByOpponent) {
      this.startOnlineCountdown();
    } else {
      this.emitHud();
    }
  }

  public lockPointerIfPlaying(): void {
    this.sound.unlock();
    if (this.phase === 'playing') {
      this.tryLockPointer();
    }
  }

  private tryLockPointer(): void {
    try {
      this.controls.lock();
    } catch {
      // Ignore browser pointer lock rejection when not in user gesture
    }
  }

  private startOnlineCountdown(): void {
    this.rematchRequestedByMe = false;
    this.rematchRequestedByOpponent = false;
    this.resetRound(false);
    this.onlineStatus = 'countdown';
    this.countdownTimer = 3.0;
    this.phase = 'playing';
    this.emitHud();
  }

  private ensureRemoteOpponent(id: string, x: number, z: number, yaw: number): void {
    if (this.remotePlayers.has(id)) return;
    const actor = new RemoteOpponentActor(id, this.scene, this.textures);
    actor.resetForRound(new THREE.Vector3(x, 0, z), yaw);
    this.remotePlayers.set(id, actor);
    this.remoteOpponent ??= actor;
    this.remoteHitboxes = [];
    for (const remotePlayer of this.remotePlayers.values()) {
      remotePlayer.collectHitboxes(this.remoteHitboxes);
    }
    this.rebuildShootables();
  }

  private removeRemoteOpponent(id?: string): void {
    if (id) {
      const actor = this.remotePlayers.get(id);
      if (actor) actor.dispose(this.scene);
      this.remotePlayers.delete(id);
    } else {
      for (const actor of this.remotePlayers.values()) actor.dispose(this.scene);
      this.remotePlayers.clear();
    }

    this.remoteOpponent = this.remotePlayers.values().next().value ?? null;
    this.remoteHitboxes = [];
    for (const actor of this.remotePlayers.values()) actor.collectHitboxes(this.remoteHitboxes);
    this.rebuildShootables();
  }

  private rebuildShootables(): void {
    if (this.mode === 'online') {
      this.allShootables = [
        ...this.mapData.raycastWalls,
        ...this.remoteHitboxes.map((t) => t.mesh),
      ];
    } else {
      this.allShootables = [
        ...this.mapData.raycastWalls,
        ...this.botManager.hitboxTargets.map((t) => t.mesh),
      ];
    }
  }

  private handleRemoteEvent(ev: NetEvent): void {
    if (this.mode !== 'online') return;

    if (ev.k === 'cd') {
      if (this.remotePlayers.size > 0 && (this.onlineStatus === 'waiting' || this.phase === 'victory' || this.phase === 'defeat')) {
        this.startOnlineCountdown();
      }
      return;
    }

    if (ev.k === 'rr') {
      this.rematchRequestedByOpponent = true;
      if (ev.both || this.rematchRequestedByMe) {
        this.startOnlineCountdown();
      } else {
        this.emitHud();
      }
      return;
    }

    if (ev.k === 'rr_go') {
      this.startOnlineCountdown();
      return;
    }

    if (ev.k === 'rs') {
      if (ev.to === this.netClient?.myId) this.respawnOnlinePlayer(ev);
      return;
    }

    const timeline = this.netClient?.getTimeline(ev.f);

    if (ev.k === 's') {
      const actor = this.remotePlayers.get(ev.f);
      const fireFx = () => {
        if (!actor) return;
        actor.firingRecentlyTimer = 1.6;
        const dist = actor.position.distanceTo(this.playerPos);
        const vol = Math.max(0.14, 1 - dist / 52);
        if (ev.w === 'awp') this.sound.playAwpShot();
        else if (ev.w === 'pistol') this.sound.playPistolShot(vol);
        else if (ev.w === 'knife') this.sound.playKnifeSlash(false);
        else this.sound.playRifleShot(vol);

        if (ev.w !== 'knife') {
          _netOrigin.set(ev.mx, ev.my, ev.mz);
          _netDir.set(ev.ex, ev.ey, ev.ez);
          this.pool.spawnTracer(_netOrigin, _netDir, ev.w === 'awp' ? 0xffffff : 0xff8a65);
        }
      };
      if (timeline) timeline.scheduleEvent(ev.t, fireFx);
      else fireFx();
    } else if (ev.k === 'd') {
      const applyHit = () => {
        const nowMs = performance.now();
        if (ev.to === this.netClient?.myId) {
          this.applyOnlinePlayerDamage(ev.dmg, ev.ax, ev.az, ev.w, ev.hs, nowMs, ev.hp, ev.armor);
          return;
        }

        if (ev.to) {
          const target = this.remotePlayers.get(ev.to);
          if (target) {
            target.hp = ev.hp ?? Math.max(0, target.hp - ev.dmg);
            target.triggerHitFlash();
            if (ev.killed) target.triggerDeath(new THREE.Vector3(ev.dx, 0, ev.dz));
          }
        }

        if (ev.f === this.netClient?.myId) {
          this.hitMarker = ev.hs ? 'head' : 'body';
          this.hitMarkerTimer = 0.2;
          if (ev.hs) {
            this.headshotBanner = nowMs;
            this.sound.playHeadshot();
          } else {
            this.sound.playBodyHit();
          }
        }

        if (ev.killed) {
          const killer = ev.f === this.netClient?.myId ? 'Bạn' : this.playerName(ev.f);
          const victim = ev.to === this.netClient?.myId ? 'Bạn' : this.playerName(ev.to ?? '');
          this.registerKill(killer, victim, WEAPON_SPECS[ev.w]?.shortName ?? 'AK-47', ev.hs, ev.f === this.netClient?.myId, nowMs);
        }
      };
      if (timeline) timeline.scheduleEvent(ev.t, applyHit);
      else applyHit();
    } else if (ev.k === 'g') {
      const spawnGrenade = () => {
        _netOrigin.set(ev.ox, ev.oy, ev.oz);
        _netDir.set(ev.dx, ev.dy, ev.dz).normalize();
        this.grenades.throwGrenade(ev.kind, _netOrigin, _netDir);
        this.sound.playGrenadeThrow();
      };
      if (timeline) timeline.scheduleEvent(ev.t, spawnGrenade);
      else spawnGrenade();
    }
  }

  private playerName(id: string): string {
    return this.scoreboard.find((entry) => entry.id === id)?.name ?? 'Đối thủ';
  }

  private respawnOnlinePlayer(spawn: { x: number; y: number; z: number; r: number }): void {
    this.playerPos.set(spawn.x, spawn.y, spawn.z);
    this.playerVel.set(0, 0, 0);
    this.hp = 100;
    this.armor = 100;
    this.eyeHeight = STAND_EYE_HEIGHT;
    this.onGround = true;
    this.camera.position.set(spawn.x, spawn.y + this.eyeHeight, spawn.z);
    _euler.set(0, spawn.r - Math.PI, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);
    this.weaponStates = {
      rifle: { mag: WEAPON_SPECS.rifle.magSize, reserve: WEAPON_SPECS.rifle.reserveMax },
      pistol: { mag: WEAPON_SPECS.pistol.magSize, reserve: WEAPON_SPECS.pistol.reserveMax },
      knife: { mag: 0, reserve: 0 },
      awp: { mag: WEAPON_SPECS.awp.magSize, reserve: WEAPON_SPECS.awp.reserveMax },
    };
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireTimer = 0;
    this.damageFlash = 0;
    this.phase = 'playing';
    this.onlineStatus = 'playing';
    this.tryLockPointer();
    this.emitHud();
  }

  private applyOnlinePlayerDamage(
    dmg: number,
    atkX: number,
    atkZ: number,
    weaponId: WeaponId,
    headshot: boolean,
    nowMs: number,
    authoritativeHp?: number,
    authoritativeArmor?: number,
  ): void {
    if (this.mode !== 'online' || this.onlineStatus !== 'playing') return;

    if (authoritativeArmor === undefined && this.armor > 0) {
      this.armor = Math.max(0, this.armor - Math.round(dmg * 0.35));
    }
    this.armor = authoritativeArmor ?? this.armor;
    this.hp = authoritativeHp ?? Math.max(0, this.hp - dmg);
    this.damageFlash = 1.0;
    this.punchPitch += headshot ? 0.036 : 0.022;
    this.punchRoll += (Math.random() - 0.5) * 0.045;

    this.camera.getWorldDirection(_forward);
    const camYaw = Math.atan2(_forward.x, _forward.z);
    const atkYaw = Math.atan2(atkX - this.playerPos.x, atkZ - this.playerPos.z);
    this.damageAngle = atkYaw - camYaw;

    this.sound.playPlayerHurt();

    if (this.hp <= 0) {
      this.deaths++;
      const wName = WEAPON_SPECS[weaponId]?.shortName ?? 'AK-47';
      this.registerKill('Đối thủ', 'Bạn', wName, headshot, false, nowMs);
      this.endRound(false);
    }
  }

  private isOnlineInputLocked(): boolean {
    return (
      this.mode === 'online' &&
      (this.onlineStatus === 'connecting' ||
        this.onlineStatus === 'waiting' ||
        this.onlineStatus === 'countdown' ||
        this.onlineStatus === 'disconnected')
    );
  }

  public resetRound(keepMenuPhase: boolean): void {
    this.hp = 100;
    this.armor = 100;
    this.roundTimeLeft = 120;
    this.roundKillStreak = 0;
    this.multiKill = null;
    this.smokeCount = 2;
    this.flashCount = 2;
    this.flashAlpha = 0;
    this.punchPitch = 0;
    this.punchRoll = 0;

    if (this.mode === 'online') {
      this.playerPos.set(this.mySpawn.x, 0, this.mySpawn.z);
      _euler.set(0, this.mySpawn.yaw - Math.PI, 0, 'YXZ');
    } else {
      this.playerPos.copy(this.mapData.playerSpawn);
      _euler.set(0, 0, 0, 'YXZ');
    }

    this.playerVel.set(0, 0, 0);
    this.eyeHeight = STAND_EYE_HEIGHT;
    this.onGround = true;

    this.camera.position.set(this.playerPos.x, this.playerPos.y + this.eyeHeight, this.playerPos.z);
    this.camera.quaternion.setFromEuler(_euler);

    this.weaponStates = {
      rifle: { mag: WEAPON_SPECS.rifle.magSize, reserve: WEAPON_SPECS.rifle.reserveMax },
      pistol: { mag: WEAPON_SPECS.pistol.magSize, reserve: WEAPON_SPECS.pistol.reserveMax },
      knife: { mag: 0, reserve: 0 },
      awp: { mag: WEAPON_SPECS.awp.magSize, reserve: WEAPON_SPECS.awp.reserveMax },
    };
    this.setScoped(false, true);
    this.switchWeapon('rifle', true);

    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireTimer = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.recoilBloom = 0;
    this.damageFlash = 0;
    this.hitMarker = 'none';
    this.hitMarkerTimer = 0;
    this.killfeed = [];

    this.pool.clearAll();
    this.grenades.clearAll();
    if (this.mode === 'bots') {
      this.botManager.resetAll(this.mapData.botSpawns);
    }

    if (!keepMenuPhase) {
      this.phase = 'playing';
    }
    this.emitHud();
  }

  private setScoped(scoped: boolean, silent = false): void {
    if (this.isScoped === scoped) return;
    this.isScoped = scoped;
    this.controls.pointerSpeed = scoped ? this.sensitivity * 0.44 : this.sensitivity;
    if (!silent) {
      this.sound.playScopeToggle();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.keys[e.code] = true;
    if (this.phase !== 'playing') return;

    if (e.code === 'Digit1') this.switchWeapon('rifle', false);
    else if (e.code === 'Digit2') this.switchWeapon('pistol', false);
    else if (e.code === 'Digit3') this.switchWeapon('knife', false);
    else if (e.code === 'Digit4') this.switchWeapon('awp', false);
    else if (e.code === 'KeyR') this.startReload();
    else if (e.code === 'KeyG') this.throwUtility('smoke');
    else if (e.code === 'KeyF') this.throwUtility('flash');
    else if (e.code === 'Space' && this.onGround && !this.isOnlineInputLocked()) {
      this.playerVel.y = JUMP_VELOCITY;
      this.onGround = false;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys[e.code] = false;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.phase !== 'playing' || !this.controls.isLocked) return;
    this.sound.unlock();
    if (this.isOnlineInputLocked()) return;

    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseJustPressed = true;
    } else if (e.button === 2) {
      if (this.activeWeapon === 'awp' && !this.isReloading && this.fireTimer <= 0.1) {
        this.setScoped(!this.isScoped);
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.mouseDown = false;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.controls.isLocked) return;
    const scale = this.isScoped ? 0.00006 : 0.00018;
    this.mouseSwayX = THREE.MathUtils.clamp(this.mouseSwayX - e.movementX * scale, -0.045, 0.045);
    this.mouseSwayY = THREE.MathUtils.clamp(this.mouseSwayY + e.movementY * scale, -0.045, 0.045);
  }

  private handleWheel(e: WheelEvent): void {
    if (this.phase !== 'playing' || !this.controls.isLocked) return;
    const order: WeaponId[] = ['rifle', 'pistol', 'knife', 'awp'];
    const idx = order.indexOf(this.activeWeapon);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
    this.switchWeapon(order[nextIdx], false);
  }

  public switchWeapon(id: WeaponId, silent = false): void {
    if (this.activeWeapon === id && !silent) return;
    this.activeWeapon = id;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireTimer = Math.max(this.fireTimer, 0.16);
    this.recoilBloom *= 0.4;
    this.setScoped(false, true);

    this.viewModel.models.rifle.visible = id === 'rifle';
    this.viewModel.models.pistol.visible = id === 'pistol';
    this.viewModel.models.knife.visible = id === 'knife';
    this.viewModel.models.awp.visible = id === 'awp';
    this.viewModel.muzzleFlash.visible = false;

    if (!silent) {
      this.kickbackZ = 0.06;
      this.sound.playWeaponSwitch();
    }
  }

  private throwUtility(kind: GrenadeKind): void {
    if (!this.controls.isLocked || this.isOnlineInputLocked()) return;
    if (kind === 'smoke') {
      if (this.smokeCount <= 0) return;
      this.smokeCount--;
    } else {
      if (this.flashCount <= 0) return;
      this.flashCount--;
    }

    this.camera.getWorldDirection(_shootDir);
    this.grenades.throwGrenade(kind, this.camera.position, _shootDir);
    if (this.mode === 'online' && this.netClient?.connected) {
      this.netClient.sendEvent({
        k: 'g',
        kind,
        ox: Number(this.camera.position.x.toFixed(2)),
        oy: Number(this.camera.position.y.toFixed(2)),
        oz: Number(this.camera.position.z.toFixed(2)),
        dx: Number(_shootDir.x.toFixed(3)),
        dy: Number(_shootDir.y.toFixed(3)),
        dz: Number(_shootDir.z.toFixed(3)),
      });
    }
    this.sound.playGrenadeThrow();
    this.kickbackZ = 0.05;
    this.emitHud();
  }

  private startReload(): void {
    if (this.isReloading) return;
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (spec.magSize === 0) return;
    const st = this.weaponStates[this.activeWeapon];
    if (st.mag >= spec.magSize || st.reserve <= 0) return;

    this.setScoped(false, true);
    this.isReloading = true;
    this.reloadTimer = spec.reloadTime;
    this.sound.playReload(spec.reloadTime);
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDelta = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const delta = Math.min(rawDelta, 0.05);

      this.fpsAccum += rawDelta;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.update(delta, now);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private update(delta: number, nowMs: number): void {
    if (this.phase === 'menu') {
      const t = nowMs * 0.0003;
      this.camera.position.set(Math.sin(t) * 10, 6.2, Math.cos(t) * 16 + 4);
      this.camera.lookAt(0, 1.4, -4);
      this.viewModel.root.visible = false;
      return;
    }

    // Keep online synchronization alive even during pause/end-of-round screens
    if (this.mode === 'online' && this.netClient?.connected) {
      this.updateOnlineSync(delta);
    }

    if (this.phase !== 'playing') {
      this.pool.update(delta);
      if (this.mode === 'online') {
        this.grenades.update(
          delta,
          this.mapData.colliders,
          this.mapData.arenaHalfSize,
          () => this.sound.playGrenadeBounce(),
          (kind, pos) => this.handleGrenadeDetonation(kind, pos),
        );
        this.hudEmitTimer += delta;
        if (this.hudEmitTimer >= 0.05) {
          this.hudEmitTimer = 0;
          this.emitHud();
        }
      }
      return;
    }

    // Handle 3-2-1 Online Countdown
    if (this.mode === 'online' && this.onlineStatus === 'countdown') {
      this.countdownTimer = Math.max(0, this.countdownTimer - delta);
      if (this.countdownTimer <= 0) {
        this.onlineStatus = 'playing';
        this.emitHud();
      }
    }

    if (!this.isOnlineInputLocked()) {
      this.roundTimeLeft = Math.max(0, this.roundTimeLeft - delta);
      if (this.roundTimeLeft <= 0) {
        this.endRound(false);
        return;
      }
    }

    // Timers
    if (this.fireTimer > 0) this.fireTimer -= delta;
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= delta;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - delta * 2.4);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - delta / 2.5);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= delta;
      if (this.muzzleFlashTimer <= 0) this.viewModel.muzzleFlash.visible = false;
    }

    if (this.multiKill && nowMs - this.multiKill.timestamp > 2800) {
      this.multiKill = null;
    }

    // Smooth Scope FOV transition
    const targetFov = this.isScoped ? SCOPED_FOV : BASE_FOV;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 22, delta);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.viewModel.root.visible = !this.isScoped;

    if (this.isReloading) {
      this.reloadTimer -= delta;
      if (this.reloadTimer <= 0) {
        this.finishReload();
      }
    }

    if (!this.isOnlineInputLocked()) {
      // 1. Player CS2 Movement Physics
      this.updatePlayerMovement(delta);

      // 2. Recoil Recovery, Camera Punch & Weapon Firing
      this.updateWeapons(delta, nowMs);
    }

    // 3. ViewModel Sway, Bobbing & Animations
    this.updateViewModel(delta);

    // 4. Grenades (Smoke & Flashbang)
    this.grenades.update(
      delta,
      this.mapData.colliders,
      this.mapData.arenaHalfSize,
      () => this.sound.playGrenadeBounce(),
      (kind, pos) => this.handleGrenadeDetonation(kind, pos),
    );

    // 5. Bot AI (offline mode only)
    if (this.mode === 'bots') {
      this.updateBots(delta, nowMs);
    }

    // 6. Object Pools Update
    this.pool.update(delta);

    if (this.killfeed.length > 0) {
      this.killfeed = this.killfeed.filter((k) => nowMs - k.timestamp < 6500);
    }

    this.hudEmitTimer += delta;
    if (this.hudEmitTimer >= 0.032) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updateOnlineSync(delta: number): void {
    if (!this.netClient?.connected) return;

    const isCrouching = Boolean(this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['KeyC']);
    this.camera.getWorldDirection(_forward);
    const yaw = Math.atan2(_forward.x, _forward.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(_forward.y, -0.99, 0.99));

    this.netClient.tick(delta, {
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      vx: this.playerVel.x,
      vz: this.playerVel.z,
      yaw,
      pitch,
      weapon: this.activeWeapon,
      crouch: isCrouching,
      hp: this.hp,
      alive: this.hp > 0 && this.phase !== 'defeat',
    });

    for (const [id, actor] of this.remotePlayers) {
      const timeline = this.netClient.getTimeline(id);
      if (!timeline) continue;

      actor.updateFromPose(delta, timeline.sample(delta));
      if (actor.alive) {
        _remoteTargetEye.set(actor.position.x, actor.position.y + 1.55, actor.position.z);
        _toFlash.copy(_remoteTargetEye).sub(this.camera.position);
        const dist = _toFlash.length();
        let spotted = false;
        if (dist > 0.1 && dist < 58) {
          _toFlash.divideScalar(dist);
          if (!this.grenades.isRayBlockedBySmoke(this.camera.position, _toFlash, dist)) {
            this.raycaster.set(this.camera.position, _toFlash);
            this.raycaster.far = dist;
            const wallHits = this.raycaster.intersectObjects(this.mapData.raycastWalls, false);
            this.raycaster.far = Infinity;
            if (wallHits.length === 0) spotted = true;
          }
        }
        actor.spottedByPlayer = spotted;
      } else {
        actor.spottedByPlayer = false;
      }
    }
  }

  private handleGrenadeDetonation(kind: GrenadeKind, pos: THREE.Vector3): void {
    const distToPlayer = pos.distanceTo(this.camera.position);

    if (kind === 'smoke') {
      this.sound.playSmokePop(Math.max(0.15, 1 - distToPlayer / 45));
      return;
    }

    // Flashbang detonation: blind player & bots in LoS
    let playerBlind = 0;
    if (distToPlayer < 26) {
      _toFlash.copy(pos).sub(this.camera.position);
      const len = _toFlash.length();
      if (len > 0.05) {
        _toFlash.divideScalar(len);
        this.raycaster.set(this.camera.position, _toFlash);
        this.raycaster.far = len;
        const wallHits = this.raycaster.intersectObjects(this.mapData.raycastWalls, false);
        this.raycaster.far = Infinity;

        if (wallHits.length === 0) {
          this.camera.getWorldDirection(_forward);
          const dot = _forward.dot(_toFlash);
          const distFactor = Math.max(0.25, 1 - distToPlayer / 26);
          if (dot > 0.35) playerBlind = 1.0 * distFactor;
          else if (dot > -0.2) playerBlind = 0.45 * distFactor;
          else playerBlind = 0.14 * distFactor;
        }
      }
    }

    if (playerBlind > 0.05) {
      this.flashAlpha = Math.max(this.flashAlpha, Math.min(1, playerBlind));
      this.punchPitch += 0.04 * playerBlind;
    }
    this.sound.playFlashbang(playerBlind);

    // Check Bots in LoS of Flashbang
    for (const bot of this.botManager.bots) {
      if (!bot.alive) continue;
      _botEye.set(bot.position.x, 1.62, bot.position.z);
      const dist = _botEye.distanceTo(pos);
      if (dist > 25) continue;

      _toFlash.copy(pos).sub(_botEye).divideScalar(Math.max(0.01, dist));
      this.raycaster.set(_botEye, _toFlash);
      this.raycaster.far = dist;
      const wallHits = this.raycaster.intersectObjects(this.mapData.raycastWalls, false);
      this.raycaster.far = Infinity;

      if (wallHits.length === 0) {
        _botForward.set(Math.sin(bot.yaw), 0, Math.cos(bot.yaw));
        const dot = _botForward.dot(_toFlash);
        if (dot > -0.25 || dist < 5.5) {
          bot.applyFlash(3.0);
        }
      }
    }
  }

  private updatePlayerMovement(delta: number): void {
    const isCrouching = Boolean(this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['KeyC']);
    const isWalking = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    const weaponSpec = WEAPON_SPECS[this.activeWeapon];

    let maxSpeed = weaponSpec.maxSpeed;
    if (this.isScoped) maxSpeed *= 0.56;
    if (isCrouching) maxSpeed *= 0.36;
    else if (isWalking) maxSpeed *= 0.52;

    const targetEye = isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEye, 16, delta);

    this.camera.getWorldDirection(_forward);
    _forward.y = 0;
    if (_forward.lengthSq() > 0.0001) _forward.normalize();
    _right.crossVectors(_forward, THREE.Object3D.DEFAULT_UP).normalize();

    const moveFwd = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
    const moveRight = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);

    _wishDir.set(0, 0, 0);
    _wishDir.addScaledVector(_forward, moveFwd);
    _wishDir.addScaledVector(_right, moveRight);
    const hasInput = _wishDir.lengthSq() > 0.001;
    if (hasInput) _wishDir.normalize();

    if (this.onGround) {
      const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (speed > 0.001) {
        const stopSpeed = 2.2;
        const control = speed < stopSpeed ? stopSpeed : speed;
        const drop = control * 8.2 * delta;
        const newSpeed = Math.max(0, speed - drop) / speed;
        this.playerVel.x *= newSpeed;
        this.playerVel.z *= newSpeed;
      }

      if (hasInput) {
        const accel = 13.5;
        const currentSpeedInWish = this.playerVel.x * _wishDir.x + this.playerVel.z * _wishDir.z;
        const addSpeed = maxSpeed - currentSpeedInWish;
        if (addSpeed > 0) {
          const accelSpeed = Math.min(accel * maxSpeed * delta, addSpeed);
          this.playerVel.x += _wishDir.x * accelSpeed;
          this.playerVel.z += _wishDir.z * accelSpeed;
        }
      }
    } else if (hasInput) {
      const airMax = 2.2;
      const currentSpeedInWish = this.playerVel.x * _wishDir.x + this.playerVel.z * _wishDir.z;
      const addSpeed = airMax - currentSpeedInWish;
      if (addSpeed > 0) {
        const accelSpeed = Math.min(18 * delta, addSpeed);
        this.playerVel.x += _wishDir.x * accelSpeed;
        this.playerVel.z += _wishDir.z * accelSpeed;
      }
    }

    this.playerVel.y -= GRAVITY * delta;

    const colliders = this.mapData.colliders;
    const playerHeight = isCrouching ? 1.32 : 1.85;

    this.playerPos.x += this.playerVel.x * delta;
    this.resolveHorizontalCollisions(colliders, playerHeight, 'x');

    this.playerPos.z += this.playerVel.z * delta;
    this.resolveHorizontalCollisions(colliders, playerHeight, 'z');

    this.playerPos.y += this.playerVel.y * delta;
    this.resolveVerticalCollisions(colliders, playerHeight);

    const bound = this.mapData.arenaHalfSize - PLAYER_RADIUS;
    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -bound, bound);
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -bound, bound);

    this.camera.position.set(this.playerPos.x, this.playerPos.y + this.eyeHeight, this.playerPos.z);

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.onGround && horizSpeed > 2.4 && !isWalking && !isCrouching) {
      this.footstepTimer -= delta * (horizSpeed / 6.0);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.36;
        this.sound.playFootstep(1.0);
        for (const bot of this.botManager.bots) {
          bot.notifyPlayerNoise(this.playerPos, 16);
        }
      }
    } else {
      this.footstepTimer = 0.08;
    }
  }

  private resolveHorizontalCollisions(colliders: AABBCollider[], playerHeight: number, axis: 'x' | 'z'): void {
    const feetY = this.playerPos.y;
    const headY = feetY + playerHeight;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (headY <= c.minY + 0.05 || feetY >= c.maxY - 0.05) continue;

      const closestX = Math.max(c.minX, Math.min(this.playerPos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(this.playerPos.z, c.maxZ));
      const dx = this.playerPos.x - closestX;
      const dz = this.playerPos.z - closestZ;

      if (dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (c.maxY - feetY <= 0.52 && this.playerVel.y <= 0.5) {
          this.playerPos.y = c.maxY;
          this.playerVel.y = 0;
          this.onGround = true;
          continue;
        }

        if (axis === 'x') {
          if (this.playerPos.x < (c.minX + c.maxX) * 0.5) {
            this.playerPos.x = c.minX - PLAYER_RADIUS - 0.001;
          } else {
            this.playerPos.x = c.maxX + PLAYER_RADIUS + 0.001;
          }
          this.playerVel.x = 0;
        } else {
          if (this.playerPos.z < (c.minZ + c.maxZ) * 0.5) {
            this.playerPos.z = c.minZ - PLAYER_RADIUS - 0.001;
          } else {
            this.playerPos.z = c.maxZ + PLAYER_RADIUS + 0.001;
          }
          this.playerVel.z = 0;
        }
      }
    }
  }

  private resolveVerticalCollisions(colliders: AABBCollider[], playerHeight: number): void {
    this.onGround = false;
    if (this.playerPos.y <= 0) {
      this.playerPos.y = 0;
      this.playerVel.y = 0;
      this.onGround = true;
    }

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const closestX = Math.max(c.minX, Math.min(this.playerPos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(this.playerPos.z, c.maxZ));
      const dx = this.playerPos.x - closestX;
      const dz = this.playerPos.z - closestZ;

      if (dx * dx + dz * dz < (PLAYER_RADIUS - 0.04) ** 2) {
        if (this.playerVel.y <= 0 && this.playerPos.y <= c.maxY + 0.04 && this.playerPos.y >= c.maxY - 0.45) {
          this.playerPos.y = c.maxY;
          this.playerVel.y = 0;
          this.onGround = true;
        } else if (
          this.playerVel.y > 0 &&
          this.playerPos.y + playerHeight >= c.minY &&
          this.playerPos.y + playerHeight <= c.minY + 0.45
        ) {
          this.playerPos.y = c.minY - playerHeight - 0.01;
          this.playerVel.y = 0;
        }
      }
    }
  }

  private finishReload(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const st = this.weaponStates[this.activeWeapon];
    const needed = spec.magSize - st.mag;
    const take = Math.min(needed, st.reserve);
    st.mag += take;
    st.reserve -= take;
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  private updateWeapons(delta: number, nowMs: number): void {
    const spec = WEAPON_SPECS[this.activeWeapon];

    // Decay recoil bloom & smooth camera recoil + camera punch recovery
    this.recoilBloom = Math.max(0, this.recoilBloom - spec.recoilDecay * 0.0085 * delta);
    const recoverFactor = Math.min(1, delta * spec.recoilDecay);
    const prevPitch = this.recoilPitchOffset;
    const prevYaw = this.recoilYawOffset;
    this.recoilPitchOffset *= 1 - recoverFactor;
    this.recoilYawOffset *= 1 - recoverFactor;

    const prevPunchP = this.punchPitch;
    const prevPunchR = this.punchRoll;
    this.punchPitch = THREE.MathUtils.damp(this.punchPitch, 0, 18, delta);
    this.punchRoll = THREE.MathUtils.damp(this.punchRoll, 0, 18, delta);

    _euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    _euler.x = THREE.MathUtils.clamp(
      _euler.x - (prevPitch - this.recoilPitchOffset) - (prevPunchP - this.punchPitch),
      -Math.PI / 2 + 0.05,
      Math.PI / 2 - 0.05,
    );
    _euler.y -= prevYaw - this.recoilYawOffset;
    _euler.z = this.punchRoll;
    this.camera.quaternion.setFromEuler(_euler);

    const wantsFire = spec.automatic ? this.mouseDown : this.mouseJustPressed;
    this.mouseJustPressed = false;

    if (!wantsFire || this.fireTimer > 0 || this.isReloading || !this.controls.isLocked) {
      return;
    }

    if (this.activeWeapon === 'knife') {
      this.fireKnife(nowMs);
      return;
    }

    const st = this.weaponStates[this.activeWeapon];
    if (st.mag <= 0) {
      this.fireTimer = 0.25;
      this.sound.playDryFire();
      if (st.reserve > 0) this.startReload();
      return;
    }

    st.mag--;
    this.fireTimer = spec.fireInterval;

    const wasScoped = this.isScoped;
    if (this.activeWeapon === 'awp') {
      this.sound.playAwpShot();
      // Unscope automatically during AWP bolt-action cycle (CS2 feel)
      this.setScoped(false, true);
    } else if (this.activeWeapon === 'rifle') {
      this.sound.playRifleShot(1.0);
    } else {
      this.sound.playPistolShot(1.0);
    }

    for (const bot of this.botManager.bots) {
      bot.notifyPlayerNoise(this.playerPos, this.activeWeapon === 'awp' ? 52 : 36);
    }

    const isCrouching = Boolean(this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['KeyC']);
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const speedRatio = horizSpeed / spec.maxSpeed;

    let spread = spec.baseSpread * (isCrouching ? 0.65 : 1.0);
    // AWP hipfire (unscoped) has wide inaccuracy; scoped stationary is razor sharp!
    if (this.activeWeapon === 'awp' && !wasScoped) {
      spread += 0.052;
    }
    if (speedRatio > 0.18) {
      spread += spec.moveSpreadFactor * (speedRatio - 0.18);
    }
    if (!this.onGround) {
      spread += spec.jumpSpread;
    }
    spread += this.recoilBloom * (isCrouching ? 0.68 : 1.0);

    _shootOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_shootDir);
    _shootDir.x += (Math.random() - 0.5) * 2 * spread;
    _shootDir.y += (Math.random() - 0.5) * 2 * spread;
    _shootDir.z += (Math.random() - 0.5) * 2 * spread;
    _shootDir.normalize();

    this.raycaster.set(_shootOrigin, _shootDir);
    this.raycaster.far = spec.range;
    const hits = this.raycaster.intersectObjects(this.allShootables, false);
    this.raycaster.far = Infinity;

    _muzzleWorld.copy(this.viewModel.muzzleTipOffset[this.activeWeapon]);
    this.camera.localToWorld(_muzzleWorld);

    if (!wasScoped) {
      this.viewModel.muzzleFlash.position.copy(this.viewModel.muzzleTipOffset[this.activeWeapon]);
      this.viewModel.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.viewModel.muzzleFlash.visible = true;
      this.muzzleFlashTimer = 0.045;
    }

    let hitHandled = false;
    let tracerEnd = _endPoint.copy(_shootOrigin).addScaledVector(_shootDir, 65);

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      const botId = hit.object.userData?.botId as string | undefined;
      const remoteId = hit.object.userData?.remoteId as string | undefined;

      const remote = remoteId ? this.remotePlayers.get(remoteId) : undefined;
      if (remoteId && remote) {
        if (!remote.alive) continue;
        const isHeadshot = hit.object.userData.zone === 'head';
        if (hit.face) {
          _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        } else {
          _normal.copy(_shootDir).negate();
        }
        this.pool.spawnSparks(hit.point, _normal, true, isHeadshot ? 10 : 6);
        this.pool.spawnTracer(_muzzleWorld, hit.point, this.activeWeapon === 'awp' ? 0xffffff : 0xffe49c);
        tracerEnd = hit.point;

        this.punchPitch += isHeadshot ? 0.014 : 0.006;
        this.punchRoll += (Math.random() - 0.5) * (isHeadshot ? 0.018 : 0.008);
        hitHandled = true;
        break;
      } else if (botId) {
        const bot = this.botManager.getBotById(botId);
        if (!bot || !bot.alive) continue;

        const isHeadshot = hit.object.userData.zone === 'head';
        const dmg = Math.round(spec.damageBody * (isHeadshot ? spec.headshotMult : 1));
        const knockback = this.activeWeapon === 'awp' ? 6.4 : isHeadshot ? 5.2 : 3.2;
        const killed = bot.applyDamage(dmg, this.playerPos, _shootDir, knockback);

        if (hit.face) {
          _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        } else {
          _normal.copy(_shootDir).negate();
        }
        this.pool.spawnSparks(hit.point, _normal, true, isHeadshot ? 10 : 6);
        this.pool.spawnTracer(_muzzleWorld, hit.point, this.activeWeapon === 'awp' ? 0xffffff : 0xffe49c);
        tracerEnd = hit.point;

        this.punchPitch += isHeadshot ? 0.014 : 0.006;
        this.punchRoll += (Math.random() - 0.5) * (isHeadshot ? 0.018 : 0.008);

        if (isHeadshot) {
          this.sound.playHeadshot();
          this.hitMarker = 'head';
          this.headshotBanner = nowMs;
        } else {
          this.sound.playBodyHit();
          this.hitMarker = 'body';
        }
        this.hitMarkerTimer = 0.2;

        if (killed) {
          this.registerKill('Bạn', bot.name, spec.shortName, isHeadshot, true, nowMs);
        }
        hitHandled = true;
        break;
      } else {
        if (hit.face) {
          _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        } else {
          _normal.copy(_shootDir).negate();
        }
        this.pool.spawnTracer(_muzzleWorld, hit.point, this.activeWeapon === 'awp' ? 0xffffff : 0xffe49c);
        this.pool.spawnImpact(hit.point, _normal);
        this.pool.spawnSparks(hit.point, _normal, false, 4);
        tracerEnd = hit.point;
        hitHandled = true;
        break;
      }
    }

    if (!hitHandled) {
      tracerEnd = _endPoint.copy(_shootOrigin).addScaledVector(_shootDir, 65);
      this.pool.spawnTracer(_muzzleWorld, tracerEnd, this.activeWeapon === 'awp' ? 0xffffff : 0xffe49c);
    }

    if (this.mode === 'online' && this.netClient?.connected) {
      this.netClient.sendEvent({
        k: 's',
        w: this.activeWeapon,
        mx: Number(_muzzleWorld.x.toFixed(2)),
        my: Number(_muzzleWorld.y.toFixed(2)),
        mz: Number(_muzzleWorld.z.toFixed(2)),
        ex: Number(tracerEnd.x.toFixed(2)),
        ey: Number(tracerEnd.y.toFixed(2)),
        ez: Number(tracerEnd.z.toFixed(2)),
        dx: Number(_shootDir.x.toFixed(3)),
        dy: Number(_shootDir.y.toFixed(3)),
        dz: Number(_shootDir.z.toFixed(3)),
      });
    }

    // Apply recoil kick to camera & viewmodel
    const crouchRecoilMult = isCrouching ? 0.65 : 1.0;
    const kickPitch = spec.recoilPitch * crouchRecoilMult;
    const kickYaw = (Math.random() - 0.5) * 2 * spec.recoilYaw * crouchRecoilMult;

    _euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    _euler.x = THREE.MathUtils.clamp(_euler.x + kickPitch, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
    _euler.y += kickYaw;
    this.camera.quaternion.setFromEuler(_euler);

    this.recoilPitchOffset += kickPitch * 0.72;
    this.recoilYawOffset += kickYaw * 0.65;
    this.recoilBloom = Math.min(0.068, this.recoilBloom + spec.recoilSpreadStep);
    this.kickbackZ = Math.min(0.14, this.kickbackZ + (this.activeWeapon === 'awp' ? 0.1 : 0.055));
    this.kickbackPitch = Math.min(0.22, this.kickbackPitch + (this.activeWeapon === 'awp' ? 0.14 : 0.085));

    if (st.mag === 0 && st.reserve > 0) {
      this.startReload();
    }
  }

  private fireKnife(nowMs: number): void {
    const spec = WEAPON_SPECS.knife;
    this.fireTimer = spec.fireInterval;
    this.knifeSwingTimer = 0.24;

    _shootOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_shootDir);
    this.raycaster.set(_shootOrigin, _shootDir);
    this.raycaster.far = spec.range;
    const hits = this.raycaster.intersectObjects(this.allShootables, false);
    this.raycaster.far = Infinity;

    if (this.mode === 'online' && this.netClient?.connected) {
      this.netClient.sendEvent({
        k: 's',
        w: 'knife',
        mx: Number(_shootOrigin.x.toFixed(2)),
        my: Number(_shootOrigin.y.toFixed(2)),
        mz: Number(_shootOrigin.z.toFixed(2)),
        ex: Number(_shootOrigin.x.toFixed(2)),
        ey: Number(_shootOrigin.y.toFixed(2)),
        ez: Number(_shootOrigin.z.toFixed(2)),
        dx: Number(_shootDir.x.toFixed(3)),
        dy: Number(_shootDir.y.toFixed(3)),
        dz: Number(_shootDir.z.toFixed(3)),
      });
    }

    let hitAny = false;
    for (const hit of hits) {
      const botId = hit.object.userData?.botId as string | undefined;
      const remoteId = hit.object.userData?.remoteId as string | undefined;

      const remote = remoteId ? this.remotePlayers.get(remoteId) : undefined;
      if (remoteId && remote) {
        if (!remote.alive) continue;
        this.pool.spawnSparks(hit.point, _shootDir.clone().negate(), true, 6);
        this.punchPitch += 0.01;
        hitAny = true;
        break;
      } else if (botId) {
        const bot = this.botManager.getBotById(botId);
        if (!bot || !bot.alive) continue;
        const isHead = hit.object.userData.zone === 'head';
        const dmg = Math.round(spec.damageBody * (isHead ? spec.headshotMult : 1));
        const killed = bot.applyDamage(dmg, this.playerPos, _shootDir, 4.0);
        this.pool.spawnSparks(hit.point, _shootDir.clone().negate(), true, 6);
        this.punchPitch += 0.01;
        if (isHead) {
          this.sound.playHeadshot();
          this.hitMarker = 'head';
          this.headshotBanner = nowMs;
        } else {
          this.hitMarker = 'body';
        }
        this.hitMarkerTimer = 0.18;
        if (killed) {
          this.registerKill('Bạn', bot.name, spec.shortName, isHead, true, nowMs);
        }
        hitAny = true;
        break;
      } else {
        if (hit.face) {
          _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
          this.pool.spawnSparks(hit.point, _normal, false, 3);
        }
        hitAny = true;
        break;
      }
    }
    this.sound.playKnifeSlash(hitAny);
  }

  private updateViewModel(delta: number): void {
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const moveFactor = this.onGround ? Math.min(1, horizSpeed / 6.5) : 0.1;

    this.bobPhase += delta * (4.0 + horizSpeed * 1.4);
    const bobX = Math.cos(this.bobPhase * 0.5) * 0.012 * moveFactor;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * -0.014 * moveFactor;

    this.mouseSwayX = THREE.MathUtils.damp(this.mouseSwayX, 0, 12, delta);
    this.mouseSwayY = THREE.MathUtils.damp(this.mouseSwayY, 0, 12, delta);
    this.kickbackZ = THREE.MathUtils.damp(this.kickbackZ, 0, 18, delta);
    this.kickbackPitch = THREE.MathUtils.damp(this.kickbackPitch, 0, 16, delta);

    let reloadDropY = 0;
    let reloadRoll = 0;
    if (this.isReloading) {
      const spec = WEAPON_SPECS[this.activeWeapon];
      const p = 1 - this.reloadTimer / Math.max(0.1, spec.reloadTime);
      reloadDropY = -Math.sin(p * Math.PI) * 0.16;
      reloadRoll = Math.sin(p * Math.PI) * 0.45;
    }

    let knifeRotY = 0;
    let knifePushZ = 0;
    if (this.knifeSwingTimer > 0) {
      this.knifeSwingTimer = Math.max(0, this.knifeSwingTimer - delta);
      const t = 1 - this.knifeSwingTimer / 0.24;
      knifeRotY = Math.sin(t * Math.PI) * 1.15;
      knifePushZ = -Math.sin(t * Math.PI) * 0.18;
    }

    this.viewModel.root.position.set(
      this.mouseSwayX + bobX,
      this.mouseSwayY + bobY + reloadDropY,
      this.kickbackZ + knifePushZ,
    );
    this.viewModel.root.rotation.set(
      this.kickbackPitch + this.mouseSwayY * 0.8,
      knifeRotY + this.mouseSwayX * 0.6,
      reloadRoll,
    );
  }

  private updateBots(delta: number, nowMs: number): void {
    const playerEyePos = this.camera.position;
    let aliveCount = 0;

    for (const bot of this.botManager.bots) {
      if (bot.alive) aliveCount++;

      bot.update(
        delta,
        playerEyePos,
        this.hp > 0,
        this.mapData.colliders,
        this.mapData.raycastWalls,
        this.raycaster,
        this.mapData.patrolWaypoints,
        this.mapData.coverPoints,
        (orig, dir, dist) => this.grenades.isRayBlockedBySmoke(orig, dir, dist),
        (origin, dir, botPos) => {
          const dist = botPos.distanceTo(this.playerPos);
          this.sound.playRifleShot(Math.max(0.14, 1 - dist / 48));

          this.raycaster.set(origin, dir);
          this.raycaster.far = 55;
          const wallHits = this.raycaster.intersectObjects(this.mapData.raycastWalls, false);
          this.raycaster.far = Infinity;
          const wallDist = wallHits.length > 0 ? wallHits[0].distance : 55;

          _botToPlayer.set(this.playerPos.x, this.playerPos.y + this.eyeHeight * 0.65, this.playerPos.z).sub(origin);
          const proj = _botToPlayer.dot(dir);
          if (proj > 0 && proj < wallDist) {
            _endPoint.copy(origin).addScaledVector(dir, proj);
            _playerBodyCenter.set(this.playerPos.x, this.playerPos.y + this.eyeHeight * 0.65, this.playerPos.z);
            const perpDist = _endPoint.distanceTo(_playerBodyCenter);
            if (perpDist < 0.48) {
              this.pool.spawnTracer(origin, _endPoint, 0xff8a65);
              this.applyPlayerDamage(14 + Math.floor(Math.random() * 6), botPos, bot.name, nowMs);
              return;
            }
          }

          if (wallHits.length > 0) {
            this.pool.spawnTracer(origin, wallHits[0].point, 0xff8a65);
          } else {
            _endPoint.copy(origin).addScaledVector(dir, 40);
            this.pool.spawnTracer(origin, _endPoint, 0xff8a65);
          }
        },
      );
    }

    if (aliveCount === 0 && this.phase === 'playing') {
      this.endRound(true);
    }
  }

  private applyPlayerDamage(rawDmg: number, attackerPos: THREE.Vector3, botName: string, nowMs: number): void {
    if (this.phase !== 'playing') return;

    let hpDmg = rawDmg;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, Math.round(rawDmg * 0.45));
      this.armor -= absorbed;
      hpDmg = rawDmg - absorbed;
    }

    this.hp = Math.max(0, this.hp - hpDmg);
    this.damageFlash = 1.0;
    this.punchPitch += 0.022;
    this.punchRoll += (Math.random() - 0.5) * 0.038;

    this.camera.getWorldDirection(_forward);
    const camYaw = Math.atan2(_forward.x, _forward.z);
    const atkYaw = Math.atan2(attackerPos.x - this.playerPos.x, attackerPos.z - this.playerPos.z);
    this.damageAngle = atkYaw - camYaw;

    this.sound.playPlayerHurt();

    if (this.hp <= 0) {
      this.deaths++;
      this.registerKill(botName, 'Bạn', 'AK-47', false, false, nowMs);
      this.endRound(false);
    }
  }

  private registerKill(
    killer: string,
    victim: string,
    weapon: string,
    headshot: boolean,
    killerIsPlayer: boolean,
    nowMs: number,
  ): void {
    if (killerIsPlayer) {
      this.kills++;
      this.roundKillStreak++;
      if (this.roundKillStreak >= 2) {
        const labels: Record<number, string> = {
          2: 'DOUBLE KILL',
          3: 'TRIPLE KILL',
          4: 'QUADRA KILL',
          5: 'ACE!',
        };
        const label = labels[Math.min(5, this.roundKillStreak)] ?? 'ACE!';
        this.multiKill = { count: this.roundKillStreak, label, timestamp: nowMs };
        this.sound.playMultiKill(this.roundKillStreak);
      }
    }

    this.killfeed = [
      {
        id: this.killfeedSeq++,
        killer,
        victim,
        weapon,
        headshot,
        killerIsPlayer,
        timestamp: nowMs,
      },
      ...this.killfeed,
    ].slice(0, 5);
    this.emitHud();
  }

  private endRound(victory: boolean): void {
    this.phase = victory ? 'victory' : 'defeat';
    if (victory) this.roundsWon++;
    else this.roundsLost++;

    this.setScoped(false, true);
    this.mouseDown = false;
    this.keys = {};
    this.sound.playRoundEnd(victory);
    if (this.controls.isLocked) {
      this.controls.unlock();
    }
    this.emitHud();
  }

  private emitHud(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const st = this.weaponStates[this.activeWeapon];
    const isCrouching = Boolean(this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['KeyC']);
    const isWalking = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const speedNorm = horizSpeed / Math.max(0.1, spec.maxSpeed);

    let gap = 5 + speedNorm * 16 + this.recoilBloom * 320;
    if (!this.onGround) gap += 16;
    if (isCrouching) gap *= 0.72;
    if (this.activeWeapon === 'knife') gap = 4;
    if (this.activeWeapon === 'awp' && !this.isScoped) gap += 8;

    this.camera.getWorldDirection(_forward);
    const playerYaw = Math.atan2(_forward.x, _forward.z);

    let botsAlive = 0;
    let totalBots = 0;
    let radarBots: RadarBotBlip[];

    if (this.mode === 'online') {
      radarBots = [];
      totalBots = this.remotePlayers.size;
      for (const actor of this.remotePlayers.values()) {
        if (actor.alive) botsAlive++;
        radarBots.push(actor.toRadarBlip());
      }
    } else {
      totalBots = this.botManager.bots.length;
      radarBots = this.botManager.bots.map((b) => {
        if (b.alive) botsAlive++;
        return b.toRadarBlip();
      });
    }

    this.onHudUpdate({
      mode: this.mode,
      phase: this.phase,
      onlineStatus: this.onlineStatus,
      roomCode: this.roomCode,
      pingMs: this.netClient?.pingMs ?? 0,
      countdownSec: this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) : 0,
      opponentConnected: this.remotePlayers.size > 0,
      rematchRequestedByMe: this.rematchRequestedByMe,
      rematchRequestedByOpponent: this.rematchRequestedByOpponent,
      pointerLocked: this.controls.isLocked,
      hp: this.hp,
      armor: this.armor,
      activeWeapon: this.activeWeapon,
      ammoMag: st.mag,
      ammoReserve: st.reserve,
      smokeCount: this.smokeCount,
      flashCount: this.flashCount,
      isScoped: this.isScoped,
      isReloading: this.isReloading,
      reloadProgress:
        this.isReloading && spec.reloadTime > 0 ? 1 - this.reloadTimer / spec.reloadTime : 0,
      isCrouching,
      isWalking,
      speedNorm,
      crosshairGap: Math.round(gap),
      kills: this.kills,
      deaths: this.deaths,
      roundsWon: this.roundsWon,
      roundsLost: this.roundsLost,
      botsAlive,
      totalBots,
      roundTimeLeft: Math.ceil(this.roundTimeLeft),
      hitMarker: this.hitMarker,
      headshotBanner: this.headshotBanner,
      multiKill: this.multiKill,
      damageFlash: this.damageFlash,
      damageAngle: this.damageAngle,
      flashAlpha: this.flashAlpha,
      killfeed: this.killfeed,
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYaw,
      radarBots,
      scoreboard: this.scoreboard,
      fps: this.currentFps,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.netClient?.disconnect();
    this.removeRemoteOpponent();

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('wheel', this.onWheelBound);
    window.removeEventListener('contextmenu', this.onContextMenuBound);

    this.controls.dispose();
    this.viewModel.dispose();
    this.grenades.dispose();
    this.botManager.dispose();
    this.mapData.dispose();
    this.pool.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
