import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Persona } from "@taxiworld/shared";
import { BadgeQueue, badgeKey, type RenderedBadge } from "./badgeQueue.ts";
import { PersonaFigure } from "./figure.ts";
import type { PersonaKit } from "./kit.ts";

const FOV = 30;
const LOOK = new Vector3(0, 0.14, 0);
const EYE = new Vector3(1.4, 0.26, 0.42);

let renderer: WebGLRenderer | undefined;

function release(): void {
  renderer?.dispose();
  renderer?.forceContextLoss();
  renderer = undefined;
}

const queue = new BadgeQueue(release);

function stage(figure: PersonaFigure): { scene: Scene; camera: PerspectiveCamera } {
  const scene = new Scene();
  const key = new DirectionalLight("#ffffff", 2.4);
  key.position.set(2, 3, 1.5);
  scene.add(figure.root, new HemisphereLight("#ffffff", "#5a6470", 1.6), key);
  scene.updateMatrixWorld(true);
  const head =
    figure.root.getObjectByName("head")?.getWorldPosition(new Vector3()) ?? new Vector3();
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 10);
  camera.position.copy(head).add(EYE);
  camera.lookAt(head.add(LOOK));
  return { scene, camera };
}

async function render(persona: Persona, size: number, kit: PersonaKit): Promise<RenderedBadge> {
  const figure = new PersonaFigure(persona, { pose: "standing", detail: "full" }, kit);
  try {
    await figure.ready;
    renderer ??= new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor("#000000", 0);
    const { scene, camera } = stage(figure);
    renderer.render(scene, camera);
    return { url: renderer.domElement.toDataURL("image/png"), complete: figure.complete };
  } finally {
    figure.dispose();
  }
}

/**
 * A head-and-shoulders PNG data URL of the persona at full detail on a transparent background,
 * rendered by one shared small renderer that gives up its WebGL context whenever no badge is waiting.
 */
export function personaBadge(persona: Persona, size: number, kit: PersonaKit): Promise<string> {
  return queue.request(badgeKey(persona, size), () => render(persona, size, kit));
}
