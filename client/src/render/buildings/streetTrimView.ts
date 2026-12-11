import {
  CanvasTexture,
  Color,
  Group,
  MeshStandardMaterial,
  SRGBColorSpace,
  type BufferGeometry,
  type Vector3,
} from "three";
import { InstanceLayer } from "../instanceLayer.ts";
import { TRIM_PIECES, type TrimPiece, type TrimPlacement } from "./decor/streetTrims.ts";

const CELL = 32;
const REFRESH = 3;
const SIGN_WIDTH = 512;
const SIGN_HEIGHT = 256;

const SIGN_BANDS: readonly {
  y: number;
  bg: string;
  border: string;
  text: string;
  label: string;
}[] = [
  { y: 0, bg: "#F4EDD9", border: "#184F36", text: "#164A32", label: "CAFE" },
  { y: 50, bg: "#B8292F", border: "#E8BC42", text: "#FFF6DF", label: "BAKERY" },
  { y: 100, bg: "#1E3E6B", border: "#E8BC42", text: "#FFF6DF", label: "BISTRO" },
  { y: 150, bg: "#F4EDD9", border: "#4B3021", text: "#3D2417", label: "THE CROWN" },
];

export function createShopSignTexture(): CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = SIGN_WIDTH;
  canvas.height = SIGN_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, SIGN_WIDTH, SIGN_HEIGHT);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 32px Impact, 'Arial Black', sans-serif";
  for (const band of SIGN_BANDS) {
    ctx.fillStyle = band.bg;
    ctx.fillRect(0, band.y, SIGN_WIDTH, 50);
    ctx.strokeStyle = band.border;
    ctx.lineWidth = 4;
    ctx.strokeRect(10, band.y + 5, SIGN_WIDTH - 20, 40);
    ctx.fillStyle = band.text;
    ctx.fillText(band.label, SIGN_WIDTH / 2, band.y + 26);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createShopSignEmissiveTexture(): CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = SIGN_WIDTH;
  canvas.height = SIGN_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, SIGN_WIDTH, SIGN_HEIGHT);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 32px Impact, 'Arial Black', sans-serif";
  const neonGlow = ["#2ce8ff", "#ff4a7a", "#ffd147", "#ff8d3b"];
  SIGN_BANDS.forEach((band, index) => {
    ctx.strokeStyle = neonGlow[index % neonGlow.length]!;
    ctx.lineWidth = 4;
    ctx.strokeRect(10, band.y + 5, SIGN_WIDTH - 20, 40);
    ctx.fillStyle = neonGlow[index % neonGlow.length]!;
    ctx.fillText(band.label, SIGN_WIDTH / 2, band.y + 26);
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export class StreetTrimView {
  readonly root = new Group();
  private readonly layers = new Map<TrimPiece, InstanceLayer>();
  private readonly cells = new Map<string, TrimPlacement[]>();
  private readonly material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    flatShading: true,
  });
  private readonly signTexture = createShopSignTexture();
  private readonly signEmissiveTexture = createShopSignEmissiveTexture();
  private readonly shopMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    flatShading: true,
    map: this.signTexture ?? null,
    emissive: new Color("#ffffff"),
    emissiveMap: this.signEmissiveTexture ?? null,
    emissiveIntensity: 0,
  });
  private last: [number, number] | undefined;

  constructor(
    geometries: ReadonlyMap<TrimPiece, BufferGeometry>,
    placements: readonly TrimPlacement[],
    private readonly reach: Readonly<Record<TrimPiece, number>>,
    castShadow = true,
  ) {
    this.root.name = "streetTrims";
    for (const piece of TRIM_PIECES) {
      const geometry = geometries.get(piece);
      if (geometry && reach[piece] > 0)
        this.layers.set(
          piece,
          new InstanceLayer(
            this.root,
            geometry,
            piece.startsWith("trim_shop_") ? this.shopMaterial : this.material,
            {
              colored: true,
              castShadow:
                castShadow &&
                (piece === "trim_portico" ||
                  piece === "balcony_slab" ||
                  piece.startsWith("trim_shop_")),
              receiveShadow: true,
              name: piece,
            },
          ),
        );
    }
    for (const placement of placements) {
      const key = cellKey(placement.x, placement.y);
      this.cells.set(key, [...(this.cells.get(key) ?? []), placement]);
    }
  }

  get drawn(): number {
    return [...this.layers.values()].reduce((sum, layer) => sum + layer.drawn, 0);
  }

  setMoodGlow(intensity: number): void {
    this.shopMaterial.emissiveIntensity = Math.max(0, intensity);
  }

  update(camera: Vector3): void {
    const [x, y] = [camera.x, -camera.z];
    if (this.last && Math.hypot(x - this.last[0], y - this.last[1]) < REFRESH) return;
    this.last = [x, y];
    for (const layer of this.layers.values()) layer.begin();
    const span = Math.ceil(Math.max(...Object.values(this.reach)) / CELL);
    const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    for (let i = cx - span; i <= cx + span; i++)
      for (let j = cy - span; j <= cy + span; j++)
        for (const { piece, x: px, y: py, h, yaw, scale, color } of this.cells.get(`${i},${j}`) ??
          []) {
          if (Math.hypot(px - x, py - y) > this.reach[piece]) continue;
          this.layers.get(piece)?.push(px, h, -py, yaw, scale, color);
        }
    for (const layer of this.layers.values()) layer.end();
  }

  dispose(): void {
    for (const layer of this.layers.values()) layer.dispose();
    this.material.dispose();
    this.shopMaterial.dispose();
    this.signTexture?.dispose();
    this.signEmissiveTexture?.dispose();
    this.root.clear();
  }
}

function cellKey(x: number, y: number): string {
  return `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
}
