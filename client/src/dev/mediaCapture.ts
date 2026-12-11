import type { DevBridge, DevSceneHandle } from "./devBridge.ts";
import { canvasToPngBlob } from "./screenshot.ts";
import {
  TrailerPostProcessor,
  type TrailerPostConfig,
  type TrailerPresetId,
} from "./trailerPost.ts";

export type PhotoResolution = "viewport" | "1080p" | "4k";
export type VideoResolution = "1080p" | "viewport";
export type VideoFormatPreference = "auto" | "mp4" | "webm";

export interface CaptureSize {
  width: number;
  height: number;
  rerender: boolean;
}

export interface VideoMimeChoice {
  mimeType: string;
  extension: "mp4" | "webm";
}

export interface ScreenshotCaptureResult {
  canvas: HTMLCanvasElement;
  filename: string;
  width: number;
  height: number;
}

export interface VideoCaptureResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  durationSec: number;
  frames: number;
  mimeType: string;
  hasAudio: boolean;
}

export interface VideoStartOptions {
  resolution: VideoResolution;
  format: VideoFormatPreference;
  fps?: number;
  videoBitsPerSecond?: number;
  includeAudio: boolean;
  getConfig: () => TrailerPostConfig;
  getAudioStream?: () => MediaStream | undefined;
}

const DEFAULT_VIDEO_FPS = 60;
const DEFAULT_VIDEO_BPS = 20_000_000;
const DEFAULT_AUDIO_BPS = 192_000;
const RECORDER_TIMESLICE_MS = 250;

function evenDimension(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded & ~1;
}

export function resolvePhotoSize(
  resolution: PhotoResolution,
  canvasWidth: number,
  canvasHeight: number,
): CaptureSize {
  switch (resolution) {
    case "1080p":
      return { width: 1920, height: 1080, rerender: true };
    case "4k":
      return { width: 3840, height: 2160, rerender: true };
    case "viewport":
      return {
        width: Math.max(1, Math.round(canvasWidth)),
        height: Math.max(1, Math.round(canvasHeight)),
        rerender: false,
      };
  }
}

export function resolveVideoSize(
  resolution: VideoResolution,
  canvasWidth: number,
  canvasHeight: number,
): { width: number; height: number } {
  if (resolution === "1080p") return { width: 1920, height: 1080 };
  return {
    width: evenDimension(canvasWidth),
    height: evenDimension(canvasHeight),
  };
}

function defaultMimeSupported(mime: string): boolean {
  return typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
    ? MediaRecorder.isTypeSupported(mime)
    : false;
}

export function selectVideoMimeType(
  preference: VideoFormatPreference,
  includeAudio: boolean,
  isSupported: (mime: string) => boolean = defaultMimeSupported,
): VideoMimeChoice {
  const mp4Candidates = includeAudio
    ? [
        "video/mp4;codecs=avc1.640028,mp4a.40.2",
        "video/mp4;codecs=avc1.4d002a,mp4a.40.2",
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4",
      ]
    : [
        "video/mp4;codecs=avc1.640028",
        "video/mp4;codecs=avc1.4d002a",
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
      ];
  const webmCandidates = includeAudio
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp9",
        "video/webm",
      ]
    : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

  const ordered =
    preference === "webm"
      ? [...webmCandidates, ...mp4Candidates]
      : preference === "mp4"
        ? [...mp4Candidates, ...webmCandidates]
        : [
            ...mp4Candidates.slice(0, 2),
            ...webmCandidates.slice(0, 1),
            ...mp4Candidates.slice(2),
            ...webmCandidates.slice(1),
          ];

  for (const mime of ordered) {
    if (isSupported(mime)) {
      return {
        mimeType: mime,
        extension: mime.startsWith("video/mp4") ? "mp4" : "webm",
      };
    }
  }
  return {
    mimeType: preference === "mp4" ? "video/mp4" : "video/webm",
    extension: preference === "mp4" ? "mp4" : "webm",
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "scene"
  );
}

export function trailerFilename(
  kind: "photo" | "video",
  sceneLabel: string,
  preset: TrailerPresetId,
  extension: "png" | "mp4" | "webm",
  now: Date = new Date(),
): string {
  const stamp = [
    now.getFullYear(),
    pad2(now.getMonth() + 1),
    pad2(now.getDate()),
    "-",
    pad2(now.getHours()),
    pad2(now.getMinutes()),
    pad2(now.getSeconds()),
  ].join("");
  const prefix = kind === "video" ? "taxiworld-video" : "taxiworld-shot";
  return `${prefix}-${slug(sceneLabel)}-${slug(preset)}-${stamp}.${extension}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${pad2(mins)}:${rem.toFixed(1).padStart(4, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sceneNameOf(handle: DevSceneHandle): string {
  return handle.city?.id ?? handle.kind;
}

export async function captureTrailerScreenshot(
  bridge: DevBridge,
  options: {
    config: TrailerPostConfig;
    resolution: PhotoResolution;
    processor?: TrailerPostProcessor;
    now?: Date;
  },
): Promise<ScreenshotCaptureResult> {
  const handle = bridge.active();
  if (!handle) throw new Error("No active 3D scene");
  const size = resolvePhotoSize(options.resolution, handle.canvas.width, handle.canvas.height);
  const ownsProcessor = !options.processor;
  const processor = options.processor ?? new TrailerPostProcessor();
  const timeSeconds = performance.now() / 1000;

  try {
    let sourceCanvas: HTMLCanvasElement;
    if (size.rerender && handle.renderAtSize) {
      let processed = false;
      handle.renderAtSize(size.width, size.height, (rendered) => {
        processor.process(rendered, options.config, timeSeconds, size.width, size.height);
        processed = true;
      });
      if (!processed) throw new Error("High-resolution render did not produce a frame");
      sourceCanvas = processor.canvas;
    } else {
      const captured = await bridge.requestFrameCapture();
      sourceCanvas = processor.process(
        captured.canvas,
        options.config,
        timeSeconds,
        size.width,
        size.height,
      );
    }

    // Clone to an independent 2D canvas so callers can hold/encode it safely even if processor is reused.
    const output = document.createElement("canvas");
    output.width = sourceCanvas.width;
    output.height = sourceCanvas.height;
    const ctx = output.getContext("2d");
    if (!ctx) throw new Error("Couldn't allocate 2D canvas for trailer screenshot");
    ctx.drawImage(sourceCanvas, 0, 0);

    const filename = trailerFilename(
      "photo",
      sceneNameOf(handle),
      options.config.preset,
      "png",
      options.now,
    );
    return {
      canvas: output,
      filename,
      width: output.width,
      height: output.height,
    };
  } finally {
    if (ownsProcessor) processor.dispose();
  }
}

export async function downloadTrailerScreenshot(
  bridge: DevBridge,
  options: {
    config: TrailerPostConfig;
    resolution: PhotoResolution;
    processor?: TrailerPostProcessor;
  },
): Promise<{ filename: string; width: number; height: number; bytes: number }> {
  const shot = await captureTrailerScreenshot(bridge, options);
  const blob = await canvasToPngBlob(shot.canvas);
  triggerBlobDownload(blob, shot.filename);
  return {
    filename: shot.filename,
    width: shot.width,
    height: shot.height,
    bytes: blob.size,
  };
}

export async function copyTrailerScreenshot(
  bridge: DevBridge,
  options: {
    config: TrailerPostConfig;
    resolution: PhotoResolution;
    processor?: TrailerPostProcessor;
  },
): Promise<{ width: number; height: number }> {
  if (typeof ClipboardItem === "undefined" || typeof navigator.clipboard?.write !== "function") {
    throw new Error("Image clipboard copy is unavailable in this browser");
  }
  const shotPromise = captureTrailerScreenshot(bridge, options);
  const blobPromise = shotPromise.then((shot) => canvasToPngBlob(shot.canvas));
  const item = new ClipboardItem({ "image/png": blobPromise });
  await navigator.clipboard.write([item]);
  const shot = await shotPromise;
  return { width: shot.width, height: shot.height };
}

export class TrailerVideoRecorder {
  private processor: TrailerPostProcessor | undefined;
  private recorder: MediaRecorder | undefined;
  private chunks: Blob[] = [];
  private offAfterRender: (() => void) | undefined;
  private ownedTracks: MediaStreamTrack[] = [];
  private startedAt = 0;
  private frames = 0;
  private width = 0;
  private height = 0;
  private mimeType = "video/webm";
  private extension: "mp4" | "webm" = "webm";
  private sceneLabel = "scene";
  private preset: TrailerPresetId = "arcade";
  private hasAudio = false;
  private stopping: Promise<VideoCaptureResult> | undefined;

  get recording(): boolean {
    return this.recorder !== undefined && this.recorder.state === "recording";
  }

  get elapsedSeconds(): number {
    return this.recording ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  get frameCount(): number {
    return this.frames;
  }

  get resolutionLabel(): string {
    return this.width > 0 ? `${this.width}×${this.height}` : "";
  }

  get audioRecorded(): boolean {
    return this.hasAudio;
  }

  start(
    bridge: DevBridge,
    options: VideoStartOptions,
  ): {
    width: number;
    height: number;
    mimeType: string;
    hasAudio: boolean;
  } {
    if (this.recording) throw new Error("Video recording is already running");
    if (typeof MediaRecorder === "undefined") {
      throw new Error("MediaRecorder is not supported in this browser");
    }
    const handle = bridge.active();
    if (!handle) throw new Error("No active 3D scene to record");

    const size = resolveVideoSize(options.resolution, handle.canvas.width, handle.canvas.height);
    if (!this.processor) this.processor = new TrailerPostProcessor();
    this.processor.setSize(size.width, size.height);

    const recordCanvas = this.processor.canvas;
    if (typeof recordCanvas.captureStream !== "function") {
      throw new Error("Canvas captureStream() is not supported in this browser");
    }

    const fps = options.fps ?? DEFAULT_VIDEO_FPS;
    const videoStream = recordCanvas.captureStream(fps);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    this.ownedTracks = [...tracks];

    let audioAttached = false;
    if (options.includeAudio) {
      const audioStream = options.getAudioStream?.();
      if (audioStream) {
        for (const track of audioStream.getAudioTracks()) {
          if (track.readyState === "live") {
            const clone = track.clone();
            tracks.push(clone);
            this.ownedTracks.push(clone);
            audioAttached = true;
          }
        }
      }
    }

    const choice = selectVideoMimeType(options.format, audioAttached);
    const combined = new MediaStream(tracks);
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: options.videoBitsPerSecond ?? DEFAULT_VIDEO_BPS,
      ...(audioAttached ? { audioBitsPerSecond: DEFAULT_AUDIO_BPS } : {}),
    };
    if (MediaRecorder.isTypeSupported?.(choice.mimeType)) {
      recorderOptions.mimeType = choice.mimeType;
    }

    const recorder = new MediaRecorder(combined, recorderOptions);
    this.chunks = [];
    this.frames = 0;
    this.width = size.width;
    this.height = size.height;
    this.mimeType = recorder.mimeType || choice.mimeType;
    this.extension = this.mimeType.startsWith("video/mp4") ? "mp4" : choice.extension;
    this.sceneLabel = sceneNameOf(handle);
    this.preset = options.getConfig().preset;
    this.hasAudio = audioAttached;
    this.startedAt = performance.now();
    this.recorder = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) this.chunks.push(event.data);
    };

    const startTime = this.startedAt;
    this.offAfterRender = bridge.addAfterRender((activeHandle) => {
      if (!this.recording || !this.processor) return;
      const elapsed = (performance.now() - startTime) / 1000;
      const cfg = options.getConfig();
      this.preset = cfg.preset;
      this.processor.process(activeHandle.canvas, cfg, elapsed, size.width, size.height);
      this.frames += 1;
    });

    recorder.start(RECORDER_TIMESLICE_MS);
    return {
      width: size.width,
      height: size.height,
      mimeType: this.mimeType,
      hasAudio: audioAttached,
    };
  }

  stop(): Promise<VideoCaptureResult> {
    if (this.stopping) return this.stopping;
    const recorder = this.recorder;
    if (!recorder || recorder.state === "inactive") {
      return Promise.reject(new Error("No active video recording"));
    }
    const durationSec = Math.max(0.05, (performance.now() - this.startedAt) / 1000);
    const frames = this.frames;
    const width = this.width;
    const height = this.height;
    const mimeType = this.mimeType;
    const extension = this.extension;
    const sceneLabel = this.sceneLabel;
    const preset = this.preset;
    const hasAudio = this.hasAudio;

    this.offAfterRender?.();
    this.offAfterRender = undefined;

    this.stopping = new Promise<VideoCaptureResult>((resolve, reject) => {
      const cleanup = () => {
        for (const track of this.ownedTracks) track.stop();
        this.ownedTracks = [];
        this.recorder = undefined;
        this.stopping = undefined;
      };
      recorder.onerror = () => {
        cleanup();
        reject(new Error("Video recording failed"));
      };
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeType });
        this.chunks = [];
        cleanup();
        const filename = trailerFilename("video", sceneLabel, preset, extension);
        resolve({
          blob,
          filename,
          width,
          height,
          durationSec,
          frames,
          mimeType,
          hasAudio,
        });
      };
      try {
        recorder.stop();
      } catch (error) {
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
    return this.stopping;
  }

  dispose(): void {
    this.offAfterRender?.();
    this.offAfterRender = undefined;
    if (this.recorder && this.recorder.state === "recording") {
      try {
        this.recorder.stop();
      } catch {
        // Ignore teardown stop error.
      }
    }
    for (const track of this.ownedTracks) track.stop();
    this.ownedTracks = [];
    this.recorder = undefined;
    this.processor?.dispose();
    this.processor = undefined;
  }
}
