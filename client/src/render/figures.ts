import { Matrix4, Quaternion, Vector3, type BufferGeometry, type Object3D } from "three";
import { FIGURE_SCALE } from "./crowd.ts";
import { motionRows, type ClipTable, type Motion } from "./crowdMotion.ts";
import { InstanceLayer, restRows, type PoseRows } from "./instanceLayer.ts";
import { crowdDepthMaterial, crowdMaterial } from "./models/crowdMaterial.ts";
import { crowdRig } from "./models/crowdRig.ts";
import {
  CROWD_BODY,
  CROWD_BOTTOMS,
  CROWD_FACES,
  CROWD_HEADWEAR,
  CROWD_TOPS,
  type CrowdFace,
  type CrowdPart,
} from "./models/library.ts";
import {
  crowdOutfit,
  packedColour,
  partGeometry,
  personColours,
  type PersonColours,
} from "./models/people.ts";

export interface Figure {
  variant: number;
  look: number;
  top?: string | undefined;
  face?: CrowdFace | undefined;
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
  target: PersonColours,
): PersonColours {
  const person = personColours(variant, look);
  target.skin = person.skin;
  target.hair = person.hair;
  target.top = top === undefined ? person.top : packedColour(top);
  target.bottom = person.bottom;
  target.headwear = person.headwear;
  target.face = person.face;
  return target;
}

export function figureLayer(
  parent: Object3D,
  geometry: BufferGeometry,
  shadows: { cast: boolean; receive?: boolean },
  name?: string,
): InstanceLayer {
  return new InstanceLayer(parent, geometry, crowdMaterial, {
    zoned: true,
    castShadow: shadows.cast,
    receiveShadow: shadows.receive ?? false,
    depthMaterial: crowdDepthMaterial,
    ...(name === undefined ? {} : { name }),
  });
}

interface PartLayers {
  geometries: BufferGeometry[];
  near: InstanceLayer;
  far: InstanceLayer;
}

function makePartLayers(parent: Object3D, part: CrowdPart, castShadow: boolean): PartLayers {
  const near = partGeometry(part, "near");
  const far = partGeometry(part, "far");
  return {
    geometries: [near, far],
    near: figureLayer(parent, near, { cast: castShadow }, part),
    far: figureLayer(parent, far, { cast: false }, part),
  };
}

export class Figures {
  readonly table: ClipTable = crowdRig().table;
  private readonly body: PartLayers;
  private readonly faces: Record<CrowdFace, PartLayers>;
  private readonly tops: Record<(typeof CROWD_TOPS)[number], PartLayers>;
  private readonly bottoms: Record<(typeof CROWD_BOTTOMS)[number], PartLayers>;
  private readonly headwear: Record<(typeof CROWD_HEADWEAR)[number], PartLayers>;
  private readonly allLayers: PartLayers[];
  private readonly base = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly size = new Vector3().setScalar(FIGURE_SCALE);
  private readonly colours: PersonColours = {
    skin: 0,
    hair: 0,
    top: 0,
    bottom: 0,
    headwear: 0,
    face: CROWD_FACES[0],
  };
  private readonly headwearColours: PersonColours = {
    skin: 0,
    hair: 0,
    top: 0,
    bottom: 0,
    headwear: 0,
    face: CROWD_FACES[0],
  };
  private readonly rows: PoseRows = restRows();

  constructor(parent: Object3D, castShadow = true) {
    this.body = makePartLayers(parent, CROWD_BODY, castShadow);
    this.faces = Object.fromEntries(
      CROWD_FACES.map((part) => [part, makePartLayers(parent, part, castShadow)]),
    ) as Record<CrowdFace, PartLayers>;
    this.tops = Object.fromEntries(
      CROWD_TOPS.map((part) => [part, makePartLayers(parent, part, castShadow)]),
    ) as Record<(typeof CROWD_TOPS)[number], PartLayers>;
    this.bottoms = Object.fromEntries(
      CROWD_BOTTOMS.map((part) => [part, makePartLayers(parent, part, castShadow)]),
    ) as Record<(typeof CROWD_BOTTOMS)[number], PartLayers>;
    this.headwear = Object.fromEntries(
      CROWD_HEADWEAR.map((part) => [part, makePartLayers(parent, part, castShadow)]),
    ) as Record<(typeof CROWD_HEADWEAR)[number], PartLayers>;
    this.allLayers = [
      this.body,
      ...Object.values(this.faces),
      ...Object.values(this.tops),
      ...Object.values(this.bottoms),
      ...Object.values(this.headwear),
    ];
  }

  get drawn(): number {
    return this.body.near.drawn + this.body.far.drawn;
  }

  begin(): void {
    for (const layer of this.allLayers) {
      layer.near.begin();
      layer.far.begin();
    }
  }

  end(): void {
    for (const layer of this.allLayers) {
      layer.near.end();
      layer.far.end();
    }
  }

  push(figure: Figure, motion: Motion, lift = 0, detail: FigureDetail = "near"): void {
    const outfit = crowdOutfit(figure.variant);
    this.position.set(figure.x, figure.z + lift, -figure.y);
    this.rotation.setFromAxisAngle(UP, figure.yaw);
    this.base.compose(this.position, this.rotation, this.size);
    const colours = dressed(figure.variant, figure.look, figure.top, this.colours);
    this.headwearColours.skin = colours.skin;
    this.headwearColours.hair = colours.hair;
    this.headwearColours.top = colours.headwear;
    this.headwearColours.bottom = colours.bottom;
    const rows = motionRows(this.table, motion, this.rows);
    const face = figure.face ?? colours.face;
    this.body[detail].pushZoned(this.base, colours, rows);
    this.faces[face][detail].pushZoned(this.base, colours, rows);
    this.tops[outfit.top][detail].pushZoned(this.base, colours, rows);
    this.bottoms[outfit.bottom][detail].pushZoned(this.base, colours, rows);
    this.headwear[outfit.headwear][detail].pushZoned(this.base, this.headwearColours, rows);
  }

  dispose(): void {
    for (const layer of this.allLayers) {
      layer.near.dispose();
      layer.far.dispose();
      for (const geometry of layer.geometries) geometry.dispose();
    }
  }
}
