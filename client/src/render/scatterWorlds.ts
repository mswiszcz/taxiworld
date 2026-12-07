import type { ScatterCity, ScatterWorld } from "./scatter.ts";

export const emptyScatterCity: ScatterCity = {
  roads: [],
  areas: [],
  buildings: [],
  props: [],
  landmarks: [],
  spawnPoints: [],
};

export const openWorld: ScatterWorld = { isFree: () => true };
