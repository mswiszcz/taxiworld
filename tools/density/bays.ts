import {
  BayIndex,
  frameBays,
  wallBays,
  type FrameBays,
} from "../../client/src/dev/density/bays.ts";
import { samplePoses } from "../../client/src/dev/density/poses.ts";
import { Occluders, chaseView } from "../../client/src/dev/density/view.ts";
import { BASE_FOV } from "../../client/src/render/chaseCamera.ts";
import { CITY_QUALITY } from "../../client/src/render/cityQuality.ts";
import { drawStreets, loadScene } from "../../client/src/render/buildings/checkCity.ts";

const RUN_GOAL = 5;
const COLOUR_GOAL = 3;
const WORST = 2;
const MIN_BAYS = 4;

const [profileArg = "desktop", stepArg = "30"] = process.argv.slice(2);
if (!(profileArg in CITY_QUALITY)) {
  console.error("usage: npm run density:bays -- [desktop|phone|low] [metres between poses]");
  process.exit(1);
}
const profile = profileArg as keyof typeof CITY_QUALITY;

const scene = loadScene("london");
const { pieces } = drawStreets(scene, profile);
const index = new BayIndex(
  pieces.flatMap(({ kind, geometry }) => (kind === "body" ? wallBays(geometry) : [])),
);
const occluders = new Occluders(scene.city.buildings.map((building) => building.footprint));
const poses = samplePoses(scene.city.roads, Number(stepArg));
const frames = poses.map((pose): [typeof pose, FrameBays] => [
  pose,
  frameBays(chaseView(pose), occluders, index),
]);

const counted = frames.filter(([, { bays }]) => bays >= MIN_BAYS);
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const at = (values: number[], share: number) =>
  values[Math.min(values.length - 1, Math.floor(values.length * share))]!;
const percent = (share: number) => `${(share * 100).toFixed(1)} %`;
const runs = sorted(counted.map(([, { run }]) => run));
const colours = sorted(counted.map(([, frame]) => frame.colours));
const share = (test: (frame: FrameBays) => boolean) =>
  counted.filter(([, frame]) => test(frame)).length / counted.length;

console.log(`london ${profile}: ${frames.length} close-chase poses every ${stepArg} m`);
console.log(
  `${counted.length} frames with at least ${MIN_BAYS} bays in view; ${frames.length - counted.length} left out`,
);
console.log(
  `identical bays in a row: median ${at(runs, 0.5)}, p90 ${at(runs, 0.9)}, max ${runs.at(-1)}; frames with <= ${RUN_GOAL}: ${percent(share(({ run }) => run <= RUN_GOAL))}`,
);
console.log(
  `building colours: median ${at(colours, 0.5)}, p10 ${at(colours, 0.1)}; frames with >= ${COLOUR_GOAL}: ${percent(share((frame) => frame.colours >= COLOUR_GOAL))}`,
);
const degrees = (radians: number) => ((radians * 180) / Math.PI).toFixed(0);
const views = [...frames]
  .sort(([, a], [, b]) => b.run - a.run)
  .slice(0, WORST)
  .map(([pose, { run }], k) => {
    const { eye, forward } = chaseView(pose);
    return `run${k + 1}-${run}:${eye[0].toFixed(1)}/${eye[1].toFixed(1)}/${eye[2].toFixed(1)}/${degrees(pose.heading)}/${degrees(Math.asin(forward[2]))}/${BASE_FOV}`;
  });
console.log(`--views "${views.join(";")}"`);
