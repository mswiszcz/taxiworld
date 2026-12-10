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
      CORS_ORIGINS: " https://play.example.com ,, https://*.poki-gdn.com ",
    });
    expect(config.CORS_ORIGINS).toEqual(["https://play.example.com", "https://*.poki-gdn.com"]);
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

  describe("with a wildcard over a top-level domain", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, CORS_ORIGINS: "https://*.com" })).toThrow(
        "CORS_ORIGINS.0: CORS_ORIGINS must list origins",
      );
    });
  });
});

describe("TRUST_PROXY", () => {
  it("reads true and false", () => {
    expect(loadConfig({ ...BASE, TRUST_PROXY: "true" }).TRUST_PROXY).toBe(true);
    expect(loadConfig({ ...BASE, TRUST_PROXY: "false" }).TRUST_PROXY).toBe(false);
  });

  it("reads comma-separated proxy addresses", () => {
    const config = loadConfig({ ...BASE, TRUST_PROXY: " 127.0.0.1, 10.0.0.0/8 ,::1/128" });
    expect(config.TRUST_PROXY).toEqual(["127.0.0.1", "10.0.0.0/8", "::1/128"]);
  });

  describe("without the key", () => {
    it("trusts no proxy", () => {
      expect(loadConfig(BASE).TRUST_PROXY).toBeUndefined();
      expect(loadConfig({ ...BASE, TRUST_PROXY: "" }).TRUST_PROXY).toBeUndefined();
    });
  });

  describe("with a hop count", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, TRUST_PROXY: "1" })).toThrow("TRUST_PROXY.0");
    });
  });

  describe("with a bad prefix", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, TRUST_PROXY: "10.0.0.0/33" })).toThrow("TRUST_PROXY.0");
      expect(() => loadConfig({ ...BASE, TRUST_PROXY: "10.0.0.0/8/1" })).toThrow("TRUST_PROXY.0");
    });
  });
});

describe("WORLD_WORKERS", () => {
  it("reads a worker count", () => {
    expect(loadConfig({ ...BASE, WORLD_WORKERS: " 4 " }).WORLD_WORKERS).toBe(4);
  });

  it("accepts zero as the in-process switch", () => {
    expect(loadConfig({ ...BASE, WORLD_WORKERS: "0" }).WORLD_WORKERS).toBe(0);
  });

  describe("with an empty value", () => {
    it("leaves the count to the host", () => {
      expect(loadConfig({ ...BASE, WORLD_WORKERS: "" }).WORLD_WORKERS).toBeUndefined();
    });
  });

  describe("with a count out of range", () => {
    it.each(["-1", "33", "2.5", "many"])("refuses %s", (value) => {
      expect(() => loadConfig({ ...BASE, WORLD_WORKERS: value })).toThrow("WORLD_WORKERS");
    });
  });
});

describe("CITY_EVENTS_DAY", () => {
  it("reads a fixed day", () => {
    expect(loadConfig({ ...BASE, CITY_EVENTS_DAY: " 2026-12-06 " }).CITY_EVENTS_DAY).toBe(
      "2026-12-06",
    );
  });

  describe("when empty", () => {
    it("follows the clock", () => {
      expect(loadConfig({ ...BASE, CITY_EVENTS_DAY: "" }).CITY_EVENTS_DAY).toBeUndefined();
    });
  });

  describe("with a malformed day", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, CITY_EVENTS_DAY: "6 Dec 2026" })).toThrow(
        "CITY_EVENTS_DAY: CITY_EVENTS_DAY must be a UTC day like 2026-12-06",
      );
    });
  });

  describe("with a day that does not exist", () => {
    it("refuses to start", () => {
      expect(() => loadConfig({ ...BASE, CITY_EVENTS_DAY: "2026-02-30" })).toThrow(
        "CITY_EVENTS_DAY must be a UTC day",
      );
    });
  });
});

describe("feature flags", () => {
  it.each(["PAID_ADS_ENABLED", "OWN_ACCOUNTS_ENABLED"] as const)(
    "defaults %s to false and accepts true, false, or empty",
    (key) => {
      expect(loadConfig(BASE)[key]).toBe(false);
      expect(loadConfig({ ...BASE, [key]: "" })[key]).toBe(false);
      expect(loadConfig({ ...BASE, [key]: " false " })[key]).toBe(false);
      expect(loadConfig({ ...BASE, [key]: " true " })[key]).toBe(true);
    },
  );

  it.each(["PAID_ADS_ENABLED", "OWN_ACCOUNTS_ENABLED", "CHAOS_ORB_BOTS_ENABLED"] as const)(
    "rejects invalid values for %s",
    (key) => {
      expect(() => loadConfig({ ...BASE, [key]: "yes" })).toThrow(`${key} must be true or false`);
    },
  );

  it("defaults CHAOS_ORB_BOTS_ENABLED to true and respects false", () => {
    expect(loadConfig(BASE).CHAOS_ORB_BOTS_ENABLED).toBe(true);
    expect(loadConfig({ ...BASE, CHAOS_ORB_BOTS_ENABLED: "" }).CHAOS_ORB_BOTS_ENABLED).toBe(true);
    expect(loadConfig({ ...BASE, CHAOS_ORB_BOTS_ENABLED: " false " }).CHAOS_ORB_BOTS_ENABLED).toBe(
      false,
    );
    expect(loadConfig({ ...BASE, CHAOS_ORB_BOTS_ENABLED: "true" }).CHAOS_ORB_BOTS_ENABLED).toBe(
      true,
    );
  });
});
