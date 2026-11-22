import { CAR_IDS, CARS, type CarSpec } from "@taxiworld/shared";

export interface CarStats {
  speed: number;
  acceleration: number;
  handling: number;
}

function handlingScore(spec: CarSpec): number {
  return spec.turnRate * spec.grip;
}

const best = {
  speed: Math.max(...CAR_IDS.map((id) => CARS[id].maxSpeed)),
  acceleration: Math.max(...CAR_IDS.map((id) => CARS[id].acceleration)),
  handling: Math.max(...CAR_IDS.map((id) => handlingScore(CARS[id]))),
};

export function carStats(spec: CarSpec): CarStats {
  return {
    speed: spec.maxSpeed / best.speed,
    acceleration: spec.acceleration / best.acceleration,
    handling: handlingScore(spec) / best.handling,
  };
}
