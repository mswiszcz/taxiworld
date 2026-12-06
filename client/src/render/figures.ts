import { Matrix4, Quaternion, Vector3, type BufferGeometry, type Object3D } from "three";
import { FIGURE_SCALE } from "./crowd.ts";
import type { FigurePose } from "./crowdMood.ts";
import { InstanceLayer, type ZoneColours } from "./instanceLayer.ts";
import { crowdMaterial } from "./models/crowdMaterial.ts";
import {
  PEDESTRIAN_VARIANTS,
  figureGeometries,
  packedColour,
  pedestrianFigure,
  pedestrianParts,
  personColours,
  type FigureParts,
} from "./models/people.ts";

export interface Figure extends FigurePose {
  variant: number;
  look: number;
  top?: string | undefined;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const UP = new Vector3(0, 1, 0);
const ARM_SWING = 0.8;

interface VariantLayers {
  parts: FigureParts;
  far: BufferGeometry;
  body: InstanceLayer;
  armLeft: InstanceLayer;
  armRight: InstanceLayer;
  legLeft: InstanceLayer;
  legRight: InstanceLayer;
  whole: InstanceLayer;
}

export function dressed(
  variant: number,
  look: number,
  top: string | undefined,
  target: ZoneColours,
): ZoneColours {
  const person = personColours(variant, look);
  target.skin = person.skin;
  target.hair = person.hair;
  target.top = top === undefined ? person.top : packedColour(top);
  target.bottom = person.bottom;
  return target;
}

export class Figures {
  private readonly variants: VariantLayers[];
  private readonly base = new Matrix4();
  private readonly joint = new Matrix4();
  private readonly swing = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly size = new Vector3().setScalar(FIGURE_SCALE);
  private readonly colours: ZoneColours = { skin: 0, hair: 0, top: 0, bottom: 0 };

  constructor(parent: Object3D) {
    this.variants = Array.from({ length: PEDESTRIAN_VARIANTS }, (_, variant) => {
      const parts = pedestrianParts(variant);
      const far = pedestrianFigure(variant, "far");
      const layer = (geometry: BufferGeometry, castShadow: boolean) =>
        new InstanceLayer(parent, geometry, crowdMaterial, { zoned: true, castShadow });
      return {
        parts,
        far,
        body: layer(parts.body, true),
        armLeft: layer(parts.armLeft, false),
        armRight: layer(parts.armRight, false),
        legLeft: layer(parts.legLeft, true),
        legRight: layer(parts.legRight, true),
        whole: layer(far, false),
      };
    });
  }

  get drawn(): number {
    return this.variants.reduce((total, v) => total + v.body.drawn + v.whole.drawn, 0);
  }

  begin(): void {
    for (const v of this.variants) for (const layer of this.layers(v)) layer.begin();
  }

  end(): void {
    for (const v of this.variants) for (const layer of this.layers(v)) layer.end();
  }

  push(figure: Figure): void {
    const v = this.variants[figure.variant % PEDESTRIAN_VARIANTS]!;
    const colours = dressed(figure.variant, figure.look, figure.top, this.colours);
    this.compose(figure, figure.lift);
    v.body.pushZoned(this.base, colours);
    const swing = figure.stride * ARM_SWING;
    this.pushLimb(v.armLeft, v.parts.shoulderLeft, figure.armLeft, -swing);
    this.pushLimb(v.armRight, v.parts.shoulderRight, -figure.armRight, swing);
    this.pushLimb(v.legLeft, v.parts.hipLeft, 0, figure.stride);
    this.pushLimb(v.legRight, v.parts.hipRight, 0, -figure.stride);
  }

  pushStill(figure: Omit<Figure, keyof FigurePose>): void {
    const v = this.variants[figure.variant % PEDESTRIAN_VARIANTS]!;
    this.compose(figure, 0);
    v.whole.pushZoned(this.base, dressed(figure.variant, figure.look, figure.top, this.colours));
  }

  dispose(): void {
    for (const v of this.variants) {
      for (const layer of this.layers(v)) layer.dispose();
      for (const geometry of [...figureGeometries(v.parts), v.far]) geometry.dispose();
    }
  }

  private layers(v: VariantLayers): InstanceLayer[] {
    return [v.body, v.armLeft, v.armRight, v.legLeft, v.legRight, v.whole];
  }

  private compose(figure: { x: number; y: number; z: number; yaw: number }, lift: number): void {
    this.position.set(figure.x, figure.z + lift, -figure.y);
    this.rotation.setFromAxisAngle(UP, figure.yaw);
    this.base.compose(this.position, this.rotation, this.size);
  }

  private pushLimb(layer: InstanceLayer, joint: Vector3, raise: number, swing: number): void {
    this.joint.makeTranslation(joint.x, joint.y, joint.z).premultiply(this.base);
    this.joint.multiply(this.swing.makeRotationZ(swing));
    this.joint.multiply(this.swing.makeRotationX(raise));
    layer.pushZoned(this.joint, this.colours);
  }
}
