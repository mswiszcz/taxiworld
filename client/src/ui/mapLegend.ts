import { minimapColors } from "../game/colorblind.ts";
import { el } from "./dom.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const INK = "#1b1b1f";

interface LegendEntry {
  label: string;
  draw: (svg: SVGSVGElement) => void;
}

function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function swatch(draw: (svg: SVGSVGElement) => void): SVGSVGElement {
  const svg = svgEl("svg", {
    viewBox: "0 0 18 18",
    class: "hud-map-legend-icon",
    "aria-hidden": "true",
  }) as SVGSVGElement;
  draw(svg);
  return svg;
}

function disc(svg: SVGSVGElement, r: number, fill: string, stroke = INK, strokeWidth = 1.6): void {
  svg.append(svgEl("circle", { cx: 9, cy: 9, r, fill, stroke, "stroke-width": strokeWidth }));
}

function casedLine(svg: SVGSVGElement, fill: string, dash?: string): void {
  const base = { x1: 2, y1: 12, x2: 16, y2: 6, "stroke-linecap": "round" } as const;
  svg.append(svgEl("line", { ...base, stroke: INK, "stroke-width": 6 }));
  svg.append(
    svgEl("line", {
      ...base,
      stroke: fill,
      "stroke-width": 3,
      ...(dash ? { "stroke-dasharray": dash } : {}),
    }),
  );
}

function legendEntries(colorblind: boolean): LegendEntry[] {
  const palette = minimapColors(colorblind);
  return [
    {
      label: "You",
      draw: (svg) => {
        svg.append(
          svgEl("polygon", {
            points: "9,2 15,15 9,12 3,15",
            fill: "#ff3d3d",
            stroke: "#ffffff",
            "stroke-width": 1.6,
            "stroke-linejoin": "round",
          }),
        );
      },
    },
    {
      label: "Destination",
      draw: (svg) => {
        svg.append(svgEl("rect", { x: 4, y: 3, width: 2, height: 13, fill: INK }));
        svg.append(svgEl("rect", { x: 6, y: 3, width: 9, height: 7, fill: INK }));
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < 3; col++) {
            svg.append(
              svgEl("rect", {
                x: 6.5 + col * 2.7,
                y: 3.5 + row * 3,
                width: 2.7,
                height: 3,
                fill: (row + col) % 2 === 0 ? "#ffffff" : INK,
              }),
            );
          }
        }
      },
    },
    {
      label: "Route",
      draw: (svg) => casedLine(svg, palette.carrying),
    },
    {
      label: "Customer",
      draw: (svg) => disc(svg, 4.5, palette.customerLegend),
    },
    {
      label: "New stamp fare",
      draw: (svg) => {
        svg.append(
          svgEl("circle", {
            cx: 9,
            cy: 9,
            r: 7,
            fill: "none",
            stroke: "#ffffff",
            "stroke-width": 2.2,
          }),
        );
        disc(svg, 4, palette.customerLegend);
      },
    },
    {
      label: "Surge zone",
      draw: (svg) => {
        svg.append(
          svgEl("circle", {
            cx: 9,
            cy: 9,
            r: 6.5,
            fill: "rgba(255, 194, 26, 0.22)",
            stroke: "#ffc21a",
            "stroke-width": 2,
            "stroke-dasharray": "3 2",
          }),
        );
      },
    },
    {
      label: "Chaos Orb",
      draw: (svg) => {
        svg.append(
          svgEl("polygon", {
            points: "9,2 16,9 9,16 2,9",
            fill: "#ec4899",
            stroke: "#ffffff",
            "stroke-width": 1.6,
            "stroke-linejoin": "round",
          }),
        );
      },
    },
    {
      label: "Item parcel",
      draw: (svg) => {
        svg.append(
          svgEl("rect", {
            x: 4,
            y: 4,
            width: 10,
            height: 10,
            fill: "#ffc21a",
            stroke: INK,
            "stroke-width": 1.2,
          }),
        );
        svg.append(svgEl("rect", { x: 8, y: 4, width: 2, height: 10, fill: "#ffffff" }));
      },
    },
    {
      label: "Other cabs",
      draw: (svg) => disc(svg, 4, "#ffffff"),
    },
    {
      label: "Landmark",
      draw: (svg) => {
        disc(svg, 6.5, INK, INK, 0);
        svg.append(
          svgEl("circle", {
            cx: 9,
            cy: 9,
            r: 3.8,
            fill: "none",
            stroke: "#ffffff",
            "stroke-width": 2,
          }),
        );
      },
    },
    {
      label: "Stamped",
      draw: (svg) => {
        disc(svg, 6.5, INK, INK, 0);
        disc(svg, 4.4, "#ffffff", "#ffffff", 0);
      },
    },
    {
      label: "Gold stamp",
      draw: (svg) => {
        svg.append(
          svgEl("polygon", {
            points:
              "9,1.8 11.1,6.3 16,6.9 12.4,10.3 13.3,15.2 9,12.8 4.7,15.2 5.6,10.3 2,6.9 6.9,6.3",
            fill: "#ffc21a",
            stroke: INK,
            "stroke-width": 1.4,
            "stroke-linejoin": "round",
          }),
        );
      },
    },
    {
      label: "Shortcut",
      draw: (svg) => casedLine(svg, "#ffd23f", "3 2.5"),
    },
    {
      label: "Shut street",
      draw: (svg) => {
        svg.append(
          svgEl("line", {
            x1: 3,
            y1: 9,
            x2: 15,
            y2: 9,
            stroke: palette.eventShut,
            "stroke-width": 3.2,
            "stroke-linecap": "round",
          }),
        );
        if (colorblind) {
          svg.append(
            svgEl("line", {
              x1: 4,
              y1: 9,
              x2: 14,
              y2: 9,
              stroke: "#ffffff",
              "stroke-width": 1.4,
              "stroke-dasharray": "2 2.5",
            }),
          );
        }
        svg.append(
          svgEl("line", {
            x1: 3,
            y1: 5,
            x2: 3,
            y2: 13,
            stroke: palette.eventShut,
            "stroke-width": 2,
            "stroke-linecap": "round",
          }),
        );
        svg.append(
          svgEl("line", {
            x1: 15,
            y1: 5,
            x2: 15,
            y2: 13,
            stroke: palette.eventShut,
            "stroke-width": 2,
            "stroke-linecap": "round",
          }),
        );
      },
    },
    {
      label: "Roadworks",
      draw: (svg) => {
        svg.append(
          svgEl("line", {
            x1: 2,
            y1: 9,
            x2: 16,
            y2: 9,
            stroke: palette.eventRoadworks,
            "stroke-width": 3.2,
            "stroke-dasharray": "3 2.5",
          }),
        );
      },
    },
  ];
}

function legendItems(colorblind: boolean): HTMLElement[] {
  return legendEntries(colorblind).map((entry) =>
    el("li", { class: "hud-map-legend-item" }, swatch(entry.draw), el("span", {}, entry.label)),
  );
}

export function updateMapLegend(legend: HTMLElement, colorblind: boolean): void {
  const list = legend.querySelector(".hud-map-legend-list");
  if (!list) return;
  list.replaceChildren(...legendItems(colorblind));
}

export function createMapLegend(colorblind = false): HTMLElement {
  return el(
    "aside",
    { class: "hud-map-legend", "aria-label": "Map legend", hidden: true },
    el("h2", { class: "hud-map-legend-title ink" }, "Map Legend"),
    el("ul", { class: "hud-map-legend-list" }, ...legendItems(colorblind)),
    el(
      "div",
      { class: "hud-map-legend-hint" },
      el("kbd", { class: "hud-map-legend-key" }, "M"),
      " Close · ",
      el("kbd", { class: "hud-map-legend-key" }, "N"),
      " Minimap",
    ),
  );
}
