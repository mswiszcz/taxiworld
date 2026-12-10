import type { AmbienceOptions } from "./ambience.ts";
import { FULL_DETAIL, type CityDetail } from "./cityGeometry.ts";
import type { QualityProfile } from "./quality.ts";
import type { OutskirtRoofs } from "./skyline.ts";
import type { TrimPiece } from "./buildings/decor/streetTrims.ts";

export interface CityQuality {
  detail: CityDetail;
  density: number;
  piers: number;
  scatterRadius: number;
  treeLodDistance: number;
  trimReach: Record<TrimPiece, number>;
  outskirts: number;
  outskirtRoofs: OutskirtRoofs;
  ambience: Omit<AmbienceOptions, "horizon">;
}

const SHAPED_ROOFS = { cornices: true, roofShapes: true, roofDetail: false, chimneys: 0 };

export const CITY_QUALITY: Record<QualityProfile["name"], CityQuality> = {
  desktop: {
    detail: { ...FULL_DETAIL, ledges: "alternate", chimneys: 0.5 },
    density: 1,
    piers: 3,
    scatterRadius: 300,
    treeLodDistance: 80,
    trimReach: {
      trim_portico: 75,
      trim_modillions: 0,
      balcony_slab: 65,
      balcony_rail: 42,
      balcony_corbel: 0,
      balcony_parapet: 65,
      trim_shop_cafe: 62,
      trim_shop_bakery: 62,
      trim_shop_bistro: 62,
      trim_shop_pub: 62,
    },
    outskirts: 650,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 250 },
    ambience: { boats: 6, flocks: 5 },
  },
  phone: {
    detail: {
      cornices: true,
      ledges: "shelf",
      roofDetail: false,
      chimneys: 0,
      dormers: true,
      projections: "few",
      roadSpan: 3.5,
      waterfront: "full",
      trims: true,
      pilasters: false,
      gableCopings: false,
      parapet: "band",
    },
    density: 0.6,
    piers: 2,
    scatterRadius: 170,
    treeLodDistance: 35,
    trimReach: {
      trim_portico: 42,
      trim_modillions: 0,
      balcony_slab: 40,
      balcony_rail: 28,
      balcony_corbel: 0,
      balcony_parapet: 40,
      trim_shop_cafe: 38,
      trim_shop_bakery: 38,
      trim_shop_bistro: 38,
      trim_shop_pub: 38,
    },
    outskirts: 280,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 0 },
    ambience: { boats: 4, flocks: 3 },
  },
  low: {
    detail: {
      cornices: false,
      ledges: "shelf",
      roofDetail: false,
      chimneys: 0,
      dormers: false,
      projections: "none",
      roadSpan: 5,
      waterfront: "plain",
      trims: true,
      pilasters: false,
      gableCopings: false,
      parapet: "flat",
    },
    density: 0.35,
    piers: 2,
    scatterRadius: 120,
    treeLodDistance: 20,
    trimReach: {
      trim_portico: 0,
      trim_modillions: 0,
      balcony_slab: 0,
      balcony_rail: 0,
      balcony_corbel: 0,
      balcony_parapet: 0,
      trim_shop_cafe: 30,
      trim_shop_bakery: 30,
      trim_shop_bistro: 30,
      trim_shop_pub: 30,
    },
    outskirts: 180,
    outskirtRoofs: {
      detail: { cornices: false, roofShapes: false, roofDetail: false, chimneys: 0 },
      reach: 0,
    },
    ambience: { boats: 3, flocks: 2 },
  },
};
