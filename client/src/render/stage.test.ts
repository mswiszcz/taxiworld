import { PerspectiveCamera, Scene, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DESKTOP_PHOTO_FOG_FAR, SKY_RENDER_ORDER, warmRenderer } from "./stage.ts";

const WARM_WAIT_MS = 5000;

function fakeRenderer(contextLost: boolean) {
  const compileAsync = vi.fn(() => new Promise<void>(() => {}));
  const renderer = {
    getContext: () => ({ isContextLost: () => contextLost }),
    setRenderTarget: vi.fn(),
    compileAsync,
    initTexture: vi.fn(),
  };
  return { renderer: renderer as unknown as WebGLRenderer, compileAsync };
}

const warm = (renderer: WebGLRenderer) =>
  warmRenderer(renderer, new Scene(), new PerspectiveCamera(), [], undefined);

describe("warmRenderer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("when the WebGL context is lost", () => {
    it("resolves without compiling", async () => {
      const { renderer, compileAsync } = fakeRenderer(true);
      await expect(warm(renderer)).resolves.toBeUndefined();
      expect(compileAsync).not.toHaveBeenCalled();
    });
  });

  describe("when compiling stalls", () => {
    it("resolves after the wait", async () => {
      vi.useFakeTimers();
      const { renderer } = fakeRenderer(false);
      const pending = warm(renderer);
      await vi.advanceTimersByTimeAsync(WARM_WAIT_MS);
      await expect(pending).resolves.toBeUndefined();
    });
  });
});

describe("SKY_RENDER_ORDER", () => {
  it("draws the transparent sky sphere before transparent world overlays", () => {
    expect(SKY_RENDER_ORDER).toBeLessThan(0);
  });
});

describe("DESKTOP_PHOTO_FOG_FAR", () => {
  it("matches desktop horizon visibility during clean photo capture", () => {
    expect(DESKTOP_PHOTO_FOG_FAR).toBe(850);
  });
});
