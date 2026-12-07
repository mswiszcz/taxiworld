import { Matrix4, Quaternion, Vector3, type BufferGeometry, type Object3D } from "three";
import { FIGURE_SCALE } from "./crowd.ts";
import { motionRows, type ClipTable, type Motion } from "./crowdMotion.ts";
import { InstanceLayer, NO_FACE, type PoseRows, type ZoneColours } from "./instanceLayer.ts";
import { crowdDepthMaterial, crowdFaceMaterial, crowdMaterial } from "./models/crowdMaterial.ts";
import { crowdRig } from "./models/crowdRig.ts";
import {
  PEDESTRIAN_VARIANTS,
  crowdFace,
  figureGeometry,
  packedColour,
  personColours,
} from "./models/people.ts";

export interface Figure {
  variant: number;
  look: number;
  top?: string | undefined;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type FigureDetail = "near" | "far";

const UP = new Vector3(0, 1, 0);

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

export function figureLayer(
  parent: Object3D,
  geometry: BufferGeometry,
  shadows: { cast: boolean; receive?: boolean; faced?: boolean },
  name?: string,
): InstanceLayer {
  const faced = shadows.faced ?? false;
  return new InstanceLayer(parent, geometry, faced ? crowdFaceMaterial : crowdMaterial, {
    zoned: true,
    faced,
    castShadow: shadows.cast,
    receiveShadow: shadows.receive ?? false,
    depthMaterial: crowdDepthMaterial,
    ...(name === undefined ? {} : { name }),
  });
}

interface VariantLayers {
  geometries: BufferGeometry[];
  near: InstanceLayer;
  far: InstanceLayer;
}

export class Figures {
  readonly table: ClipTable = crowdRig().table;
  private readonly variants: VariantLayers[];
  private readonly base = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly size = new Vector3().setScalar(FIGURE_SCALE);
  private readonly colours: ZoneColours = { skin: 0, hair: 0, top: 0, bottom: 0 };
  private readonly rows: PoseRows = { a: 0, b: 0, mix: 0 };

  constructor(parent: Object3D) {
    this.variants = Array.from({ length: PEDESTRIAN_VARIANTS }, (_, variant) => {
      const near = figureGeometry(variant);
      const far = figureGeometry(variant, "far");
      return {
        geometries: [near, far],
        near: figureLayer(parent, near, { cast: true, faced: true }),
        far: figureLayer(parent, far, { cast: false }),
      };
    });
  }

  get drawn(): number {
    return this.variants.reduce((total, v) => total + v.near.drawn + v.far.drawn, 0);
  }

  begin(): void {
    for (const v of this.variants) {
      v.near.begin();
      v.far.begin();
    }
  }

  end(): void {
    for (const v of this.variants) {
      v.near.end();
      v.far.end();
    }
  }

  push(figure: Figure, motion: Motion, lift = 0, detail: FigureDetail = "near"): void {
    const v = this.variants[figure.variant % PEDESTRIAN_VARIANTS]!;
    this.position.set(figure.x, figure.z + lift, -figure.y);
    this.rotation.setFromAxisAngle(UP, figure.yaw);
    this.base.compose(this.position, this.rotation, this.size);
    v[detail].pushZoned(
      this.base,
      dressed(figure.variant, figure.look, figure.top, this.colours),
      motionRows(this.table, motion, this.rows),
      detail === "near" && figure.top === undefined
        ? crowdFace(figure.variant, figure.look)
        : NO_FACE,
    );
  }

  dispose(): void {
    for (const v of this.variants) {
      v.near.dispose();
      v.far.dispose();
      for (const geometry of v.geometries) geometry.dispose();
    }
  }
}
