import { describe, expect, it } from "vitest";
import { CAMERA_DEFAULTS, cameraSearch, fly, parseCameraParams, steer } from "./cameraParams.ts";

describe("parseCameraParams", () => {
  it("returns defaults for an empty query", () => {
    expect(parseCameraParams("")).toEqual(CAMERA_DEFAULTS);
  });

  it("reads every parameter", () => {
    expect(
      parseCameraParams("?city=london-soho&profile=low&x=-120.5&y=33&h=25&yaw=90&pitch=-40&fov=50"),
    ).toEqual({
      city: "london-soho",
      profile: "low",
      x: -120.5,
      y: 33,
      h: 25,
      yaw: 90,
      pitch: -40,
      fov: 50,
    });
  });

  it("clamps pitch, height and fov", () => {
    const params = parseCameraParams("?pitch=-120&h=-5&fov=400");
    expect([params.pitch, params.h, params.fov]).toEqual([-89, 0.5, 120]);
  });

  it("wraps yaw into -180..180", () => {
    expect(parseCameraParams("?yaw=270").yaw).toBe(-90);
    expect(parseCameraParams("?yaw=-540").yaw).toBe(-180);
  });

  it("treats a blank number as the default", () => {
    expect(parseCameraParams("?x=").x).toBe(CAMERA_DEFAULTS.x);
  });

  it("keeps a shot when reframed and shared", () => {
    const shot = parseCameraParams("?shot=pickup&profile=low");
    const reframed = { ...shot, yaw: -42 };
    expect(shot.city).toBe("london");
    expect(shot.profile).toBe("low");
    expect(shot.h).toBeLessThan(5);
    expect(parseCameraParams(cameraSearch(reframed))).toEqual(reframed);
  });

  it("rejects a shot in a different city", () => {
    expect(() => parseCameraParams("?shot=pickup&city=london-soho")).toThrow(/pickup.*london/);
  });

  it("rejects an unknown shot", () => {
    expect(() => parseCameraParams("?shot=nonexistent")).toThrow(/"shot"/);
  });

  it("reads and serializes a valid mood parameter", () => {
    const params = parseCameraParams("?shot=corner&mood=dusk");
    expect(params.mood).toBe("dusk");
    expect(parseCameraParams(cameraSearch(params))).toEqual(params);
    expect(() => parseCameraParams("?mood=midnight")).toThrow(/"mood"/);
  });

  describe("with an fx stage", () => {
    it("keeps it when shared", () => {
      const staged = parseCameraParams("?shot=corner&fx=drift");
      expect(staged.fx).toBe("drift");
      expect(parseCameraParams(cameraSearch(staged))).toEqual(staged);
    });

    it("accepts the scrape stage", () => {
      expect(parseCameraParams("?shot=corner&fx=scrape").fx).toBe("scrape");
    });

    it("rejects an unknown stage", () => {
      expect(() => parseCameraParams("?shot=corner&fx=lasers")).toThrow(/"fx"/);
    });

    describe("without a capture shot", () => {
      it("rejects it", () => {
        expect(() => parseCameraParams("?fx=drift")).toThrow(/needs a capture shot/);
      });
    });
  });

  describe("with a car", () => {
    it("keeps it when shared", () => {
      const staged = parseCameraParams("?shot=corner&fx=drift&car=limo");
      expect(staged.car).toBe("limo");
      expect(parseCameraParams(cameraSearch(staged))).toEqual(staged);
    });

    it("omits the default cab from the URL", () => {
      expect(parseCameraParams("?shot=corner").car).toBeUndefined();
      expect(cameraSearch(parseCameraParams("?shot=corner&car=cabbie"))).not.toContain("car");
    });

    it("keeps the second exhaust when shared", () => {
      const staged = parseCameraParams("?shot=corner&exhaust=1");
      expect(staged.exhaust).toBe(1);
      expect(parseCameraParams(cameraSearch(staged))).toEqual(staged);
    });

    it("rejects an unknown exhaust", () => {
      expect(() => parseCameraParams("?shot=corner&exhaust=2")).toThrow(/exhaust/);
    });

    it("rejects an unknown car", () => {
      expect(() => parseCameraParams("?shot=corner&car=submarine")).toThrow(/"car"/);
    });

    it("rejects it without a capture shot", () => {
      expect(() => parseCameraParams("?car=limo")).toThrow(/needs a capture shot/);
    });
  });

  describe("with a speed share for the blur", () => {
    it("keeps it when shared", () => {
      const staged = parseCameraParams("?shot=corner&blur=0.8");
      expect(staged.blur).toBe(0.8);
      expect(parseCameraParams(cameraSearch(staged))).toEqual(staged);
    });

    it("clamps it to 1", () => {
      expect(parseCameraParams("?shot=corner&blur=3").blur).toBe(1);
    });
  });

  describe("without a speed share", () => {
    it("omits blur from the URL", () => {
      expect(cameraSearch(parseCameraParams("?shot=air"))).not.toContain("blur");
    });
  });

  describe("without an fx stage", () => {
    it("omits fx from the URL", () => {
      expect(cameraSearch(parseCameraParams("?shot=air"))).not.toContain("fx");
    });
  });

  describe("when a parameter is malformed", () => {
    it("rejects a non-numeric number", () => {
      expect(() => parseCameraParams("?x=abc")).toThrow(/"x"/);
    });

    it("rejects an unknown city", () => {
      expect(() => parseCameraParams("?city=atlantis")).toThrow(/"city"/);
    });

    it("rejects an unknown profile", () => {
      expect(() => parseCameraParams("?profile=ultra")).toThrow(/"profile"/);
    });
  });
});

describe("the day parameter", () => {
  describe("with a valid day", () => {
    it("keeps it when shared", () => {
      const params = parseCameraParams("?day=2026-12-06&x=-247&y=174");
      expect(params.day).toBe("2026-12-06");
      expect(parseCameraParams(cameraSearch(params))).toEqual(params);
    });
  });

  describe("without a day", () => {
    it("leaves it out", () => {
      expect(parseCameraParams("?x=1").day).toBeUndefined();
      expect(cameraSearch(parseCameraParams("?x=1"))).not.toContain("day");
    });
  });

  describe("with a malformed day", () => {
    it("ignores it", () => {
      for (const day of ["tomorrow", "2026-13-01", "2026-02-30", "2026-1-5", ""]) {
        expect(parseCameraParams(`?day=${day}`).day).toBeUndefined();
      }
    });
  });
});

describe("the cab parameter", () => {
  describe("with a placement and a landmark", () => {
    it("keeps both when shared", () => {
      const params = parseCameraParams("?cab=-3.5,-420,270&landmark=big-ben");
      expect(params.cab).toEqual({ x: -3.5, y: -420, heading: -90 });
      expect(params.landmark).toBe("big-ben");
      expect(parseCameraParams(cameraSearch(params))).toEqual(params);
    });
  });

  describe("without a cab", () => {
    it("leaves both out of the URL", () => {
      const search = cameraSearch(parseCameraParams("?x=1"));
      expect(search).not.toContain("cab");
      expect(search).not.toContain("landmark");
    });
  });

  describe("with a malformed placement", () => {
    it("rejects it", () => {
      for (const cab of ["1,2", "1,2,3,4", "1,,3", "a,b,c", ""]) {
        expect(() => parseCameraParams(`?cab=${cab}`)).toThrow(/"cab"/);
      }
    });
  });

  describe("with a capture shot", () => {
    it("rejects it", () => {
      expect(() => parseCameraParams("?shot=corner&cab=1,2,3")).toThrow(/places its own cab/);
      expect(() => parseCameraParams("?shot=corner&landmark=big-ben")).toThrow(
        /has its own landmark mask/,
      );
    });
  });
});

describe("cameraSearch", () => {
  it("round-trips through parseCameraParams", () => {
    const params = { ...CAMERA_DEFAULTS, city: "london-westminster" as const, x: 12.3, yaw: -45 };
    expect(parseCameraParams(cameraSearch(params))).toEqual(params);
  });
});

describe("fly", () => {
  it("moves forward along the yaw", () => {
    const moved = fly({ ...CAMERA_DEFAULTS, yaw: 90 }, 10, 0, 0);
    expect(moved.x).toBeCloseTo(0);
    expect(moved.y).toBeCloseTo(10);
  });

  it("strafes right of the yaw", () => {
    const moved = fly({ ...CAMERA_DEFAULTS, yaw: 90 }, 0, 10, 0);
    expect(moved.x).toBeCloseTo(10);
    expect(moved.y).toBeCloseTo(0);
  });

  it("keeps height above the floor", () => {
    expect(fly({ ...CAMERA_DEFAULTS, h: 1 }, 0, 0, -5).h).toBe(0.5);
  });
});

describe("steer", () => {
  it("clamps pitch and wraps yaw", () => {
    const turned = steer({ ...CAMERA_DEFAULTS, yaw: 170, pitch: 80 }, 20, 30);
    expect([turned.yaw, turned.pitch]).toEqual([-170, 89]);
  });
});
