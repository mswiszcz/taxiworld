import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  return [element, context];
}

export function hazardTexture(): Texture {
  const [element, context] = canvas(128, 128);
  context.fillStyle = "#F28C18";
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = "rgba(27, 27, 31, 0.14)";
  for (let y = 0; y < 128; y += 32) context.fillRect(10, y, 108, 2);
  context.lineJoin = "miter";
  context.lineCap = "square";
  for (const cy of [32, 96]) {
    const chevron = () => {
      context.beginPath();
      context.moveTo(28, cy + 14);
      context.lineTo(64, cy - 18);
      context.lineTo(100, cy + 14);
    };
    chevron();
    context.strokeStyle = "#1B1B1F";
    context.lineWidth = 20;
    context.stroke();
    chevron();
    context.strokeStyle = "#FFF4B8";
    context.lineWidth = 14;
    context.stroke();
  }
  context.fillStyle = "#2B303B";
  context.fillRect(0, 0, 10, 128);
  context.fillRect(118, 0, 10, 128);
  context.fillStyle = "#464E5E";
  context.fillRect(10, 0, 2, 128);
  context.fillRect(116, 0, 2, 128);
  context.fillStyle = "#1B1B1F";
  context.fillRect(12, 0, 2, 128);
  context.fillRect(114, 0, 2, 128);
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
