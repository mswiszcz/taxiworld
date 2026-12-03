import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { AdCreativeRepository } from "./creatives.ts";
import { AdvertiserRepository } from "./advertisers.ts";

let database: TestDatabase;
let creatives: AdCreativeRepository;
let advertiserId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  creatives = new AdCreativeRepository(database.pool);
  const advertiser = await new AdvertiserRepository(database.pool).create({
    email: "owner@example.com",
    passwordHash: "not-a-real-hash",
    company: "Owner Ltd",
  });
  advertiserId = advertiser!.id;
});

function newCreative() {
  return creatives.create({
    advertiserId,
    kind: "post",
    name: "Post ad",
    image: Buffer.from("bytes"),
  });
}

describe("AdCreativeRepository.setStatus", () => {
  describe("when the creative is in an allowed state", () => {
    it("moves it and stores the review note", async () => {
      const created = await newCreative();
      const result = await creatives.setStatus(created.id, ["pending"], "rejected", "Off brand");
      expect(result).toMatchObject({
        id: created.id,
        status: "rejected",
        reviewNote: "Off brand",
      });
    });
  });

  describe("when the creative is in another state", () => {
    it("answers wrongState and leaves it unchanged", async () => {
      const created = await newCreative();
      const result = await creatives.setStatus(created.id, ["approved"], "pulled", null);
      expect(result).toBe("wrongState");
      expect((await creatives.listForAdvertiser(advertiserId))[0]!.status).toBe("pending");
    });
  });

  describe("when the id does not exist", () => {
    it("answers missing", async () => {
      const result = await creatives.setStatus(
        "ad-000000000000000000000000",
        ["pending"],
        "approved",
        null,
      );
      expect(result).toBe("missing");
    });
  });

  describe("when the id is malformed", () => {
    it.each(["parody-crack-on-wide", "ad-../x", "AD-ABC"])("answers missing for %s", async (id) => {
      expect(await creatives.setStatus(id, ["pending"], "approved", null)).toBe("missing");
    });
  });
});

describe("AdCreativeRepository.approvedImage", () => {
  describe("when the creative is pending", () => {
    it("returns null", async () => {
      const created = await newCreative();
      expect(await creatives.approvedImage(created.id)).toBeNull();
    });
  });

  describe("when the creative is approved", () => {
    it("returns the stored bytes", async () => {
      const created = await newCreative();
      await creatives.setStatus(created.id, ["pending"], "approved", null);
      expect(await creatives.approvedImage(created.id)).toEqual(Buffer.from("bytes"));
    });
  });
});
