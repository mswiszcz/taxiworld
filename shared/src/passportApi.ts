import type { CityId } from "./constants.ts";

export interface PassportStamp {
  landmark: string;
  name: string;
  /** null = not stamped */
  gold: boolean | null;
}

export interface PassportResponse {
  city: CityId;
  total: number;
  stamps: PassportStamp[];
}
