import { CITIES, type CityId } from "@taxiworld/shared";
import { INVARIANTS, checkPieces } from "./check.ts";
import { PROFILES, cameraUrl, drawProfile, loadScene, type ProfileName } from "./checkCity.ts";

const WORST = 10;
const [id = "", profile = "", origin = "http://localhost:5173"] = process.argv.slice(2);

if (
  !(CITIES as readonly string[]).includes(id) ||
  !(PROFILES as readonly string[]).includes(profile)
) {
  console.error(
    `usage: npm run citycheck -- <${CITIES.join("|")}> <${PROFILES.join("|")}> [origin]`,
  );
  process.exit(1);
}

const scene = loadScene(id as CityId);
const input = drawProfile(scene, profile as ProfileName);
const defects = checkPieces(input);
for (const invariant of INVARIANTS) {
  const found = defects.filter((defect) => defect.invariant === invariant);
  console.log(`${invariant}: ${found.length}`);
  for (const { building, kind, at, detail } of found
    .sort((a, b) => b.size - a.size)
    .slice(0, WORST)) {
    const owner = building < scene.city.buildings.length ? "" : " (outskirt block)";
    console.log(
      `  building ${building}${owner} ${kind} at x ${at[0].toFixed(2)}, y ${at[1].toFixed(2)}, h ${at[2].toFixed(2)}: ${detail}`,
    );
    const ring = input.footprints[building] ?? [];
    console.log(
      `    ${origin}${cameraUrl(scene.surface, id as CityId, profile as ProfileName, ring, at)}`,
    );
  }
}
