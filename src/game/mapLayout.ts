export type ArenaObstacleKind = 'wall' | 'crate';

export interface ArenaObstacle {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: ArenaObstacleKind;
}

export const DESERT_ARENA_HALF_SIZE = 75;
export const DESERT_ARENA_PLAYER_SPAWN: [number, number] = [0, 70];
export const DESERT_ARENA_ONLINE_SPAWNS: Array<[number, number]> = [
  [0, 70], [0, -70], [28, 70], [-28, 70], [56, 70],
  [-56, 70], [28, -70], [-28, -70], [56, -70], [-56, -70],
];

type WallSpec = [number, number, number, number, number];
type CrateSpec = [number, number, boolean?];

const wallThickness = 1.6;
const segment = (x: number, startZ: number, endZ: number, h: number): WallSpec => [
  x,
  (startZ + endZ) / 2,
  wallThickness,
  endZ - startZ,
  h,
];

const centerWalls: WallSpec[] = [
  segment(0, -62, -48, 4), segment(0, -40, -28, 4), segment(0, -20, -8, 4),
  segment(0, 8, 20, 4), segment(0, 28, 40, 4), segment(0, 48, 62, 4),
];

const halfWalls: WallSpec[] = [
  segment(24, -66, -48, 4.4), segment(24, -40, -20, 4.4), segment(24, -12, 8, 4.4),
  segment(24, 16, 36, 4.4), segment(24, 44, 66, 4.4),
  segment(50, -64, -50, 4.4), segment(50, -42, -24, 4.4), segment(50, -16, 4, 4.4),
  segment(50, 12, 32, 4.4), segment(50, 40, 64, 4.4),
  [13, -54, 14, wallThickness, 3.6], [10, -30, 12, wallThickness, 3.6],
  [13, -8, 14, wallThickness, 3.6], [10, 14, 12, wallThickness, 3.6],
  [13, 36, 14, wallThickness, 3.6], [10, 56, 12, wallThickness, 3.6],
  [37, -58, 14, wallThickness, 3.2], [31, -46, 6, wallThickness, 3.2],
  [31, -32, 8, wallThickness, 3.2], [43, -22, 8, wallThickness, 3.2],
  [37, -2, 14, wallThickness, 3.2], [31, 22, 8, wallThickness, 3.2],
  [43, 26, 8, wallThickness, 3.2], [37, 46, 14, wallThickness, 3.2],
  [62, -58, 16, wallThickness, 3.2], [56, -36, 8, wallThickness, 3.2],
  [68, -30, 8, wallThickness, 3.2], [62, -10, 16, wallThickness, 3.2],
  [56, 14, 8, wallThickness, 3.2], [68, 20, 8, wallThickness, 3.2],
  [62, 40, 16, wallThickness, 3.2], [68, 56, 8, wallThickness, 3.2],
  [14, 66, 10, wallThickness, 3], [14, -66, 10, wallThickness, 3],
  [36, 66, 12, wallThickness, 3],
];

const crates: CrateSpec[] = [
  [19, -42], [6, -19, true], [19, 3], [6, 25], [19, 46, true],
  [45, -38], [28, -12, true], [45, 12], [28, 36], [45, -52, true],
  [71, -46], [55, -22], [71, -4, true], [55, 28], [71, 34], [55, 52, true], [71, 66],
  [0, -24], [0, 0, true], [0, 24],
];

const obstacles: ArenaObstacle[] = [];

function addObstacle(x: number, y: number, z: number, w: number, h: number, d: number, kind: ArenaObstacleKind): void {
  obstacles.push({ x, y, z, w, h, d, kind });
}

function addMirroredWall([x, z, w, d, h]: WallSpec): void {
  addObstacle(x, h / 2, z, w, h, d, 'wall');
  if (x !== 0) addObstacle(-x, h / 2, z, w, h, d, 'wall');
}

const S = DESERT_ARENA_HALF_SIZE;
const perimeterHeight = 6;
addObstacle(0, perimeterHeight / 2, -S - 1, S * 2 + 4, perimeterHeight, 2, 'wall');
addObstacle(0, perimeterHeight / 2, S + 1, S * 2 + 4, perimeterHeight, 2, 'wall');
addObstacle(-S - 1, perimeterHeight / 2, 0, 2, perimeterHeight, S * 2, 'wall');
addObstacle(S + 1, perimeterHeight / 2, 0, 2, perimeterHeight, S * 2, 'wall');

centerWalls.forEach(addMirroredWall);
halfWalls.forEach(addMirroredWall);

for (const [x, z, stacked] of crates) {
  const placeCrate = (crateX: number) => {
    addObstacle(crateX, 0.95, z, 1.9, 1.9, 1.9, 'crate');
    if (stacked) addObstacle(crateX, 2.55, z, 1.3, 1.3, 1.3, 'crate');
  };
  placeCrate(x);
  if (x !== 0) placeCrate(-x);
}

export const DESERT_ARENA_OBSTACLES: readonly ArenaObstacle[] = obstacles;
