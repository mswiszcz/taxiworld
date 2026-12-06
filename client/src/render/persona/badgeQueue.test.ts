import { defaultPersona } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { BadgeQueue, badgeKey, type RenderedBadge } from "./badgeQueue.ts";

function deferred() {
  let resolve!: (badge: RenderedBadge) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<RenderedBadge>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function drawn(url: string, complete = true): Promise<RenderedBadge> {
  return Promise.resolve({ url, complete });
}

describe("badgeKey", () => {
  it("differs by persona and size", () => {
    const female = defaultPersona("female");
    const male = defaultPersona("male");
    expect(badgeKey(male, 64)).not.toBe(badgeKey(female, 64));
    expect(badgeKey(male, 64)).not.toBe(badgeKey(male, 128));
    expect(badgeKey(male, 64)).toBe(badgeKey(defaultPersona("male"), 64));
  });
});

describe("BadgeQueue", () => {
  it("renders a key once", async () => {
    const queue = new BadgeQueue(() => undefined);
    const render = vi.fn(() => drawn("data:a"));
    const first = queue.request("a", render);
    const second = queue.request("a", render);
    expect(await first).toBe("data:a");
    expect(await second).toBe("data:a");
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("renders one badge at a time", async () => {
    const queue = new BadgeQueue(() => undefined);
    const a = deferred();
    const second = vi.fn(() => drawn("data:b"));
    const first = queue.request("a", () => a.promise);
    const next = queue.request("b", second);
    await Promise.resolve();
    expect(second).not.toHaveBeenCalled();
    a.resolve({ url: "data:a", complete: true });
    expect(await first).toBe("data:a");
    expect(await next).toBe("data:b");
  });

  it("releases once the queue drains", async () => {
    const release = vi.fn();
    const queue = new BadgeQueue(release);
    const a = deferred();
    const first = queue.request("a", () => a.promise);
    const second = queue.request("b", () => drawn("data:b"));
    a.resolve({ url: "data:a", complete: true });
    await first;
    expect(release).not.toHaveBeenCalled();
    await second;
    await Promise.resolve();
    expect(release).toHaveBeenCalledTimes(1);
  });

  describe("when a render fails", () => {
    it("rejects that request", async () => {
      const queue = new BadgeQueue(() => undefined);
      await expect(queue.request("a", () => Promise.reject(new Error("lost")))).rejects.toThrow(
        "lost",
      );
    });

    it("keeps serving the queue", async () => {
      const release = vi.fn();
      const queue = new BadgeQueue(release);
      const failed = queue.request("a", () => Promise.reject(new Error("lost")));
      const next = queue.request("b", () => drawn("data:b"));
      await expect(failed).rejects.toThrow();
      expect(await next).toBe("data:b");
      await Promise.resolve();
      expect(release).toHaveBeenCalledTimes(1);
    });

    it("renders the key again next time", async () => {
      const queue = new BadgeQueue(() => undefined);
      await expect(queue.request("a", () => Promise.reject(new Error("lost")))).rejects.toThrow();
      expect(await queue.request("a", () => drawn("data:a"))).toBe("data:a");
    });
  });

  describe("when a kit file is missing", () => {
    it("still serves the partial badge", async () => {
      const queue = new BadgeQueue(() => undefined);
      expect(await queue.request("a", () => drawn("data:part", false))).toBe("data:part");
    });

    it("renders the key again next time", async () => {
      const queue = new BadgeQueue(() => undefined);
      await queue.request("a", () => drawn("data:part", false));
      await Promise.resolve();
      expect(await queue.request("a", () => drawn("data:a"))).toBe("data:a");
    });
  });
});
