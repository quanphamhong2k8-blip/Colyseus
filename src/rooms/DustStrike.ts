import { Client, Room } from "colyseus";
import {
  DESERT_ARENA_HALF_SIZE,
  DESERT_ARENA_OBSTACLES,
  DESERT_ARENA_ONLINE_SPAWNS,
} from "../game/mapLayout.js";
import { DustStrikePlayer, DustStrikeState } from "./schema/DustStrikeState.js";

const ARENA_BOUND = DESERT_ARENA_HALF_SIZE - 0.5;
const MAX_PLAYERS = 10;
const WEAPONS = {
  rifle: { interval: 0.1, damage: 36, headshot: 3, range: 140 },
  pistol: { interval: 0.16, damage: 28, headshot: 3, range: 110 },
  knife: { interval: 0.42, damage: 55, headshot: 2, range: 2.5 },
  awp: { interval: 1.4, damage: 115, headshot: 3, range: 180 },
} as const;
type WeaponId = keyof typeof WEAPONS;

interface Point3 {
  x: number;
  y: number;
  z: number;
}

interface PlayerPacket extends Point3 {
  id: string;
  vx: number;
  vz: number;
  r: number;
  pitch: number;
  w: WeaponId;
  c: number;
  h: number;
  al: number;
  j: number;
  ts: number;
  seq: number;
  kills: number;
  deaths: number;
}

interface ArenaBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

const WALLS: ArenaBox[] = DESERT_ARENA_OBSTACLES.map(({ x, y, z, w, h, d }) => ({
  x,
  y,
  z,
  w,
  h,
  d,
}));

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function validWeapon(value: unknown): value is WeaponId {
  return typeof value === "string" && Object.hasOwn(WEAPONS, value);
}

function roomCode(raw: unknown): string {
  return typeof raw === "string"
    ? raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6)
    : "";
}

function randomRoomCode(): string {
  return Math.random().toString(36).slice(2, 7).toUpperCase();
}

function spawnForSlot(slot: number): { x: number; z: number; r: number } {
  const [x, z] = DESERT_ARENA_ONLINE_SPAWNS[slot % DESERT_ARENA_ONLINE_SPAWNS.length];
  return { x, z, r: slot === 0 ? Math.PI : slot === 1 ? 0 : Math.atan2(-x, -z) };
}

function rayBox(origin: Point3, direction: Point3, min: Point3, max: Point3): number | null {
  let near = 0;
  let far = Number.POSITIVE_INFINITY;
  for (const axis of ["x", "y", "z"] as const) {
    if (Math.abs(direction[axis]) < 1e-8) {
      if (origin[axis] < min[axis] || origin[axis] > max[axis]) return null;
      continue;
    }
    const a = (min[axis] - origin[axis]) / direction[axis];
    const b = (max[axis] - origin[axis]) / direction[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return far >= 0 ? near : null;
}

function obstacleDistance(origin: Point3, direction: Point3, maxDistance: number): number {
  let nearest = maxDistance;
  for (const box of WALLS) {
    const distance = rayBox(
      origin,
      direction,
      { x: box.x - box.w / 2, y: box.y - box.h / 2, z: box.z - box.d / 2 },
      { x: box.x + box.w / 2, y: box.y + box.h / 2, z: box.z + box.d / 2 },
    );
    if (distance !== null && distance < nearest) nearest = distance;
  }
  return nearest;
}

function playerHit(
  origin: Point3,
  direction: Point3,
  player: DustStrikePlayer,
): { distance: number; headshot: boolean } | null {
  const c = Math.cos(player.r);
  const s = Math.sin(player.r);
  const relative = { x: origin.x - player.x, y: origin.y - player.y, z: origin.z - player.z };
  const localOrigin = { x: c * relative.x - s * relative.z, y: relative.y, z: s * relative.x + c * relative.z };
  const localDirection = { x: c * direction.x - s * direction.z, y: direction.y, z: s * direction.x + c * direction.z };
  const head = rayBox(localOrigin, localDirection, { x: -0.16, y: 1.47, z: -0.16 }, { x: 0.16, y: 1.78, z: 0.16 });
  const body = rayBox(localOrigin, localDirection, { x: -0.28, y: 0.78, z: -0.2 }, { x: 0.28, y: 1.4, z: 0.2 });
  if (head !== null && (body === null || head <= body)) return { distance: head, headshot: true };
  return body === null ? null : { distance: body, headshot: false };
}

export class DustStrike extends Room {
  maxClients = MAX_PLAYERS;
  state = new DustStrikeState();

  private code = "";
  private slots = new Map<string, number>();
  private readyPlayers = new Set<string>();
  private countdownStarted = false;
  private lastPositionAt = new Map<string, number>();
  private lastShotAt = new Map<string, Map<WeaponId, number>>();
  private respawnTimers = new Map<string, ReturnType<typeof setTimeout>>();

  onCreate(options: { code?: string } = {}): void {
    const requestedCode = roomCode(options.code);
    if (options.code && requestedCode.length < 3) {
      throw new Error("Mã phòng không hợp lệ (cần 3-6 ký tự)");
    }
    this.code = requestedCode || randomRoomCode();
    this.setMetadata({ code: this.code });

    this.onMessage("ping", (client: Client) => {
      client.send("pong", { s: Date.now() });
    });

    this.onMessage("ready", (client: Client) => {
      const localPlayer = this.state.players.get(client.sessionId);
      if (!localPlayer) return;

      const spawn = spawnForSlot(localPlayer.slot);
      this.readyPlayers.add(client.sessionId);
      client.send("slot", {
        slot: localPlayer.slot,
        code: this.code,
        playerCount: this.clients.length,
        x: spawn.x,
        z: spawn.z,
        yaw: spawn.r,
      });
      client.send("scores", this.scores());

      for (const [id, player] of this.state.players) {
        if (id !== client.sessionId) client.send("p", this.packet(id, player));
      }
      if (this.readyPlayers.size >= 2 && !this.countdownStarted) {
        this.countdownStarted = true;
        this.broadcast("e", { f: "server", k: "cd", t: Date.now() });
      }
    });

    this.onMessage("p", (client: Client, raw: Record<string, unknown>) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !raw || typeof raw !== "object") return;

      const now = Date.now();
      const previousAt = this.lastPositionAt.get(client.sessionId) ?? now;
      const elapsed = Math.max(0.02, Math.min(1, (now - previousAt) / 1000));
      const spawn = spawnForSlot(player.slot);
      let x = clamp(raw.x, -ARENA_BOUND, ARENA_BOUND, player.x || spawn.x);
      let z = clamp(raw.z, -ARENA_BOUND, ARENA_BOUND, player.z || spawn.z);
      if (this.lastPositionAt.has(client.sessionId)) {
        const dx = x - player.x;
        const dz = z - player.z;
        const distance = Math.hypot(dx, dz);
        const maxDistance = 9.5 * elapsed + 0.45;
        if (distance > maxDistance) {
          x = player.x + (dx / distance) * maxDistance;
          z = player.z + (dz / distance) * maxDistance;
        }
      }
      this.lastPositionAt.set(client.sessionId, now);

      player.x = x;
      player.y = clamp(raw.y, -2, 12, 0);
      player.z = z;
      player.vx = clamp(raw.vx, -10, 10, 0);
      player.vz = clamp(raw.vz, -10, 10, 0);
      player.r = clamp(raw.r, -Math.PI * 4, Math.PI * 4, player.r);
      player.pitch = clamp(raw.pitch, -Math.PI / 2, Math.PI / 2, player.pitch);
      if (validWeapon(raw.w)) player.weapon = raw.w;
      player.crouching = raw.c === 1;

      const packet = this.packet(client.sessionId, player, raw);
      this.broadcast("p", packet, { except: client });
      if (Number.isSafeInteger(raw.seq) && Number(raw.seq) > 0) {
        client.send("ack", { seq: raw.seq, x: player.x, z: player.z });
      }
    });

    this.onMessage("e", (client: Client, raw: Record<string, unknown>) => {
      if (!raw || typeof raw !== "object" || typeof raw.k !== "string") return;
      if (raw.k === "s") {
        this.handleShot(client, raw);
      } else if (raw.k === "g") {
        const kind = raw.kind === "flash" ? "flash" : "smoke";
        this.broadcast("e", {
          f: client.sessionId,
          k: "g",
          t: Date.now(),
          kind,
          ox: clamp(raw.ox, -ARENA_BOUND, ARENA_BOUND, 0),
          oy: clamp(raw.oy, 0, 10, 1.6),
          oz: clamp(raw.oz, -ARENA_BOUND, ARENA_BOUND, 0),
          dx: clamp(raw.dx, -1, 1, 0),
          dy: clamp(raw.dy, -1, 1, 0),
          dz: clamp(raw.dz, -1, 1, -1),
        }, { except: client });
      } else if (raw.k === "rr") {
        this.broadcast("e", { f: client.sessionId, k: "rr", t: Date.now() }, { except: client });
      }
    });
  }

  onJoin(client: Client): void {
    const usedSlots = new Set(this.slots.values());
    let slot = 0;
    while (usedSlots.has(slot)) slot++;
    const spawn = spawnForSlot(slot);
    this.slots.set(client.sessionId, slot);

    const player = new DustStrikePlayer();
    player.x = spawn.x;
    player.y = 0;
    player.z = spawn.z;
    player.vx = 0;
    player.vz = 0;
    player.r = spawn.r;
    player.pitch = 0;
    player.weapon = "rifle";
    player.crouching = false;
    player.hp = 100;
    player.armor = 100;
    player.alive = true;
    player.kills = 0;
    player.deaths = 0;
    player.slot = slot;
    this.state.players.set(client.sessionId, player);
    this.lastPositionAt.set(client.sessionId, Date.now());

    this.broadcastScores(client);
  }

  onLeave(client: Client): void {
    const timer = this.respawnTimers.get(client.sessionId);
    if (timer) clearTimeout(timer);
    this.respawnTimers.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.slots.delete(client.sessionId);
    this.readyPlayers.delete(client.sessionId);
    if (this.readyPlayers.size < 2) this.countdownStarted = false;
    this.lastPositionAt.delete(client.sessionId);
    this.lastShotAt.delete(client.sessionId);
    this.broadcast("leave", client.sessionId);
    this.broadcastScores();
  }

  onDispose(): void {
    for (const timer of this.respawnTimers.values()) clearTimeout(timer);
    this.respawnTimers.clear();
  }

  private packet(id: string, player: DustStrikePlayer, raw: Record<string, unknown> = {}): PlayerPacket {
    return {
      id,
      x: player.x,
      y: player.y,
      z: player.z,
      vx: player.vx,
      vz: player.vz,
      r: player.r,
      pitch: player.pitch,
      w: player.weapon as WeaponId,
      c: player.crouching ? 1 : 0,
      h: player.hp,
      al: player.alive ? 1 : 0,
      j: clamp(raw.j, 0, Number.MAX_SAFE_INTEGER, 0),
      ts: Date.now(),
      seq: Number.isSafeInteger(raw.seq) ? Number(raw.seq) : 0,
      kills: player.kills,
      deaths: player.deaths,
    };
  }

  private handleShot(client: Client, raw: Record<string, unknown>): void {
    const shooter = this.state.players.get(client.sessionId);
    if (!shooter || !shooter.alive || !validWeapon(shooter.weapon)) return;

    const weapon = shooter.weapon;
    const spec = WEAPONS[weapon];
    const now = Date.now();
    let shots = this.lastShotAt.get(client.sessionId);
    if (!shots) {
      shots = new Map();
      this.lastShotAt.set(client.sessionId, shots);
    }
    const previousShot = shots.get(weapon) ?? 0;
    if (now - previousShot < spec.interval * 1000) return;

    const dx = clamp(raw.dx, -1, 1, 0);
    const dy = clamp(raw.dy, -1, 1, 0);
    const dz = clamp(raw.dz, -1, 1, 0);
    const length = Math.hypot(dx, dy, dz);
    if (length < 0.9 || length > 1.1) return;
    const direction = { x: dx / length, y: dy / length, z: dz / length };
    const aimPitch = Math.cos(shooter.pitch);
    const expected = {
      x: Math.sin(shooter.r) * aimPitch,
      y: Math.sin(shooter.pitch),
      z: Math.cos(shooter.r) * aimPitch,
    };
    const tolerance = weapon === "awp" ? 0.965 : 0.94;
    const alignment = direction.x * expected.x + direction.y * expected.y + direction.z * expected.z;
    if (alignment < tolerance) return;
    shots.set(weapon, now);

    const origin = {
      x: shooter.x,
      y: shooter.y + (shooter.crouching ? 1.12 : 1.7),
      z: shooter.z,
    };
    const wallDistance = obstacleDistance(origin, direction, spec.range);
    let target: DustStrikePlayer | undefined;
    let targetId = "";
    let targetDistance = wallDistance;
    let headshot = false;
    for (const [id, candidate] of this.state.players) {
      if (id === client.sessionId || !candidate.alive) continue;
      const hit = playerHit(origin, direction, candidate);
      if (hit && hit.distance > 0 && hit.distance < targetDistance) {
        target = candidate;
        targetId = id;
        targetDistance = hit.distance;
        headshot = hit.headshot;
      }
    }

    const end = {
      x: origin.x + direction.x * targetDistance,
      y: origin.y + direction.y * targetDistance,
      z: origin.z + direction.z * targetDistance,
    };
    this.broadcast("e", {
      f: client.sessionId,
      k: "s",
      t: now,
      w: weapon,
      mx: origin.x + Math.sin(shooter.r) * 0.25,
      my: origin.y,
      mz: origin.z + Math.cos(shooter.r) * 0.25,
      ex: end.x,
      ey: end.y,
      ez: end.z,
    }, { except: client });

    if (!target) return;
    const damage = Math.round(spec.damage * (headshot ? spec.headshot : 1));
    target.armor = Math.max(0, target.armor - Math.round(damage * 0.35));
    target.hp = Math.max(0, target.hp - damage);
    const killed = target.hp === 0;
    if (killed) {
      target.alive = false;
      target.deaths++;
      shooter.kills++;
      this.scheduleRespawn(targetId, target);
    }

    const event = {
      f: client.sessionId,
      k: "d",
      t: now,
      to: targetId,
      w: weapon,
      dmg: damage,
      hs: headshot,
      hp: target.hp,
      armor: target.armor,
      alive: target.alive,
      killed,
      ax: shooter.x,
      az: shooter.z,
      dx: direction.x,
      dz: direction.z,
    };
    this.broadcast("e", event);
    this.broadcast("p", this.packet(targetId, target));
    this.broadcastScores();
  }

  private scheduleRespawn(id: string, player: DustStrikePlayer): void {
    const oldTimer = this.respawnTimers.get(id);
    if (oldTimer) clearTimeout(oldTimer);
    const timer = setTimeout(() => {
      this.respawnTimers.delete(id);
      if (!this.state.players.has(id)) return;

      const spawn = spawnForSlot(player.slot);
      player.x = spawn.x;
      player.y = 0;
      player.z = spawn.z;
      player.vx = 0;
      player.vz = 0;
      player.r = spawn.r;
      player.pitch = 0;
      player.hp = 100;
      player.armor = 100;
      player.alive = true;
      this.lastPositionAt.set(id, Date.now());
      this.broadcast("e", {
        f: "server",
        k: "rs",
        to: id,
        x: spawn.x,
        y: 0,
        z: spawn.z,
        r: spawn.r,
        t: Date.now(),
      });
      this.broadcast("p", this.packet(id, player));
    }, 3000);
    this.respawnTimers.set(id, timer);
  }

  private broadcastScores(except?: Client): void {
    this.broadcast("scores", this.scores(), { except });
  }

  private scores(): Array<{ id: string; name: string; kills: number; deaths: number; alive: boolean }> {
    return [...this.state.players].map(([id, player]) => ({
      id,
      name: `Player ${player.slot + 1}`,
      kills: player.kills,
      deaths: player.deaths,
      alive: player.alive,
    }));
  }
}
