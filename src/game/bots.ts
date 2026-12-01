import * as THREE from 'three';
import { AABBCollider, HitboxTarget, RadarBotBlip } from './types';
import { ProceduralTextureSet } from './textures';

export type BotAIState = 'patrol' | 'engage' | 'cover' | 'search';

const BOT_NAMES = ['Phoenix', 'Viper', 'Kestrel', 'Dune', 'Talon'];

const _toPlayer = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _strafeDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _targetPos = new THREE.Vector3();

export class BotActor {
  public readonly id: string;
  public readonly name: string;
  public readonly root: THREE.Group;
  public readonly bodyPivot: THREE.Group;
  public readonly headMesh: THREE.Mesh;
  public readonly torsoMesh: THREE.Mesh;
  public readonly legL: THREE.Mesh;
  public readonly legR: THREE.Mesh;
  public readonly muzzlePoint: THREE.Object3D;

  public hp = 100;
  public alive = true;
  public position = new THREE.Vector3();
  public yaw = 0;

  public state: BotAIState = 'patrol';
  public spottedPlayer = false;
  public lastSeenPlayerPos = new THREE.Vector3();
  public lastSeenTimer = 0;
  public firingRecentlyTimer = 0;
  public blindTimer = 0;

  private waypointTarget = new THREE.Vector3();
  private stateTimer = 0;
  private fireCooldown = 0.4;
  private burstRemaining = 0;
  private burstPause = 0;
  private strafeSign = 1;
  private walkPhase = 0;
  private hitFlashTimer = 0;

  // Ragdoll / Knockback & 3s Death Fade
  private deathTimer = 0;
  private deathFallProgress = 0;
  private deathVel = new THREE.Vector3();
  private deathFallLocalPitch = -Math.PI / 2;
  private deathFallLocalRoll = 0;

  private magAmmo = 30;
  private reloadTimer = 0;

  private botMaterials: THREE.MeshStandardMaterial[] = [];
  private flashMaterials: THREE.MeshStandardMaterial[] = [];
  private baseColors: number[] = [];

  constructor(
    index: number,
    spawn: THREE.Vector3,
    sharedMaterials: {
      vest: THREE.MeshStandardMaterial;
      pants: THREE.MeshStandardMaterial;
      skin: THREE.MeshStandardMaterial;
      bandana: THREE.MeshStandardMaterial;
      gun: THREE.MeshStandardMaterial;
      boots: THREE.MeshStandardMaterial;
      shadow: THREE.MeshBasicMaterial;
    },
    sharedGeos: {
      torso: THREE.BoxGeometry;
      pack: THREE.BoxGeometry;
      leg: THREE.BoxGeometry;
      boot: THREE.BoxGeometry;
      arm: THREE.BoxGeometry;
      head: THREE.BoxGeometry;
      band: THREE.BoxGeometry;
      rifleBody: THREE.BoxGeometry;
      rifleBarrel: THREE.CylinderGeometry;
      shadow: THREE.PlaneGeometry;
    },
  ) {
    this.id = `bot-${index}`;
    this.name = BOT_NAMES[index % BOT_NAMES.length];

    // Clone per-bot materials so both hit-flash and post-death opacity fade are independent per bot
    const vestMat = sharedMaterials.vest.clone();
    const pantsMat = sharedMaterials.pants.clone();
    const skinMat = sharedMaterials.skin.clone();
    const bandanaMat = sharedMaterials.bandana.clone();
    const gunMat = sharedMaterials.gun.clone();
    const bootsMat = sharedMaterials.boots.clone();

    this.botMaterials = [vestMat, pantsMat, skinMat, bandanaMat, gunMat, bootsMat];
    this.flashMaterials = [vestMat, bandanaMat];
    this.baseColors = [vestMat.color.getHex(), bandanaMat.color.getHex()];

    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // Ground contact shadow
    const shadow = new THREE.Mesh(sharedGeos.shadow, sharedMaterials.shadow);
    shadow.position.y = 0.02;
    this.root.add(shadow);

    // Legs
    this.legL = new THREE.Mesh(sharedGeos.leg, pantsMat);
    this.legL.position.set(-0.14, 0.42, 0);
    const bootL = new THREE.Mesh(sharedGeos.boot, bootsMat);
    bootL.position.set(0, -0.34, 0.04);
    this.legL.add(bootL);
    this.bodyPivot.add(this.legL);

    this.legR = new THREE.Mesh(sharedGeos.leg, pantsMat);
    this.legR.position.set(0.14, 0.42, 0);
    const bootR = new THREE.Mesh(sharedGeos.boot, bootsMat);
    bootR.position.set(0, -0.34, 0.04);
    this.legR.add(bootR);
    this.bodyPivot.add(this.legR);

    // Torso tactical vest + backpack (hitbox: body)
    this.torsoMesh = new THREE.Mesh(sharedGeos.torso, vestMat);
    this.torsoMesh.position.set(0, 1.12, 0);
    this.torsoMesh.userData = { botId: this.id, zone: 'body' };
    this.bodyPivot.add(this.torsoMesh);

    const backpack = new THREE.Mesh(sharedGeos.pack, bootsMat);
    backpack.position.set(0, 1.16, -0.22);
    backpack.userData = { botId: this.id, zone: 'body' };
    this.bodyPivot.add(backpack);

    // Arms holding rifle
    const armL = new THREE.Mesh(sharedGeos.arm, pantsMat);
    armL.position.set(-0.31, 1.18, 0.14);
    armL.rotation.x = -0.85;
    armL.userData = { botId: this.id, zone: 'body' };
    this.bodyPivot.add(armL);

    const armR = new THREE.Mesh(sharedGeos.arm, pantsMat);
    armR.position.set(0.31, 1.18, 0.14);
    armR.rotation.x = -0.85;
    armR.userData = { botId: this.id, zone: 'body' };
    this.bodyPivot.add(armR);

    // Rifle held forward
    const rifle = new THREE.Mesh(sharedGeos.rifleBody, gunMat);
    rifle.position.set(0.16, 1.15, 0.42);
    this.bodyPivot.add(rifle);

    const barrel = new THREE.Mesh(sharedGeos.rifleBarrel, gunMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0.16, 1.17, 0.78);
    this.bodyPivot.add(barrel);

    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0.16, 1.17, 0.98);
    this.bodyPivot.add(this.muzzlePoint);

    // Head + distinct crimson tactical headband (hitbox: head)
    this.headMesh = new THREE.Mesh(sharedGeos.head, skinMat);
    this.headMesh.position.set(0, 1.62, 0);
    this.headMesh.userData = { botId: this.id, zone: 'head' };
    this.bodyPivot.add(this.headMesh);

    const headband = new THREE.Mesh(sharedGeos.band, bandanaMat);
    headband.position.set(0, 1.68, 0);
    headband.userData = { botId: this.id, zone: 'head' };
    this.bodyPivot.add(headband);

    this.reset(spawn);
  }

  public collectHitboxes(out: HitboxTarget[]): void {
    this.root.traverse((obj) => {
      if (obj.userData && obj.userData.botId === this.id) {
        out.push({
          botId: this.id,
          zone: obj.userData.zone,
          mesh: obj,
        });
      }
    });
  }

  public reset(spawn: THREE.Vector3): void {
    this.hp = 100;
    this.alive = true;
    this.position.copy(spawn);
    this.root.position.copy(spawn);
    this.root.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.yaw = Math.atan2(0 - spawn.x, 28 - spawn.z);
    this.root.rotation.y = this.yaw;
    this.root.visible = true;

    this.state = 'patrol';
    this.spottedPlayer = false;
    this.lastSeenTimer = 0;
    this.firingRecentlyTimer = 0;
    this.blindTimer = 0;
    this.fireCooldown = 0.5 + Math.random() * 0.5;
    this.burstRemaining = 0;
    this.burstPause = 0;
    this.magAmmo = 30;
    this.reloadTimer = 0;
    this.deathTimer = 0;
    this.deathFallProgress = 0;
    this.deathVel.set(0, 0, 0);
    this.hitFlashTimer = 0;
    this.legL.rotation.x = 0;
    this.legR.rotation.x = 0;
    this.waypointTarget.copy(spawn);
    this.stateTimer = 0.2;

    for (const m of this.botMaterials) {
      m.transparent = false;
      m.opacity = 1;
    }
    this.restoreBaseColors();
  }

  private restoreBaseColors(): void {
    for (let i = 0; i < this.flashMaterials.length; i++) {
      this.flashMaterials[i].color.setHex(this.baseColors[i]);
      this.flashMaterials[i].emissive.setHex(0x000000);
    }
  }

  public applyFlash(duration = 3.0): void {
    if (!this.alive) return;
    this.blindTimer = Math.max(this.blindTimer, duration);
    this.spottedPlayer = false;
  }

  public applyDamage(
    amount: number,
    attackerPos: THREE.Vector3,
    hitDir?: THREE.Vector3,
    knockbackStrength = 3.4,
  ): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.1;
    for (const m of this.flashMaterials) {
      m.emissive.setHex(0x661111);
    }

    this.lastSeenPlayerPos.copy(attackerPos);
    this.lastSeenTimer = 5.0;
    if (this.hp < 40 && this.state === 'engage') {
      this.state = 'cover';
      this.stateTimer = 2.0;
    } else if (this.state === 'patrol') {
      this.state = 'search';
      this.stateTimer = 3.0;
    }

    if (this.hp <= 0) {
      this.alive = false;
      this.spottedPlayer = false;
      this.blindTimer = 0;
      this.deathTimer = 0;
      this.deathFallProgress = 0;

      // Compute directional knockback & fall orientation in local bot space
      if (hitDir) {
        this.deathVel.set(hitDir.x, 0, hitDir.z);
        if (this.deathVel.lengthSq() > 0.001) {
          this.deathVel.normalize().multiplyScalar(knockbackStrength);
        }
        // Convert world bullet vector into bot local space to tip away from shot
        const cosY = Math.cos(-this.yaw);
        const sinY = Math.sin(-this.yaw);
        const lx = hitDir.x * cosY - hitDir.z * sinY;
        const lz = hitDir.x * sinY + hitDir.z * cosY;
        this.deathFallLocalPitch = lz * (Math.PI / 2);
        this.deathFallLocalRoll = -lx * (Math.PI / 2);
      } else {
        this.deathVel.set(0, 0, 0);
        this.deathFallLocalPitch = -Math.PI / 2;
        this.deathFallLocalRoll = 0;
      }

      return true;
    }
    return false;
  }

  public notifyPlayerNoise(noisePos: THREE.Vector3, hearingRange: number): void {
    if (!this.alive || this.spottedPlayer || this.blindTimer > 0) return;
    if (this.position.distanceTo(noisePos) <= hearingRange) {
      this.lastSeenPlayerPos.copy(noisePos);
      this.lastSeenTimer = 4.0;
      if (this.state === 'patrol') {
        this.state = 'search';
        this.stateTimer = 3.5;
      }
    }
  }

  public update(
    delta: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    colliders: AABBCollider[],
    raycastWalls: THREE.Mesh[],
    raycaster: THREE.Raycaster,
    patrolWaypoints: THREE.Vector3[],
    coverPoints: THREE.Vector3[],
    isBlockedBySmoke: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => boolean,
    onFireShot: (origin: THREE.Vector3, dir: THREE.Vector3, botPos: THREE.Vector3) => void,
  ): void {
    // Ragdoll Knockback + 3s Floor Rest + Smooth Fade Out
    if (!this.alive) {
      if (!this.root.visible) return;

      this.deathTimer += delta;
      if (this.deathFallProgress < 1) {
        this.deathFallProgress = Math.min(1, this.deathFallProgress + delta * 3.8);
        const ease = 1 - Math.pow(1 - this.deathFallProgress, 2);
        this.bodyPivot.rotation.x = this.deathFallLocalPitch * ease;
        this.bodyPivot.rotation.z = this.deathFallLocalRoll * ease;
        this.bodyPivot.position.y = ease * 0.18;
      }

      // Knockback slide with friction
      if (this.deathVel.lengthSq() > 0.01) {
        this.position.x += this.deathVel.x * delta;
        this.resolveWallCollision(colliders, 0.45);
        this.position.z += this.deathVel.z * delta;
        this.resolveWallCollision(colliders, 0.45);
        this.deathVel.multiplyScalar(Math.exp(-7.5 * delta));
        this.root.position.copy(this.position);
      }

      // Rest on floor for 3.0s, then fade out smoothly over 0.6s
      if (this.deathTimer > 3.0) {
        const fade = Math.max(0, 1 - (this.deathTimer - 3.0) / 0.6);
        for (const m of this.botMaterials) {
          m.transparent = true;
          m.opacity = fade;
        }
        if (fade <= 0.01) {
          this.root.visible = false;
        }
      }
      return;
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= delta;
      if (this.hitFlashTimer <= 0) {
        this.restoreBaseColors();
      }
    }

    if (this.firingRecentlyTimer > 0) this.firingRecentlyTimer -= delta;
    if (this.lastSeenTimer > 0) this.lastSeenTimer -= delta;
    if (this.reloadTimer > 0) {
      this.reloadTimer -= delta;
      if (this.reloadTimer <= 0) {
        this.magAmmo = 30;
      }
    }

    // Flashbang Blinded / Stunned Behavior (3 seconds)
    if (this.blindTimer > 0) {
      this.blindTimer = Math.max(0, this.blindTimer - delta);
      this.spottedPlayer = false;
      // Stumble twitch + wild panic spray
      this.yaw += Math.sin(this.blindTimer * 18) * delta * 3.5;
      this.root.rotation.y = this.yaw;
      this.legL.rotation.x *= 0.85;
      this.legR.rotation.x *= 0.85;

      this.fireCooldown -= delta;
      if (this.fireCooldown <= 0 && this.magAmmo > 0 && this.reloadTimer <= 0) {
        this.magAmmo--;
        this.fireCooldown = 0.22 + Math.random() * 0.15;
        this.firingRecentlyTimer = 1.2;
        this.muzzlePoint.getWorldPosition(_muzzleWorld);
        _rayDir.set(
          Math.sin(this.yaw) + (Math.random() - 0.5) * 0.65,
          (Math.random() - 0.3) * 0.45,
          Math.cos(this.yaw) + (Math.random() - 0.5) * 0.65,
        ).normalize();
        onFireShot(_muzzleWorld, _rayDir, this.position);
      }
      return;
    }

    // 1. Vision / Line of Sight Check (with Smoke Occlusion!)
    _rayOrigin.set(this.position.x, 1.62, this.position.z);
    _toPlayer.set(playerPos.x, playerPos.y - 0.12, playerPos.z).sub(_rayOrigin);
    const distToPlayer = _toPlayer.length();
    let hasLoS = false;

    if (playerAlive && distToPlayer < 56) {
      _rayDir.copy(_toPlayer).divideScalar(Math.max(0.001, distToPlayer));
      if (!isBlockedBySmoke(_rayOrigin, _rayDir, distToPlayer)) {
        raycaster.set(_rayOrigin, _rayDir);
        raycaster.far = distToPlayer;
        const wallHits = raycaster.intersectObjects(raycastWalls, false);
        if (wallHits.length === 0) {
          hasLoS = true;
        }
      }
    }
    raycaster.far = Infinity;

    this.spottedPlayer = hasLoS;
    if (hasLoS) {
      this.lastSeenPlayerPos.copy(playerPos);
      this.lastSeenTimer = 4.5;
      if (this.state !== 'cover' || this.stateTimer <= 0) {
        this.state = 'engage';
      }
    } else if (this.state === 'engage') {
      this.state = 'search';
      this.stateTimer = 3.8;
    }

    // 2. State Machine Movement & Aiming
    let desiredSpeed = 0;
    let targetYaw = this.yaw;
    _moveDir.set(0, 0, 0);

    if (this.state === 'engage' && hasLoS) {
      targetYaw = Math.atan2(playerPos.x - this.position.x, playerPos.z - this.position.z);

      if (this.burstPause > 0) {
        this.burstPause -= delta;
        _strafeDir.set(Math.cos(targetYaw), 0, -Math.sin(targetYaw));
        _moveDir.copy(_strafeDir).multiplyScalar(this.strafeSign);
        desiredSpeed = 3.2;
      } else if (distToPlayer > 22) {
        _moveDir.set(_rayDir.x, 0, _rayDir.z).normalize();
        desiredSpeed = 2.6;
      } else if (distToPlayer < 5.5) {
        _moveDir.set(-_rayDir.x, 0, -_rayDir.z).normalize();
        desiredSpeed = 3.0;
      }

      this.fireCooldown -= delta;
      if (this.reloadTimer <= 0 && this.fireCooldown <= 0 && this.burstPause <= 0) {
        if (this.burstRemaining <= 0) {
          this.burstRemaining = 2 + Math.floor(Math.random() * 3);
        }

        if (this.magAmmo <= 0) {
          this.reloadTimer = 2.0;
        } else {
          this.magAmmo--;
          this.burstRemaining--;
          this.fireCooldown = 0.14;
          this.firingRecentlyTimer = 1.6;

          if (this.burstRemaining <= 0) {
            this.burstPause = 0.45 + Math.random() * 0.45;
            this.strafeSign = Math.random() > 0.5 ? 1 : -1;
          }

          this.muzzlePoint.getWorldPosition(_muzzleWorld);
          _targetPos.set(playerPos.x, playerPos.y - 0.18, playerPos.z);
          const spread = (desiredSpeed > 0.5 ? 0.085 : 0.042) + Math.min(0.03, distToPlayer * 0.0006);
          _rayDir.copy(_targetPos).sub(_muzzleWorld).normalize();
          _rayDir.x += (Math.random() - 0.5) * spread;
          _rayDir.y += (Math.random() - 0.5) * spread * 0.85;
          _rayDir.z += (Math.random() - 0.5) * spread;
          _rayDir.normalize();

          onFireShot(_muzzleWorld, _rayDir, this.position);
        }
      }
    } else if (this.state === 'cover') {
      this.stateTimer -= delta;
      if (this.stateTimer <= 0) {
        this.state = hasLoS ? 'engage' : 'search';
        this.stateTimer = 3.0;
      } else {
        let bestDist = Infinity;
        for (const cp of coverPoints) {
          const d = cp.distanceToSquared(this.position);
          if (d < bestDist && cp.distanceToSquared(playerPos) > 16) {
            bestDist = d;
            this.waypointTarget.copy(cp);
          }
        }
        _moveDir.subVectors(this.waypointTarget, this.position);
        _moveDir.y = 0;
        if (_moveDir.lengthSq() > 0.4) {
          _moveDir.normalize();
          desiredSpeed = 4.6;
          targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        }
      }
    } else if (this.state === 'search') {
      this.stateTimer -= delta;
      _moveDir.subVectors(this.lastSeenPlayerPos, this.position);
      _moveDir.y = 0;
      if (_moveDir.lengthSq() > 1.5 && this.stateTimer > 0) {
        _moveDir.normalize();
        desiredSpeed = 4.1;
        targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      } else {
        this.state = 'patrol';
        this.pickRandomWaypoint(patrolWaypoints);
      }
    } else {
      this.stateTimer -= delta;
      _moveDir.subVectors(this.waypointTarget, this.position);
      _moveDir.y = 0;
      if (_moveDir.lengthSq() < 1.2 || this.stateTimer <= 0) {
        this.pickRandomWaypoint(patrolWaypoints);
      } else {
        _moveDir.normalize();
        desiredSpeed = 3.7;
        targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      }
    }

    let yawDiff = targetYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.yaw += yawDiff * Math.min(1, delta * 9);
    this.root.rotation.y = this.yaw;

    if (desiredSpeed > 0.05 && _moveDir.lengthSq() > 0.001) {
      const stepX = _moveDir.x * desiredSpeed * delta;
      const stepZ = _moveDir.z * desiredSpeed * delta;
      const prevX = this.position.x;
      const prevZ = this.position.z;

      this.position.x += stepX;
      this.resolveWallCollision(colliders, 0.45);
      this.position.z += stepZ;
      this.resolveWallCollision(colliders, 0.45);

      const movedSq = (this.position.x - prevX) ** 2 + (this.position.z - prevZ) ** 2;
      if (movedSq < 0.0001 && this.state === 'patrol') {
        this.pickRandomWaypoint(patrolWaypoints);
      }

      this.walkPhase += delta * desiredSpeed * 2.8;
      this.legL.rotation.x = Math.sin(this.walkPhase) * 0.48;
      this.legR.rotation.x = -Math.sin(this.walkPhase) * 0.48;
    } else {
      this.legL.rotation.x *= 0.85;
      this.legR.rotation.x *= 0.85;
    }

    this.root.position.copy(this.position);
  }

  private pickRandomWaypoint(waypoints: THREE.Vector3[]): void {
    const wp = waypoints[Math.floor(Math.random() * waypoints.length)];
    this.waypointTarget.copy(wp);
    this.stateTimer = 4.0 + Math.random() * 3.0;
  }

  private resolveWallCollision(colliders: AABBCollider[], radius: number): void {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.maxY <= 0.1 || c.minY >= 1.8) continue;
      const closestX = Math.max(c.minX, Math.min(this.position.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(this.position.z, c.maxZ));
      const dx = this.position.x - closestX;
      const dz = this.position.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        } else {
          this.position.z += radius;
        }
      }
    }
  }

  public toRadarBlip(): RadarBotBlip {
    return {
      id: this.id,
      x: this.position.x,
      z: this.position.z,
      spotted: this.spottedPlayer,
      firingRecently: this.firingRecentlyTimer > 0,
      alive: this.alive,
    };
  }

  public dispose(): void {
    for (const m of this.botMaterials) {
      m.dispose();
    }
  }
}

export class BotManager {
  public bots: BotActor[] = [];
  public hitboxTargets: HitboxTarget[] = [];

  private sharedGeos: {
    torso: THREE.BoxGeometry;
    pack: THREE.BoxGeometry;
    leg: THREE.BoxGeometry;
    boot: THREE.BoxGeometry;
    arm: THREE.BoxGeometry;
    head: THREE.BoxGeometry;
    band: THREE.BoxGeometry;
    rifleBody: THREE.BoxGeometry;
    rifleBarrel: THREE.CylinderGeometry;
    shadow: THREE.PlaneGeometry;
  };
  private sharedMaterials: {
    vest: THREE.MeshStandardMaterial;
    pants: THREE.MeshStandardMaterial;
    skin: THREE.MeshStandardMaterial;
    bandana: THREE.MeshStandardMaterial;
    gun: THREE.MeshStandardMaterial;
    boots: THREE.MeshStandardMaterial;
    shadow: THREE.MeshBasicMaterial;
  };

  constructor(scene: THREE.Scene, spawns: THREE.Vector3[], textures: ProceduralTextureSet) {
    this.sharedGeos = {
      torso: new THREE.BoxGeometry(0.48, 0.56, 0.28),
      pack: new THREE.BoxGeometry(0.32, 0.36, 0.16),
      leg: new THREE.BoxGeometry(0.18, 0.72, 0.2),
      boot: new THREE.BoxGeometry(0.19, 0.14, 0.26),
      arm: new THREE.BoxGeometry(0.14, 0.5, 0.14),
      head: new THREE.BoxGeometry(0.28, 0.3, 0.28),
      band: new THREE.BoxGeometry(0.3, 0.08, 0.3),
      rifleBody: new THREE.BoxGeometry(0.08, 0.12, 0.48),
      rifleBarrel: new THREE.CylinderGeometry(0.018, 0.018, 0.32, 6),
      shadow: new THREE.PlaneGeometry(1.15, 1.15),
    };
    this.sharedGeos.shadow.rotateX(-Math.PI / 2);

    this.sharedMaterials = {
      vest: new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.75, metalness: 0.15, flatShading: true }),
      pants: new THREE.MeshStandardMaterial({ color: 0x3b4436, roughness: 0.88, metalness: 0.04, flatShading: true }),
      skin: new THREE.MeshStandardMaterial({ color: 0xd4a37c, roughness: 0.72, metalness: 0.02, flatShading: true }),
      bandana: new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.7, metalness: 0.05, flatShading: true }),
      gun: new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.35, metalness: 0.8, flatShading: true }),
      boots: new THREE.MeshStandardMaterial({ color: 0x1a1817, roughness: 0.85, metalness: 0.1, flatShading: true }),
      shadow: new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    };

    spawns.forEach((spawn, idx) => {
      const bot = new BotActor(idx, spawn, this.sharedMaterials, this.sharedGeos);
      scene.add(bot.root);
      this.bots.push(bot);
      bot.collectHitboxes(this.hitboxTargets);
    });
  }

  public resetAll(spawns: THREE.Vector3[]): void {
    this.bots.forEach((bot, i) => {
      bot.reset(spawns[i % spawns.length]);
    });
  }

  public getBotById(id: string): BotActor | undefined {
    return this.bots.find((b) => b.id === id);
  }

  public dispose(): void {
    this.bots.forEach((b) => b.dispose());
    Object.values(this.sharedGeos).forEach((g) => g.dispose());
    Object.values(this.sharedMaterials).forEach((m) => m.dispose());
  }
}
