import * as THREE from 'three';
import { SampledRemotePose } from './net';
import { ProceduralTextureSet } from './textures';
import { HitboxTarget, RadarBotBlip, WeaponId } from './types';

export class RemoteOpponentActor {
  public readonly id: string;
  public readonly name = 'Đối thủ';
  public readonly root: THREE.Group;
  public readonly bodyPivot: THREE.Group;
  public readonly headMesh: THREE.Mesh;
  public readonly legL: THREE.Mesh;
  public readonly legR: THREE.Mesh;
  public readonly muzzlePoint: THREE.Object3D;

  public hp = 100;
  public alive = true;
  public position = new THREE.Vector3(0, 0, -70);
  public yaw = 0;
  public spottedByPlayer = false;
  public firingRecentlyTimer = 0;

  private weaponGroups: Record<WeaponId, THREE.Group>;
  private activeWeapon: WeaponId = 'rifle';
  private walkPhase = 0;
  private hitFlashTimer = 0;
  private deathTimer = 0;
  private deathFallProgress = 0;
  private deathFallLocalPitch = -Math.PI / 2;
  private deathFallLocalRoll = 0;
  private deathVel = new THREE.Vector3();

  private materials: THREE.MeshStandardMaterial[] = [];
  private flashMaterials: THREE.MeshStandardMaterial[] = [];
  private baseColors: number[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private shadowMat: THREE.MeshBasicMaterial;

  constructor(id: string, scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.id = id;
    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    const vestMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.72,
      metalness: 0.18,
      flatShading: true,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x2c3340,
      roughness: 0.85,
      metalness: 0.05,
      flatShading: true,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd8a882,
      roughness: 0.72,
      metalness: 0.02,
      flatShading: true,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.55,
      metalness: 0.15,
      flatShading: true,
    });
    const gunMat = new THREE.MeshStandardMaterial({
      color: 0x181b20,
      roughness: 0.35,
      metalness: 0.8,
      flatShading: true,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x7c4a26,
      roughness: 0.75,
      metalness: 0.05,
      flatShading: true,
    });
    const awpMat = new THREE.MeshStandardMaterial({
      color: 0x2e4c36,
      roughness: 0.6,
      metalness: 0.2,
      flatShading: true,
    });
    const bootsMat = new THREE.MeshStandardMaterial({
      color: 0x16181d,
      roughness: 0.85,
      metalness: 0.1,
      flatShading: true,
    });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });

    this.materials.push(vestMat, pantsMat, skinMat, visorMat, gunMat, woodMat, awpMat, bootsMat);
    this.flashMaterials = [vestMat, visorMat];
    this.baseColors = [vestMat.color.getHex(), visorMat.color.getHex()];

    const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
    shadowGeo.rotateX(-Math.PI / 2);
    const legGeo = new THREE.BoxGeometry(0.18, 0.72, 0.2);
    const bootGeo = new THREE.BoxGeometry(0.19, 0.14, 0.26);
    const torsoGeo = new THREE.BoxGeometry(0.48, 0.56, 0.28);
    const packGeo = new THREE.BoxGeometry(0.32, 0.36, 0.16);
    const armGeo = new THREE.BoxGeometry(0.14, 0.5, 0.14);
    const headGeo = new THREE.BoxGeometry(0.28, 0.3, 0.28);
    const bandGeo = new THREE.BoxGeometry(0.3, 0.08, 0.3);
    this.geometries.push(shadowGeo, legGeo, bootGeo, torsoGeo, packGeo, armGeo, headGeo, bandGeo);

    const shadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    shadow.position.y = 0.02;
    this.root.add(shadow);

    this.legL = new THREE.Mesh(legGeo, pantsMat);
    this.legL.position.set(-0.14, 0.42, 0);
    const bootL = new THREE.Mesh(bootGeo, bootsMat);
    bootL.position.set(0, -0.34, 0.04);
    this.legL.add(bootL);
    this.bodyPivot.add(this.legL);

    this.legR = new THREE.Mesh(legGeo, pantsMat);
    this.legR.position.set(0.14, 0.42, 0);
    const bootR = new THREE.Mesh(bootGeo, bootsMat);
    bootR.position.set(0, -0.34, 0.04);
    this.legR.add(bootR);
    this.bodyPivot.add(this.legR);

    const torso = new THREE.Mesh(torsoGeo, vestMat);
    torso.position.set(0, 1.12, 0);
    torso.userData = { remoteId: this.id, zone: 'body' };
    this.bodyPivot.add(torso);

    const pack = new THREE.Mesh(packGeo, bootsMat);
    pack.position.set(0, 1.16, -0.22);
    pack.userData = { remoteId: this.id, zone: 'body' };
    this.bodyPivot.add(pack);

    const armL = new THREE.Mesh(armGeo, pantsMat);
    armL.position.set(-0.31, 1.18, 0.14);
    armL.rotation.x = -0.85;
    armL.userData = { remoteId: this.id, zone: 'body' };
    this.bodyPivot.add(armL);

    const armR = new THREE.Mesh(armGeo, pantsMat);
    armR.position.set(0.31, 1.18, 0.14);
    armR.rotation.x = -0.85;
    armR.userData = { remoteId: this.id, zone: 'body' };
    this.bodyPivot.add(armR);

    // Per-weapon visual models held by opponent
    const rifleGrp = new THREE.Group();
    const rBodyGeo = new THREE.BoxGeometry(0.08, 0.12, 0.5);
    const rWoodGeo = new THREE.BoxGeometry(0.075, 0.1, 0.22);
    const rBarrelGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6);
    this.geometries.push(rBodyGeo, rWoodGeo, rBarrelGeo);
    const rBody = new THREE.Mesh(rBodyGeo, gunMat);
    rBody.position.set(0.16, 1.15, 0.42);
    const rStock = new THREE.Mesh(rWoodGeo, woodMat);
    rStock.position.set(0.16, 1.13, 0.12);
    const rBarrel = new THREE.Mesh(rBarrelGeo, gunMat);
    rBarrel.rotation.x = Math.PI / 2;
    rBarrel.position.set(0.16, 1.17, 0.79);
    rifleGrp.add(rBody, rStock, rBarrel);
    this.bodyPivot.add(rifleGrp);

    const pistolGrp = new THREE.Group();
    const pGeo = new THREE.BoxGeometry(0.055, 0.08, 0.24);
    this.geometries.push(pGeo);
    const pMesh = new THREE.Mesh(pGeo, gunMat);
    pMesh.position.set(0.16, 1.16, 0.42);
    pistolGrp.add(pMesh);
    pistolGrp.visible = false;
    this.bodyPivot.add(pistolGrp);

    const knifeGrp = new THREE.Group();
    const kGeo = new THREE.BoxGeometry(0.025, 0.05, 0.24);
    this.geometries.push(kGeo);
    const kMesh = new THREE.Mesh(kGeo, visorMat);
    kMesh.position.set(0.22, 1.12, 0.36);
    knifeGrp.add(kMesh);
    knifeGrp.visible = false;
    this.bodyPivot.add(knifeGrp);

    const awpGrp = new THREE.Group();
    const aBodyGeo = new THREE.BoxGeometry(0.09, 0.13, 0.62);
    const aBarrelGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.58, 6);
    const aScopeGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.28, 8);
    this.geometries.push(aBodyGeo, aBarrelGeo, aScopeGeo);
    const aBody = new THREE.Mesh(aBodyGeo, awpMat);
    aBody.position.set(0.16, 1.15, 0.44);
    const aBarrel = new THREE.Mesh(aBarrelGeo, gunMat);
    aBarrel.rotation.x = Math.PI / 2;
    aBarrel.position.set(0.16, 1.17, 0.96);
    const aScope = new THREE.Mesh(aScopeGeo, gunMat);
    aScope.rotation.x = Math.PI / 2;
    aScope.position.set(0.16, 1.24, 0.46);
    awpGrp.add(aBody, aBarrel, aScope);
    awpGrp.visible = false;
    this.bodyPivot.add(awpGrp);

    this.weaponGroups = {
      rifle: rifleGrp,
      pistol: pistolGrp,
      knife: knifeGrp,
      awp: awpGrp,
    };

    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0.16, 1.17, 0.96);
    this.bodyPivot.add(this.muzzlePoint);

    this.headMesh = new THREE.Mesh(headGeo, skinMat);
    this.headMesh.position.set(0, 1.62, 0);
    this.headMesh.userData = { remoteId: this.id, zone: 'head' };
    this.bodyPivot.add(this.headMesh);

    const band = new THREE.Mesh(bandGeo, visorMat);
    band.position.set(0, 1.68, 0);
    band.userData = { remoteId: this.id, zone: 'head' };
    this.bodyPivot.add(band);

    scene.add(this.root);
    this.root.visible = false;
  }

  public collectHitboxes(out: HitboxTarget[]): void {
    this.root.traverse((obj) => {
      if (obj.userData && obj.userData.remoteId === this.id) {
        out.push({
          remoteId: this.id,
          zone: obj.userData.zone,
          mesh: obj,
        });
      }
    });
  }

  public resetForRound(pos: THREE.Vector3, yaw: number): void {
    this.hp = 100;
    this.alive = true;
    this.position.copy(pos);
    this.yaw = yaw;
    this.root.position.copy(pos);
    this.root.rotation.set(0, yaw, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.scale.set(1, 1, 1);
    this.root.visible = true;
    this.deathTimer = 0;
    this.deathFallProgress = 0;
    this.deathVel.set(0, 0, 0);
    this.hitFlashTimer = 0;
    this.firingRecentlyTimer = 0;
    this.spottedByPlayer = false;
    this.legL.rotation.x = 0;
    this.legR.rotation.x = 0;

    for (const m of this.materials) {
      m.transparent = false;
      m.opacity = 1;
    }
    this.restoreColors();
  }

  private restoreColors(): void {
    for (let i = 0; i < this.flashMaterials.length; i++) {
      this.flashMaterials[i].color.setHex(this.baseColors[i]);
      this.flashMaterials[i].emissive.setHex(0x000000);
    }
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.1;
    for (const m of this.flashMaterials) {
      m.emissive.setHex(0x661111);
    }
  }

  public triggerDeath(hitDir?: THREE.Vector3, knockback = 4.2): void {
    if (!this.alive) return;
    this.alive = false;
    this.hp = 0;
    this.deathTimer = 0;
    this.deathFallProgress = 0;

    if (hitDir) {
      this.deathVel.set(hitDir.x, 0, hitDir.z);
      if (this.deathVel.lengthSq() > 0.001) {
        this.deathVel.normalize().multiplyScalar(knockback);
      }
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
  }

  public updateFromPose(dt: number, pose: SampledRemotePose): void {
    if (this.firingRecentlyTimer > 0) {
      this.firingRecentlyTimer = Math.max(0, this.firingRecentlyTimer - dt);
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.restoreColors();
      }
    }

    // If remote side reported death before local hit triggered it
    if (!pose.alive && this.alive) {
      this.triggerDeath();
    } else if (pose.alive && !this.alive) {
      this.resetForRound(new THREE.Vector3(pose.x, pose.y, pose.z), pose.r);
    }

    if (!this.alive) {
      if (!this.root.visible) return;
      this.deathTimer += dt;
      if (this.deathFallProgress < 1) {
        this.deathFallProgress = Math.min(1, this.deathFallProgress + dt * 3.8);
        const ease = 1 - Math.pow(1 - this.deathFallProgress, 2);
        this.bodyPivot.rotation.x = this.deathFallLocalPitch * ease;
        this.bodyPivot.rotation.z = this.deathFallLocalRoll * ease;
        this.bodyPivot.position.y = ease * 0.18;
      }
      if (this.deathVel.lengthSq() > 0.01) {
        this.position.x = THREE.MathUtils.clamp(this.position.x + this.deathVel.x * dt, -74.5, 74.5);
        this.position.z = THREE.MathUtils.clamp(this.position.z + this.deathVel.z * dt, -74.5, 74.5);
        this.deathVel.multiplyScalar(Math.exp(-7.5 * dt));
        this.root.position.copy(this.position);
      }
      if (this.deathTimer > 3.0) {
        const fade = Math.max(0, 1 - (this.deathTimer - 3.0) / 0.6);
        for (const m of this.materials) {
          m.transparent = true;
          m.opacity = fade;
        }
        if (fade <= 0.01) {
          this.root.visible = false;
        }
      }
      return;
    }

    this.root.visible = true;
    this.hp = pose.hp;
    this.position.set(pose.x, pose.y, pose.z);
    this.yaw = pose.r;

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    // Weapon visual swap
    if (this.activeWeapon !== pose.w) {
      this.activeWeapon = pose.w;
      (Object.keys(this.weaponGroups) as WeaponId[]).forEach((k) => {
        this.weaponGroups[k].visible = k === pose.w;
      });
    }

    // Crouch stance
    const targetScaleY = pose.crouch ? 0.72 : 1.0;
    this.bodyPivot.scale.y = THREE.MathUtils.damp(this.bodyPivot.scale.y, targetScaleY, 16, dt);

    // Walking leg cycle driven by actual interpolated speed
    if (pose.speed > 0.45) {
      this.walkPhase += dt * Math.min(8, pose.speed) * 2.6;
      this.legL.rotation.x = Math.sin(this.walkPhase) * 0.48;
      this.legR.rotation.x = -Math.sin(this.walkPhase) * 0.48;
    } else {
      this.legL.rotation.x *= 0.84;
      this.legR.rotation.x *= 0.84;
    }
  }

  public toRadarBlip(): RadarBotBlip {
    return {
      id: this.id,
      x: this.position.x,
      z: this.position.z,
      spotted: this.spottedByPlayer,
      firingRecently: this.firingRecentlyTimer > 0,
      alive: this.alive,
    };
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.shadowMat.dispose();
  }
}
