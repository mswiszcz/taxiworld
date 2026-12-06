import type { WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { PassTimer } from "./passTimer.ts";

const TIME_ELAPSED_EXT = 1;
const GPU_DISJOINT_EXT = 2;
const QUERY_RESULT_AVAILABLE = 3;
const QUERY_RESULT = 4;

class FakeGl {
  readonly QUERY_RESULT_AVAILABLE = QUERY_RESULT_AVAILABLE;
  readonly QUERY_RESULT = QUERY_RESULT;
  disjoint = false;
  available = true;
  nanoseconds = 2_500_000;
  deleted = 0;
  constructor(private readonly timerQuery: boolean) {}
  getExtension() {
    return this.timerQuery ? { TIME_ELAPSED_EXT, GPU_DISJOINT_EXT } : null;
  }
  getParameter(name: number) {
    return name === GPU_DISJOINT_EXT && this.disjoint;
  }
  createQuery() {
    return {};
  }
  beginQuery() {}
  endQuery() {}
  deleteQuery() {
    this.deleted++;
  }
  getQueryParameter(_: unknown, name: number) {
    return name === QUERY_RESULT_AVAILABLE ? this.available : this.nanoseconds;
  }
}

function timer(gl: FakeGl): PassTimer | undefined {
  return PassTimer.create({ getContext: () => gl } as unknown as WebGLRenderer);
}

describe("PassTimer", () => {
  it("reports pass times in milliseconds", () => {
    const passes = timer(new FakeGl(true))!;
    let drawn = 0;
    passes.time("bloom", () => drawn++);
    expect(drawn).toBe(1);
    expect(passes.times).toEqual({ bloom: 2.5 });
  });

  describe("when results are not ready", () => {
    it("keeps the last times", () => {
      const gl = new FakeGl(true);
      const passes = timer(gl)!;
      passes.time("scene", () => {});
      expect(passes.times).toEqual({ scene: 2.5 });
      gl.available = false;
      gl.nanoseconds = 9_000_000;
      passes.time("scene", () => {});
      expect(passes.times).toEqual({ scene: 2.5 });
      gl.available = true;
      expect(passes.times).toEqual({ scene: 9 });
    });
  });

  describe("when the GPU timer is disjoint", () => {
    it("drops pending queries", () => {
      const gl = new FakeGl(true);
      const passes = timer(gl)!;
      passes.time("output", () => {});
      gl.disjoint = true;
      expect(passes.times).toEqual({});
      expect(gl.deleted).toBe(1);
    });
  });

  describe("without the timer query extension", () => {
    it("is not created", () => {
      expect(timer(new FakeGl(false))).toBeUndefined();
    });
  });
});
