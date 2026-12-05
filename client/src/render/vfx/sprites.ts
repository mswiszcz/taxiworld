import { CanvasTexture, SRGBColorSpace, type Texture } from "three";

const SIZE = 64;

function paint(draw: (context: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function puffTexture(): Texture {
  return paint((context) => {
    const blobs: [number, number, number][] = [
      [32, 34, 20],
      [22, 30, 13],
      [42, 28, 14],
      [30, 22, 12],
    ];
    for (const [x, y, r] of blobs) {
      const gradient = context.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.6, "rgba(236,240,246,0.9)");
      gradient.addColorStop(1, "rgba(220,228,238,0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();
    }
  });
}

export function coinTexture(): Texture {
  return paint((context) => {
    context.fillStyle = "#b86a00";
    context.beginPath();
    context.arc(32, 33, 27, 0, Math.PI * 2);
    context.fill();
    const face = context.createLinearGradient(0, 8, 0, 56);
    face.addColorStop(0, "#fff2a8");
    face.addColorStop(0.5, "#ffc21a");
    face.addColorStop(1, "#e39a00");
    context.fillStyle = face;
    context.beginPath();
    context.arc(32, 31, 24, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#9a5a00";
    context.font = "bold 34px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("£", 32, 33);
  });
}

export function confettiTexture(): Texture {
  return paint((context) => {
    context.translate(32, 32);
    context.rotate(0.5);
    context.fillStyle = "#ffffff";
    context.fillRect(-14, -8, 28, 16);
    context.fillStyle = "rgba(0,0,0,0.18)";
    context.fillRect(-14, 2, 28, 6);
  });
}
