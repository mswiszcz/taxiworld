import { it } from "vitest";
import { CollisionWorld, pointInPolygon } from "@taxiworld/shared";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { ShutZones } from "./eventLayout.ts";
import { LONDON_LANDMARKS, planLandmarks } from "./landmarks.ts";
import { placeStreetLife } from "./streetPlacement.ts";
import { PropGrid } from "./propHits.ts";
import { CROWD_LIMIT, CROWD_RADIUS, CrowdSpots, LANE_CLEARANCE, NEAR_DISTANCE, PEOPLE_LIMIT } from "./crowd.ts";
import { ParkCrowd } from "./parkCrowd.ts";

it("measures", () => {
  const { city, surface } = loadScene("london");
  const world = new CollisionWorld(city);
  const geometry = buildCityGeometry(city, { ...surface, waterfront: world.waterfront });
  const plan = planLandmarks(city, LONDON_LANDMARKS, surface.surfaceHeight);
  const parks = city.areas.filter((a) => a.kind === "park");
  const inPark = (x: number, y: number) => parks.some((p) => pointInPolygon(x, y, p.polygon));
  const parkArea = (poly: [number, number][]) => Math.abs(poly.reduce((s, [a, b], i) => { const [d, e] = poly[(i + 1) % poly.length]!; return s + a * e - d * b; }, 0)) / 2;
  const sorted = [...parks].sort((a, b) => parkArea(b.polygon) - parkArea(a.polygon));
  const landPoint = (poly: [number, number][]) => {
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    let best: [number, number] = [cx, cy]; let bd = Infinity;
    for (let dx = -200; dx <= 200; dx += 5) for (let dy = -200; dy <= 200; dy += 5) {
      const x = cx + dx, y = cy + dy;
      if (!pointInPolygon(x, y, poly) || world.isInWater(x, y) || world.isBlocked(x, y, 15)) continue;
      const d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = [x, y]; }
    }
    return best;
  };
  const small = sorted.find((p) => parkArea(p.polygon) < 9000 && parkArea(p.polygon) > 4000)!;
  const views: Record<string, [number, number]> = {
    bigPark: landPoint(sorted[0]!.polygon),
    smallSquare: landPoint(small.polygon),
    busyStreet: [0, 0],
  };
  const totalPark = parks.reduce((s, p) => s + parkArea(p.polygon), 0);
  for (const quality of ["desktop", "phone", "low"] as const) {
    const items = placeStreetLife(city, plan, world, new ShutZones([]), geometry, CITY_QUALITY[quality].density, true);
    const grid = new PropGrid(items, () => 0, () => 1);
    const crowd = new CrowdSpots(city.roads, {
      isFree: (x, y) => !world.isBlocked(x, y, LANE_CLEARANCE) && !world.isInWater(x, y),
      isObstructed: (x, y) => world.hitsProp(x, y, LANE_CLEARANCE) || grid.blocks(x, y, LANE_CLEARANCE),
      heightAt: (x, y) => world.groundHeight(x, y),
    });
    const parkCrowd = new ParkCrowd(city.areas, items, {
      isFree: (x, y) => !world.isBlocked(x, y, LANE_CLEARANCE) && !world.isInWater(x, y),
      isObstructed: (x, y) => world.hitsProp(x, y, LANE_CLEARANCE) || grid.blocks(x, y, LANE_CLEARANCE),
      onRoad: (x, y) => crowd.onRoad(x, y),
    });
    if (quality === "desktop") {
      for (const i of items.filter((i) => Math.hypot(i.position[0] + 628, i.position[1] + 366) < 12)) console.log("ITEM", i.kind, i.position, i.heading.toFixed(3));
      for (const p of parkCrowd.near(-628, -366, 12, 100, 12)) console.log("PERSON", p.activity, p.x.toFixed(2), p.y.toFixed(2), p.yaw.toFixed(3));
      let best = 0;
      for (const road of city.roads.filter((r) => r.kind === "major")) {
        for (const [x, y] of road.points) {
          const n = crowd.near(x, y, CROWD_RADIUS, 9999).reduce((s, sp) => s + sp.members.length, 0);
          if (n > best) { best = n; views.busyStreet = [x, y]; }
        }
      }
    }
    const everyone = crowd.near(0, 0, 5000, 1e9);
    const parkEveryone = parkCrowd.near(0, 0, 5000, 1e9, 0).length;
    console.log(`${quality} city parks: park people=${parkEveryone} per1000m2=${(parkEveryone / totalPark * 1000).toFixed(3)}`);
    const inParks = everyone.filter((s) => inPark(s.x, s.y)).reduce((t, s) => t + s.members.length, 0);
    console.log(`${quality} city: street people=${everyone.reduce((t, s) => t + s.members.length, 0)} inParks=${inParks} per1000m2=${(inParks / totalPark * 1000).toFixed(3)} parkBenches=${items.filter((i) => i.kind === "bench" && inPark(i.position[0], i.position[1])).length}`);
    for (const [name, [x, y]] of Object.entries(views)) {
      const all = crowd.near(x, y, CROWD_RADIUS, 9999);
      const capped = crowd.near(x, y, CROWD_RADIUS, CROWD_LIMIT);
      const people = (s: typeof all) => s.reduce((t, sp) => t + sp.members.length, 0);
      const near = capped.filter((s) => Math.hypot(s.x - x, s.y - y) <= NEAR_DISTANCE);
      const parkPeople = people(all.filter((s) => inPark(s.x, s.y)));
      const benches = items.filter((i) => i.kind === "bench" && Math.hypot(i.position[0] - x, i.position[1] - y) <= CROWD_RADIUS && inPark(i.position[0], i.position[1])).length;
      const uncappedPark = parkCrowd.near(x, y, CROWD_RADIUS, 1e9, 0).length;
      const park = [...parkCrowd.near(x, y, CROWD_RADIUS, PEOPLE_LIMIT - people(capped), 0)];
      const parkNear = park.filter((p) => Math.hypot(p.x - x, p.y - y) <= NEAR_DISTANCE).length;
      const mix: Record<string, number> = {};
      for (const p of park) mix[p.activity] = (mix[p.activity] ?? 0) + 1;
      console.log(`${quality} ${name} PARK uncapped=${uncappedPark} drawn=${park.length} near=${parkNear} far=${park.length - parkNear} total=${people(capped) + park.length} mix=${JSON.stringify(mix)}`);
      console.log(`${quality} ${name} @${x.toFixed(0)},${y.toFixed(0)} uncapped=${people(all)} drawn=${people(capped)} near=${people(near)} far=${people(capped) - people(near)} inPark=${parkPeople} parkBenches=${benches}`);
    }
  }
}, 600_000);
