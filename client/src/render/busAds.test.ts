import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Texture, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { PARODY_CREATIVES } from "@taxiworld/shared";
import type { TextureLoad } from "./adView.ts";
import { BusAdLayer } from "./busAds.ts";

describe("BusAdLayer", () => {
  const okLoad: TextureLoad = () => Promise.resolve(new Texture());

  it("mounts left-to-right side banners in one consolidated face mesh across creatives", async () => {
    const root = new Group();
    const load = vi.fn(okLoad);
    const busAds = new BusAdLayer(root, { loader: load });
    const creativeA = PARODY_CREATIVES.billboard[0]!;
    const creativeB = PARODY_CREATIVES.billboard[3 % PARODY_CREATIVES.billboard.length]!;
    busAds.begin();
    busAds.push(new Matrix4(), 0);
    busAds.push(new Matrix4(), 3);
    busAds.end();

    const frameMesh = root.getObjectByName("bus_ad_frames") as InstancedMesh;
    const faceMesh = root.getObjectByName("bus_ad_faces") as InstancedMesh;
    expect(frameMesh.count).toBe(4);
    expect(faceMesh.count).toBe(4);
    expect(root.children).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[0]![0]).toContain(creativeA);
    expect(load.mock.calls[1]![0]).toContain(creativeB);

    const m0 = new Matrix4();
    const m1 = new Matrix4();
    faceMesh.getMatrixAt(0, m0);
    faceMesh.getMatrixAt(1, m1);
    const p0 = new Vector3().setFromMatrixPosition(m0);
    const p1 = new Vector3().setFromMatrixPosition(m1);
    // Symmetric flanks across Z, and opposite horizontal X axes so both read left-to-right
    expect(p0.z).toBeGreaterThan(1.2);
    expect(p1.z).toBeCloseTo(-p0.z);
    expect(Math.sign(m0.elements[0]!)).toBe(1);
    expect(Math.sign(m1.elements[0]!)).toBe(-1);

    // Wait for async loads and push again to verify distinct atlas cells
    await new Promise((resolve) => setTimeout(resolve, 0));
    busAds.begin();
    busAds.push(new Matrix4(), 0);
    busAds.push(new Matrix4(), 3);
    busAds.end();
    const rectAttr = faceMesh.geometry.getAttribute("aUvRect") as InstancedBufferAttribute;
    expect(rectAttr.getX(0)).toBe(rectAttr.getX(1));
    expect(rectAttr.getX(2)).not.toBe(rectAttr.getX(0));
    busAds.dispose();
  });

  it("supports transformed double-decker buses and resets counts on begin/end", () => {
    const root = new Group();
    const busAds = new BusAdLayer(root, { loader: okLoad });
    busAds.begin();
    busAds.push(new Matrix4().makeRotationY(Math.PI / 4).setPosition(10, 0, -20), 0);
    busAds.end();

    const face = root.getObjectByName("bus_ad_faces") as InstancedMesh;
    expect(face.count).toBe(2);
    expect(face.visible).toBe(true);

    busAds.begin();
    busAds.end();
    expect(face.count).toBe(0);
    expect(face.visible).toBe(false);
    busAds.dispose();
  });

  it("applies non-uniform squash-and-stretch scale to ad banners", () => {
    const root = new Group();
    const busAds = new BusAdLayer(root, { loader: okLoad });
    const unitMatrix = new Matrix4().setPosition(10, 0, -20);
    const busMatrix = new Matrix4().makeScale(1.25, 0.7, 1.25).setPosition(10, 0, -20);
    const xAxis = new Vector3();
    const yAxis = new Vector3();
    const zAxis = new Vector3();

    busAds.begin();
    busAds.push(unitMatrix, 0);
    busAds.push(busMatrix, 0);
    busAds.end();

    const face = root.getObjectByName("bus_ad_faces") as InstancedMesh;
    const unitAd = new Matrix4();
    const scaledAd = new Matrix4();
    face.getMatrixAt(0, unitAd);
    face.getMatrixAt(2, scaledAd);
    unitAd.extractBasis(xAxis, yAxis, zAxis);
    const unitWidth = xAxis.length();
    const unitHeight = yAxis.length();
    scaledAd.extractBasis(xAxis, yAxis, zAxis);
    expect(xAxis.length()).toBeCloseTo(unitWidth * 1.25);
    expect(yAxis.length()).toBeCloseTo(unitHeight * 0.7);
    busAds.dispose();
  });

  it("ignores failed texture loads gracefully", async () => {
    const root = new Group();
    const busAds = new BusAdLayer(root, { loader: () => Promise.reject(new Error("offline")) });
    busAds.begin();
    busAds.push(new Matrix4(), 1);
    busAds.end();
    await new Promise((resolve) => setTimeout(resolve, 0));
    busAds.dispose();
  });
});
