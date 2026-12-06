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
import {
  coinFaceTextures,
  coinGeometry,
  hoopBulbOffsets,
  hoopGeometry,
  hoopTexture,
} from "./coinViewGeometry.ts";
import { GLINT_SHARE, Glints, glintPhase } from "./vfx/glint.ts";

const SPIN_RATE = 3.2;
const BOB = 0.12;
const GLINT_LIFT = 0.55;
const GLINT_SIDE = 0.25;
const HOOP_GLINT_SALT = 4096;

export interface CoinFrame {
  time: number;
  groups: readonly CoinGroupView[];
  hidden: (key: number) => boolean;
}

export class CoinView {
  readonly root = new Group();
  private readonly coins: InstanceLayer;
  private readonly hoops: InstanceLayer;
  private readonly glints: Glints;
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];

  private readonly bulbs = hoopBulbOffsets();
  private readonly glintShare: number;

  constructor(
    private readonly sites: readonly CoinSite[],
    reducedMotion = false,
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
    this.owned.push(colour, relief, texel, coin, rim, faces, hoop, glow);
    this.coins = new InstanceLayer(this.root, coin, [rim, faces], {
      castShadow: true,
      initialCapacity: 64,
    });
    this.hoops = new InstanceLayer(this.root, hoop, glow, {});
    this.root.add(this.glints.root);
    this.root.userData.warmHidden = true;
  }

  update(frame: CoinFrame): void {
    this.coins.begin();
    this.hoops.begin();
    this.glints.begin();
    for (const group of frame.groups) {
      const site = this.sites[group.site];
      if (!site) continue;
      let shown = 0;
      let height = 0;
      site.coins.forEach((coin, index) => {
        height += coin.z;
        if (!coinPresent(group.mask, index) || frame.hidden(coinKey(site.index, index))) return;
        shown++;
        const phase = site.index * 0.7 + index * 0.45;
        const bob = Math.sin(frame.time * 2.4 + phase) * BOB;
        this.coins.push(coin.x, coin.z + bob, -coin.y, frame.time * SPIN_RATE + phase);
        const glint = glintPhase(site.index, index, this.glintShare);
        if (glint !== undefined) {
          this.glints.push(
            coin.x + GLINT_SIDE,
            coin.z + bob + GLINT_LIFT,
            -coin.y,
            glint,
            frame.time,
          );
        }
      });
      if (shown === 0 || (site.kind !== "ramp" && site.kind !== "bridge")) continue;
      const centre = height / site.coins.length;
      const yaw = site.heading + Math.PI / 2;
      this.hoops.push(site.anchor[0], centre, -site.anchor[1], yaw);
      this.bulbs.forEach(({ right, up }, bulb) => {
        const glint = glintPhase(site.index + HOOP_GLINT_SALT, bulb, this.glintShare * 1.5);
        if (glint === undefined) return;
        this.glints.push(
          site.anchor[0] + right * Math.cos(yaw),
          centre + up,
          -site.anchor[1] - right * Math.sin(yaw),
          glint,
          frame.time,
        );
      });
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
