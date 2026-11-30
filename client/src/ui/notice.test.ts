import { describe, expect, it, vi } from "vitest";
import { TimedNotice } from "./notice.ts";

const item = () => ({ remove: vi.fn() });

describe("TimedNotice", () => {
  it("stays for its game time", () => {
    const notice = new TimedNotice(1.5);
    const label = item();
    notice.show(label, 10);
    notice.tick(11.4);
    expect(label.remove).not.toHaveBeenCalled();
    notice.tick(11.5);
    expect(label.remove).toHaveBeenCalledOnce();
  });

  describe("when shown again", () => {
    it("replaces the old label", () => {
      const notice = new TimedNotice(1.5);
      const first = item();
      notice.show(first, 10);
      notice.show(item(), 10.2);
      expect(first.remove).toHaveBeenCalledOnce();
    });

    it("restarts the timer", () => {
      const notice = new TimedNotice(1.5);
      const second = item();
      notice.show(item(), 10);
      notice.show(second, 11);
      notice.tick(12);
      expect(second.remove).not.toHaveBeenCalled();
    });
  });
});
