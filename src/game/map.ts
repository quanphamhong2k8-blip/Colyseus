import * as THREE from 'three';
import {
  DESERT_ARENA_HALF_SIZE,
  DESERT_ARENA_OBSTACLES,
  DESERT_ARENA_PLAYER_SPAWN,
} from './mapLayout';
import { AABBCollider, RadarBlock } from './types';
import { ProceduralTextureSet } from './textures';

export interface ArenaMapData {
  colliders: AABBCollider[];
  raycastWalls: THREE.Mesh[];
  radarBlocks: RadarBlock[];
  arenaHalfSize: number;
  playerSpawn: THREE.Vector3;
  botSpawns: THREE.Vector3[];
  patrolWaypoints: THREE.Vector3[];
  coverPoints: THREE.Vector3[];
  dispose: () => void;
}

/**
 * Walls-only Desert Arena (~150m x 150m), mirrored left-right across the x = 0 axis.
 * Three lanes per side (side lane, outer lane, wide mid lane) split by lane dividers with
 * connector gaps, plus staggered blocking walls inside each lane. 80 walls in total,
 * plus crates (some stacked) scattered through the lanes.
 */
export function buildDesertArena(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  castShadows: boolean,
): ArenaMapData {
  const colliders: AABBCollider[] = [];
  const raycastWalls: THREE.Mesh[] = [];
  const radarBlocks: RadarBlock[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const arenaHalfSize = DESERT_ARENA_HALF_SIZE;

  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.sandFloor,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });
  const outerSandMat = new THREE.MeshStandardMaterial({
    color: 0xcab082,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.sandstoneWall,
    roughness: 0.88,
    metalness: 0.04,
    flatShading: true,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xb79665,
    roughness: 0.82,
    metalness: 0.08,
    flatShading: true,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.crateWood,
    roughness: 0.82,
    metalness: 0.06,
    flatShading: true,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  materials.push(floorMat, outerSandMat, wallMat, trimMat, crateMat, shadowMat);

  // Surrounding desert floor (no void edges)
  const outerFloorGeo = new THREE.PlaneGeometry(900, 900);
  outerFloorGeo.rotateX(-Math.PI / 2);
  geometries.push(outerFloorGeo);
  const outerFloor = new THREE.Mesh(outerFloorGeo, outerSandMat);
  outerFloor.position.y = -0.02;
  scene.add(outerFloor);

  // Playable arena floor
  const floorGeo = new THREE.PlaneGeometry(arenaHalfSize * 2, arenaHalfSize * 2);
  floorGeo.rotateX(-Math.PI / 2);
  geometries.push(floorGeo);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = castShadows;
  scene.add(floor);
  raycastWalls.push(floor);

  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  geometries.push(shadowGeo);

  const addBox = (
    x: number,
    yCenter: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    kind: AABBCollider['kind'],
    radarKind?: RadarBlock['kind'],
    addTrimCap = false,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yCenter, z);
    mesh.castShadow = castShadows;
    mesh.receiveShadow = castShadows;
    scene.add(mesh);
    raycastWalls.push(mesh);

    if (addTrimCap) {
      const capGeo = new THREE.BoxGeometry(w + 0.16, 0.24, d + 0.16);
      geometries.push(capGeo);
      const cap = new THREE.Mesh(capGeo, trimMat);
      cap.position.set(x, yCenter + h / 2 + 0.12, z);
      scene.add(cap);
    }

    // Ground contact shadow under crates
    if (yCenter - h / 2 <= 0.05 && kind === 'crate') {
      const shad = new THREE.Mesh(shadowGeo, shadowMat);
      shad.position.set(x, 0.015, z);
      shad.scale.set(w * 1.35, 1, d * 1.35);
      scene.add(shad);
    }

    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: yCenter - h / 2,
      maxY: yCenter + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      kind,
    });

    if (radarKind) {
      radarBlocks.push({ x, z, w, d, kind: radarKind });
    }
  };

  for (const obstacle of DESERT_ARENA_OBSTACLES) {
    const material = obstacle.kind === 'wall' ? wallMat : crateMat;
    addBox(
      obstacle.x,
      obstacle.y,
      obstacle.z,
      obstacle.w,
      obstacle.h,
      obstacle.d,
      material,
      obstacle.kind,
      obstacle.kind,
      obstacle.kind === 'wall',
    );
  }

  // Spawn & AI navigation nodes (mirrored)
  const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const mirror = (pts: Array<[number, number]>): THREE.Vector3[] =>
    pts.flatMap(([x, z]) => (x === 0 ? [V(0, z)] : [V(x, z), V(-x, z)]));

  const playerSpawn = V(...DESERT_ARENA_PLAYER_SPAWN);
  const botSpawns = mirror([[0, -70], [28, -70], [56, -70]]);
  const patrolWaypoints = mirror([
    [12, -42], [12, -19], [12, 3], [12, 25], [12, 46],
    [37, -40], [37, -12], [37, 12], [37, 34],
    [62, -46], [62, -20], [62, 4], [62, 28], [62, 50],
  ]);
  const coverPoints = mirror([
    [13, -52.5], [10, -28.5], [13, -6.5], [10, 15.5], [13, 37.5], [10, 57.5],
  ]);

  return {
    colliders,
    raycastWalls,
    radarBlocks,
    arenaHalfSize,
    playerSpawn,
    botSpawns,
    patrolWaypoints,
    coverPoints,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
