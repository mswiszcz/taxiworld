import {
  CylinderGeometry,
  Group,
  MeshStandardMaterial,
  TorusGeometry,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { COINS, coinPresent, type CoinGroupView, type CoinSite } from "@taxiworld/shared";
import { coinKey } from "../game/coinPrediction.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { coinTexture } from "./vfx/sprites.ts";

const COIN_RADIUS = 0.62;
const COIN_THICKNESS = 0.14;
const SPIN_RATE = 3.2;
const BOB = 0.12;
const HOOP_TUBE = 0.08;

export interface CoinFrame {
  time: number;
  groups: readonly CoinGroupView[];
  hidden: (key: number) => boolean;
}

function coinGeometry(): BufferGeometry {
  const coin = new CylinderGeometry(COIN_RADIUS, COIN_RADIUS, COIN_THICKNESS, 18, 1);
  coin.rotateX(Math.PI / 2);
  const position = coin.getAttribute("position");
  const uv = coin.getAttribute("uv");
  for (const group of coin.groups.slice(1)) {
    for (let i = group.start; i < group.start + group.count; i++) {
      const vertex = coin.index!.getX(i);
      const facing = Math.sign(position.getZ(vertex));
      const u = 0.5 + (facing * position.getX(vertex)) / (2 * COIN_RADIUS);
      uv.setXY(vertex, u, 0.5 + position.getY(vertex) / (2 * COIN_RADIUS));
    }
  }
  return coin;
}

export class CoinView {
  readonly root = new Group();
  private readonly coins: InstanceLayer;
  private readonly hoops: InstanceLayer;
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];

  constructor(private readonly sites: readonly CoinSite[]) {
    const face = coinTexture();
    const coin = coinGeometry();
    const rim = new MeshStandardMaterial({
      color: "#ffcf3a",
      metalness: 0.7,
      roughness: 0.3,
      emissive: "#ffae00",
      emissiveIntensity: 2.2,
      flatShading: true,
    });
    const faces = new MeshStandardMaterial({
      map: face,
      metalness: 0.55,
      roughness: 0.35,
      emissive: "#ff9d00",
      emissiveMap: face,
      emissiveIntensity: 0.55,
    });
    const hoop = new TorusGeometry(COINS.ringRadius, HOOP_TUBE, 6, 40);
    const glow = new MeshStandardMaterial({
      color: "#ffd23f",
      emissive: "#ffb000",
      emissiveIntensity: 1.9,
      roughness: 0.4,
    });
    this.owned.push(face, coin, rim, faces, hoop, glow);
    this.coins = new InstanceLayer(this.root, coin, [rim, faces, faces], {
      castShadow: true,
      initialCapacity: 64,
    });
    this.hoops = new InstanceLayer(this.root, hoop, glow, {});
  }

  update(frame: CoinFrame): void {
    this.coins.begin();
    this.hoops.begin();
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
      });
      if (shown === 0 || (site.kind !== "ramp" && site.kind !== "bridge")) continue;
      const centre = height / site.coins.length;
      this.hoops.push(site.anchor[0], centre, -site.anchor[1], site.heading + Math.PI / 2);
    }
    this.coins.end();
    this.hoops.end();
  }

  dispose(): void {
    this.coins.dispose();
    this.hoops.dispose();
    for (const resource of this.owned) resource.dispose();
    this.root.clear();
  }
}
