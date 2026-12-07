import {
  MeshStandardMaterial,
  SRGBColorSpace,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import {
  EYE_COLORS,
  HAIR_COLORS,
  PERSONA_ITEMS,
  pieceModel,
  pieceSkin,
  SKIN_ROWS,
  SKIN_SHEET,
  SKIN_TONES,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
  type PersonaPieceId,
} from "@taxiworld/shared";
import type { TextureLoad } from "../adView.ts";
import { loadModel } from "../assets.ts";
import { loadKtx2 } from "../ktx2.ts";
import type { PropAtlasSize } from "../quality.ts";
import { tintTwice } from "./skinTint.ts";

export const FACE_KINDS: ReadonlySet<string> = new Set(["eye", "brow", "mouth", "nose"]);

export interface KitSource {
  model(file: string): Promise<Object3D>;
  atlas(): Promise<Texture>;
  skins(): Promise<Texture>;
}

export function bodyFile(body: PersonaBody): string {
  return `body_base_${body}`;
}

export function pieceFile(piece: PersonaPieceId, body: PersonaBody): string {
  const model = pieceModel(piece);
  return body === "female" ? `${model}_f` : model;
}

/** Blender suffixes duplicated material names (`eye.001`); the kind is the name without it. */
export function materialKind(material: Material): string {
  return material.name.replace(/\.\d+$/, "");
}

export function bodyTint(kind: string, persona: Persona): string | undefined {
  if (kind === "skin" || kind === "nose") return SKIN_TONES[persona.skin];
  if (kind === "eye") return EYE_COLORS[persona.eyeColor];
  if (kind === "brow") return HAIR_COLORS[persona.hairColor];
  return undefined;
}

export function itemTint(item: PersonaItemId, persona: Persona): string {
  const { color, slot } = PERSONA_ITEMS[item];
  return color ?? HAIR_COLORS[slot === "beard" ? persona.beardColor : persona.hairColor]!;
}

export function isDetail(material: Material): boolean {
  return materialKind(material) === "detail";
}

/** A piece's `detail` material keeps the atlas colours (white × atlas); every other one takes the item's tint. */
export function pieceMaterialTint(
  material: Material,
  item: PersonaItemId,
  persona: Persona,
): string {
  return isDetail(material) ? "#ffffff" : itemTint(item, persona);
}

/** A painted piece's row of the skin sheet and the colour of the areas the skin marks as second. */
export interface PieceSkin {
  row: number;
  second?: string;
}

export function itemSkin(item: PersonaItemId): PieceSkin | undefined {
  const { piece, second } = PERSONA_ITEMS[item];
  const row = pieceSkin(piece);
  return row === undefined ? undefined : { row, ...(second && { second }) };
}

/** The sheet narrowed to one skin's row: a painted piece's UVs span a whole row, front and back. */
export function skinRow(sheet: Texture, skin: number): Texture {
  const row = sheet.clone();
  row.repeat.set(1, 1 / SKIN_ROWS);
  row.offset.set(0, skin / SKIN_ROWS);
  row.needsUpdate = true;
  return row;
}

export class PersonaKit {
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly warned = new Set<string>();
  private atlas: Promise<Texture | undefined> | undefined;
  private sheet: Promise<Texture | undefined> | undefined;
  private readonly rows = new Map<number, Promise<Texture | undefined>>();

  constructor(private readonly source: KitSource) {}

  async model(file: string): Promise<Object3D | undefined> {
    try {
      return await this.source.model(file);
    } catch (error) {
      this.warn(file, error);
      return undefined;
    }
  }

  /**
   * One material per (kind, colour, skin, second colour), shared by every figure; textured ones
   * get their texture once it loads: the kit atlas, or for a painted piece its row of the skin
   * sheet, drawn in the tint and, where the skin marks it, in `skin.second`.
   */
  material(
    source: Material,
    tint: string | undefined,
    textured: boolean,
    skin?: PieceSkin,
  ): Material {
    if (!(source instanceof MeshStandardMaterial)) return source;
    const kind = materialKind(source);
    const color = tint ?? `#${source.color.getHexString()}`;
    const key = `${kind}:${color}:${skin ? `${skin.row}:${skin.second ?? ""}` : ""}`;
    let material = this.materials.get(key);
    if (!material) {
      material = source.clone();
      material.name = kind;
      material.color.set(color);
      this.materials.set(key, material);
      if (skin) tintTwice(material, skin.second ?? color);
      if (textured) this.texture(material, skin ? this.skinMap(skin.row) : this.atlasMap());
    }
    return material;
  }

  private texture(material: MeshStandardMaterial, loading: Promise<Texture | undefined>): void {
    void loading.then((map) => {
      if (!map) return;
      material.map = map;
      material.needsUpdate = true;
    });
  }

  private atlasMap(): Promise<Texture | undefined> {
    this.atlas ??= this.source.atlas().catch((error: unknown) => {
      this.warn("character_kit atlas", error);
      return undefined;
    });
    return this.atlas;
  }

  private skinMap(skin: number): Promise<Texture | undefined> {
    this.sheet ??= this.source.skins().catch((error: unknown) => {
      this.warn(`${SKIN_SHEET} sheet`, error);
      return undefined;
    });
    let row = this.rows.get(skin);
    if (!row) {
      row = this.sheet.then((sheet) => sheet && skinRow(sheet, skin));
      this.rows.set(skin, row);
    }
    return row;
  }

  private warn(name: string, error: unknown): void {
    if (this.warned.has(name)) return;
    this.warned.add(name);
    console.warn(`Persona kit: ${name} did not load`, error);
  }
}

export async function loadKitTexture(
  name: string,
  size: PropAtlasSize,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/${name}-${size}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  return texture;
}

export function createPersonaKit(atlasSize: PropAtlasSize): PersonaKit {
  return new PersonaKit({
    model: loadModel,
    atlas: () => loadKitTexture("character_kit", atlasSize),
    skins: () => loadKitTexture(SKIN_SHEET, atlasSize),
  });
}
