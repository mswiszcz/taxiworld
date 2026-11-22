import { Vector3 } from "three";

export function toScene(x: number, y: number, height = 0, target = new Vector3()): Vector3 {
  return target.set(x, height, -y);
}
