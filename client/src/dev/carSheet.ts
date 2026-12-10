import { CAR_IDS, defaultPersona, partNode, type CarId, type PartSlot } from "@taxiworld/shared";
import {
  Box3,
  CanvasTexture,
  Color,
  CustomToneMapping,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { DEFAULT_LOOK, type CabLook } from "../game/cabLook.ts";
import { PARKED, buildCar, type CarFrame, type CarRig } from "../render/models/car.ts";
import { loadModelFile, modelNode } from "../render/models/library.ts";
import { loadVinylAtlas } from "../render/models/livery.ts";
import { setSkyReflection } from "../render/models/parts.ts";
import { createPersonaKit } from "../render/persona/kit.ts";
import { deviceTraits, selectQuality } from "../render/quality.ts";
import { EXPOSURE } from "../render/toneCurve.ts";

const BIG_W = 640;
const BIG_H = 480;
const WHEEL_W = 480;
const WHEEL_H = 360;
const SHEET_W = 1920;
const SHEET_H = 1800;
const HEADER_H = 32;

interface PanelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetMetrics {
  car: CarId;
  halfLength: number;
  halfWidth: number;
  height: number;
  calls: number;
  triangles: number;
}

interface CarSheetHandle {
  ready: boolean;
  rendering: boolean;
  error?: string;
  cars: readonly CarId[];
  lastMetrics?: SheetMetrics;
  renderCar: (car: CarId) => Promise<SheetMetrics>;
}

declare global {
  interface Window {
    __carSheet: CarSheetHandle;
  }
}

const handle: CarSheetHandle = {
  ready: false,
  rendering: false,
  cars: CAR_IDS,
  renderCar: () => Promise.reject(new Error("carSheet not initialized")),
};
window.__carSheet = handle;

const sheetCanvas = document.getElementById("sheet") as HTMLCanvasElement;
sheetCanvas.width = SHEET_W;
sheetCanvas.height = SHEET_H;
const ctx = sheetCanvas.getContext("2d")!;

const quality = selectQuality(deviceTraits());
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(BIG_W, BIG_H, false);
renderer.setPixelRatio(1);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = CustomToneMapping;
renderer.toneMappingExposure = EXPOSURE;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene();
scene.background = new Color("#cfd7e3");

const envScene = new Scene();
envScene.add(new HemisphereLight("#e8f2ff", "#6e655c", 2.2));
const pmrem = new PMREMGenerator(renderer);
const envTarget = pmrem.fromScene(envScene, 0.04);
scene.environment = envTarget.texture;
scene.environmentIntensity = 0.65;
setSkyReflection(envTarget.texture);
pmrem.dispose();

const hemi = new HemisphereLight("#d8e6ff", "#8a7f74", 1.55);
const sun = new DirectionalLight("#fff2da", 2.5);
sun.position.set(8, 12, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 35;
sun.shadow.camera.left = -5;
sun.shadow.camera.right = 5;
sun.shadow.camera.top = 5;
sun.shadow.camera.bottom = -5;
sun.shadow.bias = -0.0008;

const fill = new DirectionalLight("#b8d0ff", 1.0);
fill.position.set(-7, 5, -6);
scene.add(hemi, sun, fill);

function makeGridFloor(): Mesh {
  const tile = document.createElement("canvas");
  tile.width = 256;
  tile.height = 256;
  const g = tile.getContext("2d")!;
  g.fillStyle = "#525b68";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255, 255, 255, 0.14)";
  g.lineWidth = 2;
  for (let i = 0; i <= 5; i++) {
    const p = (i * 256) / 5;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, 256);
    g.stroke();
    g.beginPath();
    g.moveTo(0, p);
    g.lineTo(256, p);
    g.stroke();
  }
  g.strokeStyle = "rgba(255, 255, 255, 0.34)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 256, 256);

  const tex = new CanvasTexture(tile);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(24, 24);
  const floor = new Mesh(
    new PlaneGeometry(24, 24),
    new MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return floor;
}

scene.add(makeGridFloor());

const camera = new PerspectiveCamera(40, BIG_W / BIG_H, 0.1, 100);
const driverPersona = defaultPersona("male");
const personaKit = createPersonaKit(quality);

async function preloadPersona(): Promise<void> {
  loadVinylAtlas();
  await personaKit.atlas();
  const pieces = Object.values(driverPersona.wear).filter((item) => Boolean(item));
  await Promise.all([
    personaKit.body(driverPersona.body),
    ...pieces.map((item) => personaKit.piece(item!, driverPersona.body)),
  ]);
}

function maxPartsFor(carId: CarId): Record<PartSlot, number> {
  const parts = { ...DEFAULT_LOOK.parts } as Record<PartSlot, number>;
  const root = modelNode(carId, carId);
  if (root) {
    root.traverse((obj) => {
      const hit = partNode(obj.name);
      if (!hit) return;
      const [slot, variant] = hit;
      if (variant > (parts[slot] ?? 0)) parts[slot] = variant;
    });
  }
  parts.tyres = Math.max(parts.tyres, 3);
  return parts;
}

function drawHeader(rect: PanelRect, label: string): void {
  ctx.fillStyle = "rgba(18, 21, 28, 0.86)";
  ctx.fillRect(rect.x, rect.y, rect.w, HEADER_H);
  ctx.fillStyle = "#f4f6fa";
  ctx.font = "bold 14px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textBaseline = "middle";
  ctx.fillText(label, rect.x + 12, rect.y + HEADER_H / 2);
}

function renderPanel(
  rect: PanelRect,
  label: string,
  eye: Vector3,
  target: Vector3,
  fov = 40,
): void {
  renderer.setSize(rect.w, rect.h, false);
  camera.aspect = rect.w / rect.h;
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.copy(eye);
  camera.lookAt(target);
  renderer.render(scene, camera);

  ctx.drawImage(renderer.domElement, rect.x, rect.y, rect.w, rect.h);
  drawHeader(rect, label);
}

function stepRig(rig: CarRig, frame: CarFrame, steps: number, dt = 0.05): void {
  for (let i = 0; i < steps; i++) rig.update(dt, frame);
}

async function renderCar(carId: CarId): Promise<SheetMetrics> {
  handle.rendering = true;
  handle.error = undefined;
  await preloadPersona();
  await loadModelFile(carId);

  const maxParts = maxPartsFor(carId);
  const stockLook: CabLook = {
    ...DEFAULT_LOOK,
    plate: "TAXIWORLD",
    parts: {
      ...DEFAULT_LOOK.parts,
      exhaust: Math.min(1, maxParts.exhaust),
    },
  };
  const maxKitLook: CabLook = {
    ...DEFAULT_LOOK,
    plate: "TAXIWORLD",
    parts: maxParts,
  };

  let rig: CarRig | undefined;
  let metrics: SheetMetrics | undefined;
  try {
    rig = buildCar(carId, { persona: driverPersona, kit: personaKit }, "plain", stockLook, "live");
    scene.add(rig.root);
    // Flush async PersonaFigure attachment microtasks before capturing panels
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

    const doorObj = rig.root.getObjectByName("door_l");
    let doorSideZ = -1;
    if (doorObj) {
      rig.root.updateMatrixWorld(true);
      const box = new Box3().setFromObject(doorObj);
      if (!box.isEmpty()) doorSideZ = Math.sign(box.getCenter(new Vector3()).z) || -1;
    }

    const diag = Math.hypot(rig.halfLength * 2, rig.halfWidth * 2, rig.height);
    const center = new Vector3(0, rig.height * 0.45, 0);

    // 1. High gameplay chase angle (braking)
    stepRig(rig, { ...PARKED, braking: true }, 6);
    renderPanel(
      { x: 0, y: 0, w: BIG_W, h: BIG_H },
      "1. CHASE CAM (GAMEPLAY)",
      new Vector3(-diag * 0.88, rig.height * 1.48 + 0.9, doorSideZ * diag * 0.42),
      new Vector3(rig.halfLength * 0.18, rig.height * 0.52, 0),
      44,
    );

    // 2. Front 3/4 with stock checker livery + plate + headlights
    stepRig(rig, PARKED, 2);
    renderPanel(
      { x: BIG_W, y: 0, w: BIG_W, h: BIG_H },
      "2. FRONT 3/4 (LIVERY)",
      new Vector3(diag * 0.92, center.y + diag * 0.34, doorSideZ * diag * 0.72),
      center,
      40,
    );

    // 3. Low wheel-arch / front grille / underbody clearance
    renderPanel(
      { x: BIG_W * 2, y: 0, w: BIG_W, h: BIG_H },
      "3. LOW ARCH / GRILLE",
      new Vector3(rig.halfLength + diag * 0.44, 0.34, doorSideZ * (rig.halfWidth + diag * 0.42)),
      new Vector3(rig.halfLength * 0.35, 0.46, 0),
      38,
    );

    // 4. Rear tight (brake + reverse glowing, exhaust 1)
    stepRig(rig, { ...PARKED, braking: true, reversing: true }, 4);
    renderPanel(
      { x: 0, y: BIG_H, w: BIG_W, h: BIG_H },
      "4. REAR / LIGHTS / EXH",
      new Vector3(-rig.halfLength - diag * 0.48, rig.height * 0.52 + 0.35, doorSideZ * diag * 0.44),
      new Vector3(-rig.halfLength * 0.55, rig.height * 0.42, 0),
      38,
    );

    // Reset lights cleanly before wheel + top detail shots (while door is still closed)
    stepRig(rig, PARKED, 2);
    rig.root.updateMatrixWorld(true);

    // 7-10. Four wheel shots taking ~1/2 of car side into frame
    const wheelShots = [
      ["wheel_fl", "7. WHEEL FL (1/2 SIDE)", 1, -1],
      ["wheel_rl", "8. WHEEL RL (1/2 SIDE)", -1, -1],
      ["wheel_fr", "9. WHEEL FR (1/2 SIDE)", 1, 1],
      ["wheel_rr", "10. WHEEL RR (1/2 SIDE)", -1, 1],
    ] as const;
    wheelShots.forEach(([wheelName, label, endSign, fallbackSideZ], idx) => {
      const wheelObj = rig!.root.getObjectByName(wheelName);
      const wb = wheelObj ? new Box3().setFromObject(wheelObj) : undefined;
      const wc =
        wb && !wb.isEmpty()
          ? wb.getCenter(new Vector3())
          : new Vector3(endSign * rig!.halfLength * 0.55, 0.36, fallbackSideZ * rig!.halfWidth);
      const sideZ = Math.abs(wc.z) > 0.15 ? Math.sign(wc.z) : fallbackSideZ;
      const targetX = (wc.x + endSign * rig!.halfLength * 0.5) * 0.5;
      const targetY = Math.max(0.42, rig!.height * 0.34);
      const targetZ = sideZ * rig!.halfWidth * 0.85;
      const dist = rig!.halfLength * 1.45;
      renderPanel(
        { x: idx * WHEEL_W, y: BIG_H * 2, w: WHEEL_W, h: WHEEL_H },
        label,
        new Vector3(
          targetX + endSign * rig!.halfLength * 0.1,
          targetY + 0.08,
          sideZ * (rig!.halfWidth + dist),
        ),
        new Vector3(targetX, targetY, targetZ),
        34,
      );
    });

    // 11-13. Hood, Trunk / Bed, Roof close-ups
    const row4Y = BIG_H * 2 + WHEEL_H;
    renderPanel(
      { x: 0, y: row4Y, w: BIG_W, h: BIG_H },
      "11. HOOD",
      new Vector3(
        rig.halfLength + diag * 0.4,
        rig.height * 1.15 + diag * 0.32,
        doorSideZ * diag * 0.15,
      ),
      new Vector3(rig.halfLength * 0.48, rig.height * 0.48, 0),
      38,
    );
    renderPanel(
      { x: BIG_W, y: row4Y, w: BIG_W, h: BIG_H },
      "12. TRUNK / BED",
      new Vector3(
        -rig.halfLength - diag * 0.4,
        rig.height * 1.18 + diag * 0.32,
        doorSideZ * diag * 0.15,
      ),
      new Vector3(-rig.halfLength * 0.48, rig.height * 0.5, 0),
      38,
    );
    renderPanel(
      { x: BIG_W * 2, y: row4Y, w: BIG_W, h: BIG_H },
      "13. ROOF",
      new Vector3(diag * 0.22, rig.height + diag * 0.72, doorSideZ * diag * 0.36),
      new Vector3(0, rig.height * 0.85, 0),
      40,
    );

    // 5. Door open + seated driver + interior cubes (rendered last on stockRig)
    rig.swingDoor();
    stepRig(rig, { ...PARKED, steer: 0.35 }, 7);
    renderPanel(
      { x: BIG_W, y: BIG_H, w: BIG_W, h: BIG_H },
      "5. DOOR OPEN + DRIVER",
      new Vector3(
        rig.halfLength * 0.55,
        rig.height * 0.85 + 0.3,
        doorSideZ * (rig.halfWidth + diag * 0.48),
      ),
      new Vector3(0, rig.height * 0.52, doorSideZ * rig.halfWidth * 0.25),
      42,
    );

    metrics = {
      car: carId,
      halfLength: Number(rig.halfLength.toFixed(3)),
      halfWidth: Number(rig.halfWidth.toFixed(3)),
      height: Number(rig.height.toFixed(3)),
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    };

    scene.remove(rig.root);
    rig.dispose();
    rig = undefined;

    // 6. Max body kit + slammed stance
    rig = buildCar(carId, { persona: driverPersona, kit: personaKit }, "plain", maxKitLook, "live");
    scene.add(rig.root);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    stepRig(rig, PARKED, 6);
    renderPanel(
      { x: BIG_W * 2, y: BIG_H, w: BIG_W, h: BIG_H },
      "6. MAX KIT + SLAMMED",
      new Vector3(diag * 0.94, center.y + diag * 0.36, doorSideZ * diag * 0.74),
      center,
      40,
    );

    handle.lastMetrics = metrics;
    return metrics;
  } catch (err) {
    handle.error = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    handle.rendering = false;
    if (rig) {
      scene.remove(rig.root);
      rig.dispose();
    }
  }
}

handle.renderCar = renderCar;

async function boot(): Promise<void> {
  try {
    const query = new URLSearchParams(window.location.search);
    const param = query.get("car");
    const initial: CarId = CAR_IDS.includes(param as CarId) ? (param as CarId) : "cabbie";
    await renderCar(initial);
    handle.ready = true;
  } catch (err) {
    handle.error = err instanceof Error ? err.message : String(err);
    throw err;
  }
}

void boot();
