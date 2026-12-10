import {
  CanvasTexture,
  ClampToEdgeWrapping,
  RepeatWrapping,
  SRGBColorSpace,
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

export function parkRampDeckTexture(): Texture {
  const [element, context] = canvas(128, 128);
  context.fillStyle = "#698C4E";
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = "#5D8043";
  context.fillRect(0, 0, 128, 32);
  context.fillRect(0, 64, 128, 32);
  context.fillStyle = "#749857";
  context.fillRect(0, 32, 128, 32);
  context.fillRect(0, 96, 128, 32);
  // Subtle compacted gravel/earth tyre-track bands
  context.fillStyle = "rgba(128, 114, 86, 0.28)";
  context.fillRect(22, 0, 22, 128);
  context.fillRect(84, 0, 22, 128);
  // Pale limestone directional launch chevrons pointing +v (upward on canvas -> toward lip)
  context.lineJoin = "miter";
  context.lineCap = "square";
  for (const cy of [34, 98]) {
    const chevron = () => {
      context.beginPath();
      context.moveTo(32, cy + 14);
      context.lineTo(64, cy - 14);
      context.lineTo(96, cy + 14);
    };
    chevron();
    context.strokeStyle = "rgba(40, 52, 30, 0.35)";
    context.lineWidth = 14;
    context.stroke();
    chevron();
    context.strokeStyle = "#E6E2D3";
    context.lineWidth = 9;
    context.stroke();
  }
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function parkRampWallTexture(): Texture {
  const [element, context] = canvas(128, 128);
  context.fillStyle = "#A69C8B";
  context.fillRect(0, 0, 128, 128);
  const shades = ["#998F7E", "#B5AC9C", "#A19685", "#ACA291"];
  const rows = 4;
  const rowH = 128 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = r % 2 === 0 ? 0 : 32;
    for (let c = -1; c < 3; c++) {
      const x = c * 64 + offset;
      context.fillStyle = shades[(r * 3 + c + 4) % shades.length]!;
      context.fillRect(x + 2, y + 2, 60, rowH - 4);
    }
  }
  context.fillStyle = "#7D7466";
  for (let r = 0; r < rows; r++) context.fillRect(0, r * rowH, 128, 3);
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function plazaRampDeckTexture(): Texture {
  const [element, context] = canvas(128, 128);
  context.fillStyle = "#C2BBB1";
  context.fillRect(0, 0, 128, 128);
  const rows = 4;
  const cols = 4;
  const w = 128 / cols;
  const h = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      context.fillStyle = (r + c) % 2 === 0 ? "#CCC6BC" : "#BDB6AC";
      context.fillRect(c * w + 1, r * h + 1, w - 2, h - 2);
    }
  }
  context.fillStyle = "rgba(85, 80, 74, 0.28)";
  for (let i = 1; i < rows; i++) context.fillRect(0, i * h - 1, 128, 2);
  for (let i = 1; i < cols; i++) context.fillRect(i * w - 1, 0, 2, 128);
  // Inlaid dark granite + brass-gold launch chevrons pointing toward lip
  context.lineJoin = "miter";
  context.lineCap = "square";
  for (const cy of [34, 98]) {
    const chevron = () => {
      context.beginPath();
      context.moveTo(30, cy + 14);
      context.lineTo(64, cy - 16);
      context.lineTo(98, cy + 14);
    };
    chevron();
    context.strokeStyle = "#48443F";
    context.lineWidth = 15;
    context.stroke();
    chevron();
    context.strokeStyle = "#E8C36A";
    context.lineWidth = 8;
    context.stroke();
  }
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function plazaRampWallTexture(): Texture {
  const [element, context] = canvas(128, 128);
  context.fillStyle = "#B0A99D";
  context.fillRect(0, 0, 128, 128);
  const rows = 4;
  const rowH = 128 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = r % 2 === 0 ? 0 : 32;
    for (let c = -1; c < 3; c++) {
      const x = c * 64 + offset;
      context.fillStyle = (r + c) % 2 === 0 ? "#B8B1A5" : "#AAA397";
      context.fillRect(x + 2, y + 2, 60, rowH - 3);
    }
    context.fillStyle = "#8B8478";
    context.fillRect(0, y, 128, 2);
  }
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function speedBumpTexture(): Texture {
  const [element, context] = canvas(256, 256);
  context.fillStyle = "#22252B";
  context.fillRect(0, 0, 256, 256);
  // Two bold UK traffic-yellow vertical bands per tile (U wraps laterally across carriageway)
  context.fillStyle = "#FFC820";
  context.fillRect(0, 0, 64, 256);
  context.fillRect(128, 0, 64, 256);
  // Subtle rubber grip ribs across the bump
  context.fillStyle = "rgba(0, 0, 0, 0.14)";
  for (let y = 0; y < 256; y += 32) context.fillRect(0, y, 256, 4);
  // Crisp white UK TSRGD triangular speed-hump markings pointing toward v = 1 (canvas top y = 0)
  // Note: CanvasTexture flipY = true by default, so v = 0 is bottom (y = 256) and v = 1 is top (y = 0).
  for (const cx of [32, 96, 160, 224]) {
    context.beginPath();
    context.moveTo(cx - 22, 226);
    context.lineTo(cx, 54);
    context.lineTo(cx + 22, 226);
    context.closePath();
    context.fillStyle = "#FFFFFF";
    context.fill();
    context.strokeStyle = "#1B1B1F";
    context.lineWidth = 3;
    context.stroke();
  }
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function speedBumpSignTexture(): Texture {
  const [element, context] = canvas(256, 384);
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, 256, 384);

  // Upper region (y = 0..240 -> UV v = 0.375..1.0): UK red warning triangle + tall black hump dome
  const topX = 128;
  const topY = 22;
  const botL = [22, 214] as const;
  const botR = [234, 214] as const;
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(topX, topY);
  context.lineTo(botR[0], botR[1]);
  context.lineTo(botL[0], botL[1]);
  context.closePath();
  context.fillStyle = "#FFFFFF";
  context.fill();
  context.strokeStyle = "#D81E1E";
  context.lineWidth = 22;
  context.stroke();

  // Flat road baseline + absurdly tall speed-hump dome inside triangle
  context.fillStyle = "#1B1B1F";
  context.fillRect(62, 186, 132, 12);
  context.beginPath();
  context.moveTo(86, 188);
  context.quadraticCurveTo(128, 72, 170, 188);
  context.closePath();
  context.fill();

  // Lower region (y = 256..384 -> UV v = 0.0..0.333): supplementary "SPEED BUMP" plate
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 256, 256, 128);
  context.strokeStyle = "#1B1B1F";
  context.lineWidth = 10;
  context.strokeRect(10, 266, 236, 108);
  context.fillStyle = "#1B1B1F";
  context.font = "900 40px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("SPEED", 128, 300);
  context.fillText("BUMP", 128, 344);

  const texture = new CanvasTexture(element);
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** UK warning triangle and bright-yellow ROAD ENDS plate matching the speedBumpSign UV atlas. */
export function roadEndSignTexture(): Texture {
  const [element, context] = canvas(256, 384);
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, 256, 384);

  // Upper region (y = 0..240 -> UV v = 0.375..1.0): UK red warning triangle
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(128, 22);
  context.lineTo(234, 214);
  context.lineTo(22, 214);
  context.closePath();
  context.fillStyle = "#FFFFFF";
  context.fill();
  context.strokeStyle = "#D81E1E";
  context.lineWidth = 22;
  context.stroke();

  // Pictogram: broken quay/road slab on the right + tipping car + water waves below
  context.fillStyle = "#1B1B1F";
  context.fillRect(62, 162, 74, 24);
  context.beginPath();
  context.moveTo(136, 162);
  context.lineTo(148, 174);
  context.lineTo(132, 186);
  context.closePath();
  context.fill();

  context.save();
  context.translate(142, 145);
  context.rotate(0.45);
  context.fillStyle = "#1B1B1F";
  context.fillRect(-16, -9, 32, 14);
  context.fillRect(-9, -17, 18, 9);
  context.beginPath();
  context.arc(-10, 6, 4.5, 0, Math.PI * 2);
  context.arc(10, 6, 4.5, 0, Math.PI * 2);
  context.fill();
  context.restore();

  context.strokeStyle = "#1E88E5";
  context.lineWidth = 6;
  context.beginPath();
  context.moveTo(124, 196);
  context.quadraticCurveTo(140, 188, 156, 196);
  context.quadraticCurveTo(172, 204, 188, 196);
  context.stroke();

  // Lower region (y = 256..384 -> UV v = 0.0..0.333): yellow "ROAD ENDS" warning plate
  context.fillStyle = "#FFD23F";
  context.fillRect(0, 256, 256, 128);
  context.strokeStyle = "#1B1B1F";
  context.lineWidth = 10;
  context.strokeRect(10, 266, 236, 108);
  context.fillStyle = "#1B1B1F";
  context.font = "900 40px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("ROAD", 128, 300);
  context.fillText("ENDS", 128, 344);

  const texture = new CanvasTexture(element);
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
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
