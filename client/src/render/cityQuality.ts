import type { AmbienceOptions } from "./ambience.ts";
import { FULL_DETAIL, type CityDetail } from "./cityGeometry.ts";
import type { QualityProfile } from "./quality.ts";
import type { OutskirtRoofs } from "./skyline.ts";

export interface CityQuality {
  detail: CityDetail;
  density: number;
  scatterRadius: number;
  treeLodDistance: number;
  outskirts: number;
  outskirtRoofs: OutskirtRoofs;
  ambience: Omit<AmbienceOptions, "horizon">;
}

const SHAPED_ROOFS = { cornices: true, roofShapes: true, roofDetail: false };

export const CITY_QUALITY: Record<QualityProfile["name"], CityQuality> = {
  desktop: {
    detail: FULL_DETAIL,
    density: 1,
    scatterRadius: 300,
    treeLodDistance: 80,
    outskirts: 650,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 250 },
    ambience: { boats: 6, flocks: 5 },
  },
  phone: {
    detail: {
      cornices: true,
      ledges: "alternate",
      awnings: true,
      roofDetail: false,
      roofKit: { chimneys: 0.4, pots: 0, units: 0.2 },
      roadSpan: 3.5,
    },
    density: 0.6,
    scatterRadius: 240,
    treeLodDistance: 50,
    outskirts: 450,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 120 },
    ambience: { boats: 4, flocks: 3 },
  },
  low: {
    detail: {
      cornices: false,
      ledges: "shelf",
      awnings: false,
      roofDetail: false,
      roofKit: { chimneys: 0, pots: 0, units: 0 },
      roadSpan: 5,
    },
    density: 0.35,
    scatterRadius: 170,
    treeLodDistance: 30,
    outskirts: 300,
    outskirtRoofs: {
      detail: { cornices: true, roofShapes: false, roofDetail: false },
      reach: 120,
    },
    ambience: { boats: 3, flocks: 2 },
  },
};
