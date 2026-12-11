import { describe, expect, it } from "vitest";
import {
  BINARY_SNAPSHOT_TAG,
  BINARY_SNAPSHOT_VERSION,
  decodeBinarySnapshot,
  encodeBinarySnapshot,
} from "./binarySnapshot.ts";
import type { SnapshotMessage } from "./protocol.ts";

describe("binarySnapshot", () => {
  it("round-trips a minimal snapshot cleanly", () => {
    const minimal: SnapshotMessage = {
      t: "snapshot",
      k: 1,
      c: [],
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
        onShift: false,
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
    const encoded = encodeBinarySnapshot(minimal);
    expect(decodeBinarySnapshot(encoded)).toEqual(minimal);
    expect(decodeBinarySnapshot(encoded.buffer)).toEqual(minimal);
  });

  it("round-trips a full rich snapshot losslessly", () => {
    const rich: SnapshotMessage = {
      t: "snapshot",
      k: 4512,
      c: [
        [1, -245.67, 138.91, 4.25, -2.345, 31.42, -12.08, 255, 0b10101, 3],
        [2, 0.12, -0.34, 0, 1.57, 0, 0, 4, 0, 0],
      ],
      r: [
        [10, -100.25, 210.5, 1.571],
        [11, 50.1, -25.9, -0.785, 3.45, 3],
      ],
      u: [
        [100, 12.34, -56.78, 4],
        [101, -99.01, 200.02, 12, 2, 3],
        [102, 5.5, 6.6, 8, 1, 1, 1],
      ],
      p: [[20, 44.11, -33.22, 2]],
      m: [
        [3, 0b101011],
        [9, 0xffffffff],
      ],
      b: [
        [1, 345.67],
        [2, 120.5],
      ],
      w: [1, -245.67, 138.91],
      e: [
        4,
        1,
        15,
        28.4,
        [
          [1, 10.5, -20.25],
          [2, -30, 40.75],
        ],
        [[7, 120.5, -60.25]],
      ],
      o: [1, 1, 7, 14.3, 1, "Ace Cabbie"],
      s: {
        net: 1,
        timeLeft: 92.45,
        money: 345.67,
        fares: 6,
        poaches: 2,
        onShift: true,
        fare: {
          customerId: 102,
          destination: 8,
          timeLeft: 31.25,
          timeLimit: 45.5,
          tips: 18.75,
          passenger: "group",
          bonus: 40.5,
          stopsLeft: 2,
          role: "robber",
        },
        queued: [
          { destination: 3, passenger: "vip", stops: 1, role: "eventVip" },
          { destination: 9, passenger: "regular", stops: 1 },
        ],
        item: "overdrive",
        effects: [
          { kind: "overdrive", remaining: 5.25 },
          { kind: "magnet", remaining: 8.5 },
          { kind: "slingshot", remaining: 2.1 },
        ],
        streak: 4,
        tier: "royal",
        rank: 1,
        ranked: 18,
        lastInputSeq: 777,
        nitro: 0.6543,
        boosting: true,
        wallet: 1420,
        combo: 3,
        revengeTarget: 7,
        coinBoost: 2,
        bashCooldown: 2.35,
        draft: 0.65,
        draftLeader: 9,
        mission: {
          id: "earn-250",
          text: "Earn £250 in fares",
          progress: 210.5,
          target: 250,
          reward: 40,
          done: false,
        },
      },
    };
    const encoded = encodeBinarySnapshot(rich);
    expect(decodeBinarySnapshot(encoded)).toEqual(rich);

    // Verify null e, 4-tuple o, traps h, and null revengeTarget round-trip cleanly.
    const withNulls: SnapshotMessage = {
      ...rich,
      e: null,
      o: [0, 0, 2, 5.1],
      h: [
        [7, 12.5, -8.25, 0],
        [9, -3.75, 44.1, 1],
      ],
      s: { ...rich.s, revengeTarget: null },
    };
    expect(decodeBinarySnapshot(encodeBinarySnapshot(withNulls))).toEqual(withNulls);

    // Verify dual hotPotato liveEvent, sites, briefcase customer flag (20), and briefcase fare role round-trip cleanly.
    const withHotPotato: SnapshotMessage = {
      ...rich,
      u: [
        [103, 12.5, -24.75, 6, 2, 1, 4],
        [104, -30.25, 18.5, 6, 2, 1, 20],
      ],
      e: [
        5,
        1,
        4,
        22.3,
        [],
        [],
        [
          [7, 88.25, -31.5, 4, 125, 0],
          [8, -12.75, 44.5, 2, 75, 1],
        ],
        [4, 2],
      ],
      s: {
        ...rich.s,
        fare: {
          ...rich.s.fare!,
          passenger: "vip",
          bonus: 75,
          role: "hotPotato",
          hotPotatoItem: "briefcase",
        },
        queued: [
          {
            destination: 6,
            passenger: "vip",
            stops: 1,
            role: "hotPotato",
            hotPotatoItem: "briefcase",
          },
        ],
      },
    };
    expect(decodeBinarySnapshot(encodeBinarySnapshot(withHotPotato))).toEqual(withHotPotato);

    // Verify full 11-element touristFlood liveEvent tuple, tourist customer flag 8, and self.tourists round-trip cleanly.
    const withTouristFlood: SnapshotMessage = {
      ...rich,
      u: [[109, 5.25, -9.5, 1, 0, 1, 8]],
      e: [
        6,
        1,
        0,
        29.4,
        [],
        [],
        [],
        [0, 2, 4],
        [
          [11, 20.5, -10.25],
          [12, -55.75, 32.5],
        ],
        [1, 3],
        [
          [4, 5],
          [9, 2],
        ],
      ],
      s: {
        ...rich.s,
        tourists: 5,
        tourStops: [
          { landmark: 1, count: 3 },
          { landmark: 3, count: 2 },
        ],
      },
    };
    expect(decodeBinarySnapshot(encodeBinarySnapshot(withTouristFlood))).toEqual(withTouristFlood);
  });

  it("handles non-zero Uint8Array byteOffset and rejects malformed buffers", () => {
    const msg: SnapshotMessage = {
      t: "snapshot",
      k: 99,
      c: [[1, 10, 20, 0, 0, 0, 0, 4, 0, 0]],
      r: [],
      u: [],
      p: [],
      m: [],
      b: [],
      w: null,
      o: [0, 1, 3, 2.5, 1, "Driver"],
      s: {
        net: 1,
        timeLeft: 100,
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
        lastInputSeq: 5,
        nitro: 1,
        boosting: false,
        wallet: 0,
        mission: null,
      },
    };
    const encoded = encodeBinarySnapshot(msg);
    const padded = new Uint8Array(encoded.byteLength + 10);
    padded.set(encoded, 5);
    const view = padded.subarray(5, 5 + encoded.byteLength);
    expect(decodeBinarySnapshot(view)).toEqual(msg);

    expect(() => decodeBinarySnapshot(new Uint8Array([0x00, BINARY_SNAPSHOT_VERSION]))).toThrow();
    expect(() =>
      decodeBinarySnapshot(new Uint8Array([BINARY_SNAPSHOT_TAG, BINARY_SNAPSHOT_VERSION + 1])),
    ).toThrow();
    expect(() => decodeBinarySnapshot(encoded.subarray(0, 10))).toThrow();
  });

  it("cuts encoded size substantially compared to JSON for typical worlds", () => {
    const sample: SnapshotMessage = {
      t: "snapshot",
      k: 1200,
      c: Array.from({ length: 10 }, (_, i) => [
        i + 1,
        -1234.56 + i * 25.37,
        942.17 - i * 18.76,
        0.5,
        1.234,
        12.5,
        -3.2,
        7,
        3,
        1,
      ]),
      r: Array.from({ length: 30 }, (_, i) => [
        i + 100,
        -845.12 + i * 14.5,
        612.88 - i * 12.1,
        0.785,
      ]),
      u: Array.from({ length: 15 }, (_, i) => [
        i + 200,
        -512.34 + i * 15.2,
        388.91 + i * 13.1,
        i % 10,
      ]),
      p: Array.from({ length: 5 }, (_, i) => [
        i + 300,
        -901.15 + i * 19.1,
        450.25 - i * 14.4,
        i % 4,
      ]),
      m: Array.from({ length: 4 }, (_, i) => [i, 0b111111]),
      b: Array.from({ length: 5 }, (_, i) => [i + 1, 500 - i * 40]),
      w: [1, -1234.56, 942.17],
      e: [0, 1, 4, 22.5],
      o: [1, 1, 7, 12.1, 1, "CabOne"],
      s: {
        net: 1,
        timeLeft: 120.5,
        money: 245.5,
        fares: 4,
        poaches: 1,
        onShift: true,
        fare: {
          customerId: 201,
          destination: 3,
          timeLeft: 25.4,
          timeLimit: 35,
          tips: 12.5,
          passenger: "vip",
          bonus: 0,
          stopsLeft: 1,
        },
        item: "magnet",
        effects: [{ kind: "magnet", remaining: 6.2 }],
        streak: 3,
        tier: "chrome",
        rank: 1,
        ranked: 10,
        lastInputSeq: 400,
        nitro: 0.75,
        boosting: false,
        wallet: 500,
        mission: null,
      },
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(sample)).byteLength;
    const binBytes = encodeBinarySnapshot(sample).byteLength;
    expect(binBytes).toBeLessThan(jsonBytes * 0.55);
  });
});
