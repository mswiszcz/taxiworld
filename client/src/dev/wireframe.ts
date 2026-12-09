import type { Material, Mesh, Object3D } from "three";

type WireframeMaterial = Material & {
  wireframe: boolean;
  bumpMap?: unknown;
};

function isWireframeMaterial(material: Material | undefined): material is WireframeMaterial {
  return (
    material !== undefined &&
    "wireframe" in material &&
    typeof (material as { wireframe?: unknown }).wireframe === "boolean"
  );
}

/** Toggles wireframe rendering across mesh materials while preserving custom shaders. */
export class WireframeController {
  private _enabled = false;
  private readonly originals = new WeakMap<WireframeMaterial, boolean>();
  private readonly active = new Set<WireframeMaterial>();

  get enabled(): boolean {
    return this._enabled;
  }

  setEnabled(on: boolean, scene?: Object3D): boolean {
    if (this._enabled === on) {
      if (on && scene) this.apply(scene);
      return this._enabled;
    }
    this._enabled = on;
    if (on) {
      if (scene) this.apply(scene);
    } else {
      this.restore();
    }
    return this._enabled;
  }

  toggle(scene?: Object3D): boolean {
    return this.setEnabled(!this._enabled, scene);
  }

  apply(scene: Object3D): void {
    if (!this._enabled) return;
    scene.traverse((node) => {
      if (node.userData?.devSkipWireframe === true) return;
      if (!(node as Mesh).isMesh) return;
      const mesh = node as Mesh;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!isWireframeMaterial(material)) continue;
        if (!this.originals.has(material)) {
          this.originals.set(material, material.wireframe);
        }
        if (!material.wireframe) {
          material.wireframe = true;
          if ("bumpMap" in material && material.bumpMap) {
            material.needsUpdate = true;
          }
        }
        this.active.add(material);
      }
    });
  }

  restore(): void {
    for (const material of this.active) {
      const original = this.originals.get(material) ?? false;
      if (material.wireframe !== original) {
        material.wireframe = original;
        if ("bumpMap" in material && material.bumpMap) {
          material.needsUpdate = true;
        }
      }
    }
    this.active.clear();
  }

  dispose(): void {
    this._enabled = false;
    this.restore();
  }
}
