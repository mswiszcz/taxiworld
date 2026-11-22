export function hashUnit(id: number, salt = 0): number {
  const x = id ^ Math.imul(salt, 0x9e3779b1);
  let h = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
