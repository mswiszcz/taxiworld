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

export const FACE_KINDS: ReadonlySet<string> = new Set(["eye", "brow", "mouth", "nose"]);

export interface KitSource {
  model(file: string): Promise<Object3D>;
  atlas(): Promise<Texture>;
}

export function bodyFile(body: PersonaBody): string {
  return `body_base_${body}`;
}

export function pieceFile(piece: PersonaPieceId, body: PersonaBody): string {
  return body === "female" ? `${piece}_f` : piece;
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

export class PersonaKit {
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly warned = new Set<string>();
  private atlas: Promise<Texture | undefined> | undefined;

  constructor(private readonly source: KitSource) {}

  async model(file: string): Promise<Object3D | undefined> {
    try {
      return await this.source.model(file);
    } catch (error) {
      this.warn(file, error);
      return undefined;
    }
  }

  /** One material per (kind, colour), shared by every figure; textured ones get the atlas once it loads. */
  material(source: Material, tint: string | undefined, textured: boolean): Material {
    if (!(source instanceof MeshStandardMaterial)) return source;
    const kind = materialKind(source);
    const color = tint ?? `#${source.color.getHexString()}`;
    const key = `${kind}:${color}`;
    let material = this.materials.get(key);
    if (!material) {
      material = source.clone();
      material.name = kind;
      material.color.set(color);
      this.materials.set(key, material);
      if (textured) this.texture(material);
    }
    return material;
  }

  private texture(material: MeshStandardMaterial): void {
    this.atlas ??= this.source.atlas().catch((error: unknown) => {
      this.warn("character_kit atlas", error);
      return undefined;
    });
    void this.atlas.then((map) => {
      if (!map) return;
      material.map = map;
      material.needsUpdate = true;
    });
  }

  private warn(name: string, error: unknown): void {
    if (this.warned.has(name)) return;
    this.warned.add(name);
    console.warn(`Persona kit: ${name} did not load`, error);
  }
}

export async function loadCharacterAtlas(
  size: PropAtlasSize,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/character_kit-${size}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  return texture;
}

export function createPersonaKit(atlasSize: PropAtlasSize): PersonaKit {
  return new PersonaKit({ model: loadModel, atlas: () => loadCharacterAtlas(atlasSize) });
}
