import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { RigPose } from "../models/crowdRig.ts";
import { sampledFrame } from "./pose.ts";

function key(angle: number, pelvis: number): RigPose {
  return {
    turns: [new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle)],
    pelvis: new Vector3(pelvis, 0, 0),
  };
}

describe("sampledFrame", () => {
  const frames = [key(0, 0), key(Math.PI / 2, 1)];
  const out: RigPose = { turns: [new Quaternion()], pelvis: new Vector3() };

  it("interpolates halfway between keys", () => {
    sampledFrame(frames, 2, false, 1, out);
    expect(out.pelvis.x).toBeCloseTo(0.5);
    const turned = new Vector3(1, 0, 0).applyQuaternion(out.turns[0]!);
    expect(turned.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(turned.y).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it("holds the last key of a one-shot clip", () => {
    sampledFrame(frames, 2, false, 99, out);
    expect(out.pelvis.x).toBe(1);
  });

  it("wraps a loop past its last key", () => {
    sampledFrame(frames, 2, true, 1.5, out);
    expect(out.pelvis.x).toBeCloseTo(0.5);
    sampledFrame(frames, 2, true, 2, out);
    expect(out.pelvis.x).toBe(0);
  });
});
