import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSE_CAR_LOCKED,
  CLOSE_PARTY_REJECTED,
  CLOSE_REPLACED,
  GameSocket,
  jitteredReconnectDelay,
  reconnectDelay,
} from "./socket.ts";

describe("reconnectDelay", () => {
  it("doubles each attempt", () => {
    expect([0, 1, 2].map(reconnectDelay)).toEqual([500, 1000, 2000]);
  });

  describe("after many attempts", () => {
    it("caps the delay", () => {
      expect(reconnectDelay(20)).toBe(8000);
    });
  });

  it("applies half-to-full jitter around the capped delay", () => {
    expect(jitteredReconnectDelay(0, () => 0)).toBe(250);
    expect(jitteredReconnectDelay(0, () => 1)).toBe(500);
    expect(jitteredReconnectDelay(20, () => 0.5)).toBe(6000);
  });
});

class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static opened: FakeSocket[] = [];
  readyState = 0;

  constructor(readonly url: string) {
    super();
    FakeSocket.opened.push(this);
  }

  send(): void {}

  close(): void {}

  drop(code: number): void {
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
}

describe("GameSocket", () => {
  beforeEach(() => {
    FakeSocket.opened = [];
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function connect() {
    const ended = vi.fn();
    const status = vi.fn();
    new GameSocket("ws://test/ws", {
      hello: () => ({ t: "startShift" }),
      message: vi.fn(),
      status,
      ended,
    });
    return { ended, status };
  }

  it("reconnects after a dropped line", () => {
    connect();
    FakeSocket.opened[0]!.drop(1006);
    vi.advanceTimersByTime(reconnectDelay(0));
    expect(FakeSocket.opened).toHaveLength(2);
  });

  describe("when another tab takes over", () => {
    it("stops and reports the code", () => {
      const { ended, status } = connect();
      FakeSocket.opened[0]!.drop(CLOSE_REPLACED);
      vi.advanceTimersByTime(60_000);
      expect(FakeSocket.opened).toHaveLength(1);
      expect(ended).toHaveBeenCalledWith(CLOSE_REPLACED);
      expect(status).toHaveBeenLastCalledWith({ kind: "closed" });
    });
  });

  describe("when the party rejects us", () => {
    it("stops reconnecting", () => {
      const { ended } = connect();
      FakeSocket.opened[0]!.drop(CLOSE_PARTY_REJECTED);
      vi.advanceTimersByTime(60_000);
      expect(FakeSocket.opened).toHaveLength(1);
      expect(ended).toHaveBeenCalledWith(CLOSE_PARTY_REJECTED);
    });
  });

  describe("when the cab is locked", () => {
    it("stops reconnecting", () => {
      const { ended } = connect();
      FakeSocket.opened[0]!.drop(CLOSE_CAR_LOCKED);
      vi.advanceTimersByTime(60_000);
      expect(FakeSocket.opened).toHaveLength(1);
      expect(ended).toHaveBeenCalledWith(CLOSE_CAR_LOCKED);
    });
  });
});
