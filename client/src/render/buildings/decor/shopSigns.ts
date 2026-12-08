import { Color, type BufferGeometry } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { direction } from "../../cityMath.ts";
import { GROUND_FLOOR_METRES, bayEdge, edgeLayout } from "../../facadeAtlas.ts";
import { SHOP_FASCIA, SHOP_FACE, SHOP_SIGN_LINE } from "../../facades.ts";
import { faceUv, FLAT_UV, PLAIN, quadGeometry, type Quad, type Span } from "../quads.ts";
import { SHOP_MAX_PROJECTION, type ShopFrontage } from "./shopLayout.ts";

const SIDE_PAINT = [
  "#722830",
  "#193f46",
  "#335530",
  "#233852",
  "#944221",
  "#53366e",
  "#8a2d25",
  "#3c5029",
  "#203f60",
  "#913323",
  "#284935",
  "#643455",
  "#58456f",
  "#654635",
  "#596a71",
  "#864553",
  "#80623c",
  "#456954",
  "#775975",
  "#354257",
  "#763f4a",
  "#566440",
  "#534e33",
  "#2f465b",
  "#802a28",
  "#57304e",
  "#627c95",
  "#3d5531",
  "#344a8d",
  "#63554b",
  "#826539",
  "#92594c",
  "#2c7377",
  "#53756a",
  "#9c793a",
  "#644650",
].map((hex) => new Color(hex));

const FORMS = [
  { panel: 0.032, trim: 0.11, depth: 0.15, bevel: 0.035, border: 0.048 },
  { panel: 0.06, trim: 0.19, depth: 0.24, bevel: 0.09, border: 0.095 },
  { panel: 0.095, trim: 0.13, depth: SHOP_MAX_PROJECTION, bevel: 0.07, border: 0.064 },
] as const;

export function shopfrontMeshes(
  ring: readonly Vec2[],
  frontages: readonly ShopFrontage[],
  ground: number,
): BufferGeometry | undefined {
  const quads: Quad[] = [];
  for (const [i, bays] of frontages.entries()) {
    if (bays.length === 0) continue;
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const { width, margin } = edgeLayout(ring, i);
    const [dx, dy] = direction(a, b);
    const at = (u: number, v: number, depth: number): [number, number, number] => [
      a[0] + dx * u + dy * depth,
      ground + v,
      -(a[1] + dy * u - dx * depth),
    ];
    const outline = (left: number, right: number, low: number, high: number, depth: number) => [
      at(left, low, depth),
      at(right, low, depth),
      at(right, high, depth),
      at(left, high, depth),
    ];
    for (const [bay, shop] of bays.entries()) {
      if (!shop) continue;
      const { variant, form } = shop;
      const { panel, trim, depth, bevel, border } = FORMS[form]!;
      const paint = SIDE_PAINT[variant]!;
      const dark = paint.clone().multiplyScalar(0.65);
      const left = margin + bay * width + 0.022;
      const right = margin + (bay + 1) * width - 0.022;
      const seam = GROUND_FLOOR_METRES * SHOP_SIGN_LINE;
      const bottom = 0.018;
      const roof = GROUND_FLOOR_METRES - 0.022;
      const face = outline(left, right, bottom, seam, panel);
      const base = outline(left, right, bottom, seam, 0);
      quads.push({
        corners: face,
        uv: faceUv(1, 0, SHOP_SIGN_LINE),
        color: paint,
        facade: [SHOP_FACE, variant],
      });
      addReturns(quads, base, face, dark);
      for (const [lo, hi] of [
        [left, left + border],
        [right - border, right],
      ] as const) {
        const back = outline(lo, hi, bottom, seam, panel);
        const front = outline(lo, hi, bottom, seam, trim);
        addReturns(quads, back, front, dark);
        quads.push({ corners: front, uv: FLAT_UV, color: paint, facade: PLAIN });
      }
      const back = outline(left, right, seam, roof, 0);
      const lip = outline(left, right, seam, roof, depth - bevel);
      const board = outline(left + bevel, right - bevel, seam + bevel, roof - bevel, depth);
      addReturns(quads, back, lip, dark);
      addReturns(quads, lip, board, paint);
      quads.push({
        corners: board,
        uv: faceUv(1, SHOP_SIGN_LINE, 1),
        color: paint,
        facade: [SHOP_FASCIA, variant],
      });
    }
  }
  return quadGeometry(quads);
}

export function fasciaSpans(ring: readonly Vec2[], frontages: readonly ShopFrontage[]): Span[][] {
  return frontages.map((bays, i) => {
    const layout = edgeLayout(ring, i);
    return bays.reduce<Span[]>((spans, shop, bay) => {
      if (!shop) return spans;
      const [from, to] = [bayEdge(layout, bay), bayEdge(layout, bay + 1)];
      const last = spans.at(-1);
      if (last && last[1] === from) spans[spans.length - 1] = [last[0], to];
      else spans.push([from, to]);
      return spans;
    }, []);
  });
}

function addReturns(
  quads: Quad[],
  back: Quad["corners"],
  front: Quad["corners"],
  color: Color,
): void {
  for (let k = 0; k < back.length; k++) {
    const next = (k + 1) % back.length;
    quads.push({
      corners: [back[k]!, back[next]!, front[next]!, front[k]!],
      uv: FLAT_UV,
      color,
      facade: PLAIN,
    });
  }
}
