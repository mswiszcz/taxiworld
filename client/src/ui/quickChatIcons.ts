import type { QuickChatId } from "@taxiworld/shared";

const SVG_NS = "http://www.w3.org/2000/svg";

const TAXI = "#ffc21a";
const TAXI_SHADE = "#eb9c0a";
const TAXI_LIGHT = "#ffe066";
const FEATURE = "#2c1d4c";
const MOUTH = "#8e1c64";
const TONGUE = "#ff5c7a";
const CYAN = "#2fd0ff";
const CYAN_DEEP = "#189be0";
const GO = "#3be37a";
const GO_SHADE = "#1db95b";
const GO_LIGHT = "#86f5b0";
const ORANGE = "#ff8a00";
const FLAME_OUTER = "#ff5722";
const FLAME_CORE = "#ffe047";
const STOP = "#ff4d5e";
const STOP_SHADE = "#d92b44";
const PURPLE = "#5b2bc2";
const TEAL = "#22c78a";
const TEAL_SHADE = "#169e6d";
const TEA_DEEP = "#c96a12";
const TEA_WARM = "#f59e0b";
const BONE = "#ece7ff";
const BONE_SHADE = "#c6bce8";
const WHITE = "#ffffff";

interface SvgShapeSpec {
  readonly tag: "path" | "circle" | "rect" | "polygon" | "ellipse";
  readonly attrs: Readonly<Record<string, string>>;
}

function shape(tag: SvgShapeSpec["tag"], attrs: Readonly<Record<string, string>>): SvgShapeSpec {
  return { tag, attrs };
}

function flatPath(d: string, fill: string): SvgShapeSpec {
  return shape("path", { d, fill });
}

function roundStroke(d: string, stroke: string, strokeWidth: string): SvgShapeSpec {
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
  yoink: [
    // Snatch speed streaks
    roundStroke("M5 13 L13 13", ORANGE, "3"),
    roundStroke("M4 20 L10 20", CYAN, "2.8"),
    roundStroke("M6 27 L12 27", ORANGE, "2.6"),
    // Tilted cash stack (back + front bill + mint trim + gold strap + emblem)
    flatPath("M21.5 15 L40.5 9 L44 20.5 L25 26.5 Z", GO_SHADE),
    flatPath("M19 11.5 L38 5.5 L42 17.5 L23 23.5 Z", GO),
    flatPath("M22 13 L36 8.5 L38.5 16 L24.5 20.5 Z", GO_LIGHT),
    flatPath("M27.5 8.8 L32.2 7.3 L36.2 19.3 L31.5 20.8 Z", TAXI),
    shape("circle", { cx: "31.8", cy: "14.1", r: "2.1", fill: FEATURE }),
    // Plump grabbing yellow cabbie hand + curled fingers over the cash
    flatPath(
      "M11 33 C10 26.5, 13.5 21, 19.5 19.5 L23 18.5 C25.5 17.8, 27 20.8, 24.5 22 L21.5 23.4 L28 21.5 C31.5 20.5, 34 23.2, 32.8 26.8 L30.8 32.5 C29.4 36.2, 25.5 38.5, 20.5 38.5 L15.5 38.5 C12.5 38.5, 11.4 36, 11 33 Z",
      TAXI,
    ),
    flatPath("M21 12.2 C20.5 9.2, 24.5 8.2, 25.4 11 L26.5 15 C27 17, 23 18, 22.2 15.8 Z", TAXI),
    flatPath(
      "M26.2 10.6 C25.8 7.6, 29.8 6.8, 30.6 9.6 L31.6 13.4 C32.2 15.4, 28.2 16.4, 27.4 14.2 Z",
      TAXI,
    ),
    flatPath("M31.2 9.2 C31 6.4, 34.8 5.8, 35.6 8.4 L36.4 12 C36.8 14, 33 14.8, 32.2 12.6 Z", TAXI),
    // Flat cel palm shade
    flatPath(
      "M30.8 25.5 C31.2 30.5, 27.2 35.5, 20.8 36.2 L13.5 36.2 C15.2 37.8, 17.8 38.5, 21.2 38.5 C26.2 38.5, 29.6 36, 31.2 32 L32.6 27.2 Z",
      TAXI_SHADE,
    ),
    // Taxiworld purple cuff + checker accents
    flatPath("M10.5 36 L27.5 36 L26 43.5 L12 43.5 Z", PURPLE),
    shape("rect", { x: "14.5", y: "38.2", width: "3.4", height: "3.4", fill: TAXI }),
    shape("rect", { x: "20.8", y: "38.2", width: "3.4", height: "3.4", fill: TAXI }),
    // Comic snatch sparkle
    flatPath("M41 25 L42.5 28.5 L46 30 L42.5 31.5 L41 35 L39.5 31.5 L36 30 L39.5 28.5 Z", TAXI),
  ],
  rip: [
    // Cranium + jaw silhouette + right/bottom cel shade + brow gleam
    flatPath(
      "M24 6 C13.2 6, 7.2 13.2, 7.2 22.5 C7.2 28.2, 10 32.5, 13.8 34.8 L14.5 40.2 C14.8 42.2, 16.5 43.2, 18.8 43.2 L29.2 43.2 C31.5 43.2, 33.2 42.2, 33.5 40.2 L34.2 34.8 C38 32.5, 40.8 28.2, 40.8 22.5 C40.8 13.2, 34.8 6, 24 6 Z",
      BONE,
    ),
    flatPath(
      "M35.5 10.5 C38.5 13.8, 39.8 18.2, 39.5 23 C39.1 28.5, 36.2 32.2, 32.8 34.2 L32.2 39.5 C32 41, 30.8 41.8, 29 41.8 L16.2 41.8 C17 42.7, 18 43.2, 19.2 43.2 L29.2 43.2 C31.5 43.2, 33.2 42.2, 33.5 40.2 L34.2 34.8 C38 32.5, 40.8 28.2, 40.8 22.5 C40.8 17.5, 38.8 13.2, 35.5 10.5 Z",
      BONE_SHADE,
    ),
    shape("ellipse", {
      cx: "16.8",
      cy: "12.8",
      rx: "4.6",
      ry: "2.4",
      fill: WHITE,
      transform: "rotate(-28 16.8 12.8)",
    }),
    // Oversized deep-plum eye sockets + nose cavity
    shape("ellipse", { cx: "17.2", cy: "23.5", rx: "4.8", ry: "5.2", fill: FEATURE }),
    shape("ellipse", { cx: "30.8", cy: "23.5", rx: "4.8", ry: "5.2", fill: FEATURE }),
    flatPath(
      "M24 27.6 L21.4 32.2 C21 33, 21.8 33.8, 22.8 33.5 L24 33 L25.2 33.5 C26.2 33.8, 27 33, 26.6 32.2 Z",
      FEATURE,
    ),
    // Teeth dividers
    roundStroke("M19.5 37.8 L19.5 42.8", FEATURE, "2.5"),
    roundStroke("M24 37.8 L24 42.8", FEATURE, "2.5"),
    roundStroke("M28.5 37.8 L28.5 42.8", FEATURE, "2.5"),
    // Playful arcade sparkle accents
    flatPath(
      "M41.5 6 L42.8 9.2 L46 10.5 L42.8 11.8 L41.5 15 L40.2 11.8 L37 10.5 L40.2 9.2 Z",
      TONGUE,
    ),
    shape("circle", { cx: "7.5", cy: "37.5", r: "2.2", fill: TAXI }),
  ],
  laugh: [
    // Borderless yellow round face + flat bottom-right shadow crescent
    shape("circle", { cx: "24", cy: "24", r: "19", fill: TAXI }),
    flatPath("M37.5 10.5 A19 19 0 0 1 10.5 37.5 A19.6 19.6 0 0 0 37.5 10.5 Z", TAXI_SHADE),
    // Bold rounded >< squint eyes
    roundStroke("M12.5 16.5 L18.8 19.5 L12.5 22.5", FEATURE, "3.2"),
    roundStroke("M35.5 16.5 L29.2 19.5 L35.5 22.5", FEATURE, "3.2"),
    // Wide joyful berry-plum open mouth
    flatPath("M13.5 25 Q24 23.6 34.5 25 Q34.5 37.5 24 37.5 Q13.5 37.5 13.5 25 Z", MOUTH),
    // Crisp white teeth band + flat coral tongue
    flatPath("M15.2 25.4 Q24 24.4 32.8 25.4 L32 28.4 Q24 27.6 16 28.4 Z", WHITE),
    flatPath("M18 33.5 Q24 29.6 30 33.5 Q27.2 37.2 24 37.2 Q20.8 37.2 18 33.5 Z", TONGUE),
    // Angled plump cyan comic teardrops with deep-cyan tips
    flatPath("M11.6 22.2 C6.5 23.8, 4.4 28.8, 7.6 31.4 C10.4 33.6, 13.6 30.2, 11.6 22.2 Z", CYAN),
    flatPath("M5.8 28.6 C6.2 30.6, 8.8 32.4, 11.2 30.4 C9.8 32.2, 6.8 31.8, 5.8 28.6 Z", CYAN_DEEP),
    flatPath(
      "M36.4 22.2 C41.5 23.8, 43.6 28.8, 40.4 31.4 C37.6 33.6, 34.4 30.2, 36.4 22.2 Z",
      CYAN,
    ),
    flatPath(
      "M42.2 28.6 C41.8 30.6, 39.2 32.4, 36.8 30.4 C38.2 32.2, 41.2 31.8, 42.2 28.6 Z",
      CYAN_DEEP,
    ),
  ],
  fire: [
    // Floating borderless embers
    shape("circle", { cx: "12.5", cy: "11", r: "2.4", fill: ORANGE }),
    shape("circle", { cx: "36.5", cy: "13.5", r: "2.1", fill: TAXI }),
    // Outer bold flat flame
    flatPath(
      "M25.5 5 C26 12.5, 33 15.2, 31.8 22.2 C34.5 20.5, 36.6 17.8, 36.6 17.8 C40.4 22.8, 40.2 31.5, 36.2 36.8 C33 41, 28.2 43, 23.5 43 C15.4 43, 9.6 37, 9.6 29 C9.6 22, 14.2 17.8, 16.2 14.2 C16.4 17.4, 18 19.2, 19.6 19.8 C18.2 13.4, 21.2 8, 25.5 5 Z",
      FLAME_OUTER,
    ),
    // Mid bright orange flame
    flatPath(
      "M24.6 15.5 C26 21, 31.5 23.2, 31.5 30.2 C31.5 36.2, 28 39.8, 23.8 39.8 C18.8 39.8, 15.4 35.8, 15.4 30.2 C15.4 24.8, 20.2 20.8, 24.6 15.5 Z",
      ORANGE,
    ),
    // Bright yellow core teardrop
    flatPath(
      "M24 23.8 C25.5 27.6, 28.2 29.5, 28.2 33.2 C28.2 36.4, 26.2 38.4, 23.8 38.4 C21.2 38.4, 19.4 36.2, 19.4 33.2 C19.4 29.5, 22 27.2, 24 23.8 Z",
      FLAME_CORE,
    ),
  ],
  sorry: [
    // Borderless yellow round face + flat bottom shadow
    shape("circle", { cx: "24", cy: "25", r: "18.5", fill: TAXI }),
    flatPath("M37 11.8 A18.5 18.5 0 0 1 11 38 A19 19 0 0 0 37 11.8 Z", TAXI_SHADE),
    // Worried raised brows
    roundStroke("M12.8 17.2 Q16.5 13.8 20.5 15.8", FEATURE, "2.8"),
    roundStroke("M27.5 15.8 Q31.5 13.8 35.2 17.2", FEATURE, "2.8"),
    // Oversized playful white sclera eyes + big pupils (reference-inspired)
    shape("circle", { cx: "17.4", cy: "23.2", r: "5", fill: WHITE }),
    shape("circle", { cx: "30.6", cy: "23.2", r: "5", fill: WHITE }),
    shape("circle", { cx: "18.4", cy: "23.6", r: "2.5", fill: FEATURE }),
    shape("circle", { cx: "31.6", cy: "23.6", r: "2.5", fill: FEATURE }),
    // Cute crooked oops mouth
    roundStroke("M15.5 33.5 Q19.5 30.4 24 33.2 Q28.5 36 32.5 32.5", FEATURE, "3"),
    // Plump borderless cyan sweat drop with deep-cyan tip
    flatPath(
      "M37.5 7 C41.4 12.8, 43.4 17.2, 41 20.8 C38.8 23.8, 34 22.8, 33.8 19.2 C33.5 15.8, 35.8 11.4, 37.5 7 Z",
      CYAN,
    ),
    flatPath(
      "M41.2 17.2 C41 20.8, 37.8 22.6, 35 21.4 C37.2 23.2, 40.4 22.2, 41.2 17.2 Z",
      CYAN_DEEP,
    ),
  ],
  beep: [
    // Red rubber squeeze bulb + cel shade + gloss
    shape("circle", { cx: "11.8", cy: "35.2", r: "7.8", fill: STOP }),
    flatPath("M17.3 29.7 A7.8 7.8 0 0 1 6.3 40.7 A8.2 8.2 0 0 0 17.3 29.7 Z", STOP_SHADE),
    shape("ellipse", {
      cx: "9.4",
      cy: "32.4",
      rx: "2.4",
      ry: "1.4",
      fill: TONGUE,
      transform: "rotate(-35 9.4 32.4)",
    }),
    // Flared golden brass horn cone + shaded lower facet
    flatPath("M14.5 29.5 L26.5 14 L36 23.5 L20.5 35.5 Z", TAXI),
    flatPath("M17.5 32.5 L31.2 18.8 L36 23.5 L20.5 35.5 Z", TAXI_SHADE),
    // Bell rim + deep interior
    shape("ellipse", {
      cx: "31.2",
      cy: "18.8",
      rx: "3.8",
      ry: "8.2",
      fill: TAXI_LIGHT,
      transform: "rotate(-45 31.2 18.8)",
    }),
    shape("ellipse", {
      cx: "31.6",
      cy: "18.4",
      rx: "2.2",
      ry: "5.8",
      fill: FEATURE,
      transform: "rotate(-45 31.6 18.4)",
    }),
    // Purple collar band + taxi stud
    flatPath("M13.2 28.4 L16.2 25.4 L22.6 31.8 L19.6 34.8 Z", PURPLE),
    shape("circle", { cx: "17.9", cy: "30.1", r: "1.4", fill: TAXI }),
    // Comic sonic blast arcs & sparks
    roundStroke("M35.5 9 C39.5 10.5, 41.5 14, 41 18.2", ORANGE, "3.2"),
    roundStroke("M38 4.8 C43.5 7, 46 12.2, 45 18.8", CYAN, "3.2"),
    roundStroke("M34 6.5 L35.8 3.5", TAXI, "2.8"),
    roundStroke("M39.5 23.5 L44.2 24.5", ORANGE, "2.8"),
  ],
  crown: [
    // Borderless 3-peak golden cab crown + flat right facet
    flatPath("M6.5 17.5 L15 26 L24 11 L33 26 L41.5 17.5 L38 35.5 L10 35.5 Z", TAXI),
    flatPath("M24 11 L33 26 L41.5 17.5 L38 35.5 L24 35.5 Z", TAXI_SHADE),
    // Peak circles
    shape("circle", { cx: "6.5", cy: "16", r: "3.2", fill: TAXI_LIGHT }),
    shape("circle", { cx: "24", cy: "9.8", r: "3.6", fill: TAXI_LIGHT }),
    shape("circle", { cx: "41.5", cy: "16", r: "3.2", fill: TAXI_LIGHT }),
    // Purple base band with Taxiworld yellow checker squares
    flatPath("M10 33 L38 33 L37 39.5 L11 39.5 Z", PURPLE),
    shape("rect", { x: "14.2", y: "34.7", width: "3.2", height: "3.2", fill: TAXI }),
    shape("rect", { x: "22.4", y: "34.7", width: "3.2", height: "3.2", fill: TAXI }),
    shape("rect", { x: "30.6", y: "34.7", width: "3.2", height: "3.2", fill: TAXI }),
    // Three flat arcade gems
    shape("circle", { cx: "24", cy: "26.8", r: "3.3", fill: STOP }),
    shape("circle", { cx: "15.5", cy: "28.4", r: "2.4", fill: CYAN }),
    shape("circle", { cx: "32.5", cy: "28.4", r: "2.4", fill: GO }),
  ],
  tea: [
    // Chunky curved cyan steam ribbons
    roundStroke("M17.5 14 C16 10.8, 20.2 9.2, 18.6 6", CYAN, "3"),
    roundStroke("M26 13 C24.5 9.8, 28.7 8.2, 27.1 5", CYAN, "3"),
    // Saucer
    shape("ellipse", { cx: "22", cy: "39.5", rx: "16", ry: "4", fill: TEAL_SHADE }),
    // Rounded mug handle
    roundStroke("M32 22 C39.8 22, 39.8 32.8, 31.5 32.8", TEAL_SHADE, "4.5"),
    // Teacup body + right cel shade
    flatPath(
      "M9.8 18.8 L34.2 18.8 L32.2 31.8 C31.4 36.6, 27.5 38.8, 22 38.8 C16.5 38.8, 12.6 36.6, 11.8 31.8 Z",
      TEAL,
    ),
    flatPath(
      "M22.5 18.8 L34.2 18.8 L32.2 31.8 C31.4 36.6, 27.5 38.8, 22 38.8 L22.5 38.8 Z",
      TEAL_SHADE,
    ),
    // Taxiworld checker stripe across mug
    shape("rect", { x: "14.4", y: "26.6", width: "3.8", height: "3.8", fill: FEATURE }),
    shape("rect", { x: "18.2", y: "26.6", width: "3.8", height: "3.8", fill: TAXI }),
    shape("rect", { x: "22", y: "26.6", width: "3.8", height: "3.8", fill: FEATURE }),
    shape("rect", { x: "25.8", y: "26.6", width: "3.8", height: "3.8", fill: TAXI }),
    // Tea rim + warm brew surface
    shape("ellipse", { cx: "22", cy: "18.8", rx: "12.2", ry: "3.6", fill: TEA_DEEP }),
    shape("ellipse", { cx: "22", cy: "19.2", rx: "9.8", ry: "2.3", fill: TEA_WARM }),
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
