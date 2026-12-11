import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CHAOS_ORB_KINDS,
  PERSONA_BODIES,
  PERSONA_ITEMS,
  PERSONA_ITEM_IDS,
  SCATTER_KINDS,
} from "@taxiworld/shared";
import { TRIM_PIECES } from "../../render/buildings/decor/streetTrims.ts";
import { CITY_MODELS } from "../../render/cityView.ts";
import { CLOSURE_MODELS } from "../../render/closures.ts";
import { SPECIES } from "../../render/fauna/budget.ts";
import { GARAGE_ITEMS } from "../../render/garageSet.ts";
import { CAR_MODEL_FILES, CROWD_ANIMS, CROWD_PARTS } from "../../render/models/library.ts";
import { TRAFFIC_VARIANTS } from "../../render/models/traffic.ts";
import { bodyFile, pieceFile } from "../../render/persona/kit.ts";
import { FAR_LOD_KINDS, farModelName } from "../../render/scatter.ts";
import { SIGNAL_LAMPS } from "../../render/signals.ts";
import { SMASHABLE_MODELS } from "../../render/smashables.ts";
import {
  CATALOG_BY_ID,
  MODEL_CATEGORIES,
  MODEL_CATALOG,
  USED_GLB_FILES,
  buildViewerSearch,
  filterCatalog,
  parseViewerParams,
} from "./catalog.ts";

const MODELS_DIR = fileURLToPath(new URL("../../../public/models", import.meta.url));

describe("modelViewer catalog", () => {
  it("assigns unique IDs, valid categories, and non-empty labels/glbs", () => {
    const validCategories = new Set(MODEL_CATEGORIES.map((c) => c.id));
    expect(CATALOG_BY_ID.size).toBe(MODEL_CATALOG.length);
    for (const entry of MODEL_CATALOG) {
      expect(validCategories.has(entry.category)).toBe(true);
      expect(entry.label.length).toBeGreaterThan(0);
      expect(entry.glb.length).toBeGreaterThan(0);
    }
  });

  it("covers every runtime model registry used in the game", () => {
    for (const car of CAR_MODEL_FILES) {
      expect(CATALOG_BY_ID.has(`cab:${car}`)).toBe(true);
    }
    for (const variant of TRAFFIC_VARIANTS) {
      expect(CATALOG_BY_ID.has(`traffic:${variant}`)).toBe(true);
    }
    for (const species of SPECIES) {
      expect(CATALOG_BY_ID.has(`animal:${species}`)).toBe(true);
    }
    for (const model of CITY_MODELS) {
      expect(USED_GLB_FILES.has(model)).toBe(true);
    }
    for (const kind of SCATTER_KINDS) {
      expect(CATALOG_BY_ID.has(`prop:${kind}`)).toBe(true);
    }
    for (const kind of FAR_LOD_KINDS) {
      expect(CATALOG_BY_ID.has(`prop:${farModelName(kind)}`)).toBe(true);
    }
    for (const lamp of Object.values(SIGNAL_LAMPS)) {
      expect(CATALOG_BY_ID.has(`prop:${lamp}`)).toBe(true);
    }
    for (const smash of Object.values(SMASHABLE_MODELS)) {
      expect(CATALOG_BY_ID.has(`prop:${smash.model}`)).toBe(true);
    }
    for (const closure of CLOSURE_MODELS) {
      expect(CATALOG_BY_ID.has(`prop:${closure}`)).toBe(true);
    }
    for (const piece of TRIM_PIECES) {
      expect(CATALOG_BY_ID.has(`trim:${piece}`)).toBe(true);
    }
    for (const part of CROWD_PARTS) {
      expect(CATALOG_BY_ID.has(`crowd:${part}`)).toBe(true);
      expect(CATALOG_BY_ID.has(`crowd:${part}_far`)).toBe(true);
    }
    for (const body of PERSONA_BODIES) {
      expect(CATALOG_BY_ID.has(`persona:${bodyFile(body)}`)).toBe(true);
    }
    for (const itemId of PERSONA_ITEM_IDS) {
      expect(CATALOG_BY_ID.has(`persona:${pieceFile(itemId, "male")}`)).toBe(true);
      if (PERSONA_ITEMS[itemId].slot !== "beard") {
        expect(CATALOG_BY_ID.has(`persona:${pieceFile(itemId, "female")}`)).toBe(true);
      }
    }
    for (const item of [...Object.keys(GARAGE_ITEMS), "strip_light", "wall_lamp"]) {
      expect(CATALOG_BY_ID.has(`garage:${item}`)).toBe(true);
    }
    for (const orb of CHAOS_ORB_KINDS) {
      expect(CATALOG_BY_ID.has(`orb:${orb}`)).toBe(true);
    }
  });

  it("matches every visual GLB on disk in client/public/models", () => {
    const diskGlbs = new Set(
      readdirSync(MODELS_DIR)
        .filter((file) => file.endsWith(".glb"))
        .map((file) => file.slice(0, -4)),
    );

    for (const used of USED_GLB_FILES) {
      expect(diskGlbs.has(used)).toBe(true);
    }

    const uncovered = [...diskGlbs].filter(
      (name) => name !== CROWD_ANIMS && !USED_GLB_FILES.has(name),
    );
    expect(uncovered).toEqual([]);
  });

  it("filters entries by category, search query, and far LOD flag", () => {
    const nearOnly = filterCatalog(MODEL_CATALOG, {
      query: "",
      category: "all",
      showFarLod: false,
    });
    expect(nearOnly.every((e) => e.lod !== "far")).toBe(true);

    const withFar = filterCatalog(MODEL_CATALOG, {
      query: "tree_round_far",
      category: "props",
      showFarLod: true,
    });
    expect(withFar.map((e) => e.id)).toEqual(["prop:tree_round_far"]);

    const taxi = filterCatalog(MODEL_CATALOG, {
      query: "hackney",
      category: "cabs",
      showFarLod: false,
    });
    expect(taxi.map((e) => e.id)).toEqual(["cab:cabbie"]);
  });

  it("round-trips URL params and ignores invalid entries", () => {
    const query = buildViewerSearch({
      modelId: "animal:fox",
      category: "animals",
      raw: true,
      showFarLod: true,
    });
    expect(parseViewerParams(query)).toEqual({
      modelId: "animal:fox",
      category: "animals",
      raw: true,
      showFarLod: true,
    });

    expect(parseViewerParams("?model=prop:tree_round_far")).toEqual({
      modelId: "prop:tree_round_far",
      category: "all",
      raw: false,
      showFarLod: true,
    });

    expect(parseViewerParams("?model=missing&category=bogus")).toEqual({
      category: "all",
      raw: false,
      showFarLod: false,
    });
  });
});
