import type { Road, RoadKind, Vec2 } from "./city.ts";

export const BOT_ROAD_KINDS: ReadonlySet<RoadKind> = new Set(["major", "minor", "service"]);
const NODE_SNAP = 0.5;
const GRID_CELL = 50;
const PATH_CACHE_SIZE = 1024;
const CLEARANCE_STEP = 2;
const CLEARANCE_RADIUS = 1.5;

export type BlockedTest = (x: number, y: number, radius: number) => boolean;

interface Edge {
  to: number;
  cost: number;
}

export interface RoadSnap {
  point: Vec2;
  from: number;
  to: number;
  t: number;
  distance: number;
}

export interface Seed {
  node: number;
  cost: number;
}

class MinHeap {
  private readonly items: { node: number; priority: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(node: number, priority: number): void {
    const items = this.items;
    items.push({ node, priority });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]!.priority <= priority) break;
      [items[i], items[parent]] = [items[parent]!, items[i]!];
      i = parent;
    }
  }

  popEntry(): [number, number] {
    const items = this.items;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left]!.priority < items[smallest]!.priority)
          smallest = left;
        if (right < items.length && items[right]!.priority < items[smallest]!.priority) {
          smallest = right;
        }
        if (smallest === i) break;
        [items[i], items[smallest]] = [items[smallest]!, items[i]!];
        i = smallest;
      }
    }
    return [top.node, top.priority];
  }
}

export class RoadGraph {
  readonly nodes: Vec2[] = [];
  private readonly edges: Edge[][] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly edgeGrid = new Map<string, [number, number][]>();
  private readonly cache = new Map<string, Vec2[] | null>();

  constructor(
    roads: readonly Road[],
    private readonly blocked: BlockedTest = () => false,
  ) {
    const ids = new Map<string, number>();
    const points: Vec2[] = [];
    const links: Edge[][] = [];
    const nodeOf = (point: Vec2): number => {
      const key = `${Math.round(point[0] / NODE_SNAP)},${Math.round(point[1] / NODE_SNAP)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = points.length;
        ids.set(key, id);
        points.push(point);
        links.push([]);
      }
      return id;
    };
    for (const road of roads) {
      if (!BOT_ROAD_KINDS.has(road.kind)) continue;
      for (let i = 1; i < road.points.length; i++) {
        const a = nodeOf(road.points[i - 1]!);
        const b = nodeOf(road.points[i]!);
        if (a === b || !this.isClear(points[a]!, points[b]!)) continue;
        const cost = Math.hypot(points[a]![0] - points[b]![0], points[a]![1] - points[b]![1]);
        links[a]!.push({ to: b, cost });
        links[b]!.push({ to: a, cost });
      }
    }
    this.keepLargestComponent(points, links);
  }

  isClear(a: Vec2, b: Vec2): boolean {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(length / CLEARANCE_STEP));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      if (this.blocked(x, y, CLEARANCE_RADIUS)) return false;
    }
    return true;
  }

  nearestNode(x: number, y: number): number {
    const cx = Math.floor(x / GRID_CELL);
    const cy = Math.floor(y / GRID_CELL);
    let best = -1;
    let bestDistance = Infinity;
    for (let ring = 0; ring < 64 && (best === -1 || ring <= 1 + bestDistance / GRID_CELL); ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          for (const node of this.grid.get(`${cx + dx},${cy + dy}`) ?? []) {
            const [nx, ny] = this.nodes[node]!;
            const distance = Math.hypot(nx - x, ny - y);
            if (distance < bestDistance) {
              bestDistance = distance;
              best = node;
            }
          }
        }
      }
    }
    return best;
  }

  snap(x: number, y: number): RoadSnap | undefined {
    const cx = Math.floor(x / GRID_CELL);
    const cy = Math.floor(y / GRID_CELL);
    let best: RoadSnap | undefined;
    for (let ring = 0; ring < 64 && (!best || ring <= 1 + best.distance / GRID_CELL); ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          for (const [from, to] of this.edgeGrid.get(`${cx + dx},${cy + dy}`) ?? []) {
            const [ax, ay] = this.nodes[from]!;
            const [bx, by] = this.nodes[to]!;
            const ex = bx - ax;
            const ey = by - ay;
            const length2 = ex * ex + ey * ey;
            const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / length2));
            const point: Vec2 = [ax + ex * t, ay + ey * t];
            const distance = Math.hypot(x - point[0], y - point[1]);
            if (!best || distance < best.distance) best = { point, from, to, t, distance };
          }
        }
      }
    }
    return best;
  }

  path(from: Vec2, to: Vec2): Vec2[] | null {
    const start = this.snap(from[0], from[1]);
    const goal = this.snap(to[0], to[1]);
    if (!start || !goal) return null;
    const sameEdge =
      (start.from === goal.from && start.to === goal.to) ||
      (start.from === goal.to && start.to === goal.from);
    if (sameEdge) return [start.point, goal.point];
    const nodes = this.search(this.seeds(start), this.seeds(goal));
    if (!nodes) return null;
    return [start.point, ...nodes.map((node) => this.nodes[node]!), goal.point];
  }

  route(from: Vec2, to: Vec2): Vec2[] | null {
    if (this.nodes.length === 0) return null;
    const start = this.nearestNode(from[0], from[1]);
    const goal = this.nearestNode(to[0], to[1]);
    const key = `${start}:${goal}`;
    if (this.cache.has(key)) {
      const cached = this.cache.get(key)!;
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }
    const path = this.findPath(start, goal);
    const waypoints = path && path.map((node) => this.nodes[node]!);
    this.cache.set(key, waypoints);
    if (this.cache.size > PATH_CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!);
    return waypoints;
  }

  findPath(start: number, goal: number): number[] | null {
    return this.search([{ node: start, cost: 0 }], [{ node: goal, cost: 0 }]);
  }

  search(starts: readonly Seed[], goals: readonly Seed[]): number[] | null {
    const heuristic = (node: number) => {
      const [x, y] = this.nodes[node]!;
      let best = Infinity;
      for (const goal of goals) {
        const [gx, gy] = this.nodes[goal.node]!;
        best = Math.min(best, Math.hypot(x - gx, y - gy) + goal.cost);
      }
      return best;
    };
    const exit = new Map(goals.map((goal) => [goal.node, goal.cost]));
    const cost = new Float64Array(this.nodes.length).fill(Infinity);
    const previous = new Int32Array(this.nodes.length).fill(-1);
    const closed = new Uint8Array(this.nodes.length);
    const open = new MinHeap();
    for (const start of starts) {
      if (start.cost >= cost[start.node]!) continue;
      cost[start.node] = start.cost;
      open.push(start.node, start.cost + heuristic(start.node));
    }
    let goal = -1;
    let bestTotal = Infinity;
    while (open.size > 0) {
      const [node, priority] = open.popEntry();
      if (priority >= bestTotal) break;
      if (closed[node]) continue;
      closed[node] = 1;
      const leave = exit.get(node);
      if (leave !== undefined && cost[node]! + leave < bestTotal) {
        bestTotal = cost[node]! + leave;
        goal = node;
      }
      for (const edge of this.edges[node]!) {
        const next = cost[node]! + edge.cost;
        if (next >= cost[edge.to]!) continue;
        cost[edge.to] = next;
        previous[edge.to] = node;
        open.push(edge.to, next + heuristic(edge.to));
      }
    }
    if (goal === -1) return null;
    const path = [goal];
    while (previous[path[path.length - 1]!] !== -1) path.push(previous[path[path.length - 1]!]!);
    return path.reverse();
  }

  private seeds(snap: RoadSnap): Seed[] {
    const [ax, ay] = this.nodes[snap.from]!;
    const [bx, by] = this.nodes[snap.to]!;
    const length = Math.hypot(bx - ax, by - ay);
    return [
      { node: snap.from, cost: snap.t * length },
      { node: snap.to, cost: (1 - snap.t) * length },
    ];
  }

  private keepLargestComponent(points: Vec2[], links: Edge[][]): void {
    const component = new Int32Array(points.length).fill(-1);
    let largest = -1;
    let largestSize = 0;
    for (let seed = 0, id = 0; seed < points.length; seed++) {
      if (component[seed] !== -1) continue;
      const stack = [seed];
      component[seed] = id;
      let size = 0;
      while (stack.length > 0) {
        const node = stack.pop()!;
        size++;
        for (const edge of links[node]!) {
          if (component[edge.to] === -1) {
            component[edge.to] = id;
            stack.push(edge.to);
          }
        }
      }
      if (size > largestSize) {
        largestSize = size;
        largest = id;
      }
      id++;
    }
    const remap = new Int32Array(points.length).fill(-1);
    points.forEach((point, old) => {
      if (component[old] !== largest) return;
      remap[old] = this.nodes.length;
      this.nodes.push(point);
    });
    points.forEach((_, old) => {
      if (remap[old] === -1) return;
      this.edges.push(links[old]!.map((edge) => ({ to: remap[edge.to]!, cost: edge.cost })));
      const [x, y] = this.nodes[remap[old]!]!;
      const key = `${Math.floor(x / GRID_CELL)},${Math.floor(y / GRID_CELL)}`;
      const cell = this.grid.get(key);
      if (cell) cell.push(remap[old]!);
      else this.grid.set(key, [remap[old]!]);
    });
    this.edges.forEach((edges, from) => {
      for (const { to } of edges) if (from < to) this.indexEdge(from, to);
    });
  }

  private indexEdge(from: number, to: number): void {
    const [ax, ay] = this.nodes[from]!;
    const [bx, by] = this.nodes[to]!;
    const c0 = Math.floor(Math.min(ax, bx) / GRID_CELL);
    const c1 = Math.floor(Math.max(ax, bx) / GRID_CELL);
    const r0 = Math.floor(Math.min(ay, by) / GRID_CELL);
    const r1 = Math.floor(Math.max(ay, by) / GRID_CELL);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = `${c},${r}`;
        const cell = this.edgeGrid.get(key);
        if (cell) cell.push([from, to]);
        else this.edgeGrid.set(key, [[from, to]]);
      }
    }
  }
}
