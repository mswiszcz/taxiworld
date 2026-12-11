import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import type { SpeedCameraSite } from "../game/speedCameras.ts";
import { toScene } from "./coords.ts";
import { REFLECTION, reflectSky } from "./models/parts.ts";
import type { MarkerEffects } from "./markers.ts";
import { withHeroRim, withStylizedWrap } from "./stylizedLighting.ts";
import { bakedAo, withVertexAo } from "./vertexAo.ts";

const FLASH_DURATION_S = 0.34;
const STRIPE_OFFSETS = [-3.0, -1.5, 0, 1.5, 3.0] as const;
const STRIPE_THICKNESS = 0.28;
const STRIPE_LIFT = 0.045;
const IDLE_FLASH_COLOR = new Color("#fff6cc");
const HOT_FLASH_COLOR = new Color("#ffffff");

interface CameraInstance {
  site: SpeedCameraSite;
  flashMaterial: MeshBasicMaterial | undefined;
  flare: Sprite | undefined;
  flareMaterial: SpriteMaterial | undefined;
  flashStartedAt: number;
}

function createFlareTexture(): Texture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.28, "rgba(255, 248, 210, 0.92)");
  grad.addColorStop(0.65, "rgba(255, 224, 102, 0.32)");
  grad.addColorStop(1, "rgba(255, 224, 102, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Twin-pulse UK GATSO flash envelope over [0, FLASH_DURATION_S]. */
export function gatsoFlashIntensity(elapsed: number): number {
  if (elapsed < 0 || elapsed >= FLASH_DURATION_S) return 0;
  if (elapsed < 0.09) return 1 - (elapsed / 0.09) * 0.45;
  if (elapsed < 0.14) return 0.22;
  if (elapsed < 0.24) return 0.92 - ((elapsed - 0.14) / 0.1) * 0.25;
  return Math.max(0, 0.67 * (1 - (elapsed - 0.24) / (FLASH_DURATION_S - 0.24)));
}

export class SpeedCameraView {
  readonly root = new Group();
  private readonly stripeGroup = new Group();
  private readonly cameraGroup = new Group();
  private readonly instances = new Map<number, CameraInstance>();
  private readonly owned: { dispose: () => void }[] = [];
  private readonly modelOwned: { dispose: () => void }[] = [];
  private flareTexture: Texture | undefined;

  constructor(
    private readonly sites: readonly SpeedCameraSite[],
    private readonly effects: Pick<MarkerEffects, "bloom" | "reducedMotion">,
  ) {
    this.root.add(this.stripeGroup, this.cameraGroup);
    this.buildRoadCalibrationStripes();
  }

  private buildRoadCalibrationStripes(): void {
    if (this.sites.length === 0) return;
    const stripeMat = new MeshBasicMaterial({
      color: "#f5f5f5",
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.owned.push(stripeMat);

    for (const site of this.sites) {
      const spanAcross = Math.min(site.roadHalfWidth * 1.35, 5.4);
      const geo = new PlaneGeometry(STRIPE_THICKNESS, spanAcross);
      geo.rotateX(-Math.PI / 2);
      this.owned.push(geo);

      const cos = Math.cos(site.roadHeading);
      const sin = Math.sin(site.roadHeading);
      for (const offset of STRIPE_OFFSETS) {
        const mesh = new Mesh(geo, stripeMat);
        toScene(
          site.roadPoint[0] + cos * offset,
          site.roadPoint[1] + sin * offset,
          site.groundZ + STRIPE_LIFT,
          mesh.position,
        );
        mesh.rotation.y = site.roadHeading;
        mesh.renderOrder = 2;
        this.stripeGroup.add(mesh);
      }
    }
  }

  setModels(scene: Object3D): void {
    this.clearModels();
    if (this.sites.length === 0) return;

    const wallSource = scene.getObjectByName("speed_camera_wall");
    const parapetSource = scene.getObjectByName("speed_camera_parapet");
    if (!wallSource && !parapetSource) return;

    this.flareTexture = createFlareTexture();
    if (this.flareTexture) this.modelOwned.push(this.flareTexture);

    const sharedMaterials = new Map<Material, MeshStandardMaterial>();
    const toStyledMaterial = (raw: Material): MeshStandardMaterial => {
      const cached = sharedMaterials.get(raw);
      if (cached) return cached;
      const mat =
        raw instanceof MeshStandardMaterial
          ? raw.clone()
          : new MeshStandardMaterial({ color: "#ffd11a", roughness: 0.4 });
      withVertexAo(withHeroRim(withStylizedWrap(mat)));
      reflectSky(mat, mat.metalness > 0.5 ? REFLECTION.chrome : REFLECTION.baked);
      sharedMaterials.set(raw, mat);
      this.modelOwned.push(mat);
      return mat;
    };

    const prepareTemplate = (source: Object3D) => {
      const template = source.clone(true);
      template.position.set(0, 0, 0);
      template.rotation.set(0, 0, 0);
      template.scale.set(1, 1, 1);

      let flashCenter: Vector3 | undefined;
      template.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const geometry = child.geometry.clone();
        geometry.setAttribute("ao", bakedAo(geometry));
        child.geometry = geometry;
        this.modelOwned.push(geometry);

        if (child.name.startsWith("flash_lens")) {
          const position = geometry.getAttribute("position");
          if (position instanceof BufferAttribute) {
            flashCenter = new Box3().setFromBufferAttribute(position).getCenter(new Vector3());
          }
        } else if (Array.isArray(child.material)) {
          child.material = child.material.map(toStyledMaterial);
        } else if (child.material) {
          child.material = toStyledMaterial(child.material);
        }
      });
      return { template, flashCenter };
    };

    const wallTemplate = wallSource ? prepareTemplate(wallSource) : undefined;
    const parapetTemplate = parapetSource ? prepareTemplate(parapetSource) : undefined;

    for (const site of this.sites) {
      const picked = site.mount === "parapet" ? parapetTemplate : wallTemplate;
      if (!picked) continue;

      const clone = picked.template.clone(true);
      toScene(site.anchor[0], site.anchor[1], site.groundZ + site.mountHeight, clone.position);
      clone.rotation.y = site.mountHeading;

      let flashMaterial: MeshBasicMaterial | undefined;
      clone.traverse((child) => {
        if (!(child instanceof Mesh) || !child.name.startsWith("flash_lens")) return;
        flashMaterial = new MeshBasicMaterial({
          color: IDLE_FLASH_COLOR.clone(),
        });
        this.modelOwned.push(flashMaterial);
        child.material = flashMaterial;
      });

      let flare: Sprite | undefined;
      let flareMaterial: SpriteMaterial | undefined;
      if (this.flareTexture && picked.flashCenter) {
        flareMaterial = new SpriteMaterial({
          map: this.flareTexture,
          color: "#ffffff",
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
        });
        this.modelOwned.push(flareMaterial);
        flare = new Sprite(flareMaterial);
        flare.position.copy(picked.flashCenter);
        flare.visible = false;
        clone.add(flare);
      }

      this.cameraGroup.add(clone);
      this.instances.set(site.id, {
        site,
        flashMaterial,
        flare,
        flareMaterial,
        flashStartedAt: -Infinity,
      });
    }
  }

  triggerFlash(cameraId: number, now: number): void {
    const instance = this.instances.get(cameraId);
    if (!instance) return;
    instance.flashStartedAt = now;
  }

  update(now: number): void {
    const bloomBoost = this.effects.bloom ? 3.4 : 1.8;
    for (const instance of this.instances.values()) {
      const elapsed = now - instance.flashStartedAt;
      const intensity = this.effects.reducedMotion
        ? elapsed >= 0 && elapsed < FLASH_DURATION_S
          ? 0.5
          : 0
        : gatsoFlashIntensity(elapsed);

      if (instance.flashMaterial) {
        if (intensity > 0) {
          instance.flashMaterial.color
            .copy(HOT_FLASH_COLOR)
            .multiplyScalar(1 + intensity * bloomBoost);
        } else {
          instance.flashMaterial.color.copy(IDLE_FLASH_COLOR);
        }
      }

      if (instance.flare && instance.flareMaterial) {
        if (intensity > 0.02) {
          instance.flare.visible = true;
          const size = 1.4 + intensity * 2.4;
          instance.flare.scale.set(size, size, 1);
          instance.flareMaterial.opacity = Math.min(1, intensity * 0.95);
        } else {
          instance.flare.visible = false;
        }
      }
    }
  }

  private clearModels(): void {
    this.cameraGroup.clear();
    this.instances.clear();
    for (const resource of this.modelOwned) resource.dispose();
    this.modelOwned.length = 0;
    this.flareTexture = undefined;
  }

  dispose(): void {
    this.clearModels();
    this.stripeGroup.clear();
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
  }
}
