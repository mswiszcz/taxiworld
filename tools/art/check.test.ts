import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkArt, checkFiles, checkTreeTrunks } from "./check.ts";

const CAB = fileURLToPath(new URL("../../client/public/models/cabbie.glb", import.meta.url));

describe("checkArt", () => {
  it("keeps shipped art within budget", async () => {
    expect(await checkArt()).toEqual([]);
  });
});

describe("checkFiles", () => {
  it("checks a file against its family", async () => {
    expect(await checkFiles([CAB])).toEqual([]);
  });

  describe("with another family", () => {
    it("checks against that family", async () => {
      expect(await checkFiles([CAB], "traffic")).toContain(
        'cabbie.glb: root "cabbie" lacks node "*_wheel_fl"',
      );
    });
  });

  describe("with an unknown family", () => {
    it("reports the file as unlisted", async () => {
      expect(await checkFiles([CAB], "submarine")).toEqual([
        "cabbie.glb: not listed in any family of tools/art/budgets.json",
      ]);
    });
  });
});

describe("checkTreeTrunks", () => {
  it("finds every shipped tree's crown joined to its trunk", async () => {
    expect(await checkTreeTrunks()).toEqual([]);
  });
});
