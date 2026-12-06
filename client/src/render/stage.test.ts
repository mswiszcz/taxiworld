import { Group, Mesh, PerspectiveCamera, Scene, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WARM_HIDDEN } from "./warmHidden.ts";
import { warmRenderer } from "./stage.ts";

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

describe("warmRenderer, hidden effects", () => {
  it("shows marked meshes only while compiling", async () => {
    const { renderer, compileAsync } = fakeRenderer(false);
    const scene = new Scene();
    const group = new Group();
    group.userData[WARM_HIDDEN] = true;
    const mesh = new Mesh();
    mesh.visible = false;
    group.add(mesh);
    scene.add(group);
    const seen: boolean[] = [];
    compileAsync.mockImplementation(() => {
      seen.push(mesh.visible);
      return Promise.resolve();
    });
    await warmRenderer(renderer, scene, new PerspectiveCamera(), [], undefined);
    expect(seen).toEqual([true]);
    expect(mesh.visible).toBe(false);
  });
});
