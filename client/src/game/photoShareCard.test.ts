import { describe, expect, it, vi } from "vitest";
import {
  CLEAN_PHOTO_HEIGHT,
  CLEAN_PHOTO_WIDTH,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  photoShareCaption,
  photoShareFilename,
  renderShareCard,
  speedVerdict,
} from "./photoShareCard.ts";
import type { ShiftPhoto } from "./shiftPhotos.ts";

function make2dCanvasStub() {
  const texts: string[] = [];
  const drawImage = vi.fn();
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    shadowColor: "",
    shadowBlur: 0,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arcTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage,
    measureText: (text: string) => ({ width: text.length * 14 }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    fillText: vi.fn((text: string) => {
      texts.push(text);
    }),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx, texts, drawImage };
}

function makeSpeedcamPhoto(): ShiftPhoto {
  return {
    id: 1,
    kind: "speedcam",
    score: 96,
    headline: "CAUGHT! 96 MPH",
    subline: "WHITEHALL · PHOTO RADAR",
    badge: "96 MPH",
    stamp: "CAUGHT!",
    location: "WHITEHALL",
    mph: 96,
    cameraId: 4,
    driverName: "Mati",
    cabName: "London Cruiser",
    canvas: { width: 1920, height: 1080 } as HTMLCanvasElement,
  };
}

function makePostcardPhoto(): ShiftPhoto {
  return {
    id: 2,
    kind: "postcard",
    score: 264,
    headline: "GREETINGS FROM BIG BEN!",
    subline: "SPEEDY DROP-OFF · +£64",
    badge: "SPEEDY!",
    stamp: "LONDON",
    location: "BIG BEN",
    earnedFormatted: "£64",
    driverName: "Mati",
    cabName: "London Cruiser",
    canvas: { width: 1280, height: 720 } as HTMLCanvasElement,
  };
}

describe("photoShareCard", () => {
  it("maps speed thresholds to tiered arcade verdicts", () => {
    expect(speedVerdict(72)).toMatchObject({ label: "SPEED TRAP", hot: false });
    expect(speedVerdict(86)).toMatchObject({ label: "RECKLESS CABBIE", hot: false });
    expect(speedVerdict(96)).toMatchObject({ label: "LICENCE REVOKED", hot: true });
    expect(speedVerdict(114)).toMatchObject({ label: "WARP SPEED!", hot: true });
  });

  it("generates descriptive export filenames and social captions", () => {
    const speed = makeSpeedcamPhoto();
    const post = makePostcardPhoto();

    expect(photoShareFilename(speed, "card")).toBe("taxiworld-caught-96mph-whitehall.png");
    expect(photoShareFilename(speed, "clean")).toBe("taxiworld-caught-96mph-whitehall-clean.png");
    expect(photoShareFilename(post, "card")).toBe("taxiworld-postcard-big-ben.png");

    const speedCaption = photoShareCaption(speed, { grade: "S", rank: 1, ranked: 10 });
    expect(speedCaption).toContain("96 MPH");
    expect(speedCaption).toContain("WHITEHALL");
    expect(speedCaption).toContain("London Cruiser");
    expect(speedCaption).toContain("Grade S");
    expect(speedCaption).toContain("#1 on the London podium");

    const postCaption = photoShareCaption(post);
    expect(postCaption).toContain("BIG BEN");
    expect(postCaption).toContain("+£64");
  });

  it("renders full 1920x1280 social Share Card for speedcam and postcard photos", () => {
    const speed = makeSpeedcamPhoto();
    const { canvas, texts, drawImage } = make2dCanvasStub();

    renderShareCard(canvas, speed, { grade: "S", money: 342.5, rank: 1, ranked: 10 }, "card");

    expect(canvas.width).toBe(SHARE_CARD_WIDTH);
    expect(canvas.height).toBe(SHARE_CARD_HEIGHT);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(texts).toContain("TAXIWORLD");
    expect(texts).toContain("★ PHOTO RADAR ★");
    expect(texts).toContain("CAM 04 · 1/2000s · WHITEHALL");
    expect(texts).toContain("96 MPH");
    expect(texts).toContain("CAUGHT! 96 MPH");
    expect(texts).toContain("LICENCE REVOKED");
    expect(texts).toContain("#1 LONDON");
    expect(texts).toContain("S");

    const post = makePostcardPhoto();
    const postStub = make2dCanvasStub();
    renderShareCard(postStub.canvas, post, { grade: "A", money: 220 }, "card");
    expect(postStub.canvas.width).toBe(SHARE_CARD_WIDTH);
    expect(postStub.canvas.height).toBe(SHARE_CARD_HEIGHT);
    expect(postStub.texts).toContain("★ LONDON POSTCARD ★");
    expect(postStub.texts).toContain("GREETINGS FROM BIG BEN!");
    expect(postStub.texts).toContain("EXPRESS");
  });

  it("renders 1920x1080 clean upscaled mode with minimal watermark", () => {
    const post = makePostcardPhoto();
    const { canvas, ctx, texts, drawImage } = make2dCanvasStub();

    renderShareCard(canvas, post, {}, "clean");

    expect(canvas.width).toBe(CLEAN_PHOTO_WIDTH);
    expect(canvas.height).toBe(CLEAN_PHOTO_HEIGHT);
    expect(ctx.imageSmoothingEnabled).toBe(true);
    expect(ctx.imageSmoothingQuality).toBe("high");
    expect(drawImage).toHaveBeenCalledWith(
      post.canvas,
      0,
      0,
      1280,
      720,
      0,
      0,
      CLEAN_PHOTO_WIDTH,
      CLEAN_PHOTO_HEIGHT,
    );
    expect(texts).toEqual(["TAXIWORLD · LONDON"]);
  });
});
