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
const STEAM_GREY = "#cfc8e8";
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
  wave: [
    // Motion arcs
    roundStroke("M6.5 18.5 C5.8 13, 8.8 9, 13.5 7.8", ORANGE, "3.2"),
    roundStroke("M35.5 7.5 C39.5 9.8, 41.5 14, 41.2 19.2", ORANGE, "3.2"),
    // Plump borderless waving hand
    flatPath(
      "M15.5 24.5 L11.5 14.5 C10.6 11.8, 14.4 10.2, 16 12.8 L19.2 19.2 L18.4 8.8 C18.2 6, 22.6 5.8, 22.8 8.6 L23.3 18.4 L25.2 7.8 C25.7 5, 30 5.6, 29.4 8.6 L27.6 18.8 L31.2 10.8 C32.3 8.2, 36.1 9.8, 34.8 12.6 L30.2 25 L34.8 22.2 C37.4 20.6, 39.4 24, 36.6 26.6 L30.8 32.8 C28.2 35.6, 25 36.8, 21 36.8 L18.8 36.8 C15 36.8, 12.6 33.8, 13 29.2 Z",
      TAXI,
    ),
    // Flat cel palm shade & crease
    flatPath(
      "M29.5 26 C31 29.2, 27.6 34.2, 21.8 34.8 L16.2 34.8 C18.2 36.2, 21.5 36.8, 25.5 36 C29 35.2, 32 32, 35 28.2 L32.2 25 Z",
      TAXI_SHADE,
    ),
    roundStroke("M19 24.5 C19.8 28.2, 21.8 30, 25.4 30.2", TAXI_SHADE, "2.4"),
    // Taxiworld purple cuff + taxi checker accents
    flatPath("M14 34.5 L31.5 34.5 L30 42.5 L15.5 42.5 Z", PURPLE),
    shape("rect", { x: "18.2", y: "36.8", width: "3.4", height: "3.4", fill: TAXI }),
    shape("rect", { x: "24.6", y: "36.8", width: "3.4", height: "3.4", fill: TAXI }),
  ],
  gg: [
    // Impact rays
    roundStroke("M24 4.5 L24 9.5", ORANGE, "3.2"),
    roundStroke("M14.5 7.2 L17.4 11", TAXI, "3.2"),
    roundStroke("M33.5 7.2 L30.6 11", TAXI, "3.2"),
    // Back clapping hand
    flatPath(
      "M22.5 29.5 L19.6 15.2 C19 12.2, 22.8 11.2, 24 14 L26 20.8 L27.6 12 C28.2 9.2, 32 9.8, 31.6 12.8 L29.6 21.8 L33.8 15 C35.2 12.6, 38.6 14.4, 37.2 17.2 L32.2 27.8 C30 32, 26.2 33, 22.5 29.5 Z",
      GO_SHADE,
    ),
    // Front clapping hand
    flatPath(
      "M10.8 33.4 L8.2 21.8 C7.6 19, 11.4 18, 12.4 20.8 L14.6 26.4 L13.8 15.8 C13.8 12.8, 17.8 12.6, 18.2 15.6 L19.6 24.8 L21.6 15.6 C22.2 12.8, 26 13.6, 25.4 16.6 L23.2 26.4 L27.4 24 C29.8 22.6, 31.4 25.8, 28.8 28.2 L23.2 34.4 C20 38, 13.8 38.8, 10.8 33.4 Z",
      GO,
    ),
    // Flat mint highlight along front thumb/palm
    flatPath(
      "M12.5 29 C13.5 32.5, 16.5 34.2, 20.5 33.6 C17.2 35.8, 13.2 34.8, 11.4 31.4 Z",
      GO_LIGHT,
    ),
    // Purple cuff
    flatPath("M9.8 35 L24.5 38 L23 43.2 L8.8 40 Z", PURPLE),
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
  angry: [
    // Borderless coral-red round face + deep red shadow crescent
    shape("circle", { cx: "24", cy: "25", r: "18.5", fill: STOP }),
    flatPath("M37 11.8 A18.5 18.5 0 0 1 11 38 A19 19 0 0 0 37 11.8 Z", STOP_SHADE),
    // Fierce white sclera eyes + pupils clipped visually by thick V-brows
    shape("circle", { cx: "17.4", cy: "23", r: "4.6", fill: WHITE }),
    shape("circle", { cx: "30.6", cy: "23", r: "4.6", fill: WHITE }),
    shape("circle", { cx: "18.2", cy: "23.4", r: "2.3", fill: FEATURE }),
    shape("circle", { cx: "29.8", cy: "23.4", r: "2.3", fill: FEATURE }),
    roundStroke("M12 16 L21.2 21.2", FEATURE, "3.4"),
    roundStroke("M36 16 L26.8 21.2", FEATURE, "3.4"),
    // Gritted arcade mouth cavity + rounded white teeth bar
    shape("rect", { x: "14.2", y: "30", width: "19.6", height: "7.2", rx: "3.6", fill: FEATURE }),
    shape("rect", { x: "16", y: "31.5", width: "16", height: "4.2", rx: "2.1", fill: WHITE }),
    roundStroke("M20.5 31.5 L20.5 35.7 M24 31.5 L24 35.7 M27.5 31.5 L27.5 35.7", FEATURE, "1.8"),
    // Flat soft-lavender steam puffs on cheeks (contrasts on both white bubble and dark wheel)
    flatPath(
      "M5 32.5 C2.8 30, 5.2 26.2, 8.5 27.6 C9.6 25, 13.6 26.2, 13.2 29.4 C15.4 30.6, 14.2 34.8, 11.2 34.4 C9 35.8, 6 34.8, 5 32.5 Z",
      STEAM_GREY,
    ),
    flatPath(
      "M43 32.5 C45.2 30, 42.8 26.2, 39.5 27.6 C38.4 25, 34.4 26.2, 34.8 29.4 C32.6 30.6, 33.8 34.8, 36.8 34.4 C39 35.8, 42 34.8, 43 32.5 Z",
      STEAM_GREY,
    ),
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
