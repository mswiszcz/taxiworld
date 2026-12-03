import type { LatLon } from "@taxiworld/shared";

export type Tags = Record<string, string>;

export interface Bounds {
  minlat: number;
  minlon: number;
  maxlat: number;
  maxlon: number;
}

export interface OsmNode extends LatLon {
  type: "node";
  id: number;
  tags?: Tags;
}

export interface OsmWay {
  type: "way";
  id: number;
  tags?: Tags;
  bounds: Bounds;
  geometry: (LatLon | null)[];
}

export interface OsmMember {
  type: "node" | "way" | "relation";
  ref: number;
  role: string;
  geometry?: (LatLon | null)[];
}

export interface OsmRelation {
  type: "relation";
  id: number;
  tags?: Tags;
  bounds: Bounds;
  members: OsmMember[];
}

export type OsmElement = OsmNode | OsmWay | OsmRelation;
