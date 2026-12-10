export type HitchKind = "raf-gap" | "gpu-stall" | "net-stall" | "error" | "context-lost" | "manual";

export interface TickPhases {
  tickMs?: number;
  predMs?: number;
  worldMs?: number;
  bakeMs?: number;
  cullMs?: number;
  renderMs?: number;
  hudMs?: number;
}

export interface HitchNet {
  status: string;
  snapshotAgeMs?: number;
  pendingInputs?: number;
}

export interface HitchNote {
  atMs: number;
  label: string;
  durationMs?: number;
}

export interface HitchCab {
  x: number;
  y: number;
  z: number;
  heading: number;
  speedMps: number;
  car: string;
}

export interface HitchRecord {
  kind?: HitchKind;
  detail?: string;
  wallTime: string;
  atMs: number;
  gapMs: number;
  heapUsedMb?: number;
  heapLimitMb?: number;
  calls: number;
  triangles: number;
  programs: number;
  geometries: number;
  textures: number;
  dpr?: number;
  gpuMs?: number;
  gpuSceneMs?: number;
  gpuBloomMs?: number;
  gpuOutputMs?: number;
  gpuQueueMs?: number;
  jsMs?: number;
  phases?: TickPhases;
  net?: HitchNet;
  glError?: string;
  cab?: HitchCab;
  notes: { label: string; durationMs?: number }[];
}

const MAX_HITCHES = 20;
const MAX_NOTES = 250;
const NOTE_WINDOW_BEFORE_MS = 10_000;
const NOTE_WINDOW_AFTER_MS = 250;

function compactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return `${value}`;
}

function formatPhases(phases: TickPhases | undefined): string {
  if (!phases) return "";
  const parts: string[] = [];
  if (phases.predMs !== undefined) parts.push(`pred=${phases.predMs.toFixed(1)}`);
  if (phases.worldMs !== undefined) parts.push(`world=${phases.worldMs.toFixed(1)}`);
  if (phases.bakeMs !== undefined && phases.bakeMs > 0)
    parts.push(`bake=${phases.bakeMs.toFixed(1)}`);
  if (phases.cullMs !== undefined && phases.cullMs > 0)
    parts.push(`cull=${phases.cullMs.toFixed(1)}`);
  if (phases.renderMs !== undefined) parts.push(`render=${phases.renderMs.toFixed(1)}`);
  if (phases.hudMs !== undefined) parts.push(`hud=${phases.hudMs.toFixed(1)}`);
  if (parts.length === 0) return "";
  return ` [${parts.join(" ")}]`;
}

export class HitchLog {
  private hitches: HitchRecord[] = [];
  private notes: HitchNote[] = [];

  note(label: string, atMs: number, durationMs?: number): void {
    this.notes.push({ atMs, label, durationMs });
    if (this.notes.length > MAX_NOTES) this.notes.splice(0, this.notes.length - MAX_NOTES);
  }

  record(record: Omit<HitchRecord, "notes">): void {
    const from = record.atMs - record.gapMs - NOTE_WINDOW_BEFORE_MS;
    const to = record.atMs + NOTE_WINDOW_AFTER_MS;
    const notes = this.notes
      .filter((n) => n.atMs >= from && n.atMs <= to)
      .map((n) => ({ label: n.label, durationMs: n.durationMs }));
    this.hitches.push({ kind: "raf-gap", ...record, notes });
    if (this.hitches.length > MAX_HITCHES)
      this.hitches.splice(0, this.hitches.length - MAX_HITCHES);
    this.notes = this.notes.filter((n) => n.atMs >= from);
  }

  report(): string {
    if (this.hitches.length === 0) {
      return "Taxiworld hitch report: no hitches over 300ms recorded this session.";
    }
    const lines = [
      `Taxiworld hitch report: ${this.hitches.length} hitch(es) recorded (paste this whole block back)`,
    ];
    this.hitches.forEach((h, i) => {
      const kind = h.kind ?? "raf-gap";
      const heap =
        h.heapUsedMb !== undefined
          ? ` heap ${h.heapUsedMb}/${h.heapLimitMb ?? "?"}MB`
          : " heap ?MB";
      const gpu =
        h.gpuMs !== undefined
          ? ` gpu ${h.gpuMs.toFixed(1)}ms${
              h.gpuSceneMs !== undefined
                ? ` (scene ${h.gpuSceneMs.toFixed(1)} bloom ${h.gpuBloomMs?.toFixed(1) ?? "?"} output ${h.gpuOutputMs?.toFixed(1) ?? "?"})`
                : ""
            }`
          : "";
      const gpuQ = h.gpuQueueMs !== undefined ? ` gpuQ ${Math.round(h.gpuQueueMs)}ms` : "";
      const js = h.jsMs !== undefined ? ` js ${Math.round(h.jsMs)}ms` : "";
      const phases = formatPhases(h.phases);
      const net = h.net
        ? ` net ${h.net.status}${
            h.net.snapshotAgeMs !== undefined ? ` age=${Math.round(h.net.snapshotAgeMs)}ms` : ""
          }${h.net.pendingInputs !== undefined ? ` q=${h.net.pendingInputs}` : ""}`
        : "";
      const dpr = h.dpr !== undefined ? ` dpr ${h.dpr.toFixed(2)}` : "";
      const glError = h.glError ? ` glErr ${h.glError}` : "";
      const cab = h.cab
        ? ` cab ${h.cab.car} at (${Math.round(h.cab.x)},${Math.round(
            h.cab.y,
          )}) speed ${h.cab.speedMps.toFixed(1)}m/s`
        : "";
      const notes =
        h.notes.length > 0
          ? ` notes:${h.notes
              .map(
                (n) =>
                  ` ${n.label}${n.durationMs !== undefined ? ` ${Math.round(n.durationMs)}ms` : ""}`,
              )
              .join(",")}`
          : "";
      const detail = h.detail ? ` detail: ${h.detail}` : "";
      lines.push(
        `${i + 1}. ${h.wallTime} [${kind}] gap ${Math.round(h.gapMs)}ms${js}${phases}${gpuQ}${gpu}${net}${heap}${dpr}${glError} calls ${h.calls} tris ${compactCount(
          h.triangles,
        )} programs ${h.programs} geometries ${h.geometries} textures ${h.textures}${cab}${notes}${detail}`,
      );
    });
    return lines.join("\n");
  }

  serialize(): string {
    return JSON.stringify(this.hitches);
  }

  restore(json: string): void {
    try {
      const parsed: unknown = JSON.parse(json);
      if (Array.isArray(parsed)) {
        this.hitches = parsed.slice(-MAX_HITCHES) as HitchRecord[];
      }
    } catch {
      this.hitches = [];
    }
  }

  clear(): void {
    this.hitches = [];
    this.notes = [];
  }

  get size(): number {
    return this.hitches.length;
  }

  summary(): { count: number; lastGapMs?: number; lastKind?: HitchKind } {
    const last = this.hitches.at(-1);
    return {
      count: this.hitches.length,
      lastGapMs: last?.gapMs,
      lastKind: last?.kind ?? (last ? "raf-gap" : undefined),
    };
  }
}
