import { PMREMGenerator, type Scene, type WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export function applyStudioEnvironment(
  renderer: WebGLRenderer,
  scene: Scene,
  intensity: number,
): void {
  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = generator.fromScene(room, 0.04).texture;
  scene.environmentIntensity = intensity;
  room.dispose();
  generator.dispose();
}
