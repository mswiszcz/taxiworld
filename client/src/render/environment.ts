import {
  BackSide,
  BufferAttribute,
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type WebGLRenderer,
} from "three";

export interface SkyPalette {
  top: Color;
  horizon: Color;
  ground: Color;
}

export const SKY_CURVE = 0.45;
const GROUND_FADE = 0.12;

export function outdoorSky(): SkyPalette {
  return {
    top: new Color("#1463E6"),
    horizon: new Color("#8DCBF6"),
    ground: new Color("#6E6052"),
  };
}

export function skyColorAt(up: number, palette: SkyPalette, target: Color): Color {
  if (up >= 0) return target.lerpColors(palette.horizon, palette.top, up ** SKY_CURVE);
  return target.lerpColors(palette.horizon, palette.ground, Math.min(1, -up / GROUND_FADE));
}

function skyMesh(palette: SkyPalette): Mesh<SphereGeometry, MeshBasicMaterial> {
  const geometry = new SphereGeometry(1, 32, 16);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    skyColorAt(position.getY(i), palette, color).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide }));
}

export function applySkyEnvironment(
  renderer: WebGLRenderer,
  scene: Scene,
  palette: SkyPalette,
  intensity: number,
): void {
  const generator = new PMREMGenerator(renderer);
  const sky = skyMesh(palette);
  scene.environment = generator.fromScene(new Scene().add(sky), 0, 0.1, 10).texture;
  scene.environmentIntensity = intensity;
  sky.geometry.dispose();
  sky.material.dispose();
  generator.dispose();
}
