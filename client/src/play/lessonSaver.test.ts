import { describe, expect, it, vi, type Mock } from "vitest";
import type { LessonResultResponse } from "@taxiworld/shared";
import type { LessonSave } from "../game/school.ts";
import { LessonSaver, type LessonOutcome, type LessonSaverDeps } from "./lessonSaver.ts";

type Post = LessonSaverDeps["post"];

const STARS = { "drift-slalom": 2, "bridge-jump": 0, "three-fares": 0 };
const RESPONSE: LessonResultResponse = { stars: STARS, paid: 20, coins: 120 };
const SCORED: LessonOutcome = { lesson: "drift-slalom", score: 8, stars: 2 };
const EXPIRED = new Error("expired");

function deferred() {
  let resolve!: (value: LessonResultResponse) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<LessonResultResponse>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function setup(post: Mock<Post> = vi.fn<Post>(() => Promise.resolve(RESPONSE))) {
  const saved = vi.fn();
  const sessionExpired = vi.fn((error: unknown) => error === EXPIRED);
  const saver = new LessonSaver({ post, saved, sessionExpired });
  const views: LessonSave[] = [];
  return {
    saver,
    post,
    saved,
    sessionExpired,
    views,
    view: (save: LessonSave) => views.push(save),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("LessonSaver", () => {
  describe("with no stars", () => {
    it("posts nothing", async () => {
      const { saver, post, view, views } = setup();
      saver.begin({ lesson: "bridge-jump", score: 10, stars: 0 }, view);
      await settle();
      expect(post).not.toHaveBeenCalled();
      expect(views).toEqual([{ status: "none" }]);
    });

    it("posts nothing without a score", async () => {
      const { saver, post, view } = setup();
      saver.begin({ lesson: "three-fares", score: null, stars: 0 }, view);
      await settle();
      expect(post).not.toHaveBeenCalled();
    });
  });

  describe("when the post succeeds", () => {
    it("shows saving, then saved with coins", async () => {
      const { saver, view, views } = setup();
      saver.begin(SCORED, view);
      expect(views.at(-1)).toEqual({ status: "saving" });
      await settle();
      expect(views.at(-1)).toEqual({ status: "saved", paid: 20 });
    });

    it("posts the lesson and the raw score", async () => {
      const { saver, post, view } = setup();
      saver.begin(SCORED, view);
      await settle();
      expect(post).toHaveBeenCalledWith("drift-slalom", 8);
    });

    it("hands the response over", async () => {
      const { saver, saved, view } = setup();
      saver.begin(SCORED, view);
      await settle();
      expect(saved).toHaveBeenCalledWith(RESPONSE);
    });
  });

  describe("when the post fails", () => {
    it("shows failed", async () => {
      const { saver, view, views } = setup(vi.fn<Post>(() => Promise.reject(new Error("down"))));
      saver.begin(SCORED, view);
      await settle();
      expect(views.at(-1)).toEqual({ status: "failed" });
    });

    it("saves the same result again", async () => {
      const post = vi
        .fn<Post>()
        .mockRejectedValueOnce(new Error("down"))
        .mockResolvedValueOnce(RESPONSE);
      const { saver, view, views } = setup(post);
      saver.begin(SCORED, view);
      await settle();
      saver.saveAgain();
      await settle();
      expect(post).toHaveBeenNthCalledWith(2, "drift-slalom", 8);
      expect(views.at(-1)).toEqual({ status: "saved", paid: 20 });
    });

    it("leaves an expired session to its handler", async () => {
      const { saver, sessionExpired, view, views } = setup(
        vi.fn<Post>(() => Promise.reject(EXPIRED)),
      );
      saver.begin(SCORED, view);
      await settle();
      expect(sessionExpired).toHaveBeenCalledWith(EXPIRED);
      expect(views.at(-1)).toEqual({ status: "saving" });
    });
  });

  describe("with saveAgain before a failure", () => {
    it("does not post twice", async () => {
      const { saver, post, view } = setup();
      saver.begin(SCORED, view);
      saver.saveAgain();
      await settle();
      expect(post).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a retry beats the response", () => {
    it("keeps the new results view untouched", async () => {
      const pending = deferred();
      const { saver, view } = setup(vi.fn<Post>(() => pending.promise));
      saver.begin(SCORED, view);
      saver.detach();
      const fresh: LessonSave[] = [];
      saver.begin({ lesson: "drift-slalom", score: 1, stars: 0 }, (save) => fresh.push(save));
      pending.resolve(RESPONSE);
      await settle();
      expect(fresh).toEqual([{ status: "none" }]);
    });

    it("still remembers the stars", async () => {
      const pending = deferred();
      const { saver, saved, view } = setup(vi.fn<Post>(() => pending.promise));
      saver.begin(SCORED, view);
      saver.detach();
      pending.resolve(RESPONSE);
      await settle();
      expect(saved).toHaveBeenCalledWith(RESPONSE);
    });

    it("ignores a late failure", async () => {
      const pending = deferred();
      const { saver, view, views } = setup(vi.fn<Post>(() => pending.promise));
      saver.begin(SCORED, view);
      saver.detach();
      pending.reject(new Error("down"));
      await settle();
      expect(views).toEqual([{ status: "none" }, { status: "saving" }]);
    });

    it("still reports a late expired session", async () => {
      const pending = deferred();
      const { saver, sessionExpired, view, views } = setup(vi.fn<Post>(() => pending.promise));
      saver.begin(SCORED, view);
      saver.detach();
      pending.reject(EXPIRED);
      await settle();
      expect(sessionExpired).toHaveBeenCalledWith(EXPIRED);
      expect(views).toEqual([{ status: "none" }, { status: "saving" }]);
    });
  });
});
