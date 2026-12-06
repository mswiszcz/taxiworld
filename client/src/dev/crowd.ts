import { mulberry32 } from "@taxiworld/shared";
import { Color, DirectionalLight, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from "three";
import { releaseKtx2 } from "../render/ktx2.ts";
import { deviceTraits, selectQuality } from "../render/quality.ts";
import { loadSky } from "../render/sky.ts";
import { Stage } from "../render/stage.ts";
import { PROFILE_DEVICES } from "./cameraParams.ts";
import { loadFigure } from "./crowdFigure.ts";
import { gpuReport, type GpuReport } from "./crowdGpu.ts";
import { createHud } from "./crowdHud.ts";
import { placeCrowd } from "./crowdLayout.ts";
import { crowdSearch, parseCrowdParams, type CrowdParams } from "./crowdParams.ts";
import { formatSummary, FrameStats } from "./crowdStats.ts";
import { buildCrowd, type CrowdModel } from "./crowdVariants.ts";

const FIELD_METRES = 60;
const SEED = 20261206;
const EYE = new Vector3(0, 7, -38);
const TARGET = new Vector3(0, 0.9, 4);
const FOV = 60;
const SETTLE_MS = 1500;
const READOUT_MS = 250;
const SETTLE_FRAMES = 3;

interface CrowdState {
  ready: boolean;
  error?: string;
  params?: CrowdParams;
  summary?: () => string;
  stats?: { fps1s: number; fps10s: number; p95Ms: number; calls: number; triangles: number };
}

declare global {
  interface Window {
    __crowd: CrowdState;
  }
}

window.__crowd = { ready: false };

function ground(): Mesh[] {
  const earth = new Mesh(
    new PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: new Color("#5d7a4a"), roughness: 1 }),
  );
  const field = new Mesh(
    new PlaneGeometry(FIELD_METRES + 4, FIELD_METRES + 4).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: new Color("#8a9a6b"), roughness: 1 }),
  );
  field.position.y = 0.02;
  for (const mesh of [earth, field]) mesh.receiveShadow = true;
  return [earth, field];
}

function copyLine(): boolean {
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

function capsText(gpu: GpuReport, quality: string, pixelRatio: number): string {
  return [
    `GPU: ${gpu.gpu}`,
    `Renderer: ${gpu.renderer}`,
    `Quality profile: ${quality}`,
    `WEBGL_multi_draw: ${gpu.multiDraw ? "yes" : "no"}`,
    `float linear (OES_texture_float_linear): ${gpu.floatLinear ? "yes" : "no"}`,
    `half-float linear: ${gpu.halfFloatLinear ? "yes (WebGL2 core)" : "no"}`,
    `max texture: ${gpu.maxTextureSize}`,
    `pixel ratio: ${pixelRatio}`,
  ].join("\n");
}

async function start(): Promise<void> {
  const requested = parseCrowdParams(window.location.search);
  const quality = selectQuality(
    requested.profile === "auto" ? deviceTraits() : PROFILE_DEVICES[requested.profile],
  );
  const shadowsAvailable = quality.shadowMapSize > 0;
  let params: CrowdParams = { ...requested, shadows: requested.shadows && shadowsAvailable };
  window.__crowd.params = params;

  const [sky, figure] = await Promise.all([loadSky(quality), loadFigure()]).finally(releaseKtx2);

  const canvas = document.createElement("canvas");
  canvas.className = "crowd-canvas";
  document.body.replaceChildren(canvas);
  const stage = new Stage(canvas, quality);
  stage.setSky(sky);
  stage.scene.add(...ground());
  const sun = stage.scene.children.find((child) => child instanceof DirectionalLight);
  if (!sun) throw new Error("Stage has no sun to toggle shadows on");
  stage.camera.fov = FOV;
  stage.camera.position.copy(EYE);
  stage.camera.lookAt(TARGET);
  stage.camera.updateProjectionMatrix();
  stage.camera.updateMatrixWorld();

  const gpu = gpuReport(stage.renderer.getContext() as WebGL2RenderingContext);
  const maxTextureSize = Math.min(gpu.maxTextureSize, stage.renderer.capabilities.maxTextureSize);
  const stats = new FrameStats();
  let settleUntil = 0;
  let model: CrowdModel | undefined;

  const summaryLine = (): string =>
    formatSummary([
      ["variant", params.variant],
      ["count", params.count],
      ["shadows", params.shadows],
      ["profile", quality.name],
      ["auto_profile", requested.profile === "auto"],
      ["fps_1s", stats.fps1s.toFixed(1)],
      ["fps_10s", stats.fps10s.toFixed(1)],
      ["p95_ms", stats.p95Ms.toFixed(1)],
      ["calls", stage.renderer.info.render.calls],
      ["tris", stage.renderer.info.render.triangles],
      ["gpu", gpu.gpu],
      ["multi_draw", gpu.multiDraw],
      ["float_linear", gpu.floatLinear],
      ["half_linear", gpu.halfFloatLinear],
      ["dpr", stage.renderer.getPixelRatio()],
      ["screen", `${canvas.clientWidth}x${canvas.clientHeight}`],
    ]);

  const rebuild = (): void => {
    if (model) {
      stage.scene.remove(model.root);
      model.dispose();
    }
    const placements = placeCrowd(params.count, FIELD_METRES, mulberry32(SEED));
    model = buildCrowd(params.variant, figure, placements, maxTextureSize);
    stage.scene.add(model.root);
  };

  const apply = (next: CrowdParams, now: number): void => {
    const rebuilt = next.variant !== params.variant || next.count !== params.count;
    params = next;
    window.__crowd.params = params;
    sun.castShadow = params.shadows;
    if (rebuilt) rebuild();
    hud.show(params);
    history.replaceState(null, "", `?${crowdSearch({ ...params, profile: requested.profile })}`);
    stats.reset();
    settleUntil = now + SETTLE_MS;
  };

  const hud = createHud(
    {
      variant: (variant) => apply({ ...params, variant }, performance.now()),
      count: (count) => apply({ ...params, count }, performance.now()),
      shadows: (shadows) => apply({ ...params, shadows }, performance.now()),
      copy: () => {
        hud.summary(summaryLine());
        hud.copied(copyLine());
      },
    },
    shadowsAvailable,
    capsText(
      gpu,
      `${quality.name}${requested.profile === "auto" ? " (auto)" : " (forced)"}`,
      stage.renderer.getPixelRatio(),
    ),
  );

  window.addEventListener("resize", () => stage.resize());
  window.__crowd.summary = summaryLine;
  rebuild();
  apply(params, performance.now());
  await stage.warm([]);

  let last = performance.now();
  let frames = 0;
  let nextReadout = 0;
  const frame = (now: number): void => {
    const step = now - last;
    last = now;
    if (now >= settleUntil) stats.record(now, step);
    model?.update(now / 1000);
    stage.focus(TARGET);
    stage.render();
    const { calls, triangles } = stage.renderer.info.render;
    window.__crowd.stats = {
      fps1s: stats.fps1s,
      fps10s: stats.fps10s,
      p95Ms: stats.p95Ms,
      calls,
      triangles,
    };
    if (now >= nextReadout) {
      nextReadout = now + READOUT_MS;
      hud.readout(`${stats.fps1s.toFixed(0)} fps`, [
        `10 s avg ${stats.fps10s.toFixed(1)} fps · p95 ${stats.p95Ms.toFixed(1)} ms`,
        `${params.variant} · ${params.count} figures · shadows ${params.shadows ? "on" : "off"}`,
        `${calls} calls · ${(triangles / 1000).toFixed(0)}k tris · ${quality.name}`,
      ]);
    }
    frames += 1;
    if (frames === SETTLE_FRAMES) window.__crowd.ready = true;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__crowd.error = message;
  document.body.textContent = message;
  console.error(error);
});
