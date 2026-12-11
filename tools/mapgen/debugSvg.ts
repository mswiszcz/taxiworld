import {
  blockadeSpan,
  buildRoadLayout,
  isBlockade,
  type CityData,
  type Vec2,
} from "@taxiworld/shared";
import type { DebugMarker } from "./overlay.ts";

const polyPts = (ring: readonly Vec2[]): string =>
  ring.map(([x, y]) => `${x.toFixed(1)},${(-y).toFixed(1)}`).join(" ");

export function renderDebugSvg(city: CityData, markers: readonly DebugMarker[] = []): string {
  const { minX, minY, maxX, maxY } = city.bounds;
  const w = maxX - minX;
  const h = maxY - minY;
  const layout = buildRoadLayout(city.roads, city.bounds);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${-maxY} ${w} ${h}" style="background:#f3efe6">`,
  );

  for (const area of city.areas) {
    const fill = area.kind === "water" ? "#8eb8d0" : area.kind === "park" ? "#a3c585" : "#ddd6c9";
    parts.push(`<polygon points="${polyPts(area.polygon)}" fill="${fill}" opacity="0.85"/>`);
  }

  for (const b of city.buildings) {
    const fill = b.landmark ? "#d9a05b" : b.role === "church" ? "#c98585" : "#b8afa2";
    parts.push(
      `<polygon points="${polyPts(b.footprint)}" fill="${fill}" stroke="#7a7165" stroke-width="0.4"/>`,
    );
  }

  const roadColor: Record<string, string> = {
    major: "#55545c",
    minor: "#696870",
    service: "#7f7e86",
    pedestrian: "#c2bbb1",
  };

  for (const r of city.roads) {
    if (r.kind === "pedestrian" || r.bridge) {
      parts.push(
        `<polyline points="${polyPts(r.points)}" fill="none" stroke="${
          r.bridge ? "#3b6e8c" : roadColor.pedestrian
        }" stroke-width="${r.width}" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`,
      );
    }
  }

  for (const edge of layout.edges) {
    parts.push(
      `<polyline points="${polyPts(edge.centerline)}" fill="none" stroke="${roadColor[edge.road.kind]}" stroke-width="${edge.road.width}" stroke-linecap="butt" stroke-linejoin="round"/>`,
    );
    if (edge.startCap?.polygon) {
      parts.push(
        `<polygon points="${polyPts(edge.startCap.polygon)}" fill="${roadColor[edge.road.kind]}"/>`,
      );
    }
    if (edge.endCap?.polygon) {
      parts.push(
        `<polygon points="${polyPts(edge.endCap.polygon)}" fill="${roadColor[edge.road.kind]}"/>`,
      );
    }
  }

  for (const node of layout.nodes) {
    if (node.polygon) {
      parts.push(`<polygon points="${polyPts(node.polygon)}" fill="${roadColor[node.kind]}"/>`);
    }
    for (const arc of node.kerbArcs) {
      parts.push(
        `<polyline points="${polyPts(arc)}" fill="none" stroke="#ffffff" stroke-width="0.6"/>`,
      );
    }
  }

  for (const edge of layout.edges) {
    parts.push(
      `<polyline points="${polyPts(edge.leftEdge)}" fill="none" stroke="#ffffff" stroke-width="0.45"/>`,
      `<polyline points="${polyPts(edge.rightEdge)}" fill="none" stroke="#ffffff" stroke-width="0.45"/>`,
    );
  }

  for (const line of city.closureRibbons ?? []) {
    parts.push(
      `<polyline points="${polyPts(line)}" fill="none" stroke="#ff7b00" stroke-width="2" stroke-dasharray="4 3"/>`,
    );
  }
  for (const prop of city.props) {
    if (!isBlockade(prop)) continue;
    const span = blockadeSpan(prop);
    parts.push(
      `<polyline points="${polyPts(span)}" fill="none" stroke="${prop.interior ? "#ff2d55" : "#d90429"}" stroke-width="3" stroke-linecap="round"/>`,
    );
  }

  for (const stop of city.busStops ?? []) {
    parts.push(
      `<circle cx="${stop.position[0]}" cy="${-stop.position[1]}" r="2.2" fill="#8b3dff" stroke="#fff" stroke-width="0.5"/>`,
    );
  }
  for (const sig of city.signals ?? []) {
    parts.push(
      `<circle cx="${sig[0]}" cy="${-sig[1]}" r="1.8" fill="#ffb703" stroke="#111" stroke-width="0.4"/>`,
    );
  }

  for (const {
    label,
    point: [x, y],
  } of markers) {
    parts.push(
      `<circle cx="${x}" cy="${-y}" r="4" fill="none" stroke="#e63946" stroke-width="1.2"/>`,
      `<text x="${x + 5}" y="${-y + 3}" font-size="8" font-family="monospace" fill="#e63946">${label}</text>`,
    );
  }

  parts.push("</svg>");
  return parts.join("\n");
}
