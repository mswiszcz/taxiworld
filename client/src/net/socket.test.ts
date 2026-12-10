import { encodeBinarySnapshot, type SnapshotMessage } from "@taxiworld/shared";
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
  binaryType = "blob";
  readonly sent: string[] = [];

  constructor(readonly url: string) {
    super();
    FakeSocket.opened.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {}

  openNow(): void {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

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

  describe("binary snapshots", () => {
    it("sets binaryType, advertises binary: true on hello, and decodes binary snapshots", () => {
      const onMessage = vi.fn();
      new GameSocket("ws://test/ws", {
        hello: () => ({
          t: "hello",
          token: "tok",
          city: "london",
          day: "2026-12-10",
          car: "cabbie",
          persona: "1:m:0:0:0:0:0:0:0:0:0",
        }),
        message: onMessage,
        status: vi.fn(),
      });
      const sock = FakeSocket.opened[0]!;
      expect(sock.binaryType).toBe("arraybuffer");
      sock.openNow();
      expect(JSON.parse(sock.sent[0]!)).toMatchObject({ t: "hello", binary: true });

      const sample: SnapshotMessage = {
        t: "snapshot",
        k: 7,
        c: [[1, 10, 20, 0, 0, 0, 0, 4, 0, 0]],
        r: [],
        u: [],
        p: [],
        m: [],
        b: [],
        w: null,
        s: {
          net: 1,
          timeLeft: 180,
          money: 0,
          fares: 0,
          poaches: 0,
          onShift: true,
          fare: null,
          item: null,
          effects: [],
          streak: 0,
          tier: "plain",
          rank: 1,
          ranked: 1,
          lastInputSeq: 0,
          nitro: 1,
          boosting: false,
          wallet: 0,
          mission: null,
        },
      };
      const bytes = encodeBinarySnapshot(sample);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      sock.dispatchEvent(Object.assign(new Event("message"), { data: buffer }));
      expect(onMessage).toHaveBeenCalledWith(sample);
    });
  });
});
