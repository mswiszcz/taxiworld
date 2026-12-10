import { KAIJU_VISUAL_SCALE, RC_VISUAL_SCALE } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  JUGGERNAUT_ARROW_LIFT,
  JUGGERNAUT_CAMERA_HEIGHT,
  JUGGERNAUT_TAG_LIFT,
  JuggernautMorph,
  SQUASH_OUT_SECONDS,
  type MorphPose,
} from "./juggernautMorph.ts";

function stepMany(
  morph: JuggernautMorph,
  juggernaut: boolean,
  count: number,
  dt = 1 / 60,
): MorphPose[] {
  const frames: MorphPose[] = [];
  for (let i = 0; i < count; i++) frames.push(morph.update(juggernaut, dt));
  return frames;
}

describe("JuggernautMorph", () => {
  it("starts settled in cab form with zero arrow/tag lift", () => {
    const morph = new JuggernautMorph();
    const pose = morph.update(false, 1 / 60);
    expect(pose).toEqual({
      form: "cab",
      cabVisible: true,
      busVisible: false,
      scaleXZ: 1,
      scaleY: 1,
      lift: 0,
      arrowLift: 0,
      tagLift: 0,
      swapped: false,
    });
  });

  it("squashes cab out, never shows both forms, swaps once, and springs bus in with overshoot", () => {
    const morph = new JuggernautMorph();
    const shrinkFrames = stepMany(morph, true, Math.floor((SQUASH_OUT_SECONDS * 60) / 2));
    expect(shrinkFrames.every((frame) => frame.cabVisible && !frame.busVisible)).toBe(true);
    expect(shrinkFrames.some((frame) => frame.scaleY < 1 && frame.scaleXZ > 1)).toBe(true);

    const restFrames = stepMany(morph, true, 120);
    const all = [...shrinkFrames, ...restFrames];
    for (const frame of all) expect(frame.cabVisible !== frame.busVisible).toBe(true);

    const swaps = all.filter((frame) => frame.swapped);
    expect(swaps).toHaveLength(1);
    expect(swaps[0]!.form).toBe("bus");
    expect(swaps[0]!.busVisible).toBe(true);

    const bounceFrames = all.slice(all.indexOf(swaps[0]!));
    expect(Math.max(...bounceFrames.map((frame) => frame.scaleY))).toBeGreaterThan(1.1);
    expect(Math.max(...bounceFrames.map((frame) => frame.scaleXZ))).toBeGreaterThan(1.05);
    expect(bounceFrames.some((frame) => Math.abs(frame.scaleY - frame.scaleXZ) > 0.05)).toBe(true);

    const settled = restFrames.at(-1)!;
    expect(settled.form).toBe("bus");
    expect(settled.scaleXZ).toBe(1);
    expect(settled.scaleY).toBe(1);
    expect(settled.lift).toBeCloseTo(1, 2);
    expect(settled.arrowLift).toBeCloseTo(JUGGERNAUT_ARROW_LIFT, 2);
    expect(settled.tagLift).toBeCloseTo(JUGGERNAUT_TAG_LIFT, 2);
    expect(JUGGERNAUT_CAMERA_HEIGHT).toBeGreaterThanOrEqual(4);
    expect(3.1 + JUGGERNAUT_ARROW_LIFT).toBeGreaterThan(5.2);
    expect(3.4 + JUGGERNAUT_TAG_LIFT).toBeGreaterThan(5.2);
  });

  it("morphs back to cab with bounce and returns arrowLift to zero when deactivated", () => {
    const morph = new JuggernautMorph(false, true);
    const frames = stepMany(morph, false, 150);
    const swaps = frames.filter((frame) => frame.swapped);
    expect(swaps).toHaveLength(1);
    expect(swaps[0]!.form).toBe("cab");
    expect(
      Math.max(...frames.slice(frames.indexOf(swaps[0]!)).map((f) => f.scaleY)),
    ).toBeGreaterThan(1.1);
    const settled = frames.at(-1)!;
    expect(settled.cabVisible).toBe(true);
    expect(settled.busVisible).toBe(false);
    expect(settled.lift).toBe(0);
    expect(settled.arrowLift).toBeCloseTo(0, 2);
    expect(settled.tagLift).toBeCloseTo(0, 2);
  });

  it("re-expands smoothly if deactivated mid-shrink before swapping", () => {
    const morph = new JuggernautMorph();
    const midShrink = stepMany(morph, true, 4);
    expect(midShrink.at(-1)!.form).toBe("cab");

    const recover = stepMany(morph, false, 120);
    for (const frame of recover) {
      expect(frame.cabVisible).toBe(true);
      expect(frame.busVisible).toBe(false);
      expect(frame.swapped).toBe(false);
    }
    expect(recover.at(-1)!.scaleY).toBe(1);
  });

  it("swaps immediately at unit scale when reducedMotion is enabled", () => {
    const morph = new JuggernautMorph(true);
    const enter = morph.update(true, 1 / 60);
    expect(enter).toEqual({
      form: "bus",
      cabVisible: false,
      busVisible: true,
      scaleXZ: 1,
      scaleY: 1,
      lift: 1,
      arrowLift: JUGGERNAUT_ARROW_LIFT,
      tagLift: JUGGERNAUT_TAG_LIFT,
      swapped: true,
    });
    const exit = morph.update(false, 1 / 60);
    expect(exit).toEqual({
      form: "cab",
      cabVisible: true,
      busVisible: false,
      scaleXZ: 1,
      scaleY: 1,
      lift: 0,
      arrowLift: 0,
      tagLift: 0,
      swapped: true,
    });
  });

  it("applies spongey overshoot and settle for Kaiju and RC scale modes and snaps under reducedMotion", () => {
    const morph = new JuggernautMorph();
    const kaijuFrames: MorphPose[] = [];
    for (let i = 0; i < 160; i++) kaijuFrames.push(morph.update(false, 1 / 60, "kaiju"));
    expect(Math.max(...kaijuFrames.map((f) => f.scaleY))).toBeGreaterThan(KAIJU_VISUAL_SCALE);
    expect(kaijuFrames.some((f) => Math.abs(f.scaleY - f.scaleXZ) > 0.05)).toBe(true);
    expect(kaijuFrames.at(-1)!.scaleXZ).toBeCloseTo(KAIJU_VISUAL_SCALE, 2);
    expect(kaijuFrames.at(-1)!.scaleY).toBeCloseTo(KAIJU_VISUAL_SCALE, 2);
    expect(kaijuFrames.at(-1)!.lift).toBeGreaterThan(0.5);

    const rcFrames: MorphPose[] = [];
    for (let i = 0; i < 160; i++) rcFrames.push(morph.update(false, 1 / 60, "rc"));
    expect(Math.min(...rcFrames.map((f) => f.scaleY))).toBeLessThan(RC_VISUAL_SCALE);
    expect(rcFrames.at(-1)!.scaleXZ).toBeCloseTo(RC_VISUAL_SCALE, 2);
    expect(rcFrames.at(-1)!.scaleY).toBeCloseTo(RC_VISUAL_SCALE, 2);
    expect(rcFrames.at(-1)!.lift).toBeCloseTo(0, 2);

    const calm = new JuggernautMorph(true);
    const snapKaiju = calm.update(false, 1 / 60, "kaiju");
    expect(snapKaiju.scaleXZ).toBe(KAIJU_VISUAL_SCALE);
    expect(snapKaiju.scaleY).toBe(KAIJU_VISUAL_SCALE);
    const snapRc = calm.update(false, 1 / 60, "rc");
    expect(snapRc.scaleXZ).toBe(RC_VISUAL_SCALE);
    expect(snapRc.scaleY).toBe(RC_VISUAL_SCALE);
  });
});
