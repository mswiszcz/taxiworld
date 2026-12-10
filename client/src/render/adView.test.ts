import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Texture,
  Vector3,
} from "three";
import { AD_FACES, type AdSlot } from "@taxiworld/shared";
import { AdView, type GroundHeight, type TextureLoad } from "./adView.ts";
import { WALL_AD_OFFSET } from "./buildings/wallAds.ts";

const slots: AdSlot[] = [
  { id: 1, kind: "billboard", position: [0, 0], heading: 0 },
  { id: 2, kind: "post", position: [20, 0], heading: 0 },
  { id: 3, kind: "wall", position: [40, 0], heading: 0 },
];

const flat = () => 0;
const wallMounts = new Map([[3, { position: [40, 0] as [number, number], heading: 0, bottom: 4 }]]);
const okLoad: TextureLoad = () => Promise.resolve(new Texture());

const countOf = (view: AdView, key: string): number | undefined => {
  const mesh = view.group.getObjectByName(key);
  return mesh instanceof InstancedMesh ? mesh.count : undefined;
};

const rectAt = (view: AdView, key: string, index: number): [number, number, number, number] => {
  const mesh = view.group.getObjectByName(key) as InstancedMesh;
  const attr = mesh.geometry.getAttribute("aUvRect") as InstancedBufferAttribute;
  return [attr.getX(index), attr.getY(index), attr.getZ(index), attr.getW(index)];
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AdView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("with no assignments", () => {
    it("shows every slot in one instanced mesh per kind on the placeholder cell", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      expect(countOf(view, "billboards")).toBe(2);
      expect(countOf(view, "posts")).toBe(2);
      expect(countOf(view, "walls")).toBe(1);
    });
  });

  describe("when ads are applied", () => {
    it("updates instance UV rects to distinct loaded cells and keeps draw count fixed", async () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      const placeholderBillboard = rectAt(view, "billboards", 0);
      const placeholderWall = rectAt(view, "walls", 0);
      view.apply([
        [1, "neon"],
        [2, "neon"],
        [3, "bank"],
      ]);
      await flush();

      expect(rectAt(view, "billboards", 0)).not.toEqual(placeholderBillboard);
      expect(rectAt(view, "billboards", 0)).toEqual(rectAt(view, "billboards", 1));
      expect(rectAt(view, "walls", 0)).not.toEqual(placeholderWall);
      expect(view.group.children.length).toBeLessThanOrEqual(6);
    });

    it("keeps single instanced draw call across 15+ distinct billboard creatives", async () => {
      const manySlots: AdSlot[] = Array.from({ length: 16 }, (_, i) => ({
        id: i + 1,
        kind: "billboard",
        position: [i * 20, 0],
        heading: 0,
      }));
      const view = new AdView(manySlots, flat, { wallMounts, loader: okLoad });
      view.apply(manySlots.map((slot, i) => [slot.id, `creative-${i}`]));
      await flush();

      const billboards = view.group.getObjectByName("billboards") as InstancedMesh;
      expect(billboards.count).toBe(32);
      expect(view.group.children.filter((c) => c.name === "billboards")).toHaveLength(1);
      expect(view.group.children.length).toBeLessThanOrEqual(4);
    });

    it("keeps slots missing from a partial update", async () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.apply([
        [1, "neon"],
        [3, "bank"],
      ]);
      await flush();
      const bankRect = rectAt(view, "walls", 0);
      const neonRect = rectAt(view, "billboards", 0);

      view.apply([[1, "sun"]]);
      await flush();
      expect(rectAt(view, "billboards", 0)).not.toEqual(neonRect);
      expect(rectAt(view, "walls", 0)).toEqual(bankRect);
    });

    it("ignores unknown and malformed assignments", () => {
      const load = vi.fn(okLoad);
      const view = new AdView(slots, flat, { wallMounts, loader: load });
      const placeholder = rectAt(view, "billboards", 0);
      view.apply([
        [99, "neon"],
        [1, "Not A Creative"],
      ]);
      expect(load).not.toHaveBeenCalled();
      expect(rectAt(view, "billboards", 0)).toEqual(placeholder);
    });

    it("loads each creative once across applies", () => {
      const load = vi.fn(okLoad);
      const view = new AdView(slots, flat, { wallMounts, loader: load });
      view.apply([[1, "neon"]]);
      view.apply([[1, "neon"]]);
      view.apply([[1, "neon"]]);
      expect(load).toHaveBeenCalledTimes(1);
    });
  });

  describe("with a wall mural", () => {
    const wallMaterial = (view: AdView, key: string): MeshStandardMaterial => {
      const mesh = view.group.getObjectByName(key) as InstancedMesh;
      return mesh.material as MeshStandardMaterial;
    };

    it("starts with an atlas map and matching emissive map", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      const material = wallMaterial(view, "walls");
      expect(material.map).not.toBeNull();
      expect(material.emissiveMap).toBe(material.map);
    });

    it("swaps its creative in without recompiling or mutating material map", async () => {
      const creative = new Texture();
      const view = new AdView(slots, flat, { wallMounts, loader: () => Promise.resolve(creative) });
      const material = wallMaterial(view, "walls");
      const version = material.version;
      const map = material.map;
      const placeholder = rectAt(view, "walls", 0);

      view.apply([[3, "bank"]]);
      await flush();
      expect(material.map).toBe(map);
      expect(material.version).toBe(version);
      expect(rectAt(view, "walls", 0)).not.toEqual(placeholder);
    });

    it("stands 3 cm out from the wall, renders double-sided, and frames top and bottom bars", () => {
      const mount = wallMounts.get(3)!;
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      const material = wallMaterial(view, "walls");
      expect(material.side).toBe(DoubleSide);

      const wallMesh = view.group.getObjectByName("walls") as InstancedMesh;
      const faceMatrix = new Matrix4();
      wallMesh.getMatrixAt(0, faceMatrix);
      const facePos = new Vector3().setFromMatrixPosition(faceMatrix);
      const across = facePos.x - mount.position[0];
      expect(across).toBeCloseTo(WALL_AD_OFFSET + 0.03, 5);

      const boxes = view.group.getObjectByName("frame_boxes") as InstancedMesh;
      const boxMatrix = new Matrix4();
      const pos = new Vector3();
      const rot = new Quaternion();
      const scale = new Vector3();
      const wallBars: {
        width: number;
        top: number;
        bottom: number;
        minAcross: number;
        maxAcross: number;
        index: number;
      }[] = [];
      for (let i = 0; i < boxes.count; i++) {
        boxes.getMatrixAt(i, boxMatrix);
        boxMatrix.decompose(pos, rot, scale);
        if (Math.abs(scale.y - 0.14) < 1e-4) {
          wallBars.push({
            index: i,
            width: scale.x,
            top: pos.y + scale.y / 2,
            bottom: pos.y - scale.y / 2,
            minAcross: pos.x - mount.position[0] - scale.z / 2,
            maxAcross: pos.x - mount.position[0] + scale.z / 2,
          });
        }
      }
      wallBars.sort((a, b) => a.bottom - b.bottom);
      expect(wallBars).toHaveLength(2);
      expect(wallBars[0]!.top).toBeCloseTo(mount.bottom, 5);
      expect(wallBars[1]!.bottom).toBeCloseTo(mount.bottom + AD_FACES.wall.height, 5);
      for (const bar of wallBars) {
        expect(bar.width).toBeGreaterThan(AD_FACES.wall.width);
        expect(bar.minAcross).toBeLessThanOrEqual(0);
        expect(bar.maxAcross).toBeGreaterThan(across);
      }

      view.setBroken(3, true);
      for (const bar of wallBars) {
        boxes.getMatrixAt(bar.index, boxMatrix);
        expect(boxMatrix.determinant()).not.toBe(0);
      }
    });
  });

  describe("when a creative fails to load", () => {
    it("keeps the placeholder cell without throwing", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const failing: TextureLoad = () => Promise.reject(new Error("offline"));
      const view = new AdView(slots, flat, { wallMounts, loader: failing });
      const placeholder = rectAt(view, "billboards", 0);
      expect(() => view.apply([[1, "neon"]])).not.toThrow();
      await flush();
      expect(rectAt(view, "billboards", 0)).toEqual(placeholder);
    });
  });

  describe("with a billboard seen from either side", () => {
    const facing = [0, Math.PI / 3, 2];

    function faceBases(heading: number) {
      const view = new AdView([{ ...slots[0]!, heading }], flat, { wallMounts, loader: okLoad });
      const mesh = view.group.getObjectByName("billboards") as InstancedMesh;
      const matrix = new Matrix4();
      return Array.from({ length: mesh.count }, (_, index) => {
        mesh.getMatrixAt(index, matrix);
        const u = new Vector3();
        const up = new Vector3();
        const normal = new Vector3();
        matrix.extractBasis(u, up, normal);
        return { u, normal, position: new Vector3().setFromMatrixPosition(matrix) };
      });
    }

    it.each(facing)("shows the creative behind at %f", (heading) => {
      const front = new Vector3(Math.cos(heading), 0, -Math.sin(heading));
      const [ahead, behind] = faceBases(heading);
      expect(ahead!.normal.dot(front)).toBeCloseTo(1);
      expect(behind!.normal.dot(front)).toBeCloseTo(-1);
      expect(behind!.position.dot(front)).toBeLessThan(ahead!.position.dot(front) - 0.3);
    });

    it.each(facing)("reads left to right at %f", (heading) => {
      for (const { u, normal } of faceBases(heading)) {
        const viewerRight = normal
          .clone()
          .negate()
          .cross(new Vector3(0, 1, 0));
        expect(u.dot(viewerRight)).toBeCloseTo(1);
      }
    });
  });

  describe("when a slot breaks", () => {
    const visible = (view: AdView, name: string) => {
      const mesh = view.group.getObjectByName(name) as InstancedMesh;
      const matrix = new Matrix4();
      return Array.from({ length: mesh.count }, (_, index) => {
        mesh.getMatrixAt(index, matrix);
        return matrix.determinant() !== 0;
      }).filter(Boolean).length;
    };

    it("hides its frame and faces while leaving other slots visible", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.setBroken(1, true);
      expect(visible(view, "frame_cylinders")).toBe(1);
      expect(visible(view, "frame_boxes")).toBe(3); // post panel + 2 wall bars
      expect(visible(view, "billboards")).toBe(0);
      expect(visible(view, "posts")).toBe(2);
    });

    it("keeps every face mesh instance across break and restore", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      const before = view.group.children.slice();
      view.setBroken(1, true);
      view.setBroken(2, true);
      view.setBroken(1, false);
      expect(view.group.children).toEqual(before);
      for (const [i, mesh] of before.entries()) expect(view.group.children[i]).toBe(mesh);
    });

    it("shows it again on restore", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.setBroken(2, true);
      view.setBroken(2, false);
      expect(visible(view, "frame_cylinders")).toBe(3);
      expect(visible(view, "frame_boxes")).toBe(4);
      expect(visible(view, "posts")).toBe(2);
    });

    it("stays hidden after ads are applied", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.setBroken(1, true);
      view.apply([[1, "neon"]]);
      expect(visible(view, "billboards")).toBe(0);
    });

    it("keeps a wall mural up", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.setBroken(3, true);
      expect(countOf(view, "walls")).toBe(1);
    });
  });

  describe("with a sloped street under a billboard", () => {
    it("runs each leg from its ground to the frame bottom and keeps poles at or below face bottom", () => {
      const slope: GroundHeight = (_x, y) => y * 0.1;
      const view = new AdView(slots.slice(0, 2), slope, { wallMounts, loader: okLoad });
      const cylinders = view.group.getObjectByName("frame_cylinders") as InstancedMesh;
      expect(cylinders.count).toBe(3);
      const matrix = new Matrix4();
      const position = new Vector3();
      const rotation = new Quaternion();
      const scale = new Vector3();
      const spans: { bottom: number; top: number }[] = [];
      for (let i = 0; i < cylinders.count; i++) {
        cylinders.getMatrixAt(i, matrix);
        matrix.decompose(position, rotation, scale);
        spans.push({ bottom: position.y - scale.y / 2, top: position.y + scale.y / 2 });
      }
      const legs = spans.slice(0, 2);
      const bottoms = legs.map((s) => s.bottom).sort((a, b) => a - b);
      expect(bottoms[0]).toBeCloseTo(-0.45);
      expect(bottoms[1]).toBeCloseTo(0.45);
      for (const leg of legs) expect(leg.top).toBeCloseTo(5, 5);
      expect(spans[2]!.top).toBeCloseTo(0.6, 5);
    });
  });

  describe("when disposed", () => {
    it("empties the group", () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.apply([[1, "neon"]]);
      view.dispose();
      expect(view.group.children).toHaveLength(0);
    });
  });

  describe("when reporting loaded creatives", () => {
    const settle = () => vi.advanceTimersByTimeAsync(0);

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("reports a loaded creative after 500 ms", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await settle();
      await vi.advanceTimersByTimeAsync(500);
      expect(onShown).toHaveBeenCalledExactlyOnceWith([[1, "neon"]]);
    });

    it("does not report before 500 ms", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await settle();
      await vi.advanceTimersByTimeAsync(499);
      expect(onShown).not.toHaveBeenCalled();
    });

    it("never reports a failed creative", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const onShown = vi.fn();
      const failing: TextureLoad = () => Promise.reject(new Error("offline"));
      const view = new AdView(slots, flat, { wallMounts, loader: failing });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(onShown).not.toHaveBeenCalled();
    });

    it("reports a reassigned slot again", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      view.apply([[1, "sun"]]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(onShown).toHaveBeenNthCalledWith(2, [[1, "sun"]]);
    });

    it("skips an assignment already reported", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(onShown).toHaveBeenCalledOnce();
    });

    it("reports once per coalesced window", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(200);
      view.apply([[2, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(onShown).toHaveBeenCalledExactlyOnceWith([
        [1, "neon"],
        [2, "neon"],
      ]);
    });

    it("resetReports re-reports loaded slots", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      view.resetReports();
      await vi.advanceTimersByTimeAsync(500);
      expect(onShown).toHaveBeenNthCalledWith(2, [[1, "neon"]]);
    });

    it("stays silent after dispose", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await settle();
      view.dispose();
      await vi.advanceTimersByTimeAsync(1000);
      expect(onShown).not.toHaveBeenCalled();
    });

    it("tolerates a missing onShown listener", async () => {
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad });
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(countOf(view, "billboards")).toBe(2);
    });
  });

  describe("with parody billboards", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("loads only parody creatives and fills slots before assignment", () => {
      const load = vi.fn(okLoad);
      const view = new AdView(slots, flat, { wallMounts, loader: load, billboards: "parody" });
      const b0 = rectAt(view, "billboards", 0);
      view.apply([
        [1, "neon"],
        [3, "acme-mural"],
      ]);
      expect(load).toHaveBeenCalledTimes(3);
      for (const [url] of load.mock.calls) expect(url).toMatch(/parody-/);
      expect(rectAt(view, "billboards", 0)).toEqual(b0);
    });

    it("never reports a slot", async () => {
      const onShown = vi.fn();
      const view = new AdView(slots, flat, { wallMounts, loader: okLoad, billboards: "parody" });
      view.onShown = onShown;
      view.apply([[1, "neon"]]);
      await vi.advanceTimersByTimeAsync(1000);
      view.resetReports();
      await vi.advanceTimersByTimeAsync(1000);
      expect(onShown).not.toHaveBeenCalled();
    });
  });

  describe("with bus stop shelters", () => {
    const busStops = [
      { id: 10, position: new Vector3(12, 0, -8), rotation: new Quaternion() },
      {
        id: 11,
        position: new Vector3(-4, 0, 14),
        rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2),
      },
    ];

    it("mounts double-sided backlit parody posters without reporting onShown", async () => {
      const load = vi.fn(okLoad);
      const onShown = vi.fn();
      const view = new AdView([], flat, { busStops, loader: load });
      view.onShown = onShown;
      expect(countOf(view, "frame_boxes")).toBe(2);
      expect(countOf(view, "bus_stops")).toBe(4);
      for (const [url] of load.mock.calls) expect(url).toMatch(/parody-.*-tall\.webp$/);
      await flush();
      expect(onShown).not.toHaveBeenCalled();
    });

    it("hides and restores bus stop bezel and poster faces on setBusStopBroken", () => {
      const view = new AdView([], flat, { busStops, loader: okLoad });
      const bezel = view.group.getObjectByName("frame_boxes") as InstancedMesh;
      const hidden = new Matrix4();
      view.setBusStopBroken(10, true);
      bezel.getMatrixAt(0, hidden);
      expect(hidden.elements[0]).toBe(0);
      view.setBusStopBroken(10, false);
      bezel.getMatrixAt(0, hidden);
      expect(hidden.elements[0]).toBeGreaterThan(0);
    });
  });
});
