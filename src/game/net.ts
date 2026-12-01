import { Client, Room } from '@colyseus/sdk';
import { WeaponId } from './types';

export interface NetPlayerState {
  id: string;
  x: number;
  y: number;
  z: number;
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
  kills?: number;
  deaths?: number;
}

export interface NetShotEvent {
  f: string;
  k: 's';
  t: number;
  w: WeaponId;
  mx: number;
  my: number;
  mz: number;
  ex: number;
  ey: number;
  ez: number;
}

export interface NetDamageEvent {
  f: string;
  k: 'd';
  t: number;
  w: WeaponId;
  dmg: number;
  hs: boolean;
  ax: number;
  az: number;
  dx: number;
  dz: number;
  to?: string;
  hp?: number;
  armor?: number;
  alive?: boolean;
  killed?: boolean;
}

export interface NetGrenadeEvent {
  f: string;
  k: 'g';
  t: number;
  kind: 'smoke' | 'flash';
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface NetSimpleEvent {
  f: string;
  k: 'cd' | 'rr' | 'rr_go';
  t: number;
  both?: boolean;
}

export interface NetRespawnEvent {
  f: string;
  k: 'rs';
  t: number;
  to: string;
  x: number;
  y: number;
  z: number;
  r: number;
}

export type NetEvent = NetShotEvent | NetDamageEvent | NetGrenadeEvent | NetSimpleEvent | NetRespawnEvent;

export interface ScoreboardEntry {
  id: string;
  name: string;
  kills: number;
  deaths: number;
  alive: boolean;
}

export interface SlotPayload {
  slot: number;
  code: string;
  playerCount: number;
  x?: number;
  z?: number;
  yaw?: number;
}

export interface SampledRemotePose {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  pitch: number;
  speed: number;
  w: WeaponId;
  crouch: boolean;
  hp: number;
  alive: boolean;
}

interface SnapSample {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  pitch: number;
  tp: boolean;
}

interface QueuedRemoteEvent {
  at: number;
  fn: (lateSec: number) => void;
}

const INTERP = 0.035;
const EX_T = 0.22;
const EX_MAX = 0.45;
const SEND_DT = 1 / 30;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return a + diff * t;
}

/**
 * Adaptive jitter-buffered Hermite interpolator + velocity extrapolator
 * ported from the reference Colyseus Solo netcode.
 */
export class RemoteTimeline {
  public id: string;
  public hp = 100;
  public alive = true;
  public weapon: WeaponId = 'rifle';
  public crouch = false;

  private snaps: SnapSample[] = [];
  private evq: QueuedRemoteEvent[] = [];
  private lastSeq: number | null = null;
  private base: number | null = null;
  private jit = 0.015;
  private gap = 0.05;
  private dly = 0.1;

  private curX = 0;
  private curY = 0;
  private curZ = 0;
  private curYaw = 0;
  private curPitch = 0;
  private curSpeed = 0;
  private initialized = false;

  constructor(id: string) {
    this.id = id;
  }

  public pushSnapshot(pkt: NetPlayerState, netNowMs: number): number {
    const sNow = netNowMs;
    const lat = pkt.ts ? Math.max(0, Math.min(0.35, (sNow - pkt.ts) / 1000)) : 0;

    const vx = Math.max(-25, Math.min(25, pkt.vx || 0));
    const vz = Math.max(-25, Math.min(25, pkt.vz || 0));
    const t = (pkt.ts || sNow) / 1000;
    const last = this.snaps[this.snaps.length - 1];
    const seq = Number.isSafeInteger(pkt.seq) && pkt.seq > 0 ? pkt.seq : null;

    if (!last || (seq === null || this.lastSeq === null ? t > last.t : seq > this.lastSeq)) {
      const snapT = last && seq !== null && t <= last.t ? last.t + 0.001 : t;
      if (seq !== null) this.lastSeq = seq;

      const dl = performance.now() / 1000 - t;
      if (this.base === null) {
        this.base = dl;
        this.jit = 0.015;
        this.gap = 0.05;
        this.dly = 0.1;
      } else if (dl < this.base || dl - this.base > 0.6) {
        this.base = dl;
      } else {
        this.base += (dl - this.base) * 0.004;
      }

      const q = dl - this.base;
      this.jit += (q - this.jit) * (q > this.jit ? 0.3 : 0.02);
      if (last && snapT - last.t < 0.12) {
        this.gap += (snapT - last.t - this.gap) * 0.1;
      }

      const tp = !!last && Math.hypot(pkt.x - last.x, pkt.z - last.z) > 9;
      this.snaps.push({
        t: snapT,
        x: pkt.x,
        y: pkt.y,
        z: pkt.z,
        vx,
        vz,
        r: pkt.r,
        pitch: pkt.pitch || 0,
        tp,
      });
      while (this.snaps.length > 12) this.snaps.shift();

      if (!this.initialized) {
        this.curX = pkt.x;
        this.curY = pkt.y;
        this.curZ = pkt.z;
        this.curYaw = pkt.r;
        this.curPitch = pkt.pitch || 0;
        this.initialized = true;
      }
    }

    this.hp = pkt.h;
    this.alive = pkt.al > 0 && pkt.h > 0;
    this.weapon = pkt.w;
    this.crouch = pkt.c > 0;

    return lat * 1000;
  }

  public scheduleEvent(tms: number, fn: (lateSec: number) => void): void {
    if (this.base === null || !Number.isFinite(tms)) {
      fn(0);
      return;
    }
    this.evq.push({ at: tms / 1000, fn });
    while (this.evq.length > 24) {
      const oldest = this.evq.shift();
      oldest?.fn(0);
    }
  }

  public sample(dt: number): SampledRemotePose {
    const step = Math.min(dt, 0.033);
    const nowSec = performance.now() / 1000;
    const rt = this.base !== null ? nowSec - this.base - this.dly : 1e18;

    // Drain remote timeline event queue synchronized to interpolated visual time
    for (let i = 0; i < this.evq.length; ) {
      if (this.evq[i].at <= rt) {
        const ev = this.evq.splice(i, 1)[0];
        try {
          ev.fn(Math.max(0, Math.min(0.25, rt - ev.at)));
        } catch {
          // ignore callback errors
        }
      } else {
        i++;
      }
    }

    const ox = this.curX;
    const oz = this.curZ;

    if (this.snaps.length > 0 && this.base !== null) {
      const lt = this.snaps[this.snaps.length - 1].t;
      const tg = Math.max(INTERP, Math.min(0.24, this.gap + 1.2 * this.jit + 0.012));
      this.dly += Math.max(-step * 0.03, Math.min(step * 0.06, tg - this.dly));

      let viewT = nowSec - this.base - this.dly;
      if (viewT < this.snaps[0].t - 0.6) {
        viewT = lt - this.dly;
      }

      let idx = -1;
      for (let j = 0; j < this.snaps.length; j++) {
        if (this.snaps[j].t <= viewT) idx = j;
        else break;
      }

      let gx = this.curX;
      let gy = this.curY;
      let gz = this.curZ;
      let gr = this.curYaw;
      let gpitch = this.curPitch;
      let gvx = 0;
      let gvz = 0;

      if (idx < 0) {
        const s = this.snaps[0];
        gx = s.x;
        gy = s.y;
        gz = s.z;
        gr = s.r;
        gpitch = s.pitch;
      } else if (idx === this.snaps.length - 1) {
        const s = this.snaps[idx];
        const xe = Math.max(0, viewT - s.t);
        const ex = Math.min(EX_MAX, xe);
        const m = EX_T * (1 - Math.exp(-ex / EX_T));
        const f = xe < EX_MAX ? Math.exp(-ex / EX_T) : 0;
        let ux = s.vx * m;
        let uz = s.vz * m;
        gvx = s.vx * f;
        gvz = s.vz * f;
        const lim = 2.2;
        const ol = Math.hypot(ux, uz);
        if (ol > lim) {
          const c = lim / ol;
          ux *= c;
          uz *= c;
          gvx = 0;
          gvz = 0;
        }
        gx = s.x + ux;
        gy = s.y;
        gz = s.z + uz;
        gr = s.r;
        gpitch = s.pitch;
      } else {
        const a = this.snaps[idx];
        const b = this.snaps[idx + 1];
        if (b.tp) {
          gx = b.x;
          gy = b.y;
          gz = b.z;
          gr = b.r;
          gpitch = b.pitch;
        } else {
          const w = Math.max(0.001, b.t - a.t);
          const u = Math.max(0, Math.min(1, (viewT - a.t) / w));
          const u2 = u * u;
          const u3 = u2 * u;

          const h00 = 2 * u3 - 3 * u2 + 1;
          const h10 = u3 - 2 * u2 + u;
          const h01 = -2 * u3 + 3 * u2;
          const h11 = u3 - u2;

          const rawX = h00 * a.x + h10 * w * a.vx + h01 * b.x + h11 * w * b.vx;
          const rawZ = h00 * a.z + h10 * w * a.vz + h01 * b.z + h11 * w * b.vz;

          const dh00 = (6 * u2 - 6 * u) / w;
          const dh10 = 3 * u2 - 4 * u + 1;
          const dh01 = (-6 * u2 + 6 * u) / w;
          const dh11 = 3 * u2 - 2 * u;

          gvx = dh00 * a.x + dh10 * a.vx + dh01 * b.x + dh11 * b.vx;
          gvz = dh00 * a.z + dh10 * a.vz + dh01 * b.z + dh11 * b.vz;

          gx = Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), rawX));
          gz = Math.max(Math.min(a.z, b.z), Math.min(Math.max(a.z, b.z), rawZ));
          if (gx !== rawX) gvx = 0;
          if (gz !== rawZ) gvz = 0;

          gy = a.y + (b.y - a.y) * u;
          gr = lerpAngle(a.r, b.r, u);
          gpitch = a.pitch + (b.pitch - a.pitch) * u;
        }
      }

      while (this.snaps.length > 2 && this.snaps[1].t <= viewT) {
        this.snaps.shift();
      }

      const dd = Math.hypot(gx - this.curX, gz - this.curZ);
      const gv = Math.hypot(gvx, gvz);
      if (dd > 8) {
        this.curX = gx;
        this.curZ = gz;
        this.curSpeed = 0;
      } else if (dd < 0.02 && gv < 0.05) {
        this.curX = gx;
        this.curZ = gz;
      } else {
        const fx = this.curX + gvx * step;
        const fz = this.curZ + gvz * step;
        const k = 1 - Math.exp(-step * (dd > 1.5 ? 40 : 30));
        this.curX = fx + (gx - fx) * k;
        this.curZ = fz + (gz - fz) * k;
      }
      this.curY += (gy - this.curY) * (1 - Math.exp(-step * 28));
      this.curYaw = lerpAngle(this.curYaw, gr, 1 - Math.exp(-step * 26));
      this.curPitch += (gpitch - this.curPitch) * (1 - Math.exp(-step * 26));
    }

    const instSpeed = Math.hypot(this.curX - ox, this.curZ - oz) / Math.max(0.001, step);
    this.curSpeed += (instSpeed - this.curSpeed) * (1 - Math.exp(-step * 24));

    return {
      x: this.curX,
      y: this.curY,
      z: this.curZ,
      vx: 0,
      vz: 0,
      r: this.curYaw,
      pitch: this.curPitch,
      speed: this.curSpeed,
      w: this.weapon,
      crouch: this.crouch,
      hp: this.hp,
      alive: this.alive,
    };
  }
}

export interface SoloNetCallbacks {
  onSlot: (payload: SlotPayload) => void;
  onScores: (scores: ScoreboardEntry[]) => void;
  onRemoteJoined: (id: string, snap: NetPlayerState) => void;
  onRemoteState: (id: string, timeline: RemoteTimeline) => void;
  onRemoteEvent: (ev: NetEvent) => void;
  onRemoteLeave: (id: string) => void;
  onDisconnected: (reason: string) => void;
}

export class SoloNetClient {
  public room: Room | null = null;
  public myId = '';
  public roomCode = '';
  public connected = false;
  public pingMs = 0;
  public myJoinNetMs = 0;

  private callbacks: SoloNetCallbacks;
  private timelines = new Map<string, RemoteTimeline>();

  private clockOffset = 0;
  private rtt = 0;
  private bestRtt = 1e9;
  private pongCb: ((serverMs: number) => void) | null = null;
  private pingAccum = 0;
  private sendAccum = 0;
  private moveSeq = 0;
  private hasSlot = false;
  private lastSent = {
    x: 1e9,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    r: 0,
    pitch: 0,
    w: '',
    c: -1,
    h: -1,
    al: -1,
  };
  private intentionalLeave = false;

  constructor(callbacks: SoloNetCallbacks) {
    this.callbacks = callbacks;
  }

  public netNow(): number {
    return performance.now() + this.clockOffset;
  }

  public getTimeline(id: string): RemoteTimeline | undefined {
    return this.timelines.get(id);
  }

  public getAllTimelines(): IterableIterator<RemoteTimeline> {
    return this.timelines.values();
  }

  public async connect(code: string, createNew: boolean, quickMatch = false): Promise<void> {
    this.disconnect();
    this.intentionalLeave = false;
    this.roomCode = code;
    this.timelines.clear();
    this.moveSeq = 0;
    this.hasSlot = false;
    this.lastSent.x = 1e9;
    this.rtt = 0;
    this.bestRtt = 1e9;
    this.pingMs = 0;

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${window.location.host}`;
    const client = new Client(url);

    const room = quickMatch
      ? await client.joinOrCreate('DustStrikeQuick')
      : createNew
        ? await client.create('DustStrike', { code })
        : await client.joinOrCreate('DustStrike', { code });

    this.room = room;
    this.myId = room.sessionId;
    this.connected = true;

    room.onMessage('pong', (d: { s: number }) => {
      if (this.pongCb && d && typeof d.s === 'number') {
        this.pongCb(d.s);
      }
    });

    room.onMessage('slot', (payload: SlotPayload) => {
      this.roomCode = payload.code;
      this.callbacks.onSlot(payload);
      this.hasSlot = true;
    });

    room.onMessage('scores', (scores: ScoreboardEntry[]) => {
      this.callbacks.onScores(Array.isArray(scores) ? scores : []);
    });

    room.onMessage('p', (d: NetPlayerState) => {
      if (!d || !d.id || d.id === this.myId) return;
      let tl = this.timelines.get(d.id);
      const isNew = !tl;
      if (!tl) {
        tl = new RemoteTimeline(d.id);
        this.timelines.set(d.id, tl);
      }
      const estLat = tl.pushSnapshot(d, this.netNow());
      if (!this.rtt && estLat > 0) {
        this.pingMs = Math.round(estLat);
      }
      if (isNew) {
        this.callbacks.onRemoteJoined(d.id, d);
      }
      this.callbacks.onRemoteState(d.id, tl);
    });

    room.onMessage('ack', () => {
      // Server acknowledgement received
    });

    room.onMessage('e', (ev: NetEvent) => {
      if (!ev || (ev.f === this.myId && ev.k !== 'd')) return;
      this.callbacks.onRemoteEvent(ev);
    });

    room.onMessage('leave', (id: string) => {
      if (!id) return;
      this.timelines.delete(id);
      this.callbacks.onRemoteLeave(id);
    });

    room.onLeave(() => {
      const wasConnected = this.connected && !this.intentionalLeave;
      this.connected = false;
      this.room = null;
      if (wasConnected) {
        this.callbacks.onDisconnected('Mất kết nối tới máy chủ phòng đấu');
      }
    });

    await this.syncClock();
    this.myJoinNetMs = this.netNow();
    room.send('ready', 1);
  }

  private async syncClock(): Promise<void> {
    let best: { rtt: number; off: number } | null = null;
    for (let i = 0; i < 5; i++) {
      const res = await new Promise<{ rtt: number; off: number } | null>((resolve) => {
        const t0 = performance.now();
        let done = false;
        const timer = window.setTimeout(() => {
          if (!done) {
            done = true;
            if (this.pongCb === handler) this.pongCb = null;
            resolve(null);
          }
        }, 1200);
        const handler = (serverMs: number) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          this.pongCb = null;
          const rttSample = performance.now() - t0;
          const offSample = serverMs + rttSample / 2 - Date.now();
          resolve({ rtt: rttSample, off: offSample });
        };
        this.pongCb = handler;
        try {
          this.room?.send('ping', 1);
        } catch {
          clearTimeout(timer);
          resolve(null);
        }
      });
      if (!res) break;
      if (!best || res.rtt < best.rtt) best = res;
      await new Promise((r) => setTimeout(r, 35));
    }

    if (best) {
      this.bestRtt = best.rtt;
      this.rtt = best.rtt;
      this.pingMs = Math.round(best.rtt);
      this.clockOffset = Date.now() + best.off - performance.now();
    } else {
      this.clockOffset = Date.now() - performance.now();
    }
  }

  private pingNow(): void {
    if (!this.connected || !this.room || this.pongCb) return;
    const p0 = performance.now();
    const cb = (serverMs: number) => {
      if (this.pongCb === cb) this.pongCb = null;
      const r = performance.now() - p0;
      this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r;
      this.pingMs = Math.round(this.rtt);
      if (r < this.bestRtt) this.bestRtt = r;
      if (r <= Math.max(this.bestRtt * 1.5, this.bestRtt + 8)) {
        const delta = serverMs + r / 2 - (performance.now() + this.clockOffset);
        const adjust = Math.max(-2, Math.min(2, delta * 0.25));
        this.clockOffset += adjust;
      }
    };
    this.pongCb = cb;
    window.setTimeout(() => {
      if (this.pongCb === cb) this.pongCb = null;
    }, 1500);
    try {
      this.room.send('ping', 1);
    } catch {
      this.pongCb = null;
    }
  }

  public tick(
    dt: number,
    state: {
      x: number;
      y: number;
      z: number;
      vx: number;
      vz: number;
      yaw: number;
      pitch: number;
      weapon: WeaponId;
      crouch: boolean;
      hp: number;
      alive: boolean;
    },
  ): void {
    if (!this.connected || !this.room || !this.hasSlot) return;

    this.pingAccum += dt;
    if (this.pingAccum >= 2.5) {
      this.pingAccum = 0;
      this.pingNow();
    }

    this.sendAccum += dt;
    const rq = (v: number, k: number) => Math.round(v * k) / k;
    const x = rq(state.x, 100);
    const y = rq(state.y, 100);
    const z = rq(state.z, 100);
    const vx = state.alive ? rq(state.vx, 10) : 0;
    const vz = state.alive ? rq(state.vz, 10) : 0;
    const r = rq(state.yaw, 100);
    const pitch = rq(state.pitch, 100);
    const w = state.weapon;
    const c = state.crouch ? 1 : 0;
    const h = Math.round(state.hp);
    const al = state.alive ? 1 : 0;

    const criticalChange = w !== this.lastSent.w || c !== this.lastSent.c || al !== this.lastSent.al || h !== this.lastSent.h;
    if (this.sendAccum >= SEND_DT - 0.0015 || criticalChange) {
      const changed =
        x !== this.lastSent.x ||
        y !== this.lastSent.y ||
        z !== this.lastSent.z ||
        vx !== this.lastSent.vx ||
        vz !== this.lastSent.vz ||
        r !== this.lastSent.r ||
        pitch !== this.lastSent.pitch ||
        criticalChange;

      if (changed || this.sendAccum >= 0.25) {
        this.lastSent = { x, y, z, vx, vz, r, pitch, w, c, h, al };
        this.sendAccum = this.sendAccum >= SEND_DT * 1.5 || criticalChange ? 0 : this.sendAccum - SEND_DT;
        this.room.send('p', {
          x,
          y,
          z,
          vx,
          vz,
          r,
          pitch,
          w,
          c,
          h,
          al,
          j: this.myJoinNetMs,
          ts: this.netNow(),
          seq: ++this.moveSeq,
        });
      }
    }
  }

  public sendEvent(payload: Record<string, unknown>): void {
    if (!this.connected || !this.room) return;
    try {
      this.room.send('e', {
        ...payload,
        t: this.netNow(),
      });
    } catch {
      // ignore closed socket error
    }
  }

  public disconnect(): void {
    this.intentionalLeave = true;
    this.connected = false;
    this.pongCb = null;
    if (this.room) {
      try {
        this.room.leave();
      } catch {
        // ignore
      }
      this.room = null;
    }
    this.timelines.clear();
  }
}
