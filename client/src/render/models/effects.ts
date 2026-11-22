import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  Group,
  SphereGeometry,
} from "three";
import { bakeGeometry, ball, box, paint } from "./parts.ts";

export function busGeometry(): BufferGeometry {
  const root = new Group();
  const red = paint("#c8102e", 0.45, 0.1);
  const glass = paint("#1e2a36", 0.2, 0.3);
  root.add(box([5.6, 1.5, 2.4], red, [0, 1.15, 0]));
  root.add(box([5.4, 0.55, 2.42], glass, [0, 1.6, 0]));
  root.add(box([5.6, 1.45, 2.4], red, [0, 2.65, 0]));
  root.add(box([5.4, 0.55, 2.42], glass, [0, 2.95, 0]));
  root.add(box([5.6, 0.12, 2.4], paint("#f4f1ea", 0.6), [0, 3.42, 0]));
  root.add(box([0.06, 0.4, 1.8], paint("#ffd23f", 0.4), [2.83, 3.05, 0]));
  return bakeGeometry(root);
}

export function umbrellaGeometry(radius = 3.4, panels = 8): BufferGeometry {
  const dome = new SphereGeometry(radius, panels * 2, 6, 0, Math.PI * 2, 0, Math.PI / 2.2);
  const geometry = dome.toNonIndexed();
  dome.dispose();
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const light = new Color("#9fe2ff");
  const dark = new Color("#2f8fd6");
  for (let i = 0; i < position.count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    const panel = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * panels);
    const color = panel % 2 === 0 ? light : dark;
    for (let k = 0; k < 3; k++) color.toArray(colors, (i + k) * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function cloudGeometry(): BufferGeometry {
  const root = new Group();
  const puff = paint("#c9c3a2", 1);
  const puffs: [number, number, number, number][] = [
    [0, 2.2, 0, 2.4],
    [1.8, 1.8, 0.8, 1.8],
    [-1.9, 1.9, -0.6, 1.9],
    [0.6, 3.3, -1, 1.6],
    [-0.8, 1.5, 1.6, 1.7],
  ];
  for (const [x, y, z, r] of puffs) root.add(ball(r, puff, [x, y, z], 8));
  return bakeGeometry(root);
}

export function birdGeometry(): BufferGeometry {
  const body = new BufferGeometry();
  const vertices = [
    [0.35, 0, 0, -0.3, 0, 0.08, -0.3, 0, -0.08],
    [0.1, 0, 0, -0.15, 0, 0, 0, 0.05, 0.55],
    [0.1, 0, 0, 0, 0.05, -0.55, -0.15, 0, 0],
  ].flat();
  body.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  const grey = new Color("#5d6470");
  const colors = new Float32Array(vertices.length);
  for (let i = 0; i < colors.length; i += 3) grey.toArray(colors, i);
  body.setAttribute("color", new BufferAttribute(colors, 3));
  body.computeVertexNormals();
  return body;
}

export function puddleGeometry(segments = 18): BufferGeometry {
  const circle = new CircleGeometry(1, segments);
  const position = circle.getAttribute("position");
  for (let i = 1; i < position.count; i++) {
    const wobble = 0.85 + 0.15 * Math.sin(i * 2.7) * Math.cos(i * 1.3);
    position.setXY(i, position.getX(i) * wobble, position.getY(i) * wobble);
  }
  circle.rotateX(-Math.PI / 2);
  return circle;
}

export function glowGeometry(): BufferGeometry {
  const disc = new CircleGeometry(3.6, 24);
  disc.rotateX(-Math.PI / 2);
  return disc;
}
