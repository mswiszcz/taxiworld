import {
  CollisionWorld,
  TICK_DT,
  TRAFFIC_MAX_CARS,
  isBlockade,
  mulberry32,
} from "@taxiworld/shared";
import { RoadNetwork } from "../../server/src/game/roadNetwork.ts";
import { Traffic } from "../../server/src/game/traffic.ts";
import { PointIndex, countVisible, type Sited } from "../../client/src/dev/density/count.ts";
import { samplePoses } from "../../client/src/dev/density/poses.ts";
import { SHARE_GOAL, TARGETS, shares, type Counts } from "../../client/src/dev/density/targets.ts";
import {
  Occluders,
  VIEW_RANGE,
  chaseView,
  type CabPose,
} from "../../client/src/dev/density/view.ts";
import { BASE_FOV } from "../../client/src/render/chaseCamera.ts";
import { buildCityGeometry } from "../../client/src/render/cityGeometry.ts";
import { CITY_QUALITY } from "../../client/src/render/cityQuality.ts";
import {
  CROWD_LIMIT,
  CROWD_RADIUS,
  CrowdSpots,
  LANE_CLEARANCE,
} from "../../client/src/render/crowd.ts";
import { ShutZones } from "../../client/src/render/eventLayout.ts";
import { LONDON_LANDMARKS, planLandmarks } from "../../client/src/render/landmarks.ts";
import { loadScene } from "../../client/src/render/buildings/checkCity.ts";
import { PropGrid } from "../../client/src/render/propHits.ts";
import { RoadSink } from "../../client/src/render/roadSink.ts";
import { placeStreetLife } from "../../client/src/render/streetPlacement.ts";
import { instanceSize } from "../../client/src/render/vegetation.ts";

const ACCENT_KINDS: ReadonlySet<string> = new Set([
  "flower_cart",
  "phone_box",
  "post_box",
  "banner_pole",
  "bus_stop",
  "cafe_set",
  "a_board",
  "flower_planter",
]);
const PERSON_HEIGHT = 1;
const TREE_HEIGHT = 3;
const CAR_HEIGHT = 0.8;
const WARM_UP = 60;
const SNAPSHOT_GAP = 15;
const SNAPSHOTS = 8;
const SEED = 7;

const [profileArg = "desktop", stepArg = "30"] = process.argv.slice(2);
if (!(profileArg in CITY_QUALITY)) {
  console.error("usage: npm run density -- [desktop|phone|low] [metres between poses]");
  process.exit(1);
}
const profile = profileArg as keyof typeof CITY_QUALITY;
const step = Number(stepArg);

const scene = loadScene("london");
const { city, surface } = scene;
const world = new CollisionWorld(city);
const plan = planLandmarks(city, LONDON_LANDMARKS, surface.surfaceHeight);
const settings = CITY_QUALITY[profile];
const geometry = buildCityGeometry(city, surface, {
  hidden: plan.hidden,
  restyled: plan.restyled,
  cutouts: plan.cutouts,
  detail: settings.detail,
});
const items = placeStreetLife(
  city,
  plan,
  world,
  new ShutZones([]),
  geometry,
  settings.density,
  true,
);
const site = (x: number, y: number, z: number): Sited => ({ x, y, z });
const trees = new PointIndex(
  items
    .filter((item) => item.kind.startsWith("tree"))
    .map((item) => site(...item.position, TREE_HEIGHT)),
);
const accents = new PointIndex(
  items
    .filter((item) => ACCENT_KINDS.has(item.kind))
    .map((item) => site(...item.position, PERSON_HEIGHT)),
);
const props = new PropGrid(
  items,
  (x, y) => world.groundHeight(x, y),
  (index) => instanceSize(items[index]!.kind, ...items[index]!.position),
);
const asphalt = new RoadSink(geometry.roadMask);
const crowd = new CrowdSpots(city.roads, {
  isFree: (x, y) => !world.isBlocked(x, y, LANE_CLEARANCE) && !world.isInWater(x, y),
  isObstructed: (x, y) =>
    world.hitsProp(x, y, LANE_CLEARANCE) || props.blocks(x, y, LANE_CLEARANCE),
  heightAt: (x, y) => world.groundHeight(x, y),
  onAsphalt: (x, y) => asphalt.onAsphalt(x, y),
});
const occluders = new Occluders(city.buildings.map((building) => building.footprint));
const traffic = new Traffic(
  new RoadNetwork(city.roads, city.props.filter(isBlockade)),
  TRAFFIC_MAX_CARS,
  mulberry32(SEED),
  world,
);

const poses = samplePoses(city.roads, step);
const reach = VIEW_RANGE + 10;
const frames: Counts[] = [];
const staticShortfall = new Map<CabPose, number>();
const lack = (count: number, target: number) => Math.max(0, target - count);

for (let t = 0; t < WARM_UP; t += TICK_DT) traffic.step(TICK_DT);
for (let snapshot = 0; snapshot < SNAPSHOTS; snapshot++) {
  for (let t = 0; t < SNAPSHOT_GAP; t += TICK_DT) traffic.step(TICK_DT);
  const cars = new PointIndex(traffic.snapshot().map((car) => site(car.x, car.y, CAR_HEIGHT)));
  for (const pose of poses) {
    const view = chaseView(pose);
    const people = crowd
      .near(pose.x, pose.y, CROWD_RADIUS, CROWD_LIMIT)
      .flatMap((spot) => spot.members.map(() => site(spot.x, spot.y, PERSON_HEIGHT)));
    const counts: Counts = {
      people: countVisible(view, occluders, people),
      trees: countVisible(view, occluders, trees.near(pose.x, pose.y, reach)),
      vehicles: countVisible(view, occluders, cars.near(pose.x, pose.y, reach)),
      accents: countVisible(view, occluders, accents.near(pose.x, pose.y, reach)),
    };
    frames.push(counts);
    if (snapshot === 0) {
      staticShortfall.set(
        pose,
        lack(counts.people, TARGETS.people) +
          lack(counts.trees, TARGETS.trees) +
          lack(counts.accents, TARGETS.accents),
      );
    }
  }
}

const percent = (value: number) => `${(value * 100).toFixed(1)} %`;
const result = shares(frames);
const median = (key: keyof Counts) =>
  [...frames].map((frame) => frame[key]).sort((a, b) => a - b)[Math.floor(frames.length / 2)];
console.log(
  `london ${profile}: ${poses.length} poses every ${step} m x ${SNAPSHOTS} traffic snapshots = ${frames.length} frames`,
);
for (const key of Object.keys(TARGETS) as (keyof Counts)[]) {
  console.log(
    `${key.padEnd(9)} >= ${TARGETS[key]}: ${percent(result[key]).padStart(7)}  (median ${median(key)})`,
  );
}
const withoutVehicles = shares(frames.map((frame) => ({ ...frame, vehicles: TARGETS.vehicles })));
console.log(`all but vehicles: ${percent(withoutVehicles.all).padStart(7)}`);
console.log(`all      : ${percent(result.all).padStart(7)}  (goal ${percent(SHARE_GOAL)})`);

const ranked = [...staticShortfall].sort((a, b) => a[1] - b[1]);
const at = (share: number) =>
  ranked[Math.min(ranked.length - 1, Math.floor(ranked.length * share))];
const views = (
  [
    ["pass", at(0)],
    ["median", at(0.75)],
    ["fail", at(0.9)],
  ] as const
).flatMap(([label, entry]) => {
  if (!entry) return [];
  const [pose, shortfall] = entry;
  const { eye, forward } = chaseView(pose);
  const degrees = (radians: number) => ((radians * 180) / Math.PI).toFixed(0);
  const seen = frames[poses.indexOf(pose)]!;
  console.log(
    `${label}: ${seen.people} people, ${seen.trees} trees, ${seen.accents} accents (shortfall ${shortfall})`,
  );
  return `${label}:${eye[0].toFixed(1)}/${eye[1].toFixed(1)}/${eye[2].toFixed(1)}/${degrees(pose.heading)}/${degrees(Math.asin(forward[2]))}/${BASE_FOV}`;
});
console.log(`--views "${views.join(";")}"`);
