import type { AmbienceOptions } from "./ambience.ts";
import { FULL_DETAIL, type CityDetail } from "./cityGeometry.ts";
import type { QualityProfile } from "./quality.ts";
import type { OutskirtRoofs } from "./skyline.ts";

export interface CityQuality {
  detail: CityDetail;
  density: number;
  piers: number;
  scatterRadius: number;
  outskirts: number;
  outskirtRoofs: OutskirtRoofs;
  ambience: Omit<AmbienceOptions, "horizon">;
}

const SHAPED_ROOFS = { cornices: true, roofShapes: true, roofDetail: false };

export const CITY_QUALITY: Record<QualityProfile["name"], CityQuality> = {
  desktop: {
    detail: FULL_DETAIL,
    density: 1,
    piers: 3,
    scatterRadius: 300,
    outskirts: 650,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 250 },
    ambience: { boats: 6, flocks: 5 },
  },
  phone: {
    detail: {
      cornices: true,
      awnings: true,
      roofDetail: false,
      roadSpan: 3.5,
      waterfront: "full",
    },
    density: 0.6,
    piers: 2,
    scatterRadius: 240,
    outskirts: 450,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 120 },
    ambience: { boats: 4, flocks: 3 },
  },
  low: {
    detail: {
      cornices: false,
      awnings: false,
      roofDetail: false,
      roadSpan: 5,
      waterfront: "plain",
    },
    density: 0.35,
    piers: 2,
    scatterRadius: 170,
    outskirts: 300,
    outskirtRoofs: {
      detail: { cornices: true, roofShapes: false, roofDetail: false },
      reach: 120,
    },
    ambience: { boats: 3, flocks: 2 },
  },
};
