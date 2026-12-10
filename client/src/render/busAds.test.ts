import { Group, InstancedMesh, Matrix4, Texture, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { PARODY_CREATIVES } from "@taxiworld/shared";
import type { TextureLoad } from "./adView.ts";
import { BusAdLayer, deckerBusMatrix } from "./busAds.ts";

describe("BusAdLayer", () => {
  const okLoad: TextureLoad = () => Promise.resolve(new Texture());

  it("mounts left-to-right side banners on both flanks of a traffic bus", async () => {
    const root = new Group();
    const load = vi.fn(okLoad);
    const busAds = new BusAdLayer(root, { loader: load });
    const creative = PARODY_CREATIVES.billboard[3 % PARODY_CREATIVES.billboard.length]!;
    busAds.begin();
    busAds.push(new Matrix4(), 3, "traffic");
    busAds.end();

    const frameMesh = root.getObjectByName("bus_ad_frames") as InstancedMesh;
    const faceMesh = root.getObjectByName(`bus_ad:${creative}`) as InstancedMesh;
    expect(frameMesh.count).toBe(2);
    expect(faceMesh.count).toBe(2);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]![0]).toContain(creative);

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

    await new Promise((resolve) => setTimeout(resolve, 0));
    busAds.dispose();
  });

  it("supports player doubleDecker buses and resets counts on begin/end", () => {
    const root = new Group();
    const busAds = new BusAdLayer(root, { loader: okLoad });
    busAds.begin();
    busAds.push(deckerBusMatrix(10, 20, 0, Math.PI / 4), 0, "decker");
    busAds.end();

    const face = root.getObjectByName(`bus_ad:${PARODY_CREATIVES.billboard[0]}`) as InstancedMesh;
    expect(face.count).toBe(2);
    expect(face.visible).toBe(true);

    busAds.begin();
    busAds.end();
    expect(face.count).toBe(0);
    expect(face.visible).toBe(false);
    busAds.dispose();
  });

  it("applies non-uniform squash-and-stretch scale to deckerBusMatrix and ad banners", () => {
    const root = new Group();
    const busAds = new BusAdLayer(root, { loader: okLoad });
    const busMatrix = deckerBusMatrix(10, 20, 0, 0, new Matrix4(), 1.25, 0.7);
    const xAxis = new Vector3();
    const yAxis = new Vector3();
    const zAxis = new Vector3();
    busMatrix.extractBasis(xAxis, yAxis, zAxis);
    expect(xAxis.length()).toBeCloseTo(1.25);
    expect(yAxis.length()).toBeCloseTo(0.7);
    expect(zAxis.length()).toBeCloseTo(1.25);

    busAds.begin();
    busAds.push(deckerBusMatrix(10, 20, 0, 0), 0, "decker");
    busAds.push(busMatrix, 0, "decker");
    busAds.end();

    const face = root.getObjectByName(`bus_ad:${PARODY_CREATIVES.billboard[0]}`) as InstancedMesh;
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
    busAds.push(new Matrix4(), 1, "traffic");
    busAds.end();
    await new Promise((resolve) => setTimeout(resolve, 0));
    busAds.dispose();
  });
});
