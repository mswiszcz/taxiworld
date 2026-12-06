import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { pickCityEvents, type CityData } from "@taxiworld/shared";
import type { PickRequest } from "./eventsHelper.ts";

const { directory, id, day } = workerData as PickRequest;
const city = JSON.parse(await readFile(join(directory, `${id}.json`), "utf8")) as CityData;
parentPort!.postMessage(pickCityEvents(city, day));
