import type { InputMessage } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { INPUT_QUEUE, InputQueue } from "./inputQueue.ts";

const input = (seq: number, nitro: boolean): InputMessage => ({
  t: "input",
  seq,
  throttle: 1,
  steer: 0,
  handbrake: false,
  nitro,
});

describe("InputQueue", () => {
  describe("when the queue overflows", () => {
    it("drops a held nitro with its input", () => {
      const queue = new InputQueue();
      queue.push(input(1, true));
      for (let seq = 2; seq <= INPUT_QUEUE.cap + 1; seq++) queue.push(input(seq, false));
      expect(queue.take()).toEqual([{ seq: 2, input: expect.objectContaining({ nitro: false }) }]);
    });
  });
});
