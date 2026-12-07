import {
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

async function own(...items: ShopItemId[]): Promise<void> {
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
        hatch: {},
        float: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      },
      cosmetics: {},
      parts: {
        cabbie: {},
        roadster: {},
        hatch: {},
        float: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      },
      plate: null,
      persona: null,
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
    it("sells a cab to the guest", async () => {
      const guest = await guestToken();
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
      await fund(guest.id, shopPrice("float") - 1);
      expect((await buy("float", guest.token)).statusCode).toBe(402);
      expect(await new LoadoutRepository(database.pool).owned(guest.id)).toEqual([]);
    });
  });

  it("refuses to buy a free cab", async () => {
    await fund(userId, 1000);
    const response = await buy("cabbie");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "That cab is free." });
  });

  it("never spends the same coins twice", async () => {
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
      hatch: {},
      float: {},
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

  it("wears cosmetics per kind", async () => {
    await own("paintRacingGreen", "hornDuck");
    await post("/api/shop/equip", { item: "paintRacingGreen" });
    const response = await post("/api/shop/equip", { item: "hornDuck" });
    expect(response.json().cosmetics).toEqual({ paint: "paintRacingGreen", horn: "hornDuck" });
    expect((await loadout()).cosmetics).toEqual({ paint: "paintRacingGreen", horn: "hornDuck" });
  });

  it("refuses items not owned", async () => {
    expect((await post("/api/shop/equip", { item: "hornDuck" })).statusCode).toBe(403);
    expect(await loadout()).toEqual({ tuning: {}, cosmetics: {} });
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
      expect((await post("/api/shop/equip", { item: "hornDuck" }, guest.token)).statusCode).toBe(
        403,
      );
      await fund(guest.id, shopPrice("hornDuck"));
      await buy("hornDuck", guest.token);
      const response = await post("/api/shop/equip", { item: "hornDuck" }, guest.token);
      expect(response.statusCode).toBe(200);
      expect(response.json().cosmetics).toEqual({ horn: "hornDuck" });
      const unequipped = await post("/api/shop/unequip", { kind: "horn" }, guest.token);
      expect(unequipped.json().cosmetics).toEqual({});
    });
  });

  describe("with a body-kit part", () => {
    it("fits it to the chosen car only", async () => {
      await own("hoodScoop");
      const response = await post("/api/shop/equip", { item: "hoodScoop", car: "cabbie" });
      expect(response.json().parts).toEqual({
        cabbie: { hood: "hoodScoop" },
        roadster: {},
        hatch: {},
        float: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      });
      expect(response.json().cosmetics).toEqual({});
    });

    it("joins the style in the cab loadout", async () => {
      await own("hoodScoop", "paintRacingGreen");
      await post("/api/shop/equip", { item: "hoodScoop", car: "cabbie" });
      await post("/api/shop/equip", { item: "paintRacingGreen" });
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

    it("refuses a car it doesn't fit", async () => {
      await own("hoodScoop");
      const response = await post("/api/shop/equip", { item: "hoodScoop", car: "roadster" });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "That part doesn't fit this car" });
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
  it("stores the plate in caps", async () => {
    const response = await post("/api/shop/plate", { plate: " cab 42 " });
    expect(response.statusCode).toBe(200);
    expect(response.json().plate).toBe("CAB 42");
    expect((await new LoadoutRepository(database.pool).load(userId, "hatch")).loadout.plate).toBe(
      "CAB 42",
    );
  });

  it("replaces an earlier plate", async () => {
    await post("/api/shop/plate", { plate: "FIRST" });
    expect((await post("/api/shop/plate", { plate: "SECOND" })).json().plate).toBe("SECOND");
  });

  it.each([
    ["a real plate format", "AB12 CDE"],
    ["one character", "X"],
    ["symbols", "CAB!"],
    ["a missing plate", undefined],
  ])("refuses %s", async (_case, plate) => {
    expect((await post("/api/shop/plate", { plate })).statusCode).toBe(400);
  });

  describe("with a guest", () => {
    it("stores the guest's plate", async () => {
      const guest = await guestToken();
      expect((await post("/api/shop/plate", { plate: "CAB 1" }, guest.token)).json().plate).toBe(
        "CAB 1",
      );
      expect((await post("/api/shop/plate", { plate: "X" }, guest.token)).statusCode).toBe(400);
    });
  });
});

describe("persona items in the shop", () => {
  it("sells one variant only", async () => {
    await fund(userId, 1000);
    const response = await buy("top_blazer_gold");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      balance: 1000 - shopPrice("top_blazer_gold"),
      owned: ["top_blazer_gold"],
    });
  });

  it("refuses a bare piece id", async () => {
    await fund(userId, 1000);
    const response = await buy("top_blazer");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Unknown item" });
  });

  it("refuses a free item", async () => {
    await fund(userId, 1000);
    const response = await buy("top_tshirt_white");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "That item is free." });
    expect(await new WalletRepository(database.pool).balance(userId)).toBe(1000);
  });

  it("refuses to equip an item", async () => {
    await own("top_hoodie_grey");
    const response = await post("/api/shop/equip", { item: "top_hoodie_grey" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Unknown item" });
  });

  it("refuses to unequip an item", async () => {
    await own("top_hoodie_grey");
    expect((await post("/api/shop/unequip", { item: "top_hoodie_grey" })).statusCode).toBe(400);
  });

  it("loads a loadout beside an owned item", async () => {
    await own("top_hoodie_grey", "hornDuck");
    await post("/api/shop/equip", { item: "hornDuck" });
    const { loadout, owned } = await new LoadoutRepository(database.pool).load(userId, "cabbie");
    expect(loadout.cosmetics).toEqual({ horn: "hornDuck" });
    expect(owned).toEqual(new Set(["top_hoodie_grey", "hornDuck"]));
  });
});

describe("PUT /api/persona", () => {
  const hoodie: Persona = {
    ...defaultPersona("female"),
    wear: { ...defaultPersona("female").wear, top: "top_hoodie_teal" },
  };
  const sanitised: Persona = {
    ...hoodie,
    wear: { ...hoodie.wear, top: defaultPersona("female").wear.top },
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
    const response = await put(encodePersona(hoodie));
    expect(response.statusCode).toBe(200);
    expect(await stored()).toBe(encodePersona(sanitised));
    expect(response.json().persona).toBe(encodePersona(sanitised));
  });

  it("keeps a bought item", async () => {
    await own("top_hoodie_teal");
    await put(encodePersona(hoodie));
    expect(await stored()).toBe(encodePersona(hoodie));
  });

  describe("with a beard", () => {
    const bearded = (body: Persona["body"]): Persona => ({
      ...defaultPersona(body),
      beardColor: 6,
      wear: { ...defaultPersona(body).wear, beard: "beard_short" },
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
    ["a version-2 string", "2m2100000100000201010000"],
    ["a missing persona", undefined],
    ["a number", 42],
  ])("refuses %s", async (_case, persona) => {
    expect((await put(persona)).statusCode).toBe(400);
    expect(await stored()).toBeUndefined();
  });

  describe("with a guest", () => {
    it("stores the guest's sanitised persona", async () => {
      const guest = await guestToken();
      const response = await put(encodePersona(hoodie), guest.token);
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
    await post("/api/shop/equip", { item: "hornDuck" });
  });

  it("removes a tuning part from a car slot", async () => {
    const response = await post("/api/shop/unequip", { slot: "engine", car: "cabbie" });
    expect(response.statusCode).toBe(200);
    expect(response.json().tuning.cabbie).toEqual({});
  });

  it("removes a cosmetic kind", async () => {
    const response = await post("/api/shop/unequip", { kind: "horn" });
    expect(response.json().cosmetics).toEqual({});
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
      "INSERT INTO equipped_cosmetics (owner_id, kind, item) VALUES ($1, 'paint', 'top_hoodie_teal')",
      [userId],
    );
    expect((await repository().load(userId, "cabbie")).loadout.cosmetics).toEqual({});
  });

  it("loads a guest's own loadout", async () => {
    await database.pool.query(
      "INSERT INTO equipped_cosmetics (owner_id, kind, item) VALUES ('guest-1', 'horn', 'hornDuck')",
    );
    await database.pool.query(
      "INSERT INTO inventory (owner_id, item) VALUES ('guest-1', 'pickup')",
    );
    expect(await repository().load("guest-1", "cabbie")).toEqual({
      loadout: { tuning: {}, cosmetics: { horn: "hornDuck" } },
      owned: new Set(["pickup"]),
    });
  });

  it("drops items that are no longer sold", async () => {
    await database.pool.query(
      `INSERT INTO equipped_tuning (owner_id, car, slot, item) VALUES ($1, 'cabbie', 'engine', 'warpDrive'),
         ($1, 'cabbie', 'tyres', 'torqueCam')`,
      [userId],
    );
    await database.pool.query(
      "INSERT INTO equipped_cosmetics (owner_id, kind, item) VALUES ($1, 'paint', 'hornDuck')",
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
