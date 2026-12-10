const MAX_PENDING_FENCES = 16;

export interface FenceSample {
  completedMs?: number;
  maxCompletedMs?: number;
  oldestPendingMs: number;
  inflight: number;
}

interface PendingFence {
  sync: WebGLSync;
  submittedAt: number;
}

export interface FenceGl {
  SYNC_GPU_COMMANDS_COMPLETE: number;
  SYNC_STATUS: number;
  SIGNALED: number;
  fenceSync(condition: number, flags: number): WebGLSync | null;
  getSyncParameter(sync: WebGLSync, pname: number): number | null;
  deleteSync(sync: WebGLSync | null): void;
  isContextLost(): boolean;
}

export class GpuFence {
  private readonly pending: PendingFence[] = [];
  private latestCompletedMs: number | undefined;

  private constructor(private readonly gl: FenceGl) {}

  static create(gl: FenceGl | WebGLRenderingContext | null | undefined): GpuFence | undefined {
    if (!gl) return undefined;
    const candidate = gl as Partial<FenceGl>;
    if (
      typeof candidate.fenceSync !== "function" ||
      typeof candidate.getSyncParameter !== "function" ||
      typeof candidate.deleteSync !== "function" ||
      typeof candidate.isContextLost !== "function" ||
      candidate.isContextLost()
    ) {
      return undefined;
    }
    return new GpuFence(candidate as FenceGl);
  }

  get latestMs(): number | undefined {
    return this.latestCompletedMs;
  }

  poll(now = performance.now()): FenceSample {
    if (this.gl.isContextLost()) {
      this.pending.length = 0;
      return { oldestPendingMs: 0, inflight: 0 };
    }
    let completedMs: number | undefined;
    let maxCompletedMs: number | undefined;
    while (this.pending.length > 0) {
      const head = this.pending[0]!;
      const status = this.gl.getSyncParameter(head.sync, this.gl.SYNC_STATUS);
      if (status !== this.gl.SIGNALED) break;
      this.pending.shift();
      this.gl.deleteSync(head.sync);
      const elapsed = Math.max(0, now - head.submittedAt);
      this.latestCompletedMs = elapsed;
      completedMs = elapsed;
      maxCompletedMs = maxCompletedMs === undefined ? elapsed : Math.max(maxCompletedMs, elapsed);
    }
    const oldestPendingMs =
      this.pending.length > 0 ? Math.max(0, now - this.pending[0]!.submittedAt) : 0;
    return {
      completedMs,
      maxCompletedMs,
      oldestPendingMs,
      inflight: this.pending.length,
    };
  }

  mark(now = performance.now()): void {
    if (this.pending.length >= MAX_PENDING_FENCES || this.gl.isContextLost()) return;
    const sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.pending.push({ sync, submittedAt: now });
  }

  dispose(): void {
    for (const entry of this.pending.splice(0)) {
      try {
        this.gl.deleteSync(entry.sync);
      } catch {
        // Ignore errors if context was already torn down.
      }
    }
  }
}
