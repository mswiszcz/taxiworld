import { describe, expect, it } from "vitest";
import { checkArt } from "./check.ts";

describe("checkArt", () => {
  it("keeps shipped art within budget", async () => {
    expect(await checkArt()).toEqual([]);
  });
});
