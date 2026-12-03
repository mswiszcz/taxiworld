import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

const ADMIN_ID = "3f2c8a9e-6b1d-4c7a-9e2f-1a2b3c4d5e6f";
const BASE = {
  DATABASE_URL: "postgres://localhost/taxiworld",
  REDIS_URL: "redis://localhost:6379",
};
const STRIPE = { STRIPE_SECRET_KEY: "sk_test_1", STRIPE_WEBHOOK_SECRET: "whsec_1" };

describe("AD_ADMIN_IDS", () => {
  it("reads comma-separated ids", () => {
    const config = loadConfig({ ...BASE, AD_ADMIN_IDS: ` ${ADMIN_ID.toUpperCase()} ,, ` });
    expect(config.AD_ADMIN_IDS).toEqual([ADMIN_ID]);
  });

  describe("without the key", () => {
    it("has no admins", () => {
      expect(loadConfig(BASE).AD_ADMIN_IDS).toEqual([]);
    });
  });

  describe("with an email instead of an id", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, AD_ADMIN_IDS: `${ADMIN_ID},admin@example.com` })).toThrow(
        "AD_ADMIN_IDS.1: AD_ADMIN_IDS must list advertiser ids (UUIDs), comma-separated",
      );
    });
  });
});

describe("PUBLIC_URL", () => {
  describe("when Stripe is configured", () => {
    it("is required", () => {
      expect(() => loadConfig({ ...BASE, ...STRIPE })).toThrow(
        "PUBLIC_URL: PUBLIC_URL is required when Stripe is configured",
      );
    });

    it("loads with a public URL", () => {
      const config = loadConfig({ ...BASE, ...STRIPE, PUBLIC_URL: "https://ads.example.com" });
      expect(config.PUBLIC_URL).toBe("https://ads.example.com");
    });
  });

  describe("with only one Stripe key", () => {
    it("is not required", () => {
      const config = loadConfig({ ...BASE, STRIPE_SECRET_KEY: "sk_test_1" });
      expect(config.PUBLIC_URL).toBeUndefined();
    });
  });

  describe("without Stripe", () => {
    it("has no default", () => {
      expect(loadConfig(BASE).PUBLIC_URL).toBeUndefined();
    });
  });
});

describe("CORS_ORIGINS", () => {
  it("reads comma-separated origins", () => {
    const config = loadConfig({
      ...BASE,
      CORS_ORIGINS: " https://play.example.com ,, https://*.crazygames.com ",
    });
    expect(config.CORS_ORIGINS).toEqual(["https://play.example.com", "https://*.crazygames.com"]);
  });

  describe("without the key", () => {
    it("allows no foreign origins", () => {
      expect(loadConfig(BASE).CORS_ORIGINS).toEqual([]);
    });
  });

  describe("with a path instead of an origin", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, CORS_ORIGINS: "https://play.example.com/game" })).toThrow(
        "CORS_ORIGINS.0: CORS_ORIGINS must list origins",
      );
    });
  });
});
