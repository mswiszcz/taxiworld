import {
  blockadeSpan,
  isShutEvent,
  type CityData,
  type CityEvent,
  type CustomerView,
  type ParcelView,
  type Vec2,
} from "@taxiworld/shared";
import { clampToDisc, routeOnMap, toMapPoint, type MapView } from "../game/minimapRoute.ts";
import { CUSTOMER_HEX } from "../render/models/people.ts";

const PIXELS_PER_METRE = 0.5;
const VIEW_METRES = 600;
const EDGE_MARGIN = 12;
const INK = "#1b1b1f";
const HUNTING = "#ffc21a";
const CARRYING = "#3be37a";
const EVENT_RED = "#e5484d";
const EVENT_AMBER = "#f5a524";
const ROAD_COLORS = {
  major: "#ffffff",
  minor: "#d6dbe6",
  service: "#aeb6c6",
  pedestrian: "#949db0",
};

export interface MinimapCab {
  x: number;
  y: number;
  bot: boolean;
}

export interface MinimapState {
  position: Vec2;
  heading: number;
  customers: readonly CustomerView[];
  stampCustomers: ReadonlySet<number>;
  parcels: readonly ParcelView[];
  destination: Vec2 | undefined;
  route: readonly Vec2[];
  cabs: readonly MinimapCab[];
  crown: Vec2 | undefined;
}

export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly roads: HTMLCanvasElement;
  private readonly bounds: CityData["bounds"];

  constructor(city: CityData, events: readonly CityEvent[], size = 256) {
    this.bounds = city.bounds;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "minimap";
    this.canvas.width = size;
    this.canvas.height = size;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Minimap");
    this.context = this.canvas.getContext("2d")!;
    this.roads = this.paintCity(city, events);
  }

  draw(state: MinimapState): void {
    const { context, canvas } = this;
    const size = canvas.width;
    const view: MapView = { centre: state.position, metresPerPixel: VIEW_METRES / size, size };
    const toMap = (point: Vec2) => toMapPoint(view, point);

    context.save();
    context.beginPath();
    context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = "#3c4456";
    context.fillRect(0, 0, size, size);
    const sourceSize = VIEW_METRES * PIXELS_PER_METRE;
    context.drawImage(
      this.roads,
      (state.position[0] - this.bounds.minX) * PIXELS_PER_METRE - sourceSize / 2,
      (this.bounds.maxY - state.position[1]) * PIXELS_PER_METRE - sourceSize / 2,
      sourceSize,
      sourceSize,
      0,
      0,
      size,
      size,
    );

    for (const parcel of state.parcels) this.parcel(toMap([parcel.x, parcel.y]));
    for (const cab of state.cabs) {
      this.dot(
        toMap([cab.x, cab.y]),
        cab.bot ? 3 : 4,
        cab.bot ? "rgba(255,255,255,0.5)" : "#ffffff",
      );
    }
    for (const customer of state.customers) {
      const point = toMap([customer.x, customer.y]);
      this.dot(point, 5, CUSTOMER_HEX[customer.color], true);
      if (state.stampCustomers.has(customer.id)) this.ring(point);
    }
    const waypoints =
      state.route.length > 0 ? state.route : state.destination ? [state.destination] : [];
    if (waypoints.length > 0) {
      const route = routeOnMap(view, waypoints, EDGE_MARGIN);
      this.route(route.points, state.destination ? CARRYING : HUNTING);
      if (state.destination) this.flag(route.flag);
    }
    if (state.crown) this.pin(clampToDisc(toMap(state.crown), size, EDGE_MARGIN), "#ffc21a");
    this.self(state.heading);
    context.restore();
  }

  private paintCity(city: CityData, events: readonly CityEvent[]): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil((city.bounds.maxX - city.bounds.minX) * PIXELS_PER_METRE);
    canvas.height = Math.ceil((city.bounds.maxY - city.bounds.minY) * PIXELS_PER_METRE);
    const context = canvas.getContext("2d")!;
    const project = ([x, y]: Vec2): Vec2 => [
      (x - city.bounds.minX) * PIXELS_PER_METRE,
      (city.bounds.maxY - y) * PIXELS_PER_METRE,
    ];
    const fillPolygon = (polygon: Vec2[], color: string) => {
      context.fillStyle = color;
      context.beginPath();
      for (const point of polygon) context.lineTo(...project(point));
      context.fill();
    };
    for (const area of city.areas.filter((a) => a.kind !== "water")) {
      fillPolygon(area.polygon, area.kind === "park" ? "#5fb85a" : "#58607a");
    }
    for (const area of city.areas.filter((a) => a.kind === "water")) {
      fillPolygon(area.polygon, "#3fa9f5");
    }
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const road of city.roads) {
      context.strokeStyle = ROAD_COLORS[road.kind];
      context.lineWidth = Math.max(1.5, road.width * PIXELS_PER_METRE);
      context.beginPath();
      for (const point of road.points) context.lineTo(...project(point));
      context.stroke();
    }
    for (const event of events) {
      const shut = isShutEvent(event);
      context.strokeStyle = shut ? EVENT_RED : EVENT_AMBER;
      context.lineWidth = event.roadWidth * PIXELS_PER_METRE;
      context.lineCap = shut ? "round" : "butt";
      context.setLineDash(shut ? [] : [3, 3]);
      context.beginPath();
      for (const point of event.path) context.lineTo(...project(point));
      context.stroke();
      context.setLineDash([]);
      if (shut) this.strokeEnds(context, event, project);
    }
    return canvas;
  }

  private strokeEnds(
    context: CanvasRenderingContext2D,
    event: CityEvent,
    project: (point: Vec2) => Vec2,
  ): void {
    context.lineWidth = 2;
    context.strokeStyle = EVENT_RED;
    for (const end of event.ends) {
      context.beginPath();
      for (const point of blockadeSpan(end)) context.lineTo(...project(point));
      context.stroke();
    }
  }

  private dot([x, y]: Vec2, radius: number, color: string, outline = false): void {
    const { context } = this;
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    if (!outline) return;
    context.lineWidth = 2;
    context.strokeStyle = INK;
    context.stroke();
  }

  private ring([x, y]: Vec2): void {
    const { context } = this;
    context.beginPath();
    context.arc(x, y, 10, 0, Math.PI * 2);
    context.lineWidth = 7;
    context.strokeStyle = INK;
    context.stroke();
    context.lineWidth = 4;
    context.strokeStyle = "#ffffff";
    context.stroke();
  }

  private pin(point: Vec2, color: string): void {
    this.dot(point, 7, color, true);
    this.dot(point, 2.5, INK);
  }

  private route(points: readonly Vec2[], fill: string): void {
    const { context } = this;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const [width, stroke] of [
      [9, INK],
      [5, fill],
    ] as const) {
      context.lineWidth = width;
      context.strokeStyle = stroke;
      context.beginPath();
      for (const point of points) context.lineTo(...point);
      context.stroke();
    }
  }

  private flag([x, y]: Vec2): void {
    const { context } = this;
    const cell = 4;
    context.fillStyle = INK;
    context.fillRect(x - 1.5, y - 20, 3, 21);
    context.fillRect(x, y - 21, cell * 4 + 2, cell * 3 + 2);
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 4; column++) {
        context.fillStyle = (row + column) % 2 === 0 ? "#ffffff" : INK;
        context.fillRect(x + 1 + column * cell, y - 20 + row * cell, cell, cell);
      }
    }
  }

  private parcel([x, y]: Vec2): void {
    this.context.fillStyle = "#d7263d";
    this.context.fillRect(x - 3, y - 3, 6, 6);
    this.context.fillStyle = "#ffd23f";
    this.context.fillRect(x - 0.75, y - 3, 1.5, 6);
  }

  private self(heading: number): void {
    const { context, canvas } = this;
    context.save();
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(-heading);
    context.fillStyle = "#ff3d3d";
    context.strokeStyle = "#ffffff";
    context.lineWidth = 2.5;
    context.beginPath();
    context.moveTo(11, 0);
    context.lineTo(-7, 8);
    context.lineTo(-3, 0);
    context.lineTo(-7, -8);
    context.closePath();
    context.stroke();
    context.fill();
    context.restore();
  }
}
