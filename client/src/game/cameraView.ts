export const CAMERA_VIEWS = ["close", "far", "further", "hood", "cockpit"] as const;
export type CameraView = (typeof CAMERA_VIEWS)[number];

const VIEW_KEY = "taxiworld.camera";

export const VIEW_LABELS: Readonly<Record<CameraView, string>> = {
  close: "Close",
  far: "Far",
  further: "Further",
  hood: "Hood",
  cockpit: "Cockpit",
};

export type MountedView = Extract<CameraView, "hood" | "cockpit">;

export function isMounted(view: CameraView): view is MountedView {
  return view === "hood" || view === "cockpit";
}

export function nextView(view: CameraView): CameraView {
  return CAMERA_VIEWS[(CAMERA_VIEWS.indexOf(view) + 1) % CAMERA_VIEWS.length]!;
}

export function loadView(): CameraView {
  try {
    const stored = localStorage.getItem(VIEW_KEY);
    return CAMERA_VIEWS.find((view) => view === stored) ?? "close";
  } catch {
    return "close";
  }
}

export function saveView(view: CameraView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    return;
  }
}
