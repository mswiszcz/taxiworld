import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevBridge, DevSceneHandle } from "./devBridge.ts";
import {
  TrailerVideoRecorder,
  formatBytes,
  formatDuration,
  resolvePhotoSize,
  resolveVideoSize,
  selectVideoMimeType,
  trailerFilename,
} from "./mediaCapture.ts";
import { trailerPresetConfig } from "./trailerPost.ts";

describe("mediaCapture sizing and codec selection", () => {
  it("resolves screenshot and video sizes with even video dimensions for hardware encoders", () => {
    expect(resolvePhotoSize("viewport", 1440, 900)).toEqual({
      width: 1440,
      height: 900,
      rerender: false,
    });
    expect(resolvePhotoSize("1080p", 1440, 900)).toEqual({
      width: 1920,
      height: 1080,
      rerender: true,
    });
    expect(resolvePhotoSize("4k", 1440, 900)).toEqual({
      width: 3840,
      height: 2160,
      rerender: true,
    });

    expect(resolveVideoSize("1080p", 1365, 767)).toEqual({ width: 1920, height: 1080 });
    expect(resolveVideoSize("viewport", 1365, 767)).toEqual({ width: 1364, height: 766 });
  });

  it("negotiates MIME types and file extensions cleanly across preferences", () => {
    const mp4AndVp9 = (mime: string) =>
      mime === "video/mp4;codecs=avc1.640028,mp4a.40.2" || mime === "video/webm;codecs=vp9,opus";
    expect(selectVideoMimeType("auto", true, mp4AndVp9)).toEqual({
      mimeType: "video/mp4;codecs=avc1.640028,mp4a.40.2",
      extension: "mp4",
    });
    expect(selectVideoMimeType("webm", true, mp4AndVp9)).toEqual({
      mimeType: "video/webm;codecs=vp9,opus",
      extension: "webm",
    });

    const vp9Only = (mime: string) => mime === "video/webm;codecs=vp9";
    expect(selectVideoMimeType("mp4", false, vp9Only)).toEqual({
      mimeType: "video/webm;codecs=vp9",
      extension: "webm",
    });
  });

  it("formats filenames, durations, and byte sizes cleanly", () => {
    const stamp = new Date(2026, 11, 11, 18, 5, 9);
    expect(trailerFilename("photo", "london-westminster", "arcade", "png", stamp)).toBe(
      "taxiworld-shot-london-westminster-arcade-20261211-180509.png",
    );
    expect(trailerFilename("video", "garage", "golden", "mp4", stamp)).toBe(
      "taxiworld-video-garage-golden-20261211-180509.mp4",
    );
    expect(formatDuration(65.4)).toBe("01:05.4");
    expect(formatBytes(2_621_440)).toBe("2.5 MB");
  });
});

describe("TrailerVideoRecorder lifecycle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("records frames on afterRender, clones audio without stopping the source track, and produces a blob", async () => {
    const videoTrack = { stop: vi.fn(), readyState: "live" } as unknown as MediaStreamTrack;
    const clonedAudioTrack = { stop: vi.fn(), readyState: "live" } as unknown as MediaStreamTrack;
    const sourceAudioTrack = {
      stop: vi.fn(),
      readyState: "live",
      clone: vi.fn(() => clonedAudioTrack),
    } as unknown as MediaStreamTrack;

    const fakeCanvas = {
      width: 1920,
      height: 1080,
      getContext: vi.fn(() => null),
      captureStream: vi.fn(() => ({ getVideoTracks: () => [videoTrack] })),
    };
    vi.stubGlobal("document", { createElement: () => fakeCanvas });
    vi.stubGlobal(
      "MediaStream",
      class FakeStream {
        constructor(readonly tracks: MediaStreamTrack[]) {}
      },
    );

    class FakeMediaRecorder {
      static isTypeSupported = (mime: string) => mime.includes("vp9");
      state: "inactive" | "recording" = "inactive";
      mimeType: string;
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_stream: MediaStream, opts: MediaRecorderOptions) {
        this.mimeType = opts.mimeType ?? "video/webm";
      }
      start() {
        this.state = "recording";
        this.ondataavailable?.({ data: new Blob(["chunk1"], { type: this.mimeType }) });
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["chunk2"], { type: this.mimeType }) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

    const afterRenderListeners = new Set<(handle: DevSceneHandle) => void>();
    const handle = {
      kind: "level",
      city: { id: "london" },
      canvas: { width: 1280, height: 720 },
    } as unknown as DevSceneHandle;
    const bridge = {
      active: () => handle,
      addAfterRender: (fn: (h: DevSceneHandle) => void) => {
        afterRenderListeners.add(fn);
        return () => afterRenderListeners.delete(fn);
      },
    } as unknown as DevBridge;

    const recorder = new TrailerVideoRecorder();
    const started = recorder.start(bridge, {
      resolution: "1080p",
      format: "webm",
      includeAudio: true,
      getConfig: () => trailerPresetConfig("arcade"),
      getAudioStream: () =>
        ({ getAudioTracks: () => [sourceAudioTrack] }) as unknown as MediaStream,
    });

    expect(started.width).toBe(1920);
    expect(started.height).toBe(1080);
    expect(started.hasAudio).toBe(true);
    expect(recorder.recording).toBe(true);

    for (const fn of afterRenderListeners) fn(handle);
    for (const fn of afterRenderListeners) fn(handle);
    expect(recorder.frameCount).toBe(2);

    const result = await recorder.stop();
    expect(recorder.recording).toBe(false);
    expect(result.frames).toBe(2);
    expect(result.hasAudio).toBe(true);
    expect(result.blob.size).toBeGreaterThan(0);
    expect(result.filename.endsWith(".webm")).toBe(true);
    expect(videoTrack.stop).toHaveBeenCalledTimes(1);
    expect(clonedAudioTrack.stop).toHaveBeenCalledTimes(1);
    expect(sourceAudioTrack.stop).not.toHaveBeenCalled();
    expect(afterRenderListeners.size).toBe(0);
    recorder.dispose();
  });
});
