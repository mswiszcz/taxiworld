import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hailShown } from "../game/speech.ts";
import { toScene } from "../render/coords.ts";
import { Chatter, hailTarget, type HailTarget, type Viewport } from "./chatter.ts";

const HAIL_ID = 7;
const WIDTH = 800;
const HEIGHT = 600;
const HEAD_HEIGHT = 1.8;
const CAB = { x: -10, y: 0, z: 0, heading: 0 };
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
