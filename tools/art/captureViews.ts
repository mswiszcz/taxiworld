export interface CaptureView {
  name: string;
  x: number;
  y: number;
  h: number;
  yaw: number;
  pitch: number;
  fov: number;
}

const USAGE = "name:x/y/h/yaw/pitch/fov";
const FIELDS = ["x", "y", "h", "yaw", "pitch", "fov"] as const;

function parseView(entry: string): CaptureView {
  const [name = "", camera = "", ...rest] = entry.split(":");
  const values = camera.split("/");
  if (rest.length > 0 || values.length !== FIELDS.length) {
    throw new Error(`View "${entry}" must be ${USAGE}`);
  }
  if (!/^[\w-]+$/.test(name)) {
    throw new Error(`View name "${name}" may only use letters, digits, "_" and "-"`);
  }
  const numbers = values.map((value, index) => {
    const number = value.trim() === "" ? Number.NaN : Number(value);
    if (!Number.isFinite(number)) {
      throw new Error(`View "${name}" ${FIELDS[index]} is not a number: "${value}"`);
    }
    return number;
  });
  const [x, y, h, yaw, pitch, fov] = numbers as [number, number, number, number, number, number];
  return { name, x, y, h, yaw, pitch, fov };
}

export function parseViews(text: string): CaptureView[] {
  return text.split(";").filter(Boolean).map(parseView);
}
