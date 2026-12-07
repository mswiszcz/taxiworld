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

export function starTexture(): Texture {
  return paint((context) => {
    const points = 5;
    context.translate(32, 33);
    const outline = (reach: number, inner: number) => {
      context.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points - Math.PI / 2;
        const radius = i % 2 === 0 ? reach : inner;
        context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      context.closePath();
      context.fill();
    };
    context.fillStyle = "#2a1600";
    outline(31, 13);
    context.fillStyle = "#ffffff";
    outline(22, 9.5);
  });
}
