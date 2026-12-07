import { describe, expect, it } from "vitest";
import { effectiveMute, muteNotice } from "./mute.ts";

const quiet = { player: false, ad: false };

describe("effectiveMute", () => {
  it("plays sound when nothing mutes", () => {
    expect(effectiveMute(quiet)).toBe(false);
  });

  it("mutes for the player's toggle", () => {
    expect(effectiveMute({ ...quiet, player: true })).toBe(true);
  });

  it("mutes while an ad plays", () => {
    expect(effectiveMute({ ...quiet, ad: true })).toBe(true);
  });
});

describe("muteNotice", () => {
  it("says sound on", () => {
    expect(muteNotice(quiet)).toBe("Sound on");
  });

  it("says sound off", () => {
    expect(muteNotice({ ...quiet, player: true })).toBe("Sound off");
  });
});
