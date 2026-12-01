import * as THREE from 'three';
import { AABBCollider } from './types';

export type GrenadeKind = 'smoke' | 'flash';

interface GrenadeProjectile {
  mesh: THREE.Group;
  kind: GrenadeKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  active: boolean;
  bounceCooldown: number;
}

export interface SmokeCloud {
  group: THREE.Group;
  mat: THREE.MeshLambertMaterial;
  center: THREE.Vector3;
  currentRadius: number;
  maxRadius: number;
  age: number;
  duration: number;
  active: boolean;
}

const _toCenter = new THREE.Vector3();

/**
 * Lightweight pooled Smoke & Flashbang projectile + Low-Poly Smoke Cloud system.
 * Zero heavy particle emitters: uses 7 low-poly icosahedron spheres per smoke cloud.
 */
export class GrenadeSystem {
  private projectiles: GrenadeProjectile[] = [];
  private clouds: SmokeCloud[] = [];

  private bodyGeo: THREE.CylinderGeometry;
  private capGeo: THREE.CylinderGeometry;
  private smokeMatProto: THREE.MeshStandardMaterial;
  private flashMatProto: THREE.MeshStandardMaterial;
  private capMat: THREE.MeshStandardMaterial;
  private puffGeo: THREE.IcosahedronGeometry;

  private projIdx = 0;
  private cloudIdx = 0;

  constructor(scene: THREE.Scene) {
    this.bodyGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 8);
    this.capGeo = new THREE.CylinderGeometry(0.032, 0.045, 0.04, 8);
    this.smokeMatProto = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.5,
      metalness: 0.4,
      flatShading: true,
    });
    this.flashMatProto = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.35,
      metalness: 0.75,
      flatShading: true,
    });
    this.capMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.4,
      metalness: 0.6,
      flatShading: true,
    });

    // Pool of 6 grenade projectiles
    for (let i = 0; i < 6; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(this.bodyGeo, this.smokeMatProto);
      const cap = new THREE.Mesh(this.capGeo, this.capMat);
      cap.position.y = 0.095;
      grp.add(body, cap);
      grp.visible = false;
      scene.add(grp);

      this.projectiles.push({
        mesh: grp,
        kind: 'smoke',
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        fuse: 0,
        active: false,
        bounceCooldown: 0,
      });
    }

    // Pool of 4 Low-Poly Smoke Clouds (each is 7 overlapping Icosahedron spheres)
    this.puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const puffOffsets: Array<[number, number, number, number]> = [
      [0, 0.9, 0, 1.0],
      [-0.52, 0.55, 0.35, 0.78],
      [0.52, 0.58, -0.32, 0.8],
      [0.32, 0.52, 0.52, 0.74],
      [-0.36, 0.54, -0.5, 0.76],
      [0.12, 1.35, 0.14, 0.72],
      [-0.18, 1.25, -0.18, 0.68],
    ];

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({
        color: 0xd6d3d1,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
        depthWrite: true,
      });

      for (const [ox, oy, oz, scale] of puffOffsets) {
        const puff = new THREE.Mesh(this.puffGeo, mat);
        puff.position.set(ox, oy, oz);
        puff.scale.setScalar(scale);
        puff.rotation.set(ox, oy, oz);
        group.add(puff);
      }

      group.visible = false;
      scene.add(group);
      this.clouds.push({
        group,
        mat,
        center: new THREE.Vector3(),
        currentRadius: 0,
        maxRadius: 3.6,
        age: 0,
        duration: 12.5,
        active: false,
      });
    }
  }

  public throwGrenade(kind: GrenadeKind, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const slot = this.projectiles[this.projIdx];
    this.projIdx = (this.projIdx + 1) % this.projectiles.length;

    slot.kind = kind;
    slot.pos.copy(origin).addScaledVector(dir, 0.5);
    slot.vel.copy(dir).multiplyScalar(15.5);
    slot.vel.y += 4.2;
    slot.fuse = 1.5;
    slot.bounceCooldown = 0;
    slot.active = true;

    const bodyMesh = slot.mesh.children[0] as THREE.Mesh;
    bodyMesh.material = kind === 'smoke' ? this.smokeMatProto : this.flashMatProto;
    slot.mesh.position.copy(slot.pos);
    slot.mesh.visible = true;
  }

  public update(
    delta: number,
    colliders: AABBCollider[],
    arenaHalfSize: number,
    onBounce: () => void,
    onDetonate: (kind: GrenadeKind, pos: THREE.Vector3) => void,
  ): void {
    // 1. Update flying/bouncing projectiles
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;

      if (p.bounceCooldown > 0) p.bounceCooldown -= delta;
      p.fuse -= delta;
      if (p.fuse <= 0) {
        p.active = false;
        p.mesh.visible = false;
        if (p.kind === 'smoke') {
          this.spawnSmokeCloud(p.pos);
        }
        onDetonate(p.kind, p.pos);
        continue;
      }

      // Physics step + gravity
      p.vel.y -= 18.5 * delta;

      // X axis
      p.pos.x += p.vel.x * delta;
      if (this.collideAxes(p, colliders, arenaHalfSize, 'x') && p.bounceCooldown <= 0) {
        p.bounceCooldown = 0.12;
        onBounce();
      }

      // Z axis
      p.pos.z += p.vel.z * delta;
      if (this.collideAxes(p, colliders, arenaHalfSize, 'z') && p.bounceCooldown <= 0) {
        p.bounceCooldown = 0.12;
        onBounce();
      }

      // Y axis (floor & crates)
      p.pos.y += p.vel.y * delta;
      if (p.pos.y <= 0.08) {
        p.pos.y = 0.08;
        if (Math.abs(p.vel.y) > 1.4 && p.bounceCooldown <= 0) {
          p.bounceCooldown = 0.12;
          onBounce();
        }
        p.vel.y = -p.vel.y * 0.42;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
        if (Math.abs(p.vel.y) < 0.45) p.vel.y = 0;
      } else {
        for (let cIdx = 0; cIdx < colliders.length; cIdx++) {
          const c = colliders[cIdx];
          if (
            p.pos.x >= c.minX - 0.08 &&
            p.pos.x <= c.maxX + 0.08 &&
            p.pos.z >= c.minZ - 0.08 &&
            p.pos.z <= c.maxZ + 0.08 &&
            p.pos.y <= c.maxY + 0.08 &&
            p.pos.y >= c.maxY - 0.35 &&
            p.vel.y < 0
          ) {
            p.pos.y = c.maxY + 0.08;
            p.vel.y = -p.vel.y * 0.42;
            p.vel.x *= 0.72;
            p.vel.z *= 0.72;
            if (p.bounceCooldown <= 0) {
              p.bounceCooldown = 0.12;
              onBounce();
            }
          }
        }
      }

      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += p.vel.length() * delta * 1.4;
      p.mesh.rotation.z += p.vel.length() * delta * 0.9;
    }

    // 2. Update active Low-Poly Smoke Clouds
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      if (!c.active) continue;

      c.age += delta;
      if (c.age >= c.duration) {
        c.active = false;
        c.currentRadius = 0;
        c.group.visible = false;
        continue;
      }

      // Bloom rapidly over 0.65s, hold, then fade smoothly in final 2.5s
      const bloomT = Math.min(1, c.age / 0.65);
      const scaleFactor = 0.3 + 0.7 * (1 - Math.pow(1 - bloomT, 3));
      c.currentRadius = c.maxRadius * scaleFactor;
      c.group.scale.setScalar(c.maxRadius * 0.62 * scaleFactor);
      c.group.rotation.y += delta * 0.14;

      const remaining = c.duration - c.age;
      if (remaining < 2.5) {
        c.mat.opacity = Math.max(0, (remaining / 2.5) * 0.9);
      } else {
        c.mat.opacity = 0.9;
      }
    }
  }

  private collideAxes(
    p: GrenadeProjectile,
    colliders: AABBCollider[],
    arenaHalfSize: number,
    axis: 'x' | 'z',
  ): boolean {
    const r = 0.1;
    let hit = false;

    if (axis === 'x' && Math.abs(p.pos.x) > arenaHalfSize - r) {
      p.pos.x = Math.sign(p.pos.x) * (arenaHalfSize - r);
      p.vel.x = -p.vel.x * 0.55;
      hit = true;
    }
    if (axis === 'z' && Math.abs(p.pos.z) > arenaHalfSize - r) {
      p.pos.z = Math.sign(p.pos.z) * (arenaHalfSize - r);
      p.vel.z = -p.vel.z * 0.55;
      hit = true;
    }

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (p.pos.y <= c.minY + 0.05 || p.pos.y >= c.maxY - 0.05) continue;
      if (
        p.pos.x + r > c.minX &&
        p.pos.x - r < c.maxX &&
        p.pos.z + r > c.minZ &&
        p.pos.z - r < c.maxZ
      ) {
        if (axis === 'x') {
          p.pos.x = p.pos.x < (c.minX + c.maxX) * 0.5 ? c.minX - r : c.maxX + r;
          p.vel.x = -p.vel.x * 0.55;
        } else {
          p.pos.z = p.pos.z < (c.minZ + c.maxZ) * 0.5 ? c.minZ - r : c.maxZ + r;
          p.vel.z = -p.vel.z * 0.55;
        }
        hit = true;
      }
    }
    return hit;
  }

  private spawnSmokeCloud(pos: THREE.Vector3): void {
    const cloud = this.clouds[this.cloudIdx];
    this.cloudIdx = (this.cloudIdx + 1) % this.clouds.length;

    cloud.center.set(pos.x, Math.max(0.2, pos.y) + 1.2, pos.z);
    cloud.group.position.set(pos.x, Math.max(0, pos.y - 0.05), pos.z);
    cloud.age = 0;
    cloud.currentRadius = 0.8;
    cloud.active = true;
    cloud.mat.opacity = 0.9;
    cloud.group.visible = true;
  }

  /** Fast analytical ray-sphere test to check if a bot's Line-of-Sight passes through smoke */
  public isRayBlockedBySmoke(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): boolean {
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      if (!c.active || c.age > c.duration - 1.2) continue;

      _toCenter.subVectors(c.center, origin);
      const tProj = _toCenter.dot(dir);
      if (tProj < -c.currentRadius || tProj > maxDist + c.currentRadius) continue;

      const clampedT = Math.max(0, Math.min(maxDist, tProj));
      const dSq = _toCenter.lengthSq() - clampedT * clampedT;
      if (dSq <= c.currentRadius * c.currentRadius) {
        return true;
      }
    }
    return false;
  }

  public clearAll(): void {
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const c of this.clouds) {
      c.active = false;
      c.currentRadius = 0;
      c.group.visible = false;
    }
  }

  public dispose(): void {
    this.bodyGeo.dispose();
    this.capGeo.dispose();
    this.smokeMatProto.dispose();
    this.flashMatProto.dispose();
    this.capMat.dispose();
    this.puffGeo.dispose();
    for (const c of this.clouds) {
      c.mat.dispose();
    }
  }
}
