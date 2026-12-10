import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoinSite } from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import type { Particles } from "../render/particles.ts";
import type { CabEffects } from "../render/vfx/cabEffects.ts";
import type { Hud } from "../ui/hud.ts";
import type { WorldPopups } from "../ui/popups.ts";
import { CoinRun } from "./coinRun.ts";

describe("CoinRun magnet attraction", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());
  it("animates magnetized coins toward the cab with pull particles before collecting", () => {
    const magnetPull = vi.fn();
    const coinPop = vi.fn();
    const coinSound = vi.fn();
    const pushPopup = vi.fn();
    const site: CoinSite = {
      index: 0,
      kind: "major",
      anchor: [10, 0],
      heading: 0,
      reach: 30,
      coins: [{ x: 14, y: 0, z: 0.5 }],
    };
    const run = new CoinRun({
      sites: [site],
      sound: { coin: coinSound, trailBonus: vi.fn() } as unknown as Sound,
      hud: { tip: vi.fn() } as unknown as Hud,
      popups: { push: pushPopup } as unknown as WorldPopups,
      particles: { burst: vi.fn() } as unknown as Particles,
      effects: () => ({ magnetPull, coinPop }) as unknown as CabEffects,
      reducedMotion: false,
      vfx: 1,
      shadows: false,
    });
    const updateView = vi.spyOn(run.view, "update");

    run.snapshot([{ site: 0, mask: 1 }], 0);
    run.predict({ x: 0, y: 0, z: 0, radius: 25, magnet: true }, 0);

    expect(magnetPull).toHaveBeenCalledWith(14, 0.5, -0, 0, 0.8, -0);
    expect(coinPop).not.toHaveBeenCalled();

    run.draw(0.14, { x: 0, y: 0, z: 0 });
    const midFrame = updateView.mock.calls.at(-1)?.[0];
    expect(midFrame?.flying).toHaveLength(1);
    expect(midFrame!.flying![0]!.x).toBeGreaterThan(0);
    expect(midFrame!.flying![0]!.x).toBeLessThan(14);
    expect(midFrame!.flying![0]!.z).toBeGreaterThan(0.5);
    expect(coinPop).not.toHaveBeenCalled();

    run.draw(0.35, { x: 0, y: 0, z: 0 });
    const doneFrame = updateView.mock.calls.at(-1)?.[0];
    expect(doneFrame?.flying).toEqual([]);
    expect(coinPop).toHaveBeenCalledWith(0, 0.8, -0);
    expect(coinSound).toHaveBeenCalledTimes(1);
    expect(pushPopup).toHaveBeenCalledTimes(1);

    run.dispose();
  });
});
