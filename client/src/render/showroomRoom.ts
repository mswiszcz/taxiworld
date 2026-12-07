import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  CircleGeometry,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from "three";
import { ROOM } from "./showroomShots.ts";

type Spot = [number, number, number];

const PANELS: [string, number, Spot, Spot][] = [
  ["#2a2040", 1, [0, 0, 0], [26, 12, 22]],
  ["#3fe0ff", 2.2, [-12, 2.2, 0], [0.2, 1.4, 18]],
  ["#ff3fae", 2.2, [0, 2.2, 10.5], [20, 1.4, 0.2]],
  ["#ff3fae", 1.4, [0, 2.2, -10.5], [20, 1, 0.2]],
  ["#3fe0ff", 1.4, [12, 2.2, 0], [0.2, 1, 18]],
  ["#fff3dc", 3, [0, 5.8, -4], [18, 0.1, 0.8]],
  ["#fff3dc", 3, [0, 5.8, 4], [18, 0.1, 0.8]],
  ["#120c1c", 1, [0, -0.1, 0], [26, 0.1, 22]],
];
const ENVIRONMENT_BLUR = 0.04;
const FLOOR_OPACITY = 0.84;
const SHUTTER_SLATS = 16;
const STRIP_ROWS = [-5, 0, 5];
const SIGN_COUNT = 6;
const PLATE_COUNT = 7;
const PILLAR_SPACING = 4.4;
const SHUTTER_AT = -1.5;
const POOL_RADIUS = 4.2;
const HAZE_HEIGHT = 3.2;

export class ShowroomRoom {
  readonly root = new Group();
  readonly environment: Texture;
  private readonly resources: { dispose(): void }[] = [];
  private reflection: Object3D | undefined;

  constructor(renderer: WebGLRenderer) {
    this.environment = this.reflections(renderer);
    this.root.name = "showroom";
    this.lights();
    this.shell();
    this.atmosphere();
    this.props();
  }

  private reflections(renderer: WebGLRenderer): Texture {
    const backdrop = new Scene();
    const made: { dispose(): void }[] = [];
    for (const [colour, glow, spot, size] of PANELS) {
      const geometry = new BoxGeometry(...size);
      const material = new MeshBasicMaterial({
        color: new Color(colour).multiplyScalar(glow),
        side: BackSide,
      });
      const panel = new Mesh(geometry, material);
      panel.position.set(...spot);
      backdrop.add(panel);
      made.push(geometry, material);
    }
    const generator = new PMREMGenerator(renderer);
    const environment = generator.fromScene(backdrop, ENVIRONMENT_BLUR).texture;
    generator.dispose();
    for (const resource of made) resource.dispose();
    this.resources.push(environment);
    return environment;
  }

  reflect(model: Object3D | undefined): void {
    this.reflection?.removeFromParent();
    this.reflection = model?.clone();
    if (!this.reflection) return;
    this.reflection.scale.y = -1;
    this.reflection.traverse((node) => {
      node.castShadow = false;
    });
    this.root.add(this.reflection);
  }

  dispose(): void {
    this.reflection?.removeFromParent();
    this.root.removeFromParent();
    for (const resource of this.resources) resource.dispose();
  }

  private material(color: string, roughness: number, glow?: string): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
      color,
      roughness,
      flatShading: true,
      dithering: true,
    });
    if (glow) {
      material.emissive.set(glow);
      material.emissiveIntensity = 1.4;
    }
    this.resources.push(material);
    return material;
  }

  private piece(
    geometry: BufferGeometry,
    material: Material,
    [x, y, z]: Spot,
    turn = 0,
    parent: Object3D = this.root,
  ): Mesh {
    this.resources.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    parent.add(mesh);
    return mesh;
  }

  private block(size: Spot, material: Material, spot: Spot, turn = 0, parent?: Object3D): Mesh {
    return this.piece(new BoxGeometry(...size), material, spot, turn, parent);
  }

  private glow(
    geometry: BufferGeometry,
    shade: (x: number, y: number) => number,
    colour: string,
  ): Mesh {
    const tint = new Color(colour);
    const position = geometry.getAttribute("position");
    const colours = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const strength = shade(position.getX(i), position.getY(i));
      colours.set([tint.r * strength, tint.g * strength, tint.b * strength], i * 3);
    }
    geometry.setAttribute("color", new BufferAttribute(colours, 3));
    const material = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.resources.push(material);
    const mesh = this.piece(geometry, material, [0, 0, 0]);
    mesh.renderOrder = 1;
    return mesh;
  }

  private atmosphere(): void {
    const { halfLength, halfWidth, height } = ROOM;
    const pool = this.glow(
      new CircleGeometry(POOL_RADIUS, 48, 0, Math.PI * 2),
      (x, y) => 0.32 * Math.max(0, 1 - Math.hypot(x, y) / POOL_RADIUS) ** 1.6,
      "#fff1de",
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.004;

    const walls: [number, number, number, number, string][] = [
      [0, -halfWidth + 0.5, 0, halfLength * 2, "#ff3fae"],
      [-halfLength + 0.5, 0, Math.PI / 2, halfWidth * 2, "#3fe0ff"],
      [halfLength - 0.5, 0, -Math.PI / 2, halfWidth * 2, "#3fe0ff"],
      [0, halfWidth - 0.5, Math.PI, halfLength * 2, "#ff3fae"],
    ];
    for (const [x, z, turn, width, colour] of walls) {
      const haze = this.glow(
        new PlaneGeometry(width, HAZE_HEIGHT, 1, 8),
        (_, y) => 0.17 * (1 - Math.abs(y) / (HAZE_HEIGHT / 2)) ** 2,
        colour,
      );
      haze.position.set(x, 1.15, z);
      haze.rotation.y = turn;
    }

    for (const z of STRIP_ROWS) {
      const halo = this.glow(
        new PlaneGeometry(halfLength * 1.6, 1.6, 1, 6),
        (_, y) => 0.35 * (1 - Math.abs(y) / 0.8) ** 2,
        "#fff3dc",
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, height - 0.16, z);
    }
  }

  private lights(): void {
    const key = new DirectionalLight("#fff1de", 2.4);
    key.position.set(5, 9, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
    const back = new DirectionalLight("#fff4e8", 1.7);
    back.position.set(-4, 7, -7);
    const cyan = new DirectionalLight("#3fe0ff", 0.35);
    cyan.position.set(-7, 2.5, -3);
    const magenta = new DirectionalLight("#ff3fae", 0.3);
    magenta.position.set(-6, 2.5, 6);
    const fill = new HemisphereLight("#d6d0e4", "#2a2040", 0.7);
    this.root.add(key, back, cyan, magenta, fill);
    this.resources.push(key, back, cyan, magenta, fill);
  }

  private shell(): void {
    const { halfLength, halfWidth, height } = ROOM;
    const floor = this.piece(
      new PlaneGeometry(halfLength * 2, halfWidth * 2),
      new MeshLambertMaterial({
        color: "#474152",
        dithering: true,
        transparent: true,
        opacity: FLOOR_OPACITY,
      }),
      [0, 0, 0],
    );
    this.resources.push(floor.material as Material);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    const wall = this.material("#33264f", 0.85);
    const skirting = this.material("#1f1832", 0.9);
    const neon = this.material("#0c1418", 0.6, "#2fd8ff");
    const pillar = this.material("#4b3d6b", 0.8);
    const lamp = this.material("#fff3dc", 0.4, "#ffe2b0");
    const walls: [number, number, number, number][] = [
      [-halfLength, 0, Math.PI / 2, halfWidth * 2],
      [halfLength, 0, -Math.PI / 2, halfWidth * 2],
      [0, -halfWidth, 0, halfLength * 2],
      [0, halfWidth, Math.PI, halfLength * 2],
    ];
    for (const [x, z, turn, width] of walls) {
      this.piece(new PlaneGeometry(width, height), wall, [x, height / 2, z], turn);
      const inward = 0.06;
      const along: Spot = [x + Math.sin(turn) * inward, 0, z + Math.cos(turn) * inward];
      this.block([width, 1.1, 0.08], skirting, [along[0], 0.55, along[2]], turn);
      this.block([width, 0.07, 0.1], neon, [along[0], 1.15, along[2]], turn);
      this.block([width, 0.4, 0.3], pillar, [along[0], height - 0.2, along[2]], turn);
      const tangent = [Math.cos(turn), -Math.sin(turn)] as const;
      for (let u = -width / 2 + 1.5; u < width / 2 - 1; u += PILLAR_SPACING) {
        const px = along[0] + tangent[0] * u;
        const pz = along[2] + tangent[1] * u;
        if (Math.abs(px + halfLength) < 1 && Math.abs(pz - SHUTTER_AT) < 4.5) continue;
        this.block([0.5, height, 0.3], pillar, [px, height / 2, pz], turn);
        this.block(
          [0.3, 0.16, 0.2],
          lamp,
          [px + Math.sin(turn) * 0.2, 3.9, pz + Math.cos(turn) * 0.2],
          turn,
        );
      }
    }
    const ceiling = this.piece(
      new PlaneGeometry(halfLength * 2, halfWidth * 2),
      this.material("#191326", 0.95),
      [0, height, 0],
    );
    ceiling.rotation.x = Math.PI / 2;
    const strip = this.material("#fff8ec", 0.4, "#fff3dc");
    for (const z of STRIP_ROWS)
      this.block([halfLength * 1.4, 0.08, 0.35], strip, [0, height - 0.1, z]);

    const frame = this.material("#5c5470", 0.6);
    const slat = this.material("#8f879f", 0.55);
    const shutter = new Group();
    shutter.position.set(-halfLength + 0.08, 0, SHUTTER_AT);
    shutter.rotation.y = Math.PI / 2;
    this.root.add(shutter);
    const shutterWidth = 7;
    const shutterHeight = 4.4;
    for (let i = 0; i < SHUTTER_SLATS; i++) {
      const y = ((i + 0.5) * shutterHeight) / SHUTTER_SLATS;
      this.block(
        [shutterWidth, (shutterHeight / SHUTTER_SLATS) * 0.86, 0.06],
        slat,
        [0, y, 0],
        0,
        shutter,
      );
    }
    this.block([shutterWidth + 0.6, 0.5, 0.4], frame, [0, shutterHeight + 0.25, 0.1], 0, shutter);
    for (const side of [-1, 1]) {
      this.block(
        [0.3, shutterHeight, 0.25],
        frame,
        [side * (shutterWidth / 2 + 0.15), shutterHeight / 2, 0.05],
        0,
        shutter,
      );
    }
    const hazard = this.material("#ffc42e", 0.6);
    this.block([shutterWidth, 0.12, 0.08], hazard, [0, 0.06, 0.06], 0, shutter);

    const bay = this.material("#ffc42e", 0.7);
    for (const z of [-2.2, 2.2]) this.block([8.2, 0.012, 0.1], bay, [0, 0.006, z]);
    for (const x of [-4.1, 4.1]) this.block([0.1, 0.012, 4.5], bay, [x, 0.006, 0]);
  }

  private props(): void {
    const { halfLength, halfWidth } = ROOM;
    const rubber = this.material("#1d1b22", 0.9);
    const hub = this.material("#b9b4c6", 0.4);
    const tyre = new CylinderGeometry(0.42, 0.42, 0.3, 14);
    const tyreHub = new CylinderGeometry(0.2, 0.2, 0.31, 10);
    this.resources.push(tyre, tyreHub);
    const stacks: [number, number, number][] = [
      [-halfLength + 1.2, -halfWidth + 1.1, 5],
      [-halfLength + 2.2, -halfWidth + 0.9, 3],
      [halfLength - 1.3, halfWidth - 1.1, 4],
    ];
    for (const [x, z, count] of stacks) {
      for (let i = 0; i < count; i++) {
        const layer = new Group();
        layer.position.set(x + (i % 2) * 0.04, 0.15 + i * 0.3, z);
        layer.add(new Mesh(tyre, rubber), new Mesh(tyreHub, hub));
        this.root.add(layer);
      }
    }

    const chest = new Group();
    chest.position.set(-3, 0, -halfWidth + 0.45);
    this.root.add(chest);
    const red = this.material("#e2231a", 0.5);
    const handle = this.material("#c8c3d4", 0.3);
    this.block([1.6, 1.05, 0.6], red, [0, 0.6, 0], 0, chest);
    this.block([1.66, 0.08, 0.64], this.material("#2a2433", 0.7), [0, 1.16, 0], 0, chest);
    for (let i = 0; i < 4; i++)
      this.block([1.3, 0.03, 0.04], handle, [0, 0.3 + i * 0.22, 0.31], 0, chest);
    for (const x of [-0.65, 0.65]) this.block([0.1, 0.1, 0.1], rubber, [x, 0.05, 0], 0, chest);

    const jack = new Group();
    jack.position.set(7, 0, -halfWidth + 1.6);
    jack.rotation.y = 0.5;
    this.root.add(jack);
    const yellow = this.material("#ffc42e", 0.55);
    this.block([1.1, 0.16, 0.42], yellow, [0, 0.12, 0], 0, jack);
    this.block([0.3, 0.22, 0.3], yellow, [0.35, 0.3, 0], 0, jack);
    const bar = this.block([1.2, 0.05, 0.05], handle, [-1, 0.32, 0], 0, jack);
    bar.rotation.z = 0.35;

    const shelf = this.material("#4a4060", 0.7);
    const signY = 3.1;
    this.block([10, 0.08, 0.4], shelf, [2, signY - 0.2, -halfWidth + 0.22]);
    const signColours = ["#ffc42e", "#2fd8ff", "#ff3fae", "#ffc42e", "#3be37a", "#ff8a00"];
    for (let i = 0; i < SIGN_COUNT; i++) {
      const colour = signColours[i % signColours.length]!;
      const lit = this.material(colour, 0.4, colour);
      lit.emissiveIntensity = 0.5;
      this.block([1, 0.32, 0.26], lit, [-2 + i * 1.6, signY, -halfWidth + 0.25]);
    }

    const bench = new Group();
    bench.position.set(2.5, 0, halfWidth - 0.45);
    bench.rotation.y = Math.PI;
    this.root.add(bench);
    const wood = this.material("#8a5a3c", 0.8);
    const steel = this.material("#5c5470", 0.6);
    this.block([3.2, 0.1, 0.8], wood, [0, 0.95, 0], 0, bench);
    for (const x of [-1.5, 1.5]) this.block([0.08, 0.95, 0.7], steel, [x, 0.47, 0], 0, bench);
    this.block([3.2, 1.3, 0.04], this.material("#2f2a3d", 0.8), [0, 2, -0.38], 0, bench);
    const tools = [handle, yellow, red, handle, this.material("#2fd8ff", 0.5)];
    tools.forEach((tool, i) => {
      this.block([0.12, 0.5 + (i % 2) * 0.2, 0.05], tool, [-1.2 + i * 0.6, 2, -0.34], 0, bench);
    });

    const cream = this.material("#f4f1e6", 0.5);
    const board = this.material("#2a2236", 0.8);
    this.block([0.12, 1.6, 6], board, [halfLength - 0.1, 2.6, -2]);
    for (let i = 0; i < PLATE_COUNT; i++) {
      const row = Math.floor(i / 4);
      const column = i % 4;
      this.block([0.04, 0.24, 1], cream, [
        halfLength - 0.18,
        3 - row * 0.6,
        -4.2 + column * 1.3 + row * 0.6,
      ]);
    }
  }
}
