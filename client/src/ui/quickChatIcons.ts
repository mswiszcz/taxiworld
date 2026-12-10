import type { QuickChatId } from "@taxiworld/shared";

const SVG_NS = "http://www.w3.org/2000/svg";
const INK = "#1b1b1f";

interface SvgShapeSpec {
  readonly tag: "path" | "circle" | "rect" | "polygon" | "ellipse";
  readonly attrs: Readonly<Record<string, string>>;
}

function shape(tag: SvgShapeSpec["tag"], attrs: Readonly<Record<string, string>>): SvgShapeSpec {
  return { tag, attrs };
}

function inkPath(d: string, fill: string, strokeWidth = "3"): SvgShapeSpec {
  return shape("path", {
    d,
    fill,
    stroke: INK,
    "stroke-width": strokeWidth,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
}

function inkStroke(d: string, strokeWidth = "2.6", stroke = INK): SvgShapeSpec {
  return shape("path", {
    d,
    fill: "none",
    stroke,
    "stroke-width": strokeWidth,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
}

export const QUICK_CHAT_ICON_SHAPES: Readonly<Record<QuickChatId, readonly SvgShapeSpec[]>> = {
  wave: [
    // Motion arcs
    inkStroke("M7 18 C6 13, 9 9, 13 8", "2.6"),
    inkStroke("M35 8 C39 10, 41 14, 41 19", "2.6"),
    // Cartoon gloved waving hand
    inkPath(
      "M16 25 L12 15 C11 12.5, 14.5 11, 16 13.5 L19 20 L18.5 9.5 C18.5 7, 22.5 7, 22.5 9.5 L23 19 L25 8.5 C25.5 6, 29.5 6.5, 29 9.2 L27.5 19.5 L31 11.5 C32 9.2, 35.5 10.6, 34.4 13.2 L30 25.5 L34.5 22.8 C36.8 21.5, 38.8 24.5, 36.2 26.8 L30.5 32.8 C28 35.5, 25 36.8, 21.5 36.8 L19 36.8 C15.2 36.8, 12.8 33.8, 13 29.5 Z",
      "#ffd60a",
    ),
    // Cel-shaded cuff & glove stripes
    inkPath("M14 34 L31 34 L29.5 41.5 L15.5 41.5 Z", "#ffffff", "2.8"),
    inkStroke("M19 24 C19.5 27.5, 21 29.5, 24.5 30", "2.2"),
  ],
  gg: [
    // Sunburst sparks
    inkStroke("M24 5 L24 9.5", "2.8", "#ffd60a"),
    inkStroke("M15 7.5 L17.5 11", "2.8", "#ffd60a"),
    inkStroke("M33 7.5 L30.5 11", "2.8", "#ffd60a"),
    // Back clapping hand
    inkPath(
      "M23 29 L20 15.5 C19.4 12.8, 23 11.8, 24 14.4 L26 21 L27.5 12.5 C28 10, 31.6 10.6, 31.2 13.2 L29.5 22 L33.5 15.5 C34.8 13.3, 38 15, 36.8 17.5 L32 27.5 C30 31.5, 26.5 32.5, 23 29 Z",
      "#4ade80",
    ),
    // Front clapping hand
    inkPath(
      "M11 33 L8.5 22 C8 19.5, 11.4 18.6, 12.4 21 L14.5 26.5 L13.8 16.2 C13.8 13.5, 17.6 13.4, 18 16 L19.4 25 L21.4 16 C22 13.4, 25.6 14.2, 25 16.8 L23 26.5 L27 24.2 C29.2 23, 30.8 26, 28.4 28 L23 34 C20 37.5, 14 38.5, 11 33 Z",
      "#bbf7d0",
    ),
    // Bold wrist band
    inkPath("M10 34.5 L24 37.5 L22.5 42.5 L9 39.5 Z", "#ffd60a", "2.6"),
  ],
  laugh: [
    // Bold arcade yellow face
    shape("circle", {
      cx: "24",
      cy: "24",
      r: "18",
      fill: "#ffd60a",
      stroke: INK,
      "stroke-width": "3",
    }),
    // Cheek shine
    inkStroke("M13 13 C15.5 10.5, 19 9.2, 23 9", "2.4", "#fff7b2"),
    // Happy >< eyes
    inkStroke("M13 17 L18.5 19.5 L13 22", "2.8"),
    inkStroke("M35 17 L29.5 19.5 L35 22", "2.8"),
    // Big wide open laugh mouth
    inkPath("M14 25.5 Q24 23.5 34 25.5 Q34 36.5 24 36.5 Q14 36.5 14 25.5 Z", "#7f1d1d", "2.8"),
    // Tongue
    inkPath("M18.5 33.5 Q24 30 29.5 33.5 Q27 36.5 24 36.5 Q21 36.5 18.5 33.5 Z", "#f87171", "2.2"),
    // Oversized cyan laugh tears
    inkPath("M10 23.5 C6 25, 5.5 30, 8.8 31 C11.8 31.8, 13.2 28.5, 10 23.5 Z", "#38bdf8", "2.4"),
    inkPath("M38 23.5 C42 25, 42.5 30, 39.2 31 C36.2 31.8, 34.8 28.5, 38 23.5 Z", "#38bdf8", "2.4"),
  ],
  fire: [
    // Floating embers
    shape("circle", {
      cx: "13",
      cy: "11",
      r: "2.3",
      fill: "#fde047",
      stroke: INK,
      "stroke-width": "2",
    }),
    shape("circle", {
      cx: "36",
      cy: "14",
      r: "2",
      fill: "#fb923c",
      stroke: INK,
      "stroke-width": "2",
    }),
    // Outer bold orange flame
    inkPath(
      "M25 6 C25.5 13, 32 15.5, 31 22 C33.5 20.5, 35.5 18, 35.5 18 C39 22.5, 39 30.5, 35.5 35.5 C32.5 39.8, 28 42, 23.5 42 C16 42, 10.5 36.5, 10.5 29 C10.5 22.5, 14.8 18.5, 16.5 15 C16.5 18, 18 19.5, 19.5 20 C18.2 14, 21 8.8, 25 6 Z",
      "#fb923c",
    ),
    // Mid golden-yellow flame
    inkPath(
      "M24.2 17 C25.5 22, 30.5 24, 30.5 30.2 C30.5 35.2, 27.5 38.5, 23.8 38.5 C19.5 38.5, 16.5 35, 16.5 30.2 C16.5 25.5, 20.5 22, 24.2 17 Z",
      "#fde047",
      "2.4",
    ),
    // White-hot core
    shape("ellipse", { cx: "23.8", cy: "32.5", rx: "3.4", ry: "4.6", fill: "#ffffff" }),
  ],
  sorry: [
    // Bold yellow-violet nervous cartoon face
    shape("circle", {
      cx: "24",
      cy: "25",
      r: "17.5",
      fill: "#ffd60a",
      stroke: INK,
      "stroke-width": "3",
    }),
    // Soft lavender forehead shade
    inkPath("M11 15 A17 17 0 0 1 37 15 L35 17.5 Q24 14 13 17.5 Z", "#c4b5fd", "2.2"),
    // High nervous brows
    inkStroke("M13.5 18.5 Q17 15.5 20.5 17.5", "2.5"),
    inkStroke("M27.5 17.5 Q31 15.5 34.5 18.5", "2.5"),
    // Wide oval eyes
    shape("ellipse", { cx: "17.5", cy: "23", rx: "2.4", ry: "3", fill: INK }),
    shape("ellipse", { cx: "30.5", cy: "23", rx: "2.4", ry: "3", fill: INK }),
    shape("circle", { cx: "16.8", cy: "21.8", r: "0.9", fill: "#ffffff" }),
    shape("circle", { cx: "29.8", cy: "21.8", r: "0.9", fill: "#ffffff" }),
    // Squiggly oops mouth
    inkStroke("M15.5 32.5 Q19.5 29.5 24 32.5 Q28.5 35.5 32.5 32", "2.8"),
    // Big comic sweat drop
    inkPath(
      "M37 8.5 C40.5 14, 42.5 18, 40.2 21.2 C38.2 23.8, 34 22.8, 33.8 19.6 C33.5 16.5, 35.5 12.5, 37 8.5 Z",
      "#38bdf8",
      "2.5",
    ),
  ],
  angry: [
    // Fiery red comic face
    shape("circle", {
      cx: "24",
      cy: "25",
      r: "17.5",
      fill: "#f87171",
      stroke: INK,
      "stroke-width": "3",
    }),
    // Crimson cel shade at top
    inkPath("M10.5 15 A17.2 17.2 0 0 1 37.5 15 L35 18.5 Q24 15.5 13 18.5 Z", "#dc2626", "2.2"),
    // Sharp V-brows
    inkStroke("M12.5 17 L21 21.5", "3.2"),
    inkStroke("M35.5 17 L27 21.5", "3.2"),
    // Fierce eyes
    shape("circle", { cx: "17.5", cy: "24", r: "2.4", fill: INK }),
    shape("circle", { cx: "30.5", cy: "24", r: "2.4", fill: INK }),
    // Gritted arcade mouth
    inkPath("M15 30.5 L33 30.5 L31.5 36.2 L16.5 36.2 Z", "#ffffff", "2.5"),
    inkStroke("M20 30.5 L20 36.2 M24 30.5 L24 36.2 M28 30.5 L28 36.2", "2"),
    // Comic steam puffs on both cheeks
    inkPath(
      "M5 32 C3 29.5, 5.5 26, 8.5 27.5 C9.5 25.2, 13.2 26.2, 12.8 29.2 C15 30.2, 14 34, 11 33.8 C9 35.2, 6 34.2, 5 32 Z",
      "#ffffff",
      "2.2",
    ),
    inkPath(
      "M43 32 C45 29.5, 42.5 26, 39.5 27.5 C38.5 25.2, 34.8 26.2, 35.2 29.2 C33 30.2, 34 34, 37 33.8 C39 35.2, 42 34.2, 43 32 Z",
      "#ffffff",
      "2.2",
    ),
  ],
  crown: [
    // Bold chunky 3-peak royal cab crown
    inkPath("M7 18 L15 26 L24 12 L33 26 L41 18 L37.5 36 L10.5 36 Z", "#facc15"),
    // Amber cel-shaded right half
    inkPath("M24 12 L33 26 L41 18 L37.5 36 L24 36 Z", "#eab308", "2.4"),
    // Re-ink outer outline cleanly
    inkStroke("M7 18 L15 26 L24 12 L33 26 L41 18 L37.5 36 L10.5 36 Z", "3"),
    // Peak bobbles
    shape("circle", {
      cx: "7",
      cy: "16.5",
      r: "3",
      fill: "#fde047",
      stroke: INK,
      "stroke-width": "2.6",
    }),
    shape("circle", {
      cx: "24",
      cy: "11",
      r: "3.4",
      fill: "#fde047",
      stroke: INK,
      "stroke-width": "2.6",
    }),
    shape("circle", {
      cx: "41",
      cy: "16.5",
      r: "3",
      fill: "#fde047",
      stroke: INK,
      "stroke-width": "2.6",
    }),
    // Crown band + taxi checker accent
    inkPath("M10.5 33.5 L37.5 33.5 L36.5 38.5 L11.5 38.5 Z", "#ca8a04", "2.6"),
    // Trio of arcade gems
    shape("circle", {
      cx: "24",
      cy: "27.5",
      r: "3.2",
      fill: "#ef4444",
      stroke: INK,
      "stroke-width": "2.2",
    }),
    shape("circle", {
      cx: "16",
      cy: "29",
      r: "2.3",
      fill: "#38bdf8",
      stroke: INK,
      "stroke-width": "2",
    }),
    shape("circle", {
      cx: "32",
      cy: "29",
      r: "2.3",
      fill: "#4ade80",
      stroke: INK,
      "stroke-width": "2",
    }),
  ],
  tea: [
    // Rising comic steam ribbons
    inkStroke("M18 14 C16.5 11, 20.5 9.5, 19 6.5", "2.6", "#34d399"),
    inkStroke("M26 13 C24.5 10, 28.5 8.5, 27 5.5", "2.6", "#34d399"),
    // Saucer
    shape("ellipse", {
      cx: "22",
      cy: "39",
      rx: "15.5",
      ry: "3.8",
      fill: "#a7f3d0",
      stroke: INK,
      "stroke-width": "2.8",
    }),
    // Mug handle
    inkStroke("M32 22 C39.5 22, 39.5 32.5, 31.5 32.5", "5.5", INK),
    inkStroke("M32 22 C38.5 22, 38.5 32.5, 31.5 32.5", "2.6", "#34d399"),
    // Teacup body
    inkPath(
      "M10 19 L34 19 L32.2 31.5 C31.4 36.2, 27.5 38.5, 22 38.5 C16.5 38.5, 12.6 36.2, 11.8 31.5 Z",
      "#34d399",
    ),
    // Checker stripe on the mug (Taxiworld signature!)
    shape("rect", { x: "14.5", y: "26.5", width: "3.8", height: "3.8", fill: INK }),
    shape("rect", { x: "18.3", y: "26.5", width: "3.8", height: "3.8", fill: "#ffd60a" }),
    shape("rect", { x: "22.1", y: "26.5", width: "3.8", height: "3.8", fill: INK }),
    shape("rect", { x: "25.9", y: "26.5", width: "3.8", height: "3.8", fill: "#ffd60a" }),
    // Tea rim + warm brew
    shape("ellipse", {
      cx: "22",
      cy: "19",
      rx: "12",
      ry: "3.4",
      fill: "#d97706",
      stroke: INK,
      "stroke-width": "2.8",
    }),
    inkStroke("M16.5 18.8 Q22 17.5 27.5 18.8", "2", "#fde68a"),
  ],
};

export function quickChatIcon(id: QuickChatId, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("class", className);
  svg.setAttribute("data-emote", id);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const spec of QUICK_CHAT_ICON_SHAPES[id]) {
    const node = document.createElementNS(SVG_NS, spec.tag);
    for (const [key, value] of Object.entries(spec.attrs)) {
      node.setAttribute(key, value);
    }
    svg.append(node);
  }
  return svg;
}
