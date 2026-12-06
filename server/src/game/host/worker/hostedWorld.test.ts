import { once } from "node:events";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import { TICK_RATE, type ServerMessage } from "@taxiworld/shared";
import { afterEach, describe, expect, it } from "vitest";
import { TEST_DAY, buildTestRuntime, profileFor, seededRandom } from "../../../test/fixtures.ts";
import type { FromWorkerBatch, FromWorkerItem } from "../protocol.ts";
import { HostedWorld } from "./hostedWorld.ts";
import { Outbox } from "./outbox.ts";
import { workerServices } from "./relays.ts";

let ports: MessagePort[] = [];

afterEach(() => {
  for (const port of ports) port.close();
  ports = [];
});

function hostedWorld() {
  const { port1, port2 } = new MessageChannel();
  ports = [port1, port2];
  const services = workerServices(new Outbox(port1), { version: 0, campaigns: [] });
  const options = { day: TEST_DAY, botTarget: 0, adBonus: true };
  const random = seededRandom();
  const world = new HostedWorld("w", buildTestRuntime(), options, { ...services, random });
  const nextBatch = async () => ((await once(port2, "message")) as [FromWorkerBatch])[0];
  return { world, nextBatch };
}

function shiftOverIn(item: FromWorkerItem | undefined) {
  if (item?.t !== "frame") return undefined;
  const message = JSON.parse(item.json) as ServerMessage;
  if (message.t !== "events") return undefined;
  return message.events.find((event) => event.kind === "shiftOver");
}

describe("HostedWorld", () => {
  describe("when a portal shift ends with earnings", () => {
    it("relays shift and bonus before shiftOver", async () => {
      const { world, nextBatch } = hostedWorld();
      world.connect(profileFor("a", { platform: "crazygames" }), 3);
      const cab = world.simulation.find("a")!;
      cab.wallet = 7;
      cab.timeLeft = 1 / TICK_RATE / 2;
      await nextBatch();
      world.step();
      const { items } = await nextBatch();
      const order = items.flatMap((item) => {
        if (item.t === "shift" || item.t === "adBonus") return [item.t];
        return shiftOverIn(item) ? ["shiftOver"] : [];
      });
      expect(order).toEqual(["shift", "adBonus", "shiftOver"]);
      const bonus = items.find((item) => item.t === "adBonus");
      expect(bonus).toMatchObject({ claim: { owner: "a", amount: 7 } });
      expect(items.map(shiftOverIn).find(Boolean)).toMatchObject({
        bonus: bonus?.t === "adBonus" && bonus.token,
      });
    });
  });
});
