export interface Placement {
  x: number;
  z: number;
  yaw: number;
  clip: 0 | 1;
  phase: number;
}

export function placeCrowd(count: number, fieldMetres: number, random: () => number): Placement[] {
  if (!Number.isInteger(count) || count < 1)
    throw new Error(`Crowd count must be a positive integer, got ${count}`);
  const columns = Math.ceil(Math.sqrt(count));
  const cell = fieldMetres / columns;
  const jitter = cell * 0.35;
  const cells = Array.from({ length: columns * columns }, (_, index) => index);
  for (let i = cells.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  return cells.slice(0, count).map((index) => ({
    x: ((index % columns) + 0.5) * cell - fieldMetres / 2 + (random() - 0.5) * 2 * jitter,
    z: (Math.floor(index / columns) + 0.5) * cell - fieldMetres / 2 + (random() - 0.5) * 2 * jitter,
    yaw: random() * Math.PI * 2,
    clip: random() < 0.5 ? 0 : 1,
    phase: random(),
  }));
}
