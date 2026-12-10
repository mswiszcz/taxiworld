import {
  CARS,
  EMPTY_PROGRESS,
  defaultPersona,
  encodePersona,
  shopPrice,
  type Persona,
  type ShopItemId,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LoadoutRepository } from "../db/loadouts.ts";
import { WalletRepository } from "../db/wallet.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;
let token: string;
let userId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database)).app;
  ({
    token,
    user: { id: userId },
  } = await registerUser(app));
});
afterEach(async () => app.close());

let seeds = 0;

async function fund(ownerId: string, coins: number): Promise<void> {
  const ref = `seed-${++seeds}`;
  await new WalletRepository(database.pool).credit(database.pool, ownerId, coins, "test", ref);
}

function post(url: string, payload: object, as = token) {
  return app.inject({ method: "POST", url, payload, headers: { authorization: `Bearer ${as}` } });
}

function buy(item: string, as = token) {
  return post("/api/shop/buy", { item }, as);
}

async function guestToken(): Promise<{ token: string; id: string }> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/guest",
    payload: { name: "Night_Owl" },
  });
  const { token: guest, user } = response.json();
  return { token: guest, id: user.id };
}

async function unlockAll(ownerId: string, rep = 5000): Promise<void> {
  await database.pool.query(
    `INSERT INTO owner_progress (owner_id, rep, best_grade, air_times, poaches, drifts)
     VALUES ($1, $2, 'S', 20, 20, 30)
     ON CONFLICT (owner_id) DO UPDATE SET rep = $2, best_grade = 'S', air_times = 20, poaches = 20, drifts = 30`,
    [ownerId, rep],
  );
}

async function own(...items: ShopItemId[]): Promise<void> {
  await unlockAll(userId);
  await fund(
    userId,
    items.reduce((sum, item) => sum + shopPrice(item), 0),
  );
  for (const item of items) expect((await buy(item)).statusCode).toBe(200);
}

describe("GET /api/shop", () => {
  it("requires a session", async () => {
    expect((await app.inject("/api/shop")).statusCode).toBe(401);
  });

  it("shows an empty shop state for a new account", async () => {
    const response = await app.inject({
      url: "/api/shop",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.json()).toEqual({
      balance: 0,
      owned: [],
      tuning: {
        cabbie: {},
        roadster: {},
        cruiser: {},
        hatch: {},
        float: {},
        cart: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      },
      cosmetics: {
        cabbie: {},
        roadster: {},
        cruiser: {},
        hatch: {},
        float: {},
        cart: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      },
      parts: {
        cabbie: {},
        roadster: {},
        cruiser: {},
        hatch: {},
        float: {},
        cart: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      },
      plate: null,
      persona: null,
      progress: EMPTY_PROGRESS,
    });
  });

  describe("with a guest", () => {
    it("shows the guest's own shop state", async () => {
      const guest = await guestToken();
      await fund(guest.id, 1000);
      await buy("hornDuck", guest.token);
      const response = await app.inject({
        url: "/api/shop",
        headers: { authorization: `Bearer ${guest.token}` },
      });
      expect(response.json()).toMatchObject({
        balance: 1000 - shopPrice("hornDuck"),
        owned: ["hornDuck"],
      });
    });
  });
});

describe("POST /api/shop/buy", () => {
  it("deducts the price and adds the item", async () => {
    await fund(userId, 1000);
    const response = await buy("torqueCam");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      balance: 1000 - shopPrice("torqueCam"),
      owned: ["torqueCam"],
    });
  });

  it("refuses without enough Cab Coins", async () => {
    await fund(userId, shopPrice("torqueCam") - 1);
    const response = await buy("torqueCam");
    expect(response.statusCode).toBe(402);
    expect(await new WalletRepository(database.pool).balance(userId)).toBe(
      shopPrice("torqueCam") - 1,
    );
    expect(await new LoadoutRepository(database.pool).owned(userId)).toEqual([]);
  });

  it("refuses an item already owned", async () => {
    await own("torqueCam");
    await fund(userId, 1000);
    expect((await buy("torqueCam")).statusCode).toBe(409);
    expect(await new WalletRepository(database.pool).balance(userId)).toBe(1000);
  });

  it("refuses an unknown item", async () => {
    await fund(userId, 1000);
    expect((await buy("goldenCab")).statusCode).toBe(400);
    expect((await post("/api/shop/buy", {})).statusCode).toBe(400);
  });

  describe("with a guest", () => {
    it("sells a cab to the guest once unlocked", async () => {
      const guest = await guestToken();
      await unlockAll(guest.id, 300);
      await fund(guest.id, 1000);
      const response = await buy("float", guest.token);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        balance: 1000 - shopPrice("float"),
        owned: ["float"],
      });
      expect(await new LoadoutRepository(database.pool).owned(userId)).toEqual([]);
    });

    it("refuses a guest without enough coins", async () => {
      const guest = await guestToken();
      await unlockAll(guest.id, 300);
      await fund(guest.id, shopPrice("float") - 1);
      expect((await buy("float", guest.token)).statusCode).toBe(402);
      expect(await new LoadoutRepository(database.pool).owned(guest.id)).toEqual([]);
    });
  });

  it("lets a fresh 0-Rep account buy the float for 240 Cab Coins", async () => {
    expect(CARS.float.price).toBe(240);
    await fund(userId, CARS.float.price);
    const response = await buy("float");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ balance: 0, owned: ["float"] });
  });

  it("refuses locked Tier 2+ and milestone items with 403", async () => {
    await fund(userId, 5000);
    const lockedTier = await buy("rearBumperDiffuser");
    expect(lockedTier.statusCode).toBe(403);
    expect(lockedTier.json().error).toContain("Tier 2");

    await unlockAll(userId, 2500);
    await database.pool.query("UPDATE owner_progress SET poaches = 2 WHERE owner_id = $1", [
      userId,
    ]);
    const lockedMilestone = await buy("hoodBlower");
    expect(lockedMilestone.statusCode).toBe(403);
    expect(lockedMilestone.json().error).toContain("Poach 5 passengers");

    await database.pool.query("UPDATE owner_progress SET poaches = 5 WHERE owner_id = $1", [
      userId,
    ]);
    expect((await buy("hoodBlower")).statusCode).toBe(200);
  });

  it("refuses to buy a free cab", async () => {
    await fund(userId, 1000);
    const response = await buy("cabbie");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "That cab is free." });
  });

  it("refuses to buy a free decal colour", async () => {
    await fund(userId, 1000);
    const response = await buy("decalCyan");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "That item is free." });
  });

  it("never spends the same coins twice", async () => {
    await unlockAll(userId, 300);
    await fund(userId, shopPrice("torqueCam"));
    const responses = await Promise.all([buy("torqueCam"), buy("longGears")]);
    const statuses = responses.map((response) => response.statusCode).sort();
    expect(statuses).toEqual([200, 402]);
    expect(await new WalletRepository(database.pool).balance(userId)).toBe(0);
  });
});

describe("POST /api/shop/equip", () => {
  const loadout = async () =>
    (await new LoadoutRepository(database.pool).load(userId, "cabbie")).loadout;

  it("fits a tuning part to one car", async () => {
    await own("torqueCam");
    const response = await post("/api/shop/equip", { item: "torqueCam", car: "cabbie" });
    expect(response.statusCode).toBe(200);
    expect(response.json().tuning).toEqual({
      cabbie: { engine: "torqueCam" },
      roadster: {},
      cruiser: {},
      hatch: {},
      float: {},
      cart: {},
      tuktuk: {},
      icecream: {},
      ecar: {},
      cabrio: {},
      limo: {},
      pickup: {},
    });
    expect(await loadout()).toEqual({ tuning: { engine: "torqueCam" }, cosmetics: {} });
  });

  it("swaps the part in the same slot", async () => {
    await own("torqueCam", "longGears");
    await post("/api/shop/equip", { item: "torqueCam", car: "cabbie" });
    await post("/api/shop/equip", { item: "longGears", car: "cabbie" });
    expect((await loadout()).tuning).toEqual({ engine: "longGears" });
  });

  it("wears cosmetics per car and leaves other cars stock", async () => {
    await own("paintRacingGreen", "hornDuck");
    await post("/api/shop/equip", { item: "paintRacingGreen", car: "cabbie" });
    const response = await post("/api/shop/equip", { item: "hornDuck", car: "cabbie" });
    expect(response.json().cosmetics.cabbie).toEqual({
      paint: "paintRacingGreen",
      horn: "hornDuck",
    });
    expect(response.json().cosmetics.hatch).toEqual({});
    expect((await loadout()).cosmetics).toEqual({ paint: "paintRacingGreen", horn: "hornDuck" });
    const hatch = await new LoadoutRepository(database.pool).load(userId, "hatch");
    expect(hatch.loadout.cosmetics).toEqual({});
  });

  it("refuses items not owned", async () => {
    expect((await post("/api/shop/equip", { item: "hornDuck", car: "cabbie" })).statusCode).toBe(
      403,
    );
    expect(await loadout()).toEqual({ tuning: {}, cosmetics: {} });
  });

  it("equips free decal colours without owning or spending coins", async () => {
    const response = await post("/api/shop/equip", { item: "decalCyan", car: "cabbie" });
    expect(response.statusCode).toBe(200);
    expect(response.json().cosmetics.cabbie).toEqual({ decalColor: "decalCyan" });
    expect((await loadout()).cosmetics).toEqual({ decalColor: "decalCyan" });
  });

  it.each([
    ["an unknown car", { item: "torqueCam", car: "bus" }],
    ["a tuning part without a car", { item: "torqueCam" }],
    ["an unknown item", { item: "goldenCab" }],
  ])("refuses %s", async (_case, payload) => {
    await own("torqueCam");
    expect((await post("/api/shop/equip", payload)).statusCode).toBe(400);
  });

  it("refuses to equip a cab", async () => {
    await own("pickup");
    for (const item of ["pickup", "cabbie"]) {
      const response = await post("/api/shop/equip", { item, car: "cabbie" });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Unknown item" });
    }
  });

  describe("with a guest", () => {
    it("equips what the guest bought", async () => {
      const guest = await guestToken();
      expect(
        (await post("/api/shop/equip", { item: "hornDuck", car: "cabbie" }, guest.token))
          .statusCode,
      ).toBe(403);
      await fund(guest.id, shopPrice("hornDuck"));
      await buy("hornDuck", guest.token);
      const response = await post(
        "/api/shop/equip",
        { item: "hornDuck", car: "cabbie" },
        guest.token,
      );
      expect(response.statusCode).toBe(200);
      expect(response.json().cosmetics.cabbie).toEqual({ horn: "hornDuck" });
      const unequipped = await post(
        "/api/shop/unequip",
        { kind: "horn", car: "cabbie" },
        guest.token,
      );
      expect(unequipped.json().cosmetics.cabbie).toEqual({});
    });
  });

  describe("with a body-kit part", () => {
    it("fits it to the chosen car only", async () => {
      await own("hoodScoop");
      const response = await post("/api/shop/equip", { item: "hoodScoop", car: "cabbie" });
      expect(response.json().parts).toEqual({
        cabbie: { hood: "hoodScoop" },
        roadster: {},
        cruiser: {},
        hatch: {},
        float: {},
        cart: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      });
      expect(response.json().cosmetics.cabbie).toEqual({});
    });

    it("joins the style in the cab loadout", async () => {
      await own("hoodScoop", "paintRacingGreen");
      await post("/api/shop/equip", { item: "hoodScoop", car: "cabbie" });
      await post("/api/shop/equip", { item: "paintRacingGreen", car: "cabbie" });
      expect((await loadout()).cosmetics).toEqual({ hood: "hoodScoop", paint: "paintRacingGreen" });
    });

    it("leaves it off other cars", async () => {
      await own("hoodScoop");
      await post("/api/shop/equip", { item: "hoodScoop", car: "cabbie" });
      const roadster = await new LoadoutRepository(database.pool).load(userId, "roadster");
      expect(roadster.loadout.cosmetics).toEqual({});
    });

    it("refuses a part not owned", async () => {
      const response = await post("/api/shop/equip", { item: "hoodScoop", car: "cabbie" });
      expect(response.statusCode).toBe(403);
      expect(
        (await new LoadoutRepository(database.pool).load(userId, "cabbie")).loadout.cosmetics,
      ).toEqual({});
    });

    it("refuses it without a car", async () => {
      await own("hoodScoop");
      expect((await post("/api/shop/equip", { item: "hoodScoop" })).statusCode).toBe(400);
    });

    it("equips body parts on any car", async () => {
      await own("hoodScoop");
      const response = await post("/api/shop/equip", { item: "hoodScoop", car: "roadster" });
      expect(response.statusCode).toBe(200);
      expect(response.json().parts.roadster).toEqual({ hood: "hoodScoop" });
    });
  });
});

describe("a stored plate", () => {
  describe("with text the filter now refuses", () => {
    it("is neither loaded nor shown", async () => {
      await database.pool.query("INSERT INTO cab_plates (owner_id, plate) VALUES ($1, $2)", [
        userId,
        "AB12 CDE",
      ]);
      const loadouts = new LoadoutRepository(database.pool);
      expect((await loadouts.load(userId, "cabbie")).loadout.plate).toBeUndefined();
      expect((await loadouts.state(userId)).plate).toBeNull();
    });
  });
});

describe("POST /api/shop/plate", () => {
  it("is removed and replies 404", async () => {
    expect((await post("/api/shop/plate", { plate: "CAB 42" })).statusCode).toBe(404);
  });
});

describe("plateBg and plateBorder cosmetics", () => {
  it("equips and unequips plateBg and plateBorder for an account", async () => {
    const equippedBg = await post("/api/shop/equip", { item: "plateBgYellow", car: "cabbie" });
    expect(equippedBg.statusCode).toBe(200);
    expect(equippedBg.json().cosmetics.cabbie).toMatchObject({ plateBg: "plateBgYellow" });

    const equippedBorder = await post("/api/shop/equip", {
      item: "plateBorderGold",
      car: "cabbie",
    });
    expect(equippedBorder.statusCode).toBe(200);
    expect(equippedBorder.json().cosmetics.cabbie).toMatchObject({
      plateBg: "plateBgYellow",
      plateBorder: "plateBorderGold",
    });

    const unequipped = await post("/api/shop/unequip", { kind: "plateBg", car: "cabbie" });
    expect(unequipped.statusCode).toBe(200);
    expect(unequipped.json().cosmetics.cabbie).toEqual({ plateBorder: "plateBorderGold" });
  });

  it("equips and unequips plateBg and plateBorder for a guest", async () => {
    const guest = await guestToken();
    const equipped = await post(
      "/api/shop/equip",
      { item: "plateBgNavy", car: "cabbie" },
      guest.token,
    );
    expect(equipped.statusCode).toBe(200);
    expect(equipped.json().cosmetics.cabbie).toMatchObject({ plateBg: "plateBgNavy" });

    const unequipped = await post(
      "/api/shop/unequip",
      { kind: "plateBg", car: "cabbie" },
      guest.token,
    );
    expect(unequipped.statusCode).toBe(200);
    expect(unequipped.json().cosmetics.cabbie).toEqual({});
  });
});

describe("persona items in the shop", () => {
  it("sells a persona item", async () => {
    await fund(userId, 1000);
    const response = await buy("top_boss");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      balance: 1000 - shopPrice("top_boss"),
      owned: ["top_boss"],
    });
  });

  it("refuses a legacy item id", async () => {
    await fund(userId, 1000);
    const response = await buy("top_blazer");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Unknown item" });
  });

  it("refuses a free item", async () => {
    await fund(userId, 1000);
    const response = await buy("top_casual");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "That item is free." });
    expect(await new WalletRepository(database.pool).balance(userId)).toBe(1000);
  });

  it("refuses to equip an item", async () => {
    await own("top_doctor");
    const response = await post("/api/shop/equip", { item: "top_doctor" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Unknown item" });
  });

  it("refuses to unequip an item", async () => {
    await own("top_doctor");
    expect((await post("/api/shop/unequip", { item: "top_doctor" })).statusCode).toBe(400);
  });

  it("loads a loadout beside an owned item", async () => {
    await own("top_doctor", "hornDuck");
    await post("/api/shop/equip", { item: "hornDuck", car: "cabbie" });
    const { loadout, owned } = await new LoadoutRepository(database.pool).load(userId, "cabbie");
    expect(loadout.cosmetics).toEqual({ horn: "hornDuck" });
    expect(owned).toEqual(new Set(["top_doctor", "hornDuck"]));
  });
});

describe("PUT /api/persona", () => {
  const doctor: Persona = {
    ...defaultPersona("female"),
    wear: { ...defaultPersona("female").wear, top: "top_doctor" },
  };
  const sanitised: Persona = {
    ...doctor,
    wear: { ...doctor.wear, top: defaultPersona("female").wear.top },
  };

  function put(persona: unknown, as = token) {
    return app.inject({
      method: "PUT",
      url: "/api/persona",
      payload: { persona },
      headers: { authorization: `Bearer ${as}` },
    });
  }

  async function stored(): Promise<string | undefined> {
    const { rows } = await database.pool.query<{ persona: string }>(
      "SELECT persona FROM personas WHERE owner_id = $1",
      [userId],
    );
    return rows[0]?.persona;
  }

  it("stores the sanitised persona", async () => {
    const response = await put(encodePersona(doctor));
    expect(response.statusCode).toBe(200);
    expect(await stored()).toBe(encodePersona(sanitised));
    expect(response.json().persona).toBe(encodePersona(sanitised));
  });

  it("keeps a bought item", async () => {
    await own("top_doctor");
    await put(encodePersona(doctor));
    expect(await stored()).toBe(encodePersona(doctor));
  });

  describe("with a beard", () => {
    const bearded = (body: Persona["body"]): Persona => ({
      ...defaultPersona(body),
      beardColor: 6,
      wear: { ...defaultPersona(body).wear, beard: "beard_03" },
    });

    it("stores it with its colour on a male body", async () => {
      await put(encodePersona(bearded("male")));
      expect(await stored()).toBe(encodePersona(bearded("male")));
    });

    it("stores a female body without it", async () => {
      await put(encodePersona(bearded("female")));
      expect(await stored()).toBe(
        encodePersona({ ...bearded("female"), wear: defaultPersona("female").wear }),
      );
    });
  });

  it("replaces the stored persona", async () => {
    await put(encodePersona(defaultPersona("female")));
    await put(encodePersona(defaultPersona("male")));
    expect(await stored()).toBe(encodePersona(defaultPersona("male")));
  });

  it("shows it in the shop state", async () => {
    await put(encodePersona(defaultPersona("female")));
    const response = await app.inject({
      url: "/api/shop",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.json().persona).toBe(encodePersona(defaultPersona("female")));
  });

  it.each([
    ["a malformed string", "not-a-persona"],
    ["a version-3 string", "3m21100000100000002010100"],
    ["a missing persona", undefined],
    ["a number", 42],
  ])("refuses %s", async (_case, persona) => {
    expect((await put(persona)).statusCode).toBe(400);
    expect(await stored()).toBeUndefined();
  });

  describe("with a guest", () => {
    it("stores the guest's sanitised persona", async () => {
      const guest = await guestToken();
      const response = await put(encodePersona(doctor), guest.token);
      expect(response.statusCode).toBe(200);
      expect(response.json().persona).toBe(encodePersona(sanitised));
    });
  });

  it("requires a session", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/api/persona",
      payload: { persona: encodePersona(defaultPersona("male")) },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("POST /api/shop/unequip", () => {
  beforeEach(async () => {
    await own("torqueCam", "hornDuck");
    await post("/api/shop/equip", { item: "torqueCam", car: "cabbie" });
    await post("/api/shop/equip", { item: "hornDuck", car: "cabbie" });
  });

  it("removes a tuning part from a car slot", async () => {
    const response = await post("/api/shop/unequip", { slot: "engine", car: "cabbie" });
    expect(response.statusCode).toBe(200);
    expect(response.json().tuning.cabbie).toEqual({});
  });

  it("removes a cosmetic kind", async () => {
    const response = await post("/api/shop/unequip", { kind: "horn", car: "cabbie" });
    expect(response.json().cosmetics.cabbie).toEqual({});
  });

  it("removes a body-kit part from a car", async () => {
    await own("spoilerLip");
    await post("/api/shop/equip", { item: "spoilerLip", car: "cabbie" });
    const response = await post("/api/shop/unequip", { part: "spoiler", car: "cabbie" });
    expect(response.json().parts.cabbie).toEqual({});
  });

  it("refuses an unknown slot", async () => {
    expect((await post("/api/shop/unequip", { slot: "wings", car: "cabbie" })).statusCode).toBe(
      400,
    );
  });
});

describe("LoadoutRepository.load", () => {
  const repository = () => new LoadoutRepository(database.pool);

  it("drops an item stored as a cosmetic", async () => {
    await database.pool.query(
      "INSERT INTO equipped_cosmetics (owner_id, car, kind, item) VALUES ($1, 'cabbie', 'paint', 'top_doctor')",
      [userId],
    );
    expect((await repository().load(userId, "cabbie")).loadout.cosmetics).toEqual({});
  });

  it("loads a guest's own loadout", async () => {
    await database.pool.query(
      "INSERT INTO equipped_cosmetics (owner_id, car, kind, item) VALUES ('guest-1', 'cabbie', 'horn', 'hornDuck')",
    );
    await database.pool.query(
      "INSERT INTO inventory (owner_id, item) VALUES ('guest-1', 'pickup')",
    );
    expect(await repository().load("guest-1", "cabbie")).toEqual({
      loadout: { tuning: {}, cosmetics: { horn: "hornDuck" } },
      owned: new Set(["pickup"]),
      rep: 0,
    });
  });

  it("drops items that are no longer sold", async () => {
    await database.pool.query(
      `INSERT INTO equipped_tuning (owner_id, car, slot, item) VALUES ($1, 'cabbie', 'engine', 'warpDrive'),
         ($1, 'cabbie', 'tyres', 'torqueCam')`,
      [userId],
    );
    await database.pool.query(
      "INSERT INTO equipped_cosmetics (owner_id, car, kind, item) VALUES ($1, 'cabbie', 'paint', 'hornDuck')",
      [userId],
    );
    await database.pool.query(
      "INSERT INTO equipped_parts (owner_id, car, slot, item) VALUES ($1, 'cabbie', 'hood', 'rimsDish')",
      [userId],
    );
    expect((await repository().load(userId, "cabbie")).loadout).toEqual({
      tuning: {},
      cosmetics: {},
    });
  });
});
