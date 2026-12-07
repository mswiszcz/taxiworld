import { describe, expect, it } from "vitest";
import {
  CollisionWorld,
  LANDMARK_VIEWPOINTS,
  RoadGraph,
  VIEWPOINT_ROUTE,
  dropoffPoints,
  passesFacing,
  projectLatLon,
  viewpointApproaches,
} from "@taxiworld/shared";
import { loadScene } from "../render/buildings/checkCity.ts";
import { planRoute } from "./navigation.ts";

const { city } = loadScene("london");
const world = new CollisionWorld(city);
const graph = new RoadGraph(
  city.roads,
  (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
);
const dropoffs = dropoffPoints(city, world, graph);

describe.each(LANDMARK_VIEWPOINTS.london!.map((viewpoint) => [viewpoint.landmark, viewpoint]))(
  "the %s viewpoint",
  (_, viewpoint) => {
    const at = projectLatLon(city.origin, viewpoint.at);
    const [approach] = viewpointApproaches(city, graph, dropoffs, [viewpoint]);

    it("has an approach stop", () => {
      expect(approach).toBeDefined();
    });

    it("leads in from 120 to 250 m back", () => {
      const lead = planRoute(
        graph,
        city.spawnPoints[approach!.stop]!,
        { position: at, landmark: city.landmarks[approach!.landmark]! },
        0,
      );
      const length = lead!.lengths.at(-1)!;
      expect(length).toBeGreaterThanOrEqual(VIEWPOINT_ROUTE.minLead);
      expect(length).toBeLessThanOrEqual(VIEWPOINT_ROUTE.maxLead);
    });

    it("routes past it facing the landmark", () => {
      const route = planRoute(
        graph,
        city.spawnPoints[approach!.stop]!,
        { position: dropoffs[approach!.landmark]!, landmark: city.landmarks[approach!.landmark]! },
        0,
      );
      expect(passesFacing(route!.points, at, viewpoint.heading)).toBe(true);
    });
  },
);
