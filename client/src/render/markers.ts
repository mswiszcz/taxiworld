import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  RingGeometry,
  Shape,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
  type Texture,
} from "three";
import { DROPOFF_RADIUS } from "@taxiworld/shared";
import { approachAngle } from "../game/angles.ts";
import { toScene } from "./coords.ts";

const ARROW_HEIGHT = 3.1;
const MOUNT_AHEAD = 7;
const MOUNT_DROP = 0.9;
const ARROW_CLEAR = 2;
const ARROW_FULL = 4;
const ARROW_SCALE = 0.62;
const NOSE_DIP = 0.3;
const TURN_RATE = 9;
const COLUMN_HEIGHT = 60;
const POLE_HEIGHT = 9;
const FLAG_SIZE: [number, number] = [4.2, 2.8];
const PICKUP_RADIUS = 2.4;
const DISPLAY_FONT = '"Lilita One", "Arial Black", system-ui, sans-serif';
const EMPTY = { color: "#ffc21a", emissive: "#ff8a00" };
const CARRYING = { color: "#3be37a", emissive: "#13a64a" };

function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function checkerTexture(): Texture {
  const texture = canvasTexture(6, 4, (context) => {
    for (let x = 0; x < 6; x++) {
      for (let y = 0; y < 4; y++) {
        context.fillStyle = (x + y) % 2 === 0 ? "#1b1b1f" : "#ffffff";
        context.fillRect(x, y, 1, 1);
      }
    }
  });
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  return texture;
}

function arcadeLabel(text: string): Sprite {
  const texture = canvasTexture(512, 160, (context) => {
    context.translate(256, 80);
    context.transform(1, 0, -0.18, 1, 0, 0);
    context.fillStyle = "rgba(27,18,64,0.92)";
    context.strokeStyle = "#3be37a";
    context.lineWidth = 8;
    context.beginPath();
    context.roundRect(-236, -58, 472, 116, 22);
    context.fill();
    context.stroke();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `30px ${DISPLAY_FONT}`;
    context.fillStyle = "#3be37a";
    context.fillText("DROP-OFF", 256, 46);
    context.font = `52px ${DISPLAY_FONT}`;
    context.lineWidth = 10;
    context.strokeStyle = "#1b1b1f";
    context.strokeText(text, 256, 98, 440);
    context.fillStyle = "#ffc21a";
    context.fillText(text, 256, 98, 440);
  });
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, fog: false }));
  sprite.renderOrder = 10;
  return sprite;
}

export class GuideArrow {
  readonly root = new Group();
  private readonly material = new MeshStandardMaterial({
    ...EMPTY,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
  });
  private readonly rim = new MeshStandardMaterial({
    color: "#1b1b1f",
    roughness: 0.6,
    transparent: true,
  });
  private readonly body: ExtrudeGeometry;

  constructor() {
    const outline = new Shape();
    outline.moveTo(1.6, 0);
    outline.lineTo(0, 1.15);
    outline.lineTo(0, 0.48);
    outline.lineTo(-1.35, 0.48);
    outline.lineTo(-1.35, -0.48);
    outline.lineTo(0, -0.48);
    outline.lineTo(0, -1.15);
    outline.closePath();
    this.body = new ExtrudeGeometry(outline, {
      depth: 0.3,
      bevelEnabled: true,
      bevelSize: 0.12,
      bevelThickness: 0.12,
      bevelSegments: 2,
    });
    this.body.translate(0, 0, -0.15);
    this.body.rotateX(-Math.PI / 2);
    const arrow = new Mesh(this.body, this.material);
    const back = new Mesh(this.body, this.rim);
    back.scale.set(1.08, 0.6, 1.1);
    back.position.set(-0.04, -0.1, 0);
    const group = new Group();
    group.add(back, arrow);
    group.scale.setScalar(ARROW_SCALE);
    this.root.add(group);
    this.root.visible = false;
  }

  dispose(): void {
    this.body.dispose();
    this.material.dispose();
    this.rim.dispose();
  }

  private yaw: number | undefined;
  private readonly forward = new Vector3();
  private readonly facing = new Vector3();
  private readonly side = new Vector3();
  private readonly basis = new Matrix4();

  update(
    x: number,
    y: number,
    z: number,
    target: number | undefined,
    time: number,
    dt: number,
    viewer: Vector3,
    mountHeading?: number,
  ): void {
    this.root.visible = target !== undefined;
    if (target === undefined) {
      this.yaw = undefined;
      return;
    }
    const yaw = (this.yaw =
      this.yaw === undefined ? target : approachAngle(this.yaw, target, TURN_RATE, dt));
    const bob = Math.sin(time * 3) * 0.15;
    if (mountHeading === undefined) {
      toScene(x, y, z + ARROW_HEIGHT + bob, this.root.position);
    } else {
      this.root.position.set(
        viewer.x + Math.cos(mountHeading) * MOUNT_AHEAD,
        viewer.y - MOUNT_DROP + bob,
        viewer.z - Math.sin(mountHeading) * MOUNT_AHEAD,
      );
    }
    const dip = Math.cos(NOSE_DIP);
    this.forward.set(Math.cos(yaw) * dip, -Math.sin(NOSE_DIP), -Math.sin(yaw) * dip);
    this.facing.subVectors(viewer, this.root.position).normalize();
    this.facing.addScaledVector(this.forward, -this.facing.dot(this.forward));
    if (this.facing.lengthSq() < 0.01) this.facing.set(0, 1, 0);
    this.facing.normalize();
    this.side.crossVectors(this.forward, this.facing);
    this.root.quaternion.setFromRotationMatrix(
      this.basis.makeBasis(this.forward, this.facing, this.side),
    );
    const pulse = 1 + Math.sin(time * 6) * 0.04;
    this.root.scale.setScalar(pulse);
    const fade = MathUtils.smoothstep(
      viewer.distanceTo(this.root.position),
      ARROW_CLEAR,
      ARROW_FULL,
    );
    this.material.opacity = fade;
    this.rim.opacity = fade;
    this.root.visible = fade > 0;
  }

  setCarrying(carrying: boolean): void {
    const look = carrying ? CARRYING : EMPTY;
    this.material.color.set(look.color);
    this.material.emissive.set(look.emissive);
  }
}

export class DestinationBeacon {
  readonly root = new Group();
  private label: Sprite | undefined;
  private labelText = "";
  private readonly column: Mesh;
  private readonly rings: Mesh[];
  private readonly flag: Group;
  private readonly owned: (Material | Texture | { dispose: () => void })[] = [];

  constructor() {
    const glow = new MeshBasicMaterial({
      color: "#3be37a",
      transparent: true,
      opacity: 0.22,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    const columnGeometry = new CylinderGeometry(
      DROPOFF_RADIUS * 0.55,
      DROPOFF_RADIUS * 0.75,
      COLUMN_HEIGHT,
      24,
      1,
      true,
    );
    this.column = new Mesh(columnGeometry, glow);
    this.column.position.y = COLUMN_HEIGHT / 2;
    const ringMaterial = new MeshBasicMaterial({
      color: "#5dff95",
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: DoubleSide,
    });
    const ringGeometry = new RingGeometry(DROPOFF_RADIUS - 1.1, DROPOFF_RADIUS, 64);
    const innerGeometry = new RingGeometry(DROPOFF_RADIUS * 0.5, DROPOFF_RADIUS * 0.58, 48);
    this.rings = [ringGeometry, innerGeometry].map((geometry) => {
      const ring = new Mesh(geometry, ringMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.3;
      return ring;
    });

    const checker = checkerTexture();
    const flagMaterial = new MeshStandardMaterial({
      map: checker,
      side: DoubleSide,
      roughness: 0.7,
    });
    const poleMaterial = new MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.4 });
    this.flag = new Group();
    const poleGeometry = new CylinderGeometry(0.12, 0.12, POLE_HEIGHT, 8);
    const pole = new Mesh(poleGeometry, poleMaterial);
    pole.position.y = POLE_HEIGHT / 2;
    const clothGeometry = new BoxGeometry(FLAG_SIZE[0], FLAG_SIZE[1], 0.05);
    const cloth = new Mesh(clothGeometry, flagMaterial);
    cloth.position.set(FLAG_SIZE[0] / 2 + 0.1, POLE_HEIGHT - FLAG_SIZE[1] / 2, 0);
    this.flag.add(pole, cloth);
    this.flag.position.set(DROPOFF_RADIUS * 0.6, 0, 0);
    this.owned.push(
      glow,
      columnGeometry,
      ringMaterial,
      ringGeometry,
      innerGeometry,
      checker,
      flagMaterial,
      poleMaterial,
      poleGeometry,
      clothGeometry,
    );

    this.root.add(this.column, ...this.rings, this.flag);
    this.root.visible = false;
  }

  show(x: number, y: number, z: number, name: string): void {
    this.root.visible = true;
    toScene(x, y, z, this.root.position);
    if (name === this.labelText) return;
    this.labelText = name;
    this.disposeLabel();
    this.label = arcadeLabel(name.toUpperCase());
    this.label.material.sizeAttenuation = false;
    this.label.scale.set(0.26, 0.081, 1);
    this.label.position.y = 20;
    this.root.add(this.label);
  }

  hide(): void {
    this.root.visible = false;
  }

  animate(time: number): void {
    const pulse = 1 + Math.sin(time * 4) * 0.06;
    this.rings[0]!.scale.set(pulse, pulse, 1);
    this.rings[1]!.scale.set(2 - pulse, 2 - pulse, 1);
    this.column.rotation.y = time * 0.5;
    this.flag.rotation.y = Math.sin(time * 1.3) * 0.4;
  }

  dispose(): void {
    this.disposeLabel();
    for (const resource of this.owned) resource.dispose();
  }

  private disposeLabel(): void {
    if (!this.label) return;
    this.root.remove(this.label);
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }
}

export class PickupRing {
  readonly root = new Group();
  private readonly ring: Mesh;
  private readonly halo: Mesh;
  private readonly resources: { dispose: () => void }[];

  constructor() {
    const ringMaterial = new MeshBasicMaterial({
      color: "#b6ff3b",
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    const haloMaterial = new MeshBasicMaterial({
      color: "#7dff4f",
      transparent: true,
      opacity: 0.35,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    const ringGeometry = new RingGeometry(PICKUP_RADIUS - 0.35, PICKUP_RADIUS, 48);
    const haloGeometry = new CylinderGeometry(PICKUP_RADIUS, PICKUP_RADIUS, 1.6, 32, 1, true);
    this.ring = new Mesh(ringGeometry, ringMaterial);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.25;
    this.halo = new Mesh(haloGeometry, haloMaterial);
    this.halo.position.y = 0.8;
    this.resources = [ringMaterial, haloMaterial, ringGeometry, haloGeometry];
    this.root.add(this.ring, this.halo);
    this.root.visible = false;
  }

  show(x: number, y: number, z: number, time: number): void {
    this.root.visible = true;
    toScene(x, y, z, this.root.position);
    const pulse = 1 + Math.sin(time * 5) * 0.08;
    this.ring.scale.set(pulse, pulse, 1);
    this.halo.scale.set(pulse, 0.8 + Math.sin(time * 5) * 0.2, pulse);
  }

  hide(): void {
    this.root.visible = false;
  }

  dispose(): void {
    for (const resource of this.resources) resource.dispose();
  }
}
