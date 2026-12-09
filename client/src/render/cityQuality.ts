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
      trim_portico: 80,
      trim_modillions: 40,
      balcony_slab: 80,
      balcony_rail: 60,
      balcony_corbel: 60,
      balcony_parapet: 80,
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
      trims: false,
      pilasters: false,
      gableCopings: false,
      parapet: "band",
    },
    density: 0.6,
    piers: 2,
    scatterRadius: 240,
    treeLodDistance: 35,
    trimReach: {
      trim_portico: 45,
      trim_modillions: 25,
      balcony_slab: 45,
      balcony_rail: 35,
      balcony_corbel: 35,
      balcony_parapet: 45,
    },
    outskirts: 450,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 120 },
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
      trims: false,
      pilasters: false,
      gableCopings: false,
      parapet: "flat",
    },
    density: 0.35,
    piers: 2,
    scatterRadius: 170,
    treeLodDistance: 20,
    trimReach: {
      trim_portico: 0,
      trim_modillions: 0,
      balcony_slab: 0,
      balcony_rail: 0,
      balcony_corbel: 0,
      balcony_parapet: 0,
    },
    outskirts: 300,
    outskirtRoofs: {
      detail: { cornices: true, roofShapes: false, roofDetail: false, chimneys: 0 },
      reach: 120,
    },
    ambience: { boats: 3, flocks: 2 },
  },
};
