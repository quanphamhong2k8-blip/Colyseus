import assert from "assert";
import { ColyseusTestServer, boot } from "@colyseus/testing";

import appConfig from "../src/app.config.js";

describe("DustStrike authoritative room", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;

  before(async () => colyseus = await boot(appConfig));
  after(async () => colyseus.shutdown());

  beforeEach(async () => {
    await colyseus.cleanup();
  });

  it("creates player state and validates damage on the server", async () => {
    const room = await colyseus.createRoom("DustStrike", { code: "TEST" });
    const shooter = await colyseus.connectTo(room);
    shooter.onMessage("scores", () => {});
    shooter.onMessage("p", () => {});
    shooter.onMessage("ack", () => {});
    shooter.onMessage("e", () => {});
    const target = await colyseus.connectTo(room);
    target.onMessage("p", () => {});
    const shooterState = room.state.players.get(shooter.sessionId);
    const targetState = room.state.players.get(target.sessionId);

    assert.ok(shooterState);
    assert.ok(targetState);
    assert.notStrictEqual(shooterState.slot, targetState.slot);
    assert.deepStrictEqual([shooterState.x, shooterState.z], [0, 70]);
    assert.deepStrictEqual([targetState.x, targetState.z], [0, -70]);

    shooterState.x = 22;
    shooterState.z = 65;
    targetState.x = 22;
    targetState.z = -65;
    shooter.send("p", { x: 22, z: 65, y: 0, r: Math.PI, pitch: 0, w: "rifle", c: 0, seq: 1 });
    await room.waitForNextMessage();
    target.send("p", { x: 22, z: -65, y: 0, r: 0, pitch: 0, w: "rifle", c: 0, seq: 1 });
    await room.waitForNextMessage();

    shooter.send("e", { k: "d", dmg: 150, hs: true, to: target.sessionId });
    await room.waitForNextMessage();
    assert.strictEqual(targetState.hp, 100, "client-reported damage is ignored");

    let receiveDamage!: (event: { to: string; killed: boolean; hp: number }) => void;
    let receiveRespawn!: (event: { k: string }) => void;
    const damage = new Promise<{ to: string; killed: boolean; hp: number }>((resolve) => {
      receiveDamage = resolve;
    });
    const respawn = new Promise<{ k: string }>((resolve) => {
      receiveRespawn = resolve;
    });
    target.onMessage("e", (event) => {
      if (event.k === "d") receiveDamage(event);
      if (event.k === "rs") receiveRespawn(event);
    });
    shooter.send("e", { k: "s", dx: 0, dy: 0, dz: -1 });
    await room.waitForNextMessage();

    const hit = await damage;
    assert.strictEqual(hit.to, target.sessionId);
    assert.strictEqual(hit.killed, true);
    assert.strictEqual(hit.hp, 0);
    assert.strictEqual(shooterState.kills, 1);
    assert.strictEqual(targetState.deaths, 1);

    await respawn;
    assert.strictEqual(targetState.hp, 100);
    assert.strictEqual(targetState.alive, true);
  });

  it("sends slot data on ready and starts countdown after two ready players", async () => {
    const room = await colyseus.createRoom("DustStrike", { code: "READY" });
    const first = await colyseus.connectTo(room);
    first.onMessage("scores", () => {});
    first.onMessage("p", () => {});
    first.onMessage("leave", () => {});
    let countdownStarted = false;
    let resolveCountdown!: () => void;
    const countdown = new Promise<void>((resolve) => {
      resolveCountdown = resolve;
    });
    first.onMessage("e", (event) => {
      if (event.k === "cd") {
        countdownStarted = true;
        resolveCountdown();
      }
    });
    let resolveFirstSlot!: () => void;
    const firstSlot = new Promise<void>((resolve) => {
      resolveFirstSlot = resolve;
    });
    first.onMessage("slot", () => resolveFirstSlot());
    first.send("ready");
    await firstSlot;
    assert.strictEqual(countdownStarted, false);

    const second = await colyseus.connectTo(room);
    second.onMessage("scores", () => {});
    second.onMessage("p", () => {});
    second.onMessage("leave", () => {});
    let resolveSecondSlot!: () => void;
    const secondSlot = new Promise<void>((resolve) => {
      resolveSecondSlot = resolve;
    });
    second.onMessage("slot", () => resolveSecondSlot());
    second.send("ready");

    await Promise.all([secondSlot, countdown]);
    assert.strictEqual(countdownStarted, true);
  });

  it("admits ten players into a quick-match room", async () => {
    const room = await colyseus.createRoom("DustStrikeQuick", {});
    for (let i = 0; i < 10; i++) {
      const client = await colyseus.connectTo(room);
      client.onMessage("scores", () => {});
    }

    assert.strictEqual(room.clients.length, 10);
    assert.strictEqual(room.state.players.size, 10);
    assert.match(room.metadata.code, /^[A-Z0-9]{5}$/);
  });
});
