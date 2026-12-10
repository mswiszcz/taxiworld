import {
  CLOTHING_COLORS,
  HAIR_COLORS,
  PERSONA_ITEMS,
  SKIN_TONES,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
  type PersonaSlot,
} from "@taxiworld/shared";
import {
  Color,
  DoubleSide,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { loadModel } from "../assets.ts";
import { loadPackAtlas } from "../packAtlas.ts";
import type { QualityProfile } from "../quality.ts";
import { applySharedStaticShadowMaterial } from "../staticShadow.ts";
import { withHeroRim, withStylizedWrap } from "../stylizedLighting.ts";

/** Linear luminance of the neutral 0.8 sRGB ramp painted into the character atlas. */
export const ZONE_NEUTRAL = new Color().setRGB(0.8, 0.8, 0.8, SRGBColorSpace).r;

export interface KitSource {
  model(file: string): Promise<Object3D>;
  atlas(): Promise<Texture>;
}

export function bodyFile(body: PersonaBody): string {
  return `body_base_${body}`;
}

export function pieceFile(item: PersonaItemId, body: PersonaBody): string {
  return body === "female" && PERSONA_ITEMS[item].slot !== "beard" ? `${item}_f` : item;
}

export function materialKind(material: Material): string {
  return material.name.toLowerCase().replace(/\.\d+$/, "");
}

export function itemTint(slot: PersonaSlot, persona: Persona): string | undefined {
  if (slot === "hair") return HAIR_COLORS[persona.hairColor];
  if (slot === "beard") return HAIR_COLORS[persona.beardColor];
  if (slot === "top") return CLOTHING_COLORS[persona.topColor];
  if (slot === "bottom") return CLOTHING_COLORS[persona.bottomColor];
  return undefined;
}

export function meshTint(
  source: Material,
  slot: PersonaSlot | "body",
  persona: Persona,
): string | undefined {
  const kind = materialKind(source);
  if (kind === "skin") return SKIN_TONES[persona.skin];
  if (kind === "tint" && slot !== "body") return itemTint(slot, persona);
  return undefined;
}

function tintColor(tint: string | undefined): Color {
  if (!tint) return new Color(0xffffff);
  return new Color(tint).multiplyScalar(1 / ZONE_NEUTRAL);
}

/** Loads, caches, and shades modular persona meshes and their shared character atlas. */
export class PersonaKit {
  private readonly scenes = new Map<string, Promise<Object3D | undefined>>();
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly warned = new Set<string>();
  private atlasPromise: Promise<Texture | undefined> | undefined;
  private atlasTexture: Texture | undefined;

  constructor(private readonly source: KitSource) {}

  atlas(): Promise<Texture | undefined> {
    if (!this.atlasPromise) {
      this.atlasPromise = this.source
        .atlas()
        .then((texture) => {
          this.atlasTexture = texture;
          for (const mat of this.materials.values()) {
            if (mat.map !== texture) {
              mat.map = texture;
              mat.needsUpdate = true;
            }
          }
          return texture;
        })
        .catch((error: unknown) => {
          this.warn("pack_characters atlas", error);
          return undefined;
        });
    }
    return this.atlasPromise;
  }

  model(file: string): Promise<Object3D | undefined> {
    let pending = this.scenes.get(file);
    if (!pending) {
      pending = Promise.all([
        this.source.model(file).catch((error: unknown) => {
          this.warn(file, error);
          return undefined;
        }),
        this.atlas(),
      ]).then(([scene]) => scene);
      this.scenes.set(file, pending);
    }
    return pending;
  }

  body(body: PersonaBody): Promise<Object3D | undefined> {
    return this.model(bodyFile(body));
  }

  piece(item: PersonaItemId, body: PersonaBody): Promise<Object3D | undefined> {
    return this.model(pieceFile(item, body));
  }

  material(source: Material, tint: string | undefined): MeshStandardMaterial {
    const kind = materialKind(source);
    const key = `${kind}:${tint ?? ""}`;
    const existing = this.materials.get(key);
    if (existing) return existing;

    const created = withHeroRim(
      withStylizedWrap(
        new MeshStandardMaterial({
          name: kind,
          color: tintColor(tint),
          map: this.atlasTexture ?? null,
          flatShading: true,
          roughness: 0.85,
          metalness: 0,
          side: DoubleSide,
        }),
      ),
    );
    applySharedStaticShadowMaterial(created);
    this.materials.set(key, created);
    void this.atlas();
    return created;
  }

  dispose(): void {
    for (const mat of this.materials.values()) mat.dispose();
    this.materials.clear();
    this.scenes.clear();
    this.warned.clear();
    this.atlasTexture = undefined;
    this.atlasPromise = undefined;
  }

  private warn(name: string, error: unknown): void {
    if (this.warned.has(name)) return;
    this.warned.add(name);
    console.warn(`Persona kit: ${name} did not load`, error);
  }
}

export function createPersonaKit(
  quality: Pick<QualityProfile, "packAtlas" | "anisotropy">,
): PersonaKit {
  return new PersonaKit({
    model: loadModel,
    atlas: () => loadPackAtlas("characters", quality),
  });
}
