import { describe, expect, it } from "vitest";
import { effectiveMute, muteNotice } from "./mute.ts";

const quiet = { player: false, platform: false, ad: false };

describe("effectiveMute", () => {
  it("plays sound when nothing mutes", () => {
    expect(effectiveMute(quiet)).toBe(false);
  });

  it("mutes for the player's toggle", () => {
    expect(effectiveMute({ ...quiet, player: true })).toBe(true);
  });

  it("mutes for the platform setting", () => {
    expect(effectiveMute({ ...quiet, platform: true })).toBe(true);
  });

  it("mutes while an ad plays", () => {
    expect(effectiveMute({ ...quiet, ad: true })).toBe(true);
  });

  describe("when the player unmutes", () => {
    it("stays muted under the platform", () => {
      expect(effectiveMute({ ...quiet, player: false, platform: true })).toBe(true);
    });
  });
});

describe("muteNotice", () => {
  it("says sound on", () => {
    expect(muteNotice(quiet)).toBe("Sound on");
  });

  it("says sound off", () => {
    expect(muteNotice({ ...quiet, player: true })).toBe("Sound off");
  });

  it("says sound off when both mute", () => {
    expect(muteNotice({ ...quiet, player: true, platform: true })).toBe("Sound off");
  });

  describe("when the platform mutes", () => {
    it("explains why sound stays off", () => {
      expect(muteNotice({ ...quiet, platform: true })).toBe("Sound is muted by the game site");
    });
  });
});
