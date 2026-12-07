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
  COIN_NEAR,
  coinBob,
  coinGlintSpot,
  coinShown,
  coinSpinPhase,
  hasHoop,
  hoopGlintSpots,
  hoopShown,
  type GlintSpot,
} from "./coinViewLayout.ts";
import type { Eye } from "./nearFade.ts";
import { motionTime } from "./markerGeometry.ts";
import type { FxClaim, FxDirector } from "./vfx/fxDirector.ts";
import { GLINT_SHARE, Glints } from "./vfx/glint.ts";

const SPIN_RATE = 3.2;
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export interface CoinFrame {
  time: number;
  groups: readonly CoinGroupView[];
  hidden: (key: number) => boolean;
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
  private claim: FxClaim | undefined;
  private coinCost = 1;
  private share = 1;
  private nearCoins = 0;
  private farCoins = 0;
  private drawnCoins = 0;
  readonly coinTriangles: number;

  constructor(
    private readonly sites: readonly CoinSite[],
    private readonly reducedMotion = false,
    vfx = 1,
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
      emissiveIntensity: 2.6,
      roughness: 0.4,
      flatShading: true,
    });
    this.coinTriangles = coin.getAttribute("position").count / 3;
    this.owned.push(colour, relief, texel, coin, rim, faces, hoop, glow);
    this.coins = new InstanceLayer(this.root, coin, [rim, faces], {
      castShadow: true,
      initialCapacity: 64,
    });
    this.hoops = new InstanceLayer(this.root, hoop, glow, {});
    this.root.add(this.glints.root);
  }

  attach(director: FxDirector): Group {
    this.claim = director.claim("ambient", this.root, "coins");
    this.coinCost = this.coinTriangles * director.shadowFactor;
    return this.claim.gate;
  }

  update(frame: CoinFrame): void {
    if (this.claim) this.fit(this.claim.grant.triangles / this.coinCost);
    this.nearCoins = 0;
    this.farCoins = 0;
    this.drawnCoins = 0;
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
        if (!coinShown(site.index, index, distance, 1)) return;
        const near = distance <= COIN_NEAR;
        if (near) this.nearCoins++;
        else this.farCoins++;
        if (!near && !coinShown(site.index, index, distance, this.share)) return;
        this.drawnCoins++;
        const bob = coinBob(site.index, index, motion);
        const spin = motion * SPIN_RATE + coinSpinPhase(site.index, index);
        this.coins.push(coin.x, coin.z + bob, -coin.y, spin);
        const spot = coinGlintSpot(site, index, motion, this.glintShare, this.spot);
        if (spot) this.glints.push(spot.x, spot.y, spot.z, spot.phase, frame.time);
      });
      if (shown === 0 || !hasHoop(site)) continue;
      if (eye && !hoopShown(Math.hypot(site.anchor[0] - eye.x, -site.anchor[1] - eye.z))) continue;
      const centre = height / site.coins.length;
      this.hoops.push(site.anchor[0], centre, -site.anchor[1], site.heading + Math.PI / 2);
      for (const spot of hoopGlintSpots(site, centre, this.glintShare)) {
        this.glints.push(spot.x, spot.y, spot.z, spot.phase, frame.time);
      }
    }
    this.coins.end();
    this.hoops.end();
    this.glints.end();
    if (this.claim) {
      const missing = this.nearCoins + this.farCoins - this.drawnCoins;
      this.claim.growth = Math.max(1, missing * this.coinCost);
    }
  }

  private fit(grantedCoins: number): void {
    this.share = this.farCoins > 0 ? clamp01((grantedCoins - this.nearCoins) / this.farCoins) : 1;
  }

  dispose(): void {
    this.coins.dispose();
    this.hoops.dispose();
    this.glints.dispose();
    for (const resource of this.owned) resource.dispose();
    this.root.clear();
  }
}
