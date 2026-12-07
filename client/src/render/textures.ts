import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  return [element, context];
}

function repeating(texture: Texture, metresX: number, metresY: number): Texture {
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / metresX, 1 / metresY);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const TROUGH = [0x1d, 0x7f, 0xd8] as const;
const SWELL = [0x3f, 0xa9, 0xf5] as const;
const CREST = [0xea, 0xf6, 0xff] as const;

export function waterTexture(): Texture {
  const size = 128;
  const [element, context] = canvas(size, size);
  const pixels = context.createImageData(size, size);
  const turn = (Math.PI * 2) / size;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * turn;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * turn;
      const swell = Math.sin(2 * u + v + Math.cos(2 * v - u)) * 0.6 + Math.sin(3 * v - u) * 0.4;
      const wave = Math.sin(9 * v + 3 * u + 1.8 * Math.sin(2 * u + v) + Math.cos(5 * u - 2 * v));
      const crest = Math.pow(Math.max(0, wave), 4) * (0.5 + 0.5 * Math.sin(5 * u + 3 * v));
      const body = Math.max(0, Math.min(1, 0.5 + swell * 0.32 + wave * 0.12));
      const foam = Math.min(1, crest * 0.85);
      const i = (y * size + x) * 4;
      for (const channel of [0, 1, 2] as const) {
        pixels.data[i + channel] =
          (TROUGH[channel] + (SWELL[channel] - TROUGH[channel]) * body) * (1 - foam) +
          CREST[channel] * foam;
      }
      pixels.data[i + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return repeating(new CanvasTexture(element), 38, 30);
}

export function labelSprite(text: string, color = "#ffffff", background = "rgba(10,14,20,0.8)") {
  const [element, context] = canvas(512, 128);
  context.fillStyle = background;
  context.beginPath();
  context.roundRect(4, 4, 504, 120, 28);
  context.fill();
  context.fillStyle = color;
  context.font = "bold 56px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 256, 66, 480);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, fog: false }));
  sprite.renderOrder = 10;
  return sprite;
}

export function taxiSignTexture(): Texture {
  const [element, context] = canvas(128, 32);
  context.fillStyle = "#ffd23f";
  context.fillRect(0, 0, 128, 32);
  context.fillStyle = "#1b1b1f";
  context.font = "bold 26px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("TAXI", 64, 17);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function hazardTexture(): Texture {
  const [element, context] = canvas(64, 64);
  context.fillStyle = "#ffcf1f";
  context.fillRect(0, 0, 64, 64);
  context.fillStyle = "#1b1b1f";
  for (let i = -64; i < 128; i += 32) {
    context.beginPath();
    context.moveTo(i, 0);
    context.lineTo(i + 16, 0);
    context.lineTo(i + 16 + 64, 64);
    context.lineTo(i + 64, 64);
    context.closePath();
    context.fill();
  }
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function parcelTexture(): Texture {
  const [element, context] = canvas(128, 128);
  context.fillStyle = "#d7263d";
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = "#ffd23f";
  context.fillRect(54, 0, 20, 128);
  context.fillRect(0, 54, 128, 20);
  context.fillStyle = "#ffffff";
  context.strokeStyle = "#1b1b1f";
  context.lineWidth = 8;
  context.font = "900 92px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.strokeText("?", 64, 70);
  context.fillText("?", 64, 70);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function radialTexture(inner: string, outer: string): Texture {
  const [element, context] = canvas(64, 64);
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

let parcelCache: Texture | undefined;
const radialCache = new Map<string, Texture>();

export function cachedParcelTexture(): Texture {
  parcelCache ??= parcelTexture();
  return parcelCache;
}

export function cachedRadialTexture(inner: string, outer: string): Texture {
  const key = `${inner}|${outer}`;
  let texture = radialCache.get(key);
  if (!texture) {
    texture = radialTexture(inner, outer);
    radialCache.set(key, texture);
  }
  return texture;
}
