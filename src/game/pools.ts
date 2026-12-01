import * as THREE from 'three';

interface TracerSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  active: boolean;
}

interface ImpactSlot {
  mesh: THREE.Mesh;
  life: number;
  active: boolean;
}

interface SparkSlot {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _offset = new THREE.Vector3();

/**
 * Zero-GC Object Pool for bullet tracers, wall impact decals, and impact sparks.
 * Reuses geometries & materials across frames to guarantee 60+ FPS with no GC spikes.
 */
export class EffectsPool {
  private tracers: TracerSlot[] = [];
  private impacts: ImpactSlot[] = [];
  private sparks: SparkSlot[] = [];

  private tracerGeo: THREE.CylinderGeometry;
  private impactGeo: THREE.CircleGeometry;
  private impactMat: THREE.MeshBasicMaterial;
  private sparkGeo: THREE.BoxGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private bloodSparkMat: THREE.MeshBasicMaterial;

  private tracerIdx = 0;
  private impactIdx = 0;
  private sparkIdx = 0;

  constructor(scene: THREE.Scene) {
    // Tracer pool (24 slots)
    this.tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffdf88,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.tracerGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.075, active: false });
    }

    // Wall impact decals pool (48 slots)
    this.impactGeo = new THREE.CircleGeometry(0.055, 6);
    this.impactMat = new THREE.MeshBasicMaterial({
      color: 0x1e1b18,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    });
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(this.impactGeo, this.impactMat);
      mesh.visible = false;
      scene.add(mesh);
      this.impacts.push({ mesh, life: 0, active: false });
    }

    // Impact sparks / dust chips pool (64 slots)
    this.sparkGeo = new THREE.BoxGeometry(0.045, 0.045, 0.045);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });
    this.bloodSparkMat = new THREE.MeshBasicMaterial({ color: 0xd92626 });

    for (let i = 0; i < 64; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.visible = false;
      scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.25,
        active: false,
      });
    }
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = 0xffdf88): void {
    const slot = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;

    _dir.subVectors(end, start);
    const dist = _dir.length();
    if (dist < 0.05) return;
    _dir.divideScalar(dist);

    _mid.addVectors(start, end).multiplyScalar(0.5);
    _quat.setFromUnitVectors(_up, _dir);

    slot.mesh.position.copy(_mid);
    slot.mesh.quaternion.copy(_quat);
    slot.mesh.scale.set(1, dist, 1);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.85;
    slot.life = slot.maxLife;
    slot.active = true;
    slot.mesh.visible = true;
  }

  public spawnImpact(point: THREE.Vector3, normal: THREE.Vector3): void {
    const slot = this.impacts[this.impactIdx];
    this.impactIdx = (this.impactIdx + 1) % this.impacts.length;

    _offset.copy(normal).multiplyScalar(0.012);
    slot.mesh.position.copy(point).add(_offset);
    _mid.copy(slot.mesh.position).add(normal);
    slot.mesh.lookAt(_mid);
    slot.life = 10.0;
    slot.active = true;
    slot.mesh.visible = true;
  }

  public spawnSparks(point: THREE.Vector3, normal: THREE.Vector3, isBodyHit: boolean, count = 5): void {
    for (let i = 0; i < count; i++) {
      const slot = this.sparks[this.sparkIdx];
      this.sparkIdx = (this.sparkIdx + 1) % this.sparks.length;

      slot.mesh.material = isBodyHit ? this.bloodSparkMat : this.sparkMat;
      slot.mesh.position.copy(point);
      slot.vel.set(
        normal.x * 2.5 + (Math.random() - 0.5) * 3.4,
        normal.y * 2.5 + Math.random() * 2.6 + 0.5,
        normal.z * 2.5 + (Math.random() - 0.5) * 3.4,
      );
      slot.maxLife = isBodyHit ? 0.24 : 0.2;
      slot.life = slot.maxLife;
      slot.active = true;
      slot.mesh.visible = true;
    }
  }

  public update(delta: number): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life -= delta;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        t.mat.opacity = (t.life / t.maxLife) * 0.85;
      }
    }

    for (let i = 0; i < this.impacts.length; i++) {
      const imp = this.impacts[i];
      if (!imp.active) continue;
      imp.life -= delta;
      if (imp.life <= 0) {
        imp.active = false;
        imp.mesh.visible = false;
      }
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life -= delta;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        s.vel.y -= 12 * delta;
        s.mesh.position.addScaledVector(s.vel, delta);
        const scale = Math.max(0.1, s.life / s.maxLife);
        s.mesh.scale.setScalar(scale);
      }
    }
  }

  public clearAll(): void {
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const imp of this.impacts) {
      imp.active = false;
      imp.mesh.visible = false;
    }
    for (const s of this.sparks) {
      s.active = false;
      s.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.tracerGeo.dispose();
    for (const t of this.tracers) {
      t.mat.dispose();
    }
    this.impactGeo.dispose();
    this.impactMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.bloodSparkMat.dispose();
  }
}
