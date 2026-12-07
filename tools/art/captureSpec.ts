export interface CaptureSpec {
  shot: string;
  fx: string;
  car: string;
  exhaust: string;
  blur: string;
  profile: string;
  query: string;
  tag: string;
}

export function captureName({ shot, fx, car, exhaust, blur, profile, tag }: CaptureSpec): string {
  return [
    shot,
    fx === "none" ? undefined : fx,
    car === "cabbie" ? undefined : car,
    exhaust === "0" ? undefined : `exhaust${exhaust}`,
    blur === "0" ? undefined : `blur${blur}`,
    tag || undefined,
    profile,
  ]
    .filter(Boolean)
    .join("-");
}

export function captureQuery({
  shot,
  fx,
  car,
  exhaust,
  blur,
  profile,
  query,
}: CaptureSpec): URLSearchParams {
  const params = new URLSearchParams({
    shot,
    profile,
    ...(fx === "none" ? {} : { fx }),
    ...(car === "cabbie" ? {} : { car }),
    ...(exhaust === "0" ? {} : { exhaust }),
    ...(blur === "0" ? {} : { blur }),
  });
  for (const [key, value] of new URLSearchParams(query)) params.set(key, value);
  return params;
}

export function parseSize(text: string): { width: number; height: number } {
  const match = /^(\d+)x(\d+)$/.exec(text);
  if (!match) throw new Error(`--size must look like 1600x900: ${text}`);
  return { width: Number(match[1]), height: Number(match[2]) };
}
