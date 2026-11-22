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

export function waterTexture(): Texture {
  const [element, context] = canvas(128, 128);
  const gradient = context.createLinearGradient(0, 0, 128, 128);
  gradient.addColorStop(0, "#3FA9F5");
  gradient.addColorStop(1, "#1D7FD8");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    const x = (i * 53) % 128;
    const y = (i * 29) % 128;
    context.fillStyle = i % 4 === 0 ? "rgba(255,255,255,0.85)" : "rgba(160,220,255,0.55)";
    context.fillRect(x, y, 6 + (i % 5) * 3, 2);
  }
  return repeating(new CanvasTexture(element), 18, 18);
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
