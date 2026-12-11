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
const PURPLE_LIGHT = "#7d4ee6";
const TEAL = "#22c78a";
const TEAL_SHADE = "#169e6d";
const TEA_DEEP = "#c96a12";
const TEA_WARM = "#f59e0b";
const BONE = "#ece7ff";
const BONE_SHADE = "#c6bce8";
const WHITE = "#ffffff";
const FONT = "'Lilita One', 'Arial Black', Impact, sans-serif";

interface SvgShapeSpec {
  readonly tag: "path" | "circle" | "rect" | "polygon" | "ellipse" | "text";
  readonly attrs: Readonly<Record<string, string>>;
  readonly text?: string;
}

function shape(
  tag: SvgShapeSpec["tag"],
  attrs: Readonly<Record<string, string>>,
  text?: string,
): SvgShapeSpec {
  return text === undefined ? { tag, attrs } : { tag, attrs, text };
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

function comicText(
  label: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  rotate = 0,
  strokeWidth = "4.6",
): SvgShapeSpec[] {
  const transform = rotate ? `rotate(${rotate} ${x} ${y})` : undefined;
  const base: Record<string, string> = {
    x: String(x),
    y: String(y),
    "font-family": FONT,
    "font-size": String(size),
    "font-weight": "900",
    "text-anchor": "middle",
    "letter-spacing": "0.2",
    stroke: FEATURE,
    "stroke-width": strokeWidth,
    "stroke-linejoin": "round",
    "paint-order": "stroke",
    ...(transform ? { transform } : {}),
  };
  return [
    shape("text", { ...base, x: String(x + 0.7), y: String(y + 1.6), fill: FEATURE }, label),
    shape("text", { ...base, fill }, label),
  ];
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
  salute: [
    // Yellow round face + shadow
    shape("circle", { cx: "21", cy: "25", r: "17.5", fill: TAXI }),
    flatPath("M33.4 12.6 A17.5 17.5 0 0 1 8.6 37.4 A18 18 0 0 0 33.4 12.6 Z", TAXI_SHADE),
    // Confident eyes + brows
    shape("circle", { cx: "14.8", cy: "23.5", r: "4.1", fill: WHITE }),
    shape("circle", { cx: "26.6", cy: "23.5", r: "4.1", fill: WHITE }),
    shape("circle", { cx: "15.6", cy: "23.7", r: "2", fill: FEATURE }),
    shape("circle", { cx: "27.4", cy: "23.7", r: "2", fill: FEATURE }),
    roundStroke("M11.2 17.8 L18.5 18.2", FEATURE, "2.5"),
    roundStroke("M23.5 18.2 L30.2 17.8", FEATURE, "2.5"),
    // Respectful grin
    roundStroke("M15 32.8 Q21 36.6 27.4 32.4", FEATURE, "3"),
    // Crisp white cabbie-gloved saluting hand angled sharply at right brow
    flatPath(
      "M23.5 11.2 C21.2 12, 21.4 15.6, 24 16.2 L33.5 18.2 L31.2 21.8 C30.2 23.6, 32.4 25.8, 34.8 24.4 L41.5 20.5 C43.4 19.2, 43.2 15.8, 40.6 14.5 L31.5 11.4 C28.5 10.4, 25.5 10.5, 23.5 11.2 Z",
      BONE,
    ),
    flatPath(
      "M24.2 15.2 L36.8 18 L34 24.4 C37.2 24, 41.8 20.8, 41.8 17.6 L33.8 15.4 Z",
      BONE_SHADE,
    ),
    roundStroke("M27.2 13.8 L36 16", BONE_SHADE, "1.6"),
    // Purple Taxiworld cuff at right wrist
    flatPath("M39 14 L45.5 16.2 L43.4 25 L37 22.8 Z", PURPLE),
    shape("rect", {
      x: "39.8",
      y: "18",
      width: "2.8",
      height: "2.8",
      fill: TAXI,
      transform: "rotate(18 41.2 19.4)",
    }),
    // Respect sparkle top-left
    flatPath("M8 6.5 L9.2 9.3 L12 10.5 L9.2 11.7 L8 14.5 L6.8 11.7 L4 10.5 L6.8 9.3 Z", GO),
  ],
  cool: [
    shape("circle", { cx: "24", cy: "24.5", r: "18.5", fill: TAXI }),
    flatPath("M37.1 11.4 A18.5 18.5 0 0 1 10.9 37.6 A19 19 0 0 0 37.1 11.4 Z", TAXI_SHADE),
    flatPath(
      "M5.5 17.8 L42.5 17.8 L41.2 24.2 C40.4 28.2, 36.6 29.8, 32 29.8 C28.2 29.8, 25.8 27.6, 25 23.4 L23 23.4 C22.2 27.6, 19.8 29.8, 16 29.8 C11.4 29.8, 7.6 28.2, 6.8 24.2 Z",
      FEATURE,
    ),
    flatPath(
      "M8.4 19.8 L21.4 19.8 L20.6 24.6 C20 27.2, 18 28, 15.6 28 C12.2 28, 9.5 26.8, 9 24.2 Z",
      PURPLE,
    ),
    flatPath(
      "M26.6 19.8 L39.6 19.8 L39 24.2 C38.5 26.8, 35.8 28, 32.4 28 C30 28, 28 27.2, 27.4 24.6 Z",
      PURPLE,
    ),
    flatPath("M10.5 19.8 L14.2 19.8 L11.4 27.2 L9.2 25.8 Z", CYAN),
    flatPath("M28.8 19.8 L32.5 19.8 L29.7 27.2 L27.5 25.8 Z", CYAN),
    roundStroke("M16.5 34.2 Q24.5 38.2 32.8 32.2", FEATURE, "3.2"),
    flatPath(
      "M39.5 6.8 L41 10.3 L44.5 11.8 L41 13.3 L39.5 16.8 L38 13.3 L34.5 11.8 L38 10.3 Z",
      CYAN,
    ),
  ],
  mindblown: [
    flatPath("M7.8 24.5 C7.8 35.2, 14.8 43, 24 43 C33.2 43, 40.2 35.2, 40.2 24.5 Z", TAXI),
    flatPath(
      "M39.6 24.5 C39.6 34.5, 33 42.4, 24 43 C19.5 43, 15.2 41.2, 12.2 38.2 C20.5 41.5, 34 36.5, 37.2 24.5 Z",
      TAXI_SHADE,
    ),
    shape("circle", { cx: "17.2", cy: "28.8", r: "4.6", fill: WHITE }),
    shape("circle", { cx: "30.8", cy: "28.8", r: "4.6", fill: WHITE }),
    shape("circle", { cx: "17.2", cy: "28.8", r: "1.9", fill: FEATURE }),
    shape("circle", { cx: "30.8", cy: "28.8", r: "1.9", fill: FEATURE }),
    shape("ellipse", { cx: "24", cy: "37.2", rx: "3.8", ry: "4.4", fill: MOUTH }),
    flatPath(
      "M6.5 24.5 C4.2 19, 8.2 13, 14 14 C14.5 7.5, 21.5 4.2, 26.8 7.6 C32 4.8, 38.8 9.2, 37.5 15 C42.8 15.5, 44 21.5, 40.5 24.5 Z",
      FLAME_OUTER,
    ),
    flatPath(
      "M10.5 24.5 C9 20, 12 15.8, 16.5 16.5 C17.5 11.2, 23.2 9.4, 27 12.2 C31 10.4, 35.5 13.6, 34.5 17.8 C38.2 18.2, 39 22, 36.8 24.5 Z",
      ORANGE,
    ),
    flatPath(
      "M16.2 24.5 C15.8 20.8, 18.5 18.2, 21.8 18.8 C23 15.5, 27.5 15.5, 28.8 18.8 C31.5 18.8, 33 21.8, 31.8 24.5 Z",
      FLAME_CORE,
    ),
    shape("circle", { cx: "8.2", cy: "7.8", r: "2.4", fill: CYAN }),
    shape("circle", { cx: "40.5", cy: "7.2", r: "2.2", fill: TAXI }),
    shape("circle", { cx: "43", cy: "15.5", r: "1.8", fill: STOP }),
  ],
  clown: [
    shape("circle", { cx: "8", cy: "18.5", r: "6.5", fill: STOP }),
    shape("circle", { cx: "6.8", cy: "25", r: "5.4", fill: STOP_SHADE }),
    shape("circle", { cx: "40", cy: "18.5", r: "6.5", fill: STOP }),
    shape("circle", { cx: "41.2", cy: "25", r: "5.4", fill: STOP_SHADE }),
    shape("circle", { cx: "11", cy: "12.5", r: "5.2", fill: CYAN }),
    shape("circle", { cx: "37", cy: "12.5", r: "5.2", fill: CYAN }),
    shape("circle", { cx: "24", cy: "25.5", r: "16.5", fill: BONE }),
    flatPath("M35.6 13.8 A16.5 16.5 0 0 1 12.4 37.2 A17 17 0 0 0 35.6 13.8 Z", BONE_SHADE),
    roundStroke("M13.5 17.5 Q17.2 13.8 21 17.2", PURPLE, "2.5"),
    roundStroke("M27 17.2 Q30.8 13.8 34.5 17.5", PURPLE, "2.5"),
    shape("circle", { cx: "17.4", cy: "21.8", r: "2.5", fill: FEATURE }),
    shape("circle", { cx: "30.6", cy: "21.8", r: "2.5", fill: FEATURE }),
    shape("circle", { cx: "12.8", cy: "28", r: "3.1", fill: TONGUE }),
    shape("circle", { cx: "35.2", cy: "28", r: "3.1", fill: TONGUE }),
    flatPath("M14.5 31.8 Q24 34.8 33.5 31.8 Q32 39.2 24 39.2 Q16 39.2 14.5 31.8 Z", STOP),
    flatPath("M17.2 33 Q24 35 30.8 33 Q29.5 36.4 24 36.4 Q18.5 36.4 17.2 33 Z", WHITE),
    shape("circle", { cx: "24", cy: "26.8", r: "5.2", fill: STOP }),
    shape("circle", { cx: "22.2", cy: "25", r: "1.7", fill: WHITE }),
  ],
  heart: [
    flatPath(
      "M24 41.5 C24 41.5, 6 31, 6 18.5 C6 11.4, 11.4 7.2, 17 7.2 C20.6 7.2, 23 9.2, 24 11.8 C25 9.2, 27.4 7.2, 31 7.2 C36.6 7.2, 42 11.4, 42 18.5 C42 31, 24 41.5, 24 41.5 Z",
      STOP,
    ),
    flatPath(
      "M31 7.2 C36.6 7.2, 42 11.4, 42 18.5 C42 31, 24 41.5, 24 41.5 L24 35.5 C31.5 30.2, 38 23.8, 38 17.5 C38 12.6, 35 8.8, 31 7.2 Z",
      STOP_SHADE,
    ),
    flatPath("M11 18.5 C11 14, 14 11.5, 17.6 11.8 C15 13.8, 13.8 16.5, 13.8 19.5 Z", TONGUE),
    shape("ellipse", {
      cx: "14.5",
      cy: "14.8",
      rx: "3.2",
      ry: "1.8",
      fill: WHITE,
      transform: "rotate(-32 14.5 14.8)",
    }),
    flatPath("M40 6 L41.3 9 L44.3 10.3 L41.3 11.6 L40 14.6 L38.7 11.6 L35.7 10.3 L38.7 9 Z", TAXI),
    flatPath(
      "M8 33 L9.1 35.5 L11.6 36.6 L9.1 37.7 L8 40.2 L6.9 37.7 L4.4 36.6 L6.9 35.5 Z",
      TAXI_LIGHT,
    ),
  ],
  rocket: [
    flatPath("M14.5 29.5 C10 31.5, 6 36.5, 5.5 42.5 C11.5 42, 16.5 38, 18.5 33.5 Z", FLAME_OUTER),
    flatPath("M15.2 30.8 C12.2 32.4, 9.4 35.6, 9 39.2 C12.6 38.8, 15.8 36, 17.4 33 Z", ORANGE),
    flatPath(
      "M15.8 31.8 C13.8 33, 12 35, 11.8 36.8 C13.6 36.6, 15.6 34.8, 16.8 32.8 Z",
      FLAME_CORE,
    ),
    flatPath("M13.5 22 L6.8 25.5 L12.5 31.2 L17.5 26.5 Z", PURPLE),
    flatPath("M26 34.5 L22.5 41.2 L16.8 35.5 L21.5 30.5 Z", PURPLE),
    flatPath("M14 27.5 C17.5 18, 26.5 9.5, 41 7 C38.5 21.5, 30 30.5, 20.5 34 Z", BONE),
    flatPath(
      "M41 7 C38.5 21.5, 30 30.5, 20.5 34 L17.2 30.8 C25.8 27.5, 35.2 18.8, 41 7 Z",
      BONE_SHADE,
    ),
    flatPath("M30.8 10.6 C34.2 8.6, 37.8 7.5, 41 7 C40.5 10.2, 39.4 13.8, 37.4 17.2 Z", STOP),
    flatPath("M15.6 24.5 L23.5 32.4 L20.5 34 L14 27.5 Z", TAXI),
    shape("circle", { cx: "27.5", cy: "20.5", r: "5.2", fill: FEATURE }),
    shape("circle", { cx: "27.5", cy: "20.5", r: "3.4", fill: CYAN }),
    shape("circle", { cx: "26.4", cy: "19.3", r: "1.2", fill: WHITE }),
  ],
  cash: [
    flatPath("M8.5 18.5 C18 13, 30 13, 41.5 18.5 L39.5 35 C28.5 29.8, 17 29.8, 6.5 35 Z", GO_SHADE),
    flatPath("M8.5 13 C18 7.5, 30 7.5, 41.5 13 L39.5 29.5 C28.5 24.3, 17 24.3, 6.5 29.5 Z", GO),
    flatPath(
      "M12 15.2 C19.5 11.4, 28.8 11.4, 37.6 15.2 L36.2 25.4 C27.8 21.6, 18.8 21.6, 10.6 25.4 Z",
      GO_LIGHT,
    ),
    flatPath("M20.2 9.4 L28.4 9.4 L27.6 31.8 L19.4 31.8 Z", PURPLE),
    shape("circle", { cx: "24", cy: "20.2", r: "6.4", fill: TAXI }),
    roundStroke(
      "M26 17.8 C25 16.2, 22.4 16.8, 22.4 18.8 L22.2 23 M20.8 20.5 L25 20.5 M21 23.2 L26.2 23.2",
      FEATURE,
      "2.1",
    ),
    flatPath("M8.5 6 L9.7 8.8 L12.5 10 L9.7 11.2 L8.5 14 L7.3 11.2 L4.5 10 L7.3 8.8 Z", TAXI),
    flatPath(
      "M40.5 32 L41.7 34.8 L44.5 36 L41.7 37.2 L40.5 40 L39.3 37.2 L36.5 36 L39.3 34.8 Z",
      TAXI_LIGHT,
    ),
  ],
  goat: [
    flatPath("M16.5 16 C12 10.5, 11.5 5.5, 16.8 5.2 C15.2 8.2, 16.5 11, 20.5 14 Z", TAXI),
    flatPath("M31.5 16 C36 10.5, 36.5 5.5, 31.2 5.2 C32.8 8.2, 31.5 11, 27.5 14 Z", TAXI_SHADE),
    flatPath("M12 19.5 C6 17.5, 4.2 22.5, 8.8 25.5 L14 24 Z", BONE_SHADE),
    flatPath("M36 19.5 C42 17.5, 43.8 22.5, 39.2 25.5 L34 24 Z", BONE_SHADE),
    flatPath("M19 36.5 L24 44 L29 36.5 Z", BONE_SHADE),
    flatPath(
      "M14 16.5 C14 12.5, 34 12.5, 34 16.5 L35.5 27 C35.5 34.5, 30.5 39, 24 39 C17.5 39, 12.5 34.5, 12.5 27 Z",
      BONE,
    ),
    flatPath(
      "M24 13.5 C29.5 13.5, 34 14.5, 34 16.5 L35.5 27 C35.5 34.5, 30.5 39, 24 39 Z",
      BONE_SHADE,
    ),
    flatPath(
      "M11 20.5 L37 20.5 L35.8 26.8 C35.2 28.5, 29.8 29, 26.2 27.6 L24 25 L21.8 27.6 C18.2 29, 12.8 28.5, 12.2 26.8 Z",
      FEATURE,
    ),
    flatPath("M13.2 22 L21.8 22 L21 26.2 L14 26.2 Z", PURPLE),
    flatPath("M26.2 22 L34.8 22 L34 26.2 L27 26.2 Z", PURPLE),
    flatPath("M14.5 22 L17.2 22 L15.4 26.2 L13.8 25.2 Z", CYAN),
    flatPath("M27.5 22 L30.2 22 L28.4 26.2 L26.8 25.2 Z", CYAN),
    shape("circle", { cx: "21.2", cy: "31.5", r: "1.3", fill: FEATURE }),
    shape("circle", { cx: "26.8", cy: "31.5", r: "1.3", fill: FEATURE }),
    roundStroke("M20 35.2 Q24 37.5 28.5 34.5", FEATURE, "2.4"),
    flatPath("M24 5.5 L25.2 8.2 L28 9.2 L25.2 10.2 L24 13 L22.8 10.2 L20 9.2 L22.8 8.2 Z", TAXI),
  ],
  tooth: [
    // Soft sky-blue outer backing tint so white tooth pops cleanly on cream speech bubbles too
    flatPath(
      "M15.5 8.5 C19.5 8.5, 22 10.6, 24 10.6 C26 10.6, 28.5 8.5, 32.5 8.5 C38.8 8.5, 42 14, 40.5 21.5 C39.4 27, 37.5 30, 36.6 37.5 C36 42.2, 32.4 43.8, 29.8 42.5 C27.8 41.5, 26.8 34.5, 24 34.5 C21.2 34.5, 20.2 41.5, 18.2 42.5 C15.6 43.8, 12 42.2, 11.4 37.5 C10.5 30, 8.6 27, 7.5 21.5 C6 14, 9.2 8.5, 15.5 8.5 Z",
      "#dbeafe",
    ),
    // Glossy milky-white rounded baby molar body
    flatPath(
      "M16 10 C19.6 10, 22 12, 24 12 C26 12, 28.4 10, 32 10 C37.6 10, 40.4 14.8, 39 21.5 C38 26.4, 36.2 29.6, 35.4 36.5 C34.9 40.5, 31.8 42, 29.6 40.8 C27.8 39.8, 27 33, 24 33 C21 33, 20.2 39.8, 18.4 40.8 C16.2 42, 13.1 40.5, 12.6 36.5 C11.8 29.6, 10 26.4, 9 21.5 C7.6 14.8, 10.4 10, 16 10 Z",
      WHITE,
    ),
    // Soft sky-blue cel-shadow crescent on right & twin roots
    flatPath(
      "M34.2 11.2 C37.8 12.8, 39.8 16.5, 39 21.5 C38 26.4, 36.2 29.6, 35.4 36.5 C34.9 40.5, 31.8 42, 29.6 40.8 C27.8 39.8, 27 33, 24 33 C22.4 33, 21.2 35.2, 20.2 37.5 C21.2 34.4, 22.4 31, 24.5 31 C27.5 31, 28.8 37.6, 30.8 38.4 C32.2 38.9, 33.2 37.6, 33.5 35 C34.2 28.8, 35.8 25.4, 36.5 21 C37.2 16.8, 36 13.2, 34.2 11.2 Z",
      "#bfdbfe",
    ),
    // Crisp crown highlight & cute cheeky face
    shape("ellipse", {
      cx: "16",
      cy: "15.5",
      rx: "3.8",
      ry: "2",
      fill: "#f0f9ff",
      transform: "rotate(-22 16 15.5)",
    }),
    shape("circle", { cx: "19", cy: "22.2", r: "2", fill: FEATURE }),
    shape("circle", { cx: "29", cy: "22.2", r: "2", fill: FEATURE }),
    shape("ellipse", { cx: "16", cy: "25.4", rx: "2.3", ry: "1.3", fill: "#fbcfe8" }),
    shape("ellipse", { cx: "32", cy: "25.4", rx: "2.3", ry: "1.3", fill: "#fbcfe8" }),
    roundStroke("M21 25.8 Q24 28.4 27 25.8", FEATURE, "2.2"),
    // Sparkling mint-cyan + gold 4-point tooth fairy glints
    flatPath(
      "M40 5.5 L41.3 8.5 L44.3 9.8 L41.3 11.1 L40 14.1 L38.7 11.1 L35.7 9.8 L38.7 8.5 Z",
      CYAN,
    ),
    flatPath("M8.5 6.5 L9.5 8.8 L11.8 9.8 L9.5 10.8 L8.5 13.1 L7.5 10.8 L5.2 9.8 L7.5 8.8 Z", TAXI),
  ],
  cry: [
    // Borderless Taxiworld yellow round face + flat bottom-right shadow crescent
    shape("circle", { cx: "24", cy: "23.5", r: "18.5", fill: TAXI }),
    flatPath("M37 10.4 A18.5 18.5 0 0 1 11 36.6 A19 19 0 0 0 37 10.4 Z", TAXI_SHADE),
    // Upturned worried brows
    roundStroke("M11.8 14.8 Q15.5 13.8 19.2 11.8", FEATURE, "2.5"),
    roundStroke("M36.2 14.8 Q32.5 13.8 28.8 11.8", FEATURE, "2.5"),
    // Gushing cyan waterfall tear streams pouring down both cheeks
    flatPath("M11 20.5 L18.5 20.5 L18 42.5 C16.4 44.5, 11.6 44.5, 10 42.5 Z", CYAN),
    flatPath("M29.5 20.5 L37 20.5 L38 42.5 C36.4 44.5, 31.6 44.5, 30 42.5 Z", CYAN),
    flatPath("M11.6 21.5 L14 21.5 L13.4 42.2 L10.8 41.5 Z", "#8be9ff"),
    flatPath("M30.4 21.5 L32.8 21.5 L32.8 42.2 L30.6 41.5 Z", "#8be9ff"),
    flatPath("M16.2 21.5 L18.5 21.5 L18 42.5 L15.6 42.8 Z", CYAN_DEEP),
    flatPath("M34.8 21.5 L37 21.5 L38 42.5 L35.2 42.8 Z", CYAN_DEEP),
    // Bottom splash droplets
    shape("circle", { cx: "7.5", cy: "42", r: "2.1", fill: CYAN }),
    shape("circle", { cx: "40.5", cy: "42", r: "2.1", fill: CYAN }),
    // Scrunched shut crying eyes
    roundStroke("M10.8 19.5 Q14.8 16.5 18.8 19.8", FEATURE, "3.1"),
    roundStroke("M29.2 19.8 Q33.2 16.5 37.2 19.5", FEATURE, "3.1"),
    // Wide open wailing mouth + coral tongue
    flatPath(
      "M17.5 32.5 C17.5 26.8, 30.5 26.8, 30.5 32.5 C30.5 37.2, 27.8 39, 24 39 C20.2 39, 17.5 37.2, 17.5 32.5 Z",
      MOUTH,
    ),
    flatPath("M20 35.8 Q24 32.2 28 35.8 Q26.2 38.8 24 38.8 Q21.8 38.8 20 35.8 Z", TONGUE),
  ],
  fart: [
    // Bold comic speed/toot whoosh streaks shooting from left
    roundStroke("M4.5 16.5 Q11.5 15.2 17.5 18.2", "#84cc16", "3.2"),
    roundStroke("M3.2 24.5 Q10.5 24.5 16.2 24.5", "#a3e635", "3.6"),
    roundStroke("M5.5 32.5 Q12 33.4 17.8 30.5", "#84cc16", "3.2"),
    // Small trailing puff dots
    shape("circle", { cx: "11.5", cy: "11.2", r: "2.5", fill: "#bef264" }),
    shape("circle", { cx: "10.5", cy: "37.8", r: "2.2", fill: "#84cc16" }),
    // Puffy multi-lobe lime toot cloud on the right + bottom-right cel shade
    flatPath(
      "M22.5 12 C27 9, 34 10.5, 36.2 15.2 C41.5 15.4, 45 20, 44 25.4 C45.2 31.2, 40.5 37, 34.5 36.2 C31.5 40.2, 24.5 40.4, 21 36.5 C16.5 36.5, 13.8 32.2, 15.5 28 C12.8 24.8, 13.5 19.5, 17.4 17.6 C17.8 14.2, 19.8 12.2, 22.5 12 Z",
      "#d9f99d",
    ),
    flatPath(
      "M40.5 18.2 C43.2 20.4, 44.2 23.4, 43.8 26.2 C44.8 31.6, 40.2 36.8, 34.5 36.2 C31.5 40.2, 24.5 40.4, 21 36.5 C18.2 36.5, 15.8 34.6, 15 32.2 C18.8 34.4, 24.5 34.5, 29.8 32.8 C36.5 30.6, 41 24.8, 40.5 18.2 Z",
      "#84cc16",
    ),
    // Crisp top cloud highlights + swirl curl inside puff
    shape("ellipse", {
      cx: "27.5",
      cy: "16.2",
      rx: "5.2",
      ry: "2.6",
      fill: "#f7fee7",
      transform: "rotate(-12 27.5 16.2)",
    }),
    roundStroke(
      "M26.5 23.5 C29.5 20.5, 34.5 21.5, 34.2 25.5 C34 29, 29.5 30.5, 27 28.5",
      "#4d7c0f",
      "2.6",
    ),
  ],
  pig: [
    // Perky triangular piggy ears + deep pink inner folds
    flatPath("M8.5 18.5 L9.5 6.5 L20 12.2 Z", "#ff8fab"),
    flatPath("M39.5 18.5 L38.5 6.5 L28 12.2 Z", "#f472b6"),
    flatPath("M11 16 L11.5 9.2 L17.6 13 Z", "#e11d74"),
    flatPath("M37 16 L36.5 9.2 L30.4 13 Z", "#db2777"),
    // Plump pink piggy head + cel-shade crescent
    shape("ellipse", { cx: "24", cy: "26.2", rx: "18.2", ry: "16.6", fill: "#ff8fab" }),
    flatPath("M37.5 15.2 A18.2 16.6 0 0 1 11.2 38.2 A18.8 17.2 0 0 0 37.5 15.2 Z", "#f472b6"),
    // Bright cartoon eyes with white catchlights
    shape("circle", { cx: "16.2", cy: "21", r: "2.8", fill: FEATURE }),
    shape("circle", { cx: "31.8", cy: "21", r: "2.8", fill: FEATURE }),
    shape("circle", { cx: "15.4", cy: "20", r: "1", fill: WHITE }),
    shape("circle", { cx: "31", cy: "20", r: "1", fill: WHITE }),
    // Wide glossy piggy snout + underside cel shade + nostrils
    shape("ellipse", { cx: "24", cy: "30.5", rx: "9.4", ry: "6.4", fill: "#ffc2d4" }),
    flatPath(
      "M15.4 32.8 C17.6 35.8, 30.4 35.8, 32.6 32.8 C30.4 37.4, 17.6 37.4, 15.4 32.8 Z",
      "#f472b6",
    ),
    shape("ellipse", { cx: "20.6", cy: "30.4", rx: "1.7", ry: "2.3", fill: FEATURE }),
    shape("ellipse", { cx: "27.4", cy: "30.4", rx: "1.7", ry: "2.3", fill: FEATURE }),
    // Rosy cheek glints + cheeky smile
    shape("ellipse", { cx: "11.5", cy: "27.8", rx: "2.4", ry: "1.4", fill: "#fb7185" }),
    shape("ellipse", { cx: "36.5", cy: "27.8", rx: "2.4", ry: "1.4", fill: "#fb7185" }),
    roundStroke("M20.5 39 Q24 41.2 27.5 39", FEATURE, "2.2"),
  ],
  chicken: [
    // Bold red 3-lobe rooster comb on top
    flatPath(
      "M17 14.8 C15.2 9.2, 19.5 6.2, 22.8 9.2 C24 5.2, 29.8 5.2, 30.2 9.8 C34.2 8, 37.2 11.8, 33.6 15.8 Z",
      STOP,
    ),
    flatPath("M29 8.2 C33.4 8, 36.8 11.8, 33.6 15.8 L27.8 15.2 Z", STOP_SHADE),
    // Plump white cartoon chicken head + right cel shadow
    flatPath(
      "M24 12.6 C33.8 12.6, 39.2 19.2, 39.2 28.4 C39.2 37.4, 32.8 43, 24 43 C15.2 43, 8.8 37.4, 8.8 28.4 C8.8 19.2, 14.2 12.6, 24 12.6 Z",
      WHITE,
    ),
    flatPath(
      "M34.2 16.4 C37.5 19.6, 39.2 23.8, 39.2 28.4 C39.2 37.4, 32.8 43, 24 43 C20 43, 16.5 41.8, 13.8 39.6 C19.8 41.4, 27.6 39.4, 32.2 33.8 C35.6 29.6, 36.6 22.6, 34.2 16.4 Z",
      BONE_SHADE,
    ),
    // Floppy red wattle beneath beak
    flatPath("M20.6 32.6 C19.4 37.2, 21.8 40.4, 24 40.4 C26.2 40.4, 28.6 37.2, 27.4 32.6 Z", STOP),
    flatPath("M24.2 33 L27.4 32.6 C28.6 37.2, 26.2 40.4, 24 40.4 Z", STOP_SHADE),
    // Wide goofy cartoon eyes + catchlights
    shape("circle", { cx: "16.4", cy: "24.2", r: "3.1", fill: FEATURE }),
    shape("circle", { cx: "31.6", cy: "24.2", r: "3.1", fill: FEATURE }),
    shape("circle", { cx: "15.4", cy: "23.1", r: "1.1", fill: WHITE }),
    shape("circle", { cx: "30.6", cy: "23.1", r: "1.1", fill: WHITE }),
    // Crisp triangular orange beak + gold upper highlight
    flatPath("M18 28.2 L30 28.2 L24 35.5 Z", ORANGE),
    flatPath("M19 28.2 L29 28.2 L24 31.8 Z", TAXI),
  ],
  mine: [
    shape("polygon", {
      points:
        "24,3 29.5,11 39.5,7 37.5,17 46,22.5 38.2,29 41.5,39 31,36.5 25.5,45 19.5,37 9,40.5 11.5,30 3,24 11.2,18 8.5,8.5 18.8,11.5",
      fill: STOP,
    }),
    shape("polygon", {
      points:
        "24,8.5 28.2,14.5 35.2,12 34,19 40.5,23.2 34.5,28 36.8,34.5 29.2,33 25,39 20.5,33.5 13.2,35.5 15,28.5 8.8,24 14.8,19.5 13,12.8 20.2,14.8",
      fill: TAXI,
    }),
    ...comicText("MINE!", 24, 28.4, 12.2, WHITE, -7, "4.4"),
  ],
  ez: [
    flatPath("M11.5 12.5 L43.5 10.5 L39 37.5 L7 39.5 Z", GO_SHADE),
    flatPath("M12.5 10 L44.5 8 L40 34.5 L8 36.5 Z", GO),
    roundStroke("M4.2 17.5 L8.8 22 L4.2 26.5", CYAN, "3"),
    flatPath(
      "M40.5 5 L41.8 8 L44.8 9.3 L41.8 10.6 L40.5 13.6 L39.2 10.6 L36.2 9.3 L39.2 8 Z",
      TAXI,
    ),
    ...comicText("EZ", 26.5, 29.2, 19.2, WHITE, -6, "5.2"),
  ],
  bruh: [
    flatPath("M4 15.5 L43.5 12 L45.5 35.5 L6 39 Z", FEATURE),
    flatPath("M3 13 L42.5 9.5 L44.5 33 L5 36.5 Z", PURPLE),
    flatPath("M6.2 15.5 L39.8 12.6 L40.6 18 L6.8 20.8 Z", PURPLE_LIGHT),
    flatPath(
      "M40.5 4 C43 7.8, 44.2 10.6, 42.6 12.8 C41.2 14.6, 38.2 14, 38.2 11.6 C38 9.4, 39.4 6.8, 40.5 4 Z",
      CYAN,
    ),
    ...comicText("BRUH", 23.5, 27.8, 11.8, WHITE, -5, "4.4"),
  ],
  gg: [
    shape("polygon", {
      points: "15,5.5 33,5.5 43.5,16 43.5,32 33,42.5 15,42.5 4.5,32 4.5,16",
      fill: CYAN_DEEP,
    }),
    shape("polygon", {
      points: "15.8,8.2 32.2,8.2 40.8,16.8 40.8,31.2 32.2,39.8 15.8,39.8 7.2,31.2 7.2,16.8",
      fill: CYAN,
    }),
    flatPath("M15.8 8.2 L32.2 8.2 L40.8 16.8 L40.8 23.5 L7.2 23.5 L7.2 16.8 Z", "#6ee0ff"),
    flatPath(
      "M39.5 5.5 L40.7 8.2 L43.4 9.4 L40.7 10.6 L39.5 13.3 L38.3 10.6 L35.6 9.4 L38.3 8.2 Z",
      TAXI,
    ),
    ...comicText("GG!", 24, 30.2, 18, TAXI, -4, "5.2"),
  ],
  oof: [
    flatPath(
      "M9 21 C5 17, 9 10, 15.5 12 C18 6, 28 5, 31 11.5 C37.5 9.5, 43.5 16, 39.5 22.5 C44 27, 40.5 36.5, 33 35.5 C30 41.5, 19.5 42, 16.5 36 C9.5 38, 4.5 31.5, 8.5 26 Z",
      FLAME_OUTER,
    ),
    flatPath(
      "M11.5 21.5 C8.5 18.5, 11.5 13.2, 16.8 14.5 C19 9.8, 27 9.2, 29.8 14.2 C35 12.6, 39.5 17.5, 36.5 22.8 C39.8 26.2, 37.2 33.2, 31.2 32.6 C28.8 37.2, 20.5 37.6, 18.2 33 C12.8 34.4, 8.8 29.6, 11.8 25.2 Z",
      ORANGE,
    ),
    shape("circle", { cx: "7", cy: "9.5", r: "2.3", fill: TAXI }),
    shape("circle", { cx: "41.5", cy: "39", r: "2.1", fill: STOP }),
    ...comicText("OOF!", 24, 29, 14.5, WHITE, -6, "4.8"),
  ],
  cooked: [
    flatPath(
      "M9 22 C8 13, 13.5 9, 16.5 13 C17.5 6.5, 24 3.5, 27.5 9.5 C30.5 5, 36.5 8, 36 14.5 C39.5 13, 42.5 17, 40.5 22.5 Z",
      FLAME_OUTER,
    ),
    flatPath(
      "M13.5 22 C13 16, 17 13.5, 19.5 16 C20.8 11, 25.5 9.5, 27.8 13.8 C30.2 11.2, 34 13.8, 33.2 17.8 C35.5 17, 37.2 19.8, 36 22.5 Z",
      ORANGE,
    ),
    flatPath(
      "M18.5 22.5 C18.8 18.2, 22 16, 24.5 17.8 C26.2 15.2, 29.5 16.8, 29.5 22.5 Z",
      FLAME_CORE,
    ),
    flatPath("M1.8 20.8 L46.2 18.8 L45.2 39.5 L2.8 41.5 Z", STOP_SHADE),
    flatPath("M3 22.2 L45 20.4 L44.2 37.2 L3.8 39 Z", STOP),
    ...comicText("COOKED", 24, 33.6, 9.4, TAXI_LIGHT, -2, "4"),
  ],
  innit: [
    shape("circle", { cx: "24", cy: "24", r: "19", fill: STOP }),
    shape("circle", { cx: "24", cy: "24", r: "12.5", fill: TEAL }),
    flatPath("M32.8 15.2 A12.5 12.5 0 0 1 15.2 32.8 A13 13 0 0 0 32.8 15.2 Z", TEAL_SHADE),
    shape("rect", { x: "2.2", y: "15", width: "43.6", height: "18", rx: "4.5", fill: TAXI }),
    shape("rect", { x: "3.5", y: "17.4", width: "41", height: "13.2", rx: "3", fill: PURPLE }),
    ...comicText("INNIT", 24, 28, 11.5, WHITE, 0, "4"),
  ],
  mvp: [
    flatPath("M15.5 11.5 L18 5.5 L21.5 9.5 L24 4.5 L26.5 9.5 L30 5.5 L32.5 11.5 Z", TAXI),
    flatPath(
      "M7.5 11.5 L40.5 11.5 L39 28.5 C38.2 35.8, 31.8 41.2, 24 44 C16.2 41.2, 9.8 35.8, 9 28.5 Z",
      TAXI,
    ),
    flatPath(
      "M10.5 14.2 L37.5 14.2 L36.3 28 C35.6 33.8, 30.4 38.2, 24 40.6 C17.6 38.2, 12.4 33.8, 11.7 28 Z",
      PURPLE,
    ),
    flatPath("M24 14.2 L37.5 14.2 L36.3 28 C35.6 33.8, 30.4 38.2, 24 40.6 Z", "#4821a3"),
    flatPath("M6.5 5.5 L7.5 7.8 L9.8 8.8 L7.5 9.8 L6.5 12.1 L5.5 9.8 L3.2 8.8 L5.5 7.8 Z", CYAN),
    flatPath(
      "M41.5 5.5 L42.5 7.8 L44.8 8.8 L42.5 9.8 L41.5 12.1 L40.5 9.8 L38.2 8.8 L40.5 7.8 Z",
      GO,
    ),
    ...comicText("MVP", 24, 29.8, 13.4, TAXI, 0, "4.6"),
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
    if (spec.text !== undefined) node.textContent = spec.text;
    svg.append(node);
  }
  return svg;
}
