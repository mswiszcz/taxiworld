import { afterEach, describe, expect, it, vi } from "vitest";
import { BadgeRequests } from "./badgeRequests.ts";

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BadgeRequests", () => {
  it("asks once per distinct persona", () => {
    const request = vi.fn((persona: string) => Promise.resolve(`url:${persona}`));
    const badges = new BadgeRequests(request, () => undefined);
    for (const persona of ["a", "b", "a", "a", "b"]) badges.url(persona);
    expect(request.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("is empty until the badge arrives", () => {
    const badges = new BadgeRequests(
      () => new Promise(() => undefined),
      () => undefined,
    );
    expect(badges.url("a")).toBeUndefined();
  });

  it("returns the badge once it arrives", async () => {
    const changed = vi.fn();
    const badges = new BadgeRequests((persona) => Promise.resolve(`url:${persona}`), changed);
    badges.url("a");
    await settled();
    expect(badges.url("a")).toBe("url:a");
    expect(changed).toHaveBeenCalledOnce();
  });

  describe("when a badge fails", () => {
    it("stays empty and warns once", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const request = vi.fn(() => Promise.reject(new Error("no WebGL")));
      const changed = vi.fn();
      const badges = new BadgeRequests(request, changed);
      badges.url("a");
      await settled();
      expect(badges.url("a")).toBeUndefined();
      expect([request.mock.calls.length, warn.mock.calls.length]).toEqual([1, 1]);
      expect(changed).not.toHaveBeenCalled();
    });
  });
});
