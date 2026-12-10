import {
  Group,
  MeshStandardMaterial,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { coinPresent, type CoinGroupView, type CoinSite } from "@taxiworld/shared";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { coinKey } from "../game/coinPrediction.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { coinFaceTextures, coinGeometry, hoopGeometry, hoopTexture } from "./coinViewGeometry.ts";
import {
  coinBob,
  coinGlintSpot,
  coinShown,
  coinSpinPhase,
  hasHoop,
  hoopGlintSpots,
  type GlintSpot,
} from "./coinViewLayout.ts";
import type { Eye } from "./nearFade.ts";
import { motionTime } from "./markerGeometry.ts";
import { GLINT_SHARE, Glints } from "./vfx/glint.ts";

const SPIN_RATE = 3.2;

export interface FlyingCoinPose {
  x: number;
  y: number;
  z: number;
  spin: number;
  scale: number;
}

export interface CoinFrame {
  time: number;
  groups: readonly CoinGroupView[];
  hidden: (key: number) => boolean;
  flying?: readonly FlyingCoinPose[];
  eye?: Eye;
}

export class CoinView {
  readonly root = new Group();
  private readonly coins: InstanceLayer;
  private readonly hoops: InstanceLayer;
  private readonly glints: Glints;
  private readonly spot: GlintSpot = { x: 0, y: 0, z: 0, phase: 0 };
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];

  private readonly glintShare: number;

  constructor(
    private readonly sites: readonly CoinSite[],
    private readonly reducedMotion = false,
    vfx = 1,
    shadows = true,
  ) {
    this.glintShare = GLINT_SHARE * vfx;
    this.glints = new Glints(reducedMotion);
    const { colour, relief } = coinFaceTextures();
    const { rim: rimGeometry, faces: faceGeometry } = coinGeometry();
    const coin = mergeGeometries([rimGeometry, faceGeometry], true);
    rimGeometry.dispose();
    faceGeometry.dispose();
    const rim = new MeshStandardMaterial({
      color: "#ffcf3a",
      metalness: 0.7,
      roughness: 0.3,
      emissive: "#ffae00",
      emissiveIntensity: 2.2,
      flatShading: true,
    });
    const faces = new MeshStandardMaterial({
      map: colour,
      bumpMap: relief,
      bumpScale: 2,
      metalness: 0.55,
      roughness: 0.35,
      emissive: "#ff9d00",
      emissiveMap: colour,
      emissiveIntensity: 0.55,
    });
    const hoop = hoopGeometry();
    const texel = hoopTexture();
    const glow = new MeshStandardMaterial({
      map: texel,
      emissive: "#ffffff",
      emissiveMap: texel,
      emissiveIntensity: 1.55,
      roughness: 0.4,
      flatShading: true,
    });
    this.owned.push(colour, relief, texel, coin, rim, faces, hoop, glow);
    this.coins = new InstanceLayer(this.root, coin, [rim, faces], {
      castShadow: shadows,
      initialCapacity: 64,
    });
    this.hoops = new InstanceLayer(this.root, hoop, glow, {});
    this.root.add(this.glints.root);
  }

  update(frame: CoinFrame): void {
    const { eye } = frame;
    this.coins.begin();
    this.hoops.begin();
    this.glints.begin();
    const motion = motionTime(frame.time, this.reducedMotion);
    for (const group of frame.groups) {
      const site = this.sites[group.site];
      if (!site) continue;
      let shown = 0;
      let height = 0;
      site.coins.forEach((coin, index) => {
        height += coin.z;
        if (!coinPresent(group.mask, index) || frame.hidden(coinKey(site.index, index))) return;
        shown++;
        const distance = eye ? Math.hypot(coin.x - eye.x, coin.z - eye.y, -coin.y - eye.z) : 0;
        if (!coinShown(distance)) return;
        const bob = coinBob(site.index, index, motion);
        const spin = motion * SPIN_RATE + coinSpinPhase(site.index, index);
        this.coins.push(coin.x, coin.z + bob, -coin.y, spin);
        const spot = coinGlintSpot(site, index, motion, this.glintShare, this.spot);
        if (spot) this.glints.push(spot.x, spot.y, spot.z, spot.phase, frame.time);
      });
      if (shown === 0 || !hasHoop(site)) continue;
      if (eye && !coinShown(Math.hypot(site.anchor[0] - eye.x, -site.anchor[1] - eye.z))) continue;
      const centre = height / site.coins.length;
      this.hoops.push(site.anchor[0], centre, -site.anchor[1], site.heading + Math.PI / 2);
      for (const spot of hoopGlintSpots(site, centre, this.glintShare)) {
        this.glints.push(spot.x, spot.y, spot.z, spot.phase, frame.time);
      }
    }
    if (frame.flying) {
      for (const fly of frame.flying) {
        this.coins.push(fly.x, fly.z, -fly.y, fly.spin, fly.scale);
      }
    }
    this.coins.end();
    this.hoops.end();
    this.glints.end();
  }

  dispose(): void {
    this.coins.dispose();
    this.hoops.dispose();
    this.glints.dispose();
    for (const resource of this.owned) resource.dispose();
    this.root.clear();
  }
}
