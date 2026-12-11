import { describe, expect, it, vi } from "vitest";
import {
  MAX_SHIFT_PHOTOS,
  PHOTO_CAPTURE_HEIGHT,
  PHOTO_CAPTURE_SIZES,
  PHOTO_CAPTURE_WIDTH,
  ShiftPhotoAlbum,
  postcardPhotoRequest,
  speedCamPhotoRequest,
} from "./shiftPhotos.ts";

function makeMockCanvasFactory() {
  const created: Array<{
    width: number;
    height: number;
    drawImage: ReturnType<typeof vi.fn>;
    toDataURL: ReturnType<typeof vi.fn>;
    ctx: {
      drawImage: ReturnType<typeof vi.fn>;
      imageSmoothingEnabled: boolean;
      imageSmoothingQuality: string;
    };
  }> = [];

  const createCanvas = (width: number, height: number) => {
    const drawImage = vi.fn();
    const toDataURL = vi.fn();
    const ctx = {
      drawImage,
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
    };
    const record = { width, height, drawImage, toDataURL, ctx };
    created.push(record);
    return Object.assign(record, {
      getContext: () => ctx,
    }) as unknown as HTMLCanvasElement;
  };

  return { created, createCanvas };
}

describe("ShiftPhotoAlbum", () => {
  it("captures clean 1280x720 snapshots and tags qualityName on low quality profile", () => {
    const { created, createCanvas } = makeMockCanvasFactory();
    const album = new ShiftPhotoAlbum({ qualityName: "low", createCanvas });
    const glCanvas = { width: 1280, height: 720 } as unknown as CanvasImageSource;

    expect(album.enabled).toBe(true);
    expect(album.captureSize).toEqual(PHOTO_CAPTURE_SIZES.low);
    expect(album.captureSize).toEqual({ width: 1280, height: 720 });
    expect(album.hasPending()).toBe(false);
    expect(album.queue(speedCamPhotoRequest(96, "Whitehall"))).toBe(true);
    expect(album.hasPending()).toBe(true);

    const shot = album.captureFromCanvas(glCanvas);
    expect(shot).toBeDefined();
    expect(shot?.qualityName).toBe("low");
    expect(album.list()).toHaveLength(1);
    expect(created).toHaveLength(1);
    expect(created[0]!.width).toBe(1280);
    expect(created[0]!.height).toBe(720);
  });

  it("captures desktop snapshots at 1920x1080 with high-quality smoothing and without calling toDataURL", () => {
    const { created, createCanvas } = makeMockCanvasFactory();
    const album = new ShiftPhotoAlbum({ qualityName: "desktop", createCanvas });
    const glCanvas = {
      width: 1920,
      height: 1080,
      toDataURL: vi.fn(),
    } as unknown as CanvasImageSource & {
      width: number;
      height: number;
      toDataURL: ReturnType<typeof vi.fn>;
    };

    expect(album.captureSize).toEqual(PHOTO_CAPTURE_SIZES.desktop);
    expect(
      album.queue(
        speedCamPhotoRequest(96, "Whitehall", {
          cameraId: 4,
          driverName: "Mati",
          cabName: "London Cruiser",
        }),
      ),
    ).toBe(true);
    expect(album.hasPending()).toBe(true);

    const captured = album.captureFromCanvas(glCanvas);
    expect(album.hasPending()).toBe(false);
    expect(captured).toBeDefined();
    expect(captured?.headline).toBe("CAUGHT! 96 MPH");
    expect(captured?.location).toBe("WHITEHALL");
    expect(captured?.mph).toBe(96);
    expect(captured?.cameraId).toBe(4);
    expect(captured?.driverName).toBe("Mati");
    expect(captured?.cabName).toBe("London Cruiser");
    expect(glCanvas.toDataURL).not.toHaveBeenCalled();

    expect(created).toHaveLength(1);
    expect(created[0]!.width).toBe(PHOTO_CAPTURE_WIDTH);
    expect(created[0]!.height).toBe(PHOTO_CAPTURE_HEIGHT);
    expect(created[0]!.toDataURL).not.toHaveBeenCalled();
    expect(created[0]!.ctx.imageSmoothingEnabled).toBe(true);
    expect(created[0]!.ctx.imageSmoothingQuality).toBe("high");
    expect(created[0]!.drawImage).toHaveBeenCalledWith(
      glCanvas,
      0,
      0,
      PHOTO_CAPTURE_WIDTH,
      PHOTO_CAPTURE_HEIGHT,
    );
  });

  it("center cover-crops non-16:9 source canvases on phone at 1920x1080 without distortion", () => {
    const { created, createCanvas } = makeMockCanvasFactory();
    const album = new ShiftPhotoAlbum({ qualityName: "phone", createCanvas });
    expect(album.captureSize).toEqual({ width: 1920, height: 1080 });

    const wideSource = { width: 2560, height: 1080 } as unknown as CanvasImageSource;
    expect(album.queue(speedCamPhotoRequest(88, "Strand"))).toBe(true);
    const shot = album.captureFromCanvas(wideSource);

    expect(shot?.qualityName).toBe("phone");
    expect(created).toHaveLength(1);
    expect(created[0]!.width).toBe(1920);
    expect(created[0]!.height).toBe(1080);
    // 1080 * (16/9) = 1920 wide crop centered inside 2560 -> sx = 320
    expect(created[0]!.drawImage).toHaveBeenCalledWith(
      wideSource,
      320,
      0,
      1920,
      1080,
      0,
      0,
      1920,
      1080,
    );
  });

  it("caps stored photos at 2, prioritizes higher scores, and keeps speedcam + postcard variety", () => {
    const { created, createCanvas } = makeMockCanvasFactory();
    const album = new ShiftPhotoAlbum({ qualityName: "phone", createCanvas });
    const glCanvas = { width: 1280, height: 720 } as unknown as CanvasImageSource;

    expect(album.queue(speedCamPhotoRequest(72, "Strand"))).toBe(true);
    album.captureFromCanvas(glCanvas);

    expect(album.queue(speedCamPhotoRequest(88, "Pall Mall"))).toBe(true);
    album.captureFromCanvas(glCanvas);

    // Slower speedcam is rejected when 2 faster/equal shots already exist
    expect(album.queue(speedCamPhotoRequest(68, "Jermyn Street"))).toBe(false);

    // Faster speedcam replaces the slowest speedcam (72 MPH), reusing its canvas
    expect(album.queue(speedCamPhotoRequest(104, "Westminster Bridge"))).toBe(true);
    album.captureFromCanvas(glCanvas);

    expect(album.list()).toHaveLength(MAX_SHIFT_PHOTOS);
    expect(album.list().map((p) => p.headline)).toEqual(["CAUGHT! 104 MPH", "CAUGHT! 88 MPH"]);
    expect(created).toHaveLength(MAX_SHIFT_PHOTOS);

    // First Speedy landmark postcard replaces the lower-scored speedcam to keep both kinds
    expect(album.queue(postcardPhotoRequest("Big Ben", "big-ben", "£85", 85))).toBe(true);
    album.captureFromCanvas(glCanvas);

    expect(album.list()).toHaveLength(MAX_SHIFT_PHOTOS);
    expect(album.list().map((p) => p.kind)).toEqual(["speedcam", "postcard"]);
    expect(album.list()[1]!.headline).toBe("GREETINGS FROM BIG BEN!");
    expect(album.list()[1]!.earnedFormatted).toBe("£85");
    expect(created).toHaveLength(MAX_SHIFT_PHOTOS);

    album.clear();
    expect(album.list()).toEqual([]);
    expect(created.every((c) => c.width === 0 && c.height === 0)).toBe(true);
  });
});
