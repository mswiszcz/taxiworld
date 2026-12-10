import { describe, expect, it, vi } from "vitest";
import { GpuFence, type FenceGl } from "./gpuFence.ts";

function fakeGl() {
  const SIGNALED = 0x9119;
  const UNSIGNALED = 0x9118;
  let nextId = 1;
  const states = new Map<number, number>();
  const deleted: number[] = [];

  const gl: FenceGl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    SYNC_STATUS: 0x9114,
    SIGNALED,
    fenceSync: vi.fn(() => {
      const id = nextId++;
      states.set(id, UNSIGNALED);
      return id as unknown as WebGLSync;
    }),
    getSyncParameter: vi.fn((sync) => states.get(sync as unknown as number) ?? UNSIGNALED),
    deleteSync: vi.fn((sync) => {
      if (sync !== null) deleted.push(sync as unknown as number);
    }),
    isContextLost: () => false,
  };

  return {
    gl,
    signal(id: number) {
      states.set(id, SIGNALED);
    },
    deleted,
  };
}

describe("GpuFence", () => {
  it("returns undefined for non-WebGL2 contexts lacking fenceSync", () => {
    expect(
      GpuFence.create({ isContextLost: () => false } as WebGLRenderingContext),
    ).toBeUndefined();
  });

  it("measures FIFO GPU queue latency and oldest pending time across stalls", () => {
    const { gl, signal, deleted } = fakeGl();
    const fence = GpuFence.create(gl)!;

    fence.mark(100);
    fence.mark(116);
    const stalled = fence.poll(6100);
    expect(stalled.inflight).toBe(2);
    expect(stalled.oldestPendingMs).toBe(6000);
    expect(stalled.completedMs).toBeUndefined();

    signal(1);
    signal(2);
    const cleared = fence.poll(6120);
    expect(cleared.inflight).toBe(0);
    expect(cleared.oldestPendingMs).toBe(0);
    expect(cleared.maxCompletedMs).toBe(6020);
    expect(cleared.completedMs).toBe(6004);
    expect(fence.latestMs).toBe(6004);
    expect(deleted).toEqual([1, 2]);
  });

  it("caps in-flight syncs during prolonged stalls and deletes all syncs on dispose", () => {
    const { gl, deleted } = fakeGl();
    const fence = GpuFence.create(gl)!;
    for (let i = 0; i < 25; i++) fence.mark(1000 + i * 16);

    const sample = fence.poll(8000);
    expect(sample.inflight).toBe(16);
    expect(sample.oldestPendingMs).toBe(7000);

    fence.dispose();
    expect(deleted).toHaveLength(16);
  });
});
