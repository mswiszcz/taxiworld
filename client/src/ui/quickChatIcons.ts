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
const ORANGE = "#ff8a00";
const FLAME_OUTER = "#ff5722";
const FLAME_CORE = "#ffe047";
const STOP = "#ff4d5e";
const STOP_SHADE = "#d92b44";
const PURPLE = "#5b2bc2";
const PURPLE_LIGHT = "#7d4ee6";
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
    // Borderless Taxiworld yellow round face + flat bottom-right shadow crescent
    shape("circle", { cx: "23.5", cy: "25", r: "18.5", fill: TAXI }),
    flatPath("M36.6 11.9 A18.5 18.5 0 0 1 10.4 38.1 A19 19 0 0 0 36.6 11.9 Z", TAXI_SHADE),
    // Fluttering bandit mask tie tails on the right
    flatPath("M39.5 18.5 L46.5 14.2 L44.6 19.6 L46.8 23.4 L39.5 22.2 Z", PURPLE),
    // Bold purple bandit domino mask hugging the upper face
    flatPath(
      "M5.2 20.5 C5.4 15.8, 11.2 14.2, 18 15.8 C20.8 16.5, 22.2 17.6, 23.5 17.6 C24.8 17.6, 26.2 16.5, 29 15.8 C35.8 14.2, 41.6 15.8, 41.8 20.5 C42 25.6, 36.4 28, 29.8 26.8 C26.8 26.2, 24.9 24.4, 23.5 24.4 C22.1 24.4, 20.2 26.2, 17.2 26.8 C10.6 28, 5 25.6, 5.2 20.5 Z",
      PURPLE,
    ),
    // Subtle top highlight rim on mask so it pops cleanly on dark wheel slots
    roundStroke("M8.8 17.2 C12.5 15.8, 16.2 16.2, 19.2 17.2", PURPLE_LIGHT, "1.8"),
    roundStroke("M27.8 17.2 C30.8 16.2, 34.5 15.8, 38.2 17.2", PURPLE_LIGHT, "1.8"),
    // Sly side-glancing half-lidded cartoon eyes + sharp side-eye pupils
    flatPath("M11 21.8 C12.2 18.6, 17.8 18.8, 19.2 21.6 C18 24.4, 12.2 24.4, 11 21.8 Z", WHITE),
    flatPath("M27.8 21.4 C29.4 18.2, 35 18.2, 36 21.6 C34.8 24.4, 29 24.4, 27.8 21.4 Z", WHITE),
    shape("circle", { cx: "16.8", cy: "21.6", r: "2.2", fill: FEATURE }),
    shape("circle", { cx: "33.5", cy: "21.6", r: "2.2", fill: FEATURE }),
    // Smug asymmetric brow accents on mask
    roundStroke("M10.8 18.6 L19.4 20.2", FEATURE, "2.2"),
    roundStroke("M27.6 19.8 L36 18", FEATURE, "2.2"),
    // Mischievous lopsided toothy grin + coral tongue corner
    flatPath(
      "M14 31.8 C19.2 33.2, 27.6 32.4, 34 28.5 C33.8 35.8, 28.4 39.4, 22.2 39 C17.4 38.7, 14.6 36, 14 31.8 Z",
      MOUTH,
    ),
    flatPath(
      "M15.6 32.4 C20.4 33.5, 27.4 32.8, 32.6 29.6 L31.8 33.4 C26.8 35.6, 20.4 35.8, 16.2 34.5 Z",
      WHITE,
    ),
    flatPath("M20.2 36.4 C23 34.8, 26.8 35, 29 36.8 C26.8 38.6, 22.6 39, 20.2 36.4 Z", TONGUE),
    // Gleaming emerald loot sparkle (top-left)
    flatPath("M7.5 4.8 L8.9 8.2 L12.3 9.6 L8.9 11 L7.5 14.4 L6.1 11 L2.7 9.6 L6.1 8.2 Z", GO),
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
    // Chunky squished red rubber squeeze bulb on the left
    shape("ellipse", {
      cx: "10",
      cy: "28.6",
      rx: "7.6",
      ry: "8.8",
      fill: STOP,
      transform: "rotate(-12 10 28.6)",
    }),
    flatPath(
      "M15.2 22.2 C17.6 25.2, 17.8 30.2, 15.4 34 C13 37.4, 8.6 38, 5.2 35.8 C8.6 36.8, 12.4 35, 14.2 31.4 C15.8 28, 16 24.8, 15.2 22.2 Z",
      STOP_SHADE,
    ),
    shape("ellipse", {
      cx: "7.6",
      cy: "24.4",
      rx: "2.5",
      ry: "1.5",
      fill: TONGUE,
      transform: "rotate(-30 7.6 24.4)",
    }),
    // Dramatic concave flared golden brass trumpet horn sweeping right
    flatPath(
      "M15.4 23.8 C21 22, 25.6 16.8, 29.6 10.6 L34.2 35.4 C28.2 32.2, 22.2 30.4, 16.6 30.8 Z",
      TAXI,
    ),
    // Lower cel-shaded brass facet
    flatPath(
      "M16.3 27.4 C22.3 26, 27.8 24.2, 31.8 23.2 L34.2 35.4 C28.2 32.2, 22.2 30.4, 16.6 30.8 Z",
      TAXI_SHADE,
    ),
    // Bright brass highlight curve along top flare
    roundStroke("M19.4 23.2 C23.2 21, 26.2 18, 28.8 14.2", TAXI_LIGHT, "2.2"),
    // Purple Taxiworld collar band with 2 stacked yellow checker squares
    flatPath("M13.6 22.8 L17.8 22 L19.6 31.8 L15.4 32.6 Z", PURPLE),
    shape("rect", {
      x: "15",
      y: "23.8",
      width: "2.7",
      height: "2.7",
      fill: TAXI,
      transform: "rotate(-10 16.3 25.1)",
    }),
    shape("rect", {
      x: "15.8",
      y: "28.2",
      width: "2.7",
      height: "2.7",
      fill: TAXI,
      transform: "rotate(-10 17.1 29.5)",
    }),
    // Continuous flared brass bell rim + centered deep-plum mouth
    shape("ellipse", {
      cx: "31.9",
      cy: "23",
      rx: "5",
      ry: "12.6",
      fill: TAXI_SHADE,
      transform: "rotate(-10 31.9 23)",
    }),
    shape("ellipse", {
      cx: "31.9",
      cy: "23",
      rx: "3.8",
      ry: "10.8",
      fill: TAXI,
      transform: "rotate(-10 31.9 23)",
    }),
    shape("ellipse", {
      cx: "32.1",
      cy: "23",
      rx: "2.3",
      ry: "8.2",
      fill: FEATURE,
      transform: "rotate(-10 32.1 23)",
    }),
    // Axis-aligned comic HONK blast waves + crisp red exclamation rays
    roundStroke("M37.8 15.2 C40.4 18, 41 22, 39.8 26.2", ORANGE, "3.2"),
    roundStroke("M41.2 11.2 C44.8 15.4, 45.6 21.8, 43.6 28.4", CYAN, "3.2"),
    roundStroke("M37.4 9.6 L40.8 7", STOP, "2.9"),
    roundStroke("M39.8 31.8 L43.4 33.4", STOP, "2.9"),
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
