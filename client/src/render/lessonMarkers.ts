import {
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  type Material,
  type Object3D,
  type Texture,
  type Vector3,
} from "three";
import {
  SCHOOL,
  lessonTarget,
  type JumpLesson,
  type Lesson,
  type LessonRun,
  type SlalomLesson,
  type Vec2,
} from "@taxiworld/shared";
import { dropoffLabel } from "../game/objective.ts";
import type { DrawnGround } from "./roadSink.ts";
import { bearingTo } from "../game/navigation.ts";
import { Cones, type PlacedCone } from "./cones.ts";
import { toScene } from "./coords.ts";
import {
  DISPLAY_FONT,
  DestinationBeacon,
  GuideArrow,
  PickupRing,
  type MarkerEffects,
  canvasTexture,
} from "./markers.ts";

const NEXT_GATE = { scale: 1.6, tint: "#ffffff" };
const LATER_GATE = { scale: 1.1, tint: "#d8d0c8" };
const PASSED_GATE = { scale: 0.8, tint: "#4a4a4a" };
const STRIPE_DEPTH = 1.4;
const STRIPE_SPAN = 24;
const STRIPE_LIFT = 0.12;
const STRIPE_COLORS = ["#ffffff", "#ffd23f", "#3dff7a"] as const;
const SIGN_HEIGHT = 3.2;
const SIGN_SCALE: [number, number] = [5, 2.2];
const SIGN_OUTSIDE = 2;
const SCHOOL_NAME = "Driving School";

export interface MarkerView {
  x: number;
  y: number;
  z: number;
  time: number;
  dt: number;
  viewer: Vector3;
  mountHeading: number | undefined;
}

function starMarks(count: number): string {
  return "★".repeat(count);
}

function stripeTexture(stars: number, color: string): Texture {
  return canvasTexture(1024, 64, (context) => {
    context.fillStyle = color;
    context.fillRect(0, 0, 1024, 64);
    context.fillStyle = "#1b1b1f";
    context.font = `52px ${DISPLAY_FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const x of [128, 384, 640, 896]) context.fillText(starMarks(stars), x, 34);
  });
}

function signTexture(stars: number, color: string): Texture {
  return canvasTexture(256, 112, (context) => {
    context.fillStyle = "rgba(27,18,64,0.92)";
    context.strokeStyle = color;
    context.lineWidth = 8;
    context.beginPath();
    context.roundRect(6, 6, 244, 100, 18);
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.font = `64px ${DISPLAY_FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(starMarks(stars), 128, 60);
  });
}

export class LessonMarkers {
  readonly root = new Group();
  private readonly course = new Group();
  private readonly arrow: GuideArrow;
  private readonly beacon: DestinationBeacon;
  private readonly ring: PickupRing;
  private readonly cones: Cones;
  private readonly owned: (Material | Texture | PlaneGeometry)[] = [];

  constructor(
    private readonly world: Pick<DrawnGround, "height">,
    models: ReadonlyMap<string, Object3D>,
    packAtlas: Texture,
    shadows: boolean,
    effects?: MarkerEffects,
    colorblind = false,
  ) {
    this.arrow = new GuideArrow(true, effects?.reducedMotion ?? false, colorblind);
    this.beacon = new DestinationBeacon(SCHOOL.ringRadius, effects, "dropoff", colorblind);
    this.ring = new PickupRing(SCHOOL.ringRadius, effects, colorblind);
    this.cones = new Cones(this.root, models, packAtlas, shadows);
    this.root.add(this.course, this.arrow.root, this.beacon.root, this.ring.root);
  }

  setColorblind(colorblind: boolean): void {
    this.arrow.setColorblind(colorblind);
    this.beacon.setColorblind(colorblind);
    this.ring.setColorblind(colorblind);
  }

  setLesson(lesson: Lesson): void {
    this.clearCourse();
    if (lesson.kind === "jump") this.paintJumpLines(lesson);
  }

  update(run: LessonRun, view: MarkerView): void {
    const { lesson } = run;
    this.cones.draw(lesson.kind === "slalom" ? this.gateCones(lesson, run) : []);
    this.showFare(run, view.time, view.viewer);
    const target = lessonTarget(run);
    this.arrow.update(
      view.x,
      view.y,
      view.z,
      target ? bearingTo([view.x, view.y], target) : undefined,
      view.time,
      view.dt,
      view.viewer,
      view.mountHeading,
      false,
      {
        groundAt: (gx, gy, gz) => this.world.height(gx, gy, gz),
      },
    );
  }

  dispose(): void {
    this.clearCourse();
    this.cones.dispose();
    this.arrow.dispose();
    this.beacon.dispose();
    this.ring.dispose();
  }

  private gateCones(lesson: SlalomLesson, run: LessonRun): PlacedCone[] {
    return lesson.gates.flatMap((gate, index) => {
      const look =
        run.done || index < run.step ? PASSED_GATE : index === run.step ? NEXT_GATE : LATER_GATE;
      return [gate.left, gate.right].map(([x, y]) => ({
        x,
        y,
        z: this.world.height(x, y),
        ...look,
      }));
    });
  }

  private showFare(run: LessonRun, time: number, viewer: Vector3): void {
    const target = run.lesson.kind === "fares" ? lessonTarget(run) : null;
    const pickup = run.step % 2 === 0;
    if (target && pickup) this.ring.show(...this.ground(target), time);
    else this.ring.hide();
    if (target && !pickup)
      this.beacon.show(...this.ground(target), dropoffLabel(SCHOOL_NAME, undefined));
    else this.beacon.hide();
    this.beacon.animate(time, viewer);
  }

  private ground([x, y]: Vec2): [number, number, number] {
    return [x, y, this.world.height(x, y)];
  }

  private paintJumpLines(lesson: JumpLesson): void {
    const [lipX, lipY] = lesson.lip;
    const forward: Vec2 = [Math.cos(lesson.direction), Math.sin(lesson.direction)];
    lesson.thresholds.forEach((distance, index) => {
      const stars = index + 1;
      const color = STRIPE_COLORS[index] ?? "#ffffff";
      const x = lipX + forward[0] * distance;
      const y = lipY + forward[1] * distance;
      const z = this.world.height(x, y);

      const texture = stripeTexture(stars, color);
      const geometry = new PlaneGeometry(STRIPE_SPAN, STRIPE_DEPTH);
      const material = new MeshBasicMaterial({
        map: texture,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      });
      const stripe = new Mesh(geometry, material);
      toScene(x, y, z + STRIPE_LIFT, stripe.position);
      stripe.rotation.set(-Math.PI / 2, lesson.direction - Math.PI / 2, 0, "YXZ");

      const side = index % 2 === 0 ? 1 : -1;
      const out = side * (STRIPE_SPAN / 2 + SIGN_OUTSIDE);
      const signTextureMap = signTexture(stars, color);
      const signMaterial = new SpriteMaterial({ map: signTextureMap });
      const sign = new Sprite(signMaterial);
      sign.scale.set(SIGN_SCALE[0], SIGN_SCALE[1], 1);
      toScene(x - forward[1] * out, y + forward[0] * out, z + SIGN_HEIGHT, sign.position);

      this.course.add(stripe, sign);
      this.owned.push(texture, geometry, material, signTextureMap, signMaterial);
    });
  }

  private clearCourse(): void {
    this.course.clear();
    for (const resource of this.owned.splice(0)) resource.dispose();
  }
}
