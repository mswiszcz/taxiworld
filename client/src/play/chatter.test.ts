import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAOS_CLAIM_SPEECH,
  CHAOS_ORB_SPEECH,
  hailShown,
  LANDMARK_SPEECH,
  POWER_SPEECH,
  REACTION_SPEECH,
} from "../game/speech.ts";
import { toScene } from "../render/coords.ts";
import { FIGURE_SCALE } from "../render/crowd.ts";
import { Chatter, hailTarget, type ChatterCab, type HailTarget, type Viewport } from "./chatter.ts";

const HAIL_ID = 7;
const WIDTH = 800;
const HEIGHT = 600;
const HEAD_HEIGHT = 1.8 * FIGURE_SCALE;
const CABBIE_SIZE = { height: 1.85, halfWidth: 1.08 };
const BUS_SIZE = { height: 3.47, halfWidth: 1.36 };
const CAB: ChatterCab = { x: -10, y: 0, z: 0, heading: 0, size: CABBIE_SIZE };
const HAIL: HailTarget = { id: HAIL_ID, x: 0, y: 0, z: 0 };
const HAIL_CLASS = "speech-bubble tone-hail";

class FakeElement {
  className = "";
  textContent = "";
  readonly style: { transform?: string } = {};
  readonly children: FakeElement[] = [];
  private parent: FakeElement | undefined;

  get firstElementChild(): FakeElement | undefined {
    return this.children[0];
  }

  setAttribute(): void {}

  append(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
  }

  remove(): void {
    const siblings = this.parent?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
  }
}

function viewAt(): Viewport {
  const camera = new PerspectiveCamera(60, WIDTH / HEIGHT, 0.5, 1000);
  camera.position.copy(toScene(-20, 0, 2));
  camera.lookAt(toScene(0, 0, 2));
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return { camera, width: WIDTH, height: HEIGHT };
}

function hailTime(): number {
  const times = Array.from({ length: 51 }, (_, step) => step / 10);
  const time = times.find((candidate) => hailShown(candidate, HAIL_ID));
  if (time === undefined) throw new Error("no hail window between 0 and 5 seconds");
  return time;
}

function screenPoint(view: Viewport, x: number, y: number, height: number) {
  const projected = toScene(x, y, height).project(view.camera);
  return {
    x: ((projected.x + 1) / 2) * view.width,
    y: ((1 - projected.y) / 2) * view.height,
  };
}

function hailBubbles(chatter: Chatter): FakeElement[] {
  const root = chatter.root as unknown as FakeElement;
  return root.children.filter((node) => node.className === HAIL_CLASS);
}

function hailBubble(chatter: Chatter): FakeElement {
  const [bubble] = hailBubbles(chatter);
  if (!bubble) throw new Error("no hail bubble shown");
  return bubble;
}

function translateOf(node: FakeElement): { x: number; y: number } {
  const match = /translate\((-?\d+)px, (-?\d+)px\)/.exec(node.style.transform ?? "");
  if (!match) throw new Error(`no translate in ${node.style.transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

describe("Chatter hail bubble", () => {
  let chatter: Chatter;

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => new FakeElement() });
    chatter = new Chatter();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("with a hailing customer in range and in view", () => {
    it("places the bubble over the head", () => {
      const view = viewAt();
      chatter.update(hailTime(), view, CAB, HAIL);

      const expected = screenPoint(view, HAIL.x, HAIL.y, HAIL.z + HEAD_HEIGHT);
      const actual = translateOf(hailBubble(chatter));
      expect(actual.x).toBeCloseTo(expected.x, 0);
      expect(actual.y).toBeCloseTo(expected.y, 0);
    });

    it("shows exactly one hail bubble", () => {
      chatter.update(hailTime(), viewAt(), CAB, HAIL);

      expect(hailBubbles(chatter)).toHaveLength(1);
    });
  });

  describe("when the customer is over 90 m from the cab", () => {
    it("shows no hail bubble", () => {
      const far: HailTarget = { ...HAIL, x: 100 };
      chatter.update(hailTime(), viewAt(), CAB, far);

      expect(hailBubbles(chatter)).toHaveLength(0);
    });
  });

  describe("when the customer is behind the camera", () => {
    it("shows no hail bubble", () => {
      const behind: HailTarget = { ...HAIL, x: -40 };
      chatter.update(hailTime(), viewAt(), { ...CAB, x: -50 }, behind);

      expect(hailBubbles(chatter)).toHaveLength(0);
    });
  });

  describe("without a cab pose", () => {
    it("shows no hail bubble", () => {
      chatter.update(hailTime(), viewAt(), undefined, HAIL);

      expect(hailBubbles(chatter)).toHaveLength(0);
    });
  });
});

describe("Chatter rider bubble", () => {
  const RIDER_CLASS = "speech-bubble tone-rider";

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => new FakeElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function riderAt(cab: ChatterCab) {
    const chatter = new Chatter();
    const view = viewAt();
    chatter.say("board", 3, 0);
    chatter.update(0.5, view, cab, undefined);
    const root = chatter.root as unknown as FakeElement;
    const bubble = root.children.find((node) => node.className === RIDER_CLASS);
    if (!bubble) throw new Error("no rider bubble shown");
    return { view, at: translateOf(bubble) };
  }

  it("sits beside a car-sized cab", () => {
    const { view, at } = riderAt(CAB);
    const expected = screenPoint(view, CAB.x, CAB.y - 1.3, CAB.z + 1.9);
    expect(at.x).toBeCloseTo(expected.x, 0);
    expect(at.y).toBeCloseTo(expected.y, 0);
  });

  describe("with a double decker", () => {
    it("rises with the cab", () => {
      expect(riderAt({ ...CAB, size: BUS_SIZE }).at.y).toBeLessThan(riderAt(CAB).at.y);
    });
  });

  it("uses destination-dependent lines without a passenger name prefix", () => {
    const chatter = new Chatter();
    const view = viewAt();
    chatter.say("board", 3, 0, "big-ben");
    chatter.update(0.5, view, CAB, undefined);
    const root = chatter.root as unknown as FakeElement;
    const bubble = root.children.find((node) => node.className === RIDER_CLASS);
    expect(bubble).toBeDefined();
    const text = bubble!.firstElementChild!.textContent;
    expect(LANDMARK_SPEECH["big-ben"]).toContain(text);
  });
});

describe("Chatter reaction bubbles", () => {
  const RIDER_CLASS = "speech-bubble tone-rider";
  const DRIVER_CLASS = "speech-bubble tone-driver";

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => new FakeElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function cabBubble(chatter: Chatter): FakeElement | undefined {
    const root = chatter.root as unknown as FakeElement;
    return root.children.find(
      (node) => node.className === RIDER_CLASS || node.className === DRIVER_CLASS,
    );
  }

  it("lets the driver speak when activating a power with no passenger, and alternates rider/driver when carrying", () => {
    const chatter = new Chatter();
    const view = viewAt();

    chatter.sayPower("vault", false, 1, 7);
    chatter.update(1.2, view, CAB, undefined);
    const emptyBubble = cabBubble(chatter);
    expect(emptyBubble?.className).toBe(DRIVER_CLASS);
    expect(POWER_SPEECH.vault.driver).toContain(emptyBubble!.firstElementChild!.textContent);

    chatter.sayPower("juggernaut", true, 5, 8);
    chatter.update(5.2, view, CAB, undefined);
    const firstWithFare = cabBubble(chatter);
    expect(firstWithFare?.className).toBe(RIDER_CLASS);
    expect(POWER_SPEECH.juggernaut.rider).toContain(firstWithFare!.firstElementChild!.textContent);

    chatter.sayPower("overdrive", true, 9, 9);
    chatter.update(9.2, view, CAB, undefined);
    const secondWithFare = cabBubble(chatter);
    expect(secondWithFare?.className).toBe(DRIVER_CLASS);
    expect(POWER_SPEECH.overdrive.driver).toContain(secondWithFare!.firstElementChild!.textContent);
  });

  it("triggers driver and passenger bubbles when a Chaos Orb is claimed and activated", () => {
    const chatter = new Chatter();
    const view = viewAt();

    chatter.sayChaosClaimed(true, true, 10, 4);
    chatter.update(10.2, view, CAB, undefined);
    const claimBubble = cabBubble(chatter);
    expect(claimBubble?.className).toBe(DRIVER_CLASS);
    expect(CHAOS_CLAIM_SPEECH.claimedBySelf).toContain(claimBubble!.firstElementChild!.textContent);

    chatter.sayChaosStarted("hyperLondon", true, 13, 5);
    chatter.update(13.2, view, CAB, undefined);
    const riderOrbBubble = cabBubble(chatter);
    expect(riderOrbBubble?.className).toBe(RIDER_CLASS);
    expect(CHAOS_ORB_SPEECH.hyperLondon.rider).toContain(
      riderOrbBubble!.firstElementChild!.textContent,
    );

    chatter.sayChaosStarted("hyperLondon", false, 20, 6);
    chatter.update(20.2, view, CAB, undefined);
    const driverOrbBubble = cabBubble(chatter);
    expect(driverOrbBubble?.className).toBe(DRIVER_CLASS);
    expect(CHAOS_ORB_SPEECH.hyperLondon.driver).toContain(
      driverOrbBubble!.firstElementChild!.textContent,
    );
  });

  it("emits passenger driving reactions with cooldown and never interrupts an active bubble", () => {
    const chatter = new Chatter();
    const view = viewAt();

    chatter.say("board", 3, 1, "big-ben");
    chatter.react("air", true, 2, 11);
    chatter.update(2.2, view, CAB, undefined);
    expect(LANDMARK_SPEECH["big-ben"]).toContain(
      cabBubble(chatter)!.firstElementChild!.textContent,
    );

    chatter.react("air", true, 6, 12);
    chatter.update(6.2, view, CAB, undefined);
    const airText = cabBubble(chatter)!.firstElementChild!.textContent;
    expect(REACTION_SPEECH.air.rider).toContain(airText);

    // Cooldown prevents immediate spam after the bubble expires
    chatter.react("drift", true, 9.5, 13);
    chatter.update(9.6, view, CAB, undefined);
    expect(cabBubble(chatter)).toBeUndefined();

    // After cooldown expires, a new reaction shows cleanly
    chatter.react("drift", true, 12.5, 14);
    chatter.update(12.6, view, CAB, undefined);
    expect(REACTION_SPEECH.drift.rider).toContain(
      cabBubble(chatter)!.firstElementChild!.textContent,
    );
  });
});

describe("hailTarget", () => {
  it("stands the target on the kerb point", () => {
    const customer = { id: 7, x: 0, y: 0 };
    const target = hailTarget(
      customer,
      () => [4, -3],
      (x, y) => x + y + 10,
    );

    expect(target).toEqual({ id: 7, x: 4, y: -3, z: 11 });
  });

  describe("without a customer", () => {
    it("returns undefined", () => {
      const target = hailTarget(
        undefined,
        () => [0, 0],
        () => 0,
      );

      expect(target).toBeUndefined();
    });
  });
});
