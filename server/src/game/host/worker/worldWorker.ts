import { parentPort, workerData } from "node:worker_threads";
import type { WorkerInit } from "../protocol.ts";
import { runWorldWorker } from "./runWorldWorker.ts";

runWorldWorker(parentPort!, workerData as WorkerInit);
