import { Vector3 } from "three";
import type { CabTier } from "@taxiworld/shared";
import type { Loadout } from "../app/storage.ts";
import { DEFAULT_LOOK, type CabLook } from "../game/cabLook.ts";
import type { Pose } from "../net/interpolation.ts";
import { toScene } from "../render/coords.ts";
import { emptyGround, wheelGround, type HeightAt } from "../render/groundTilt.ts";
import { buildCar, type CarFrame, type CarRig, type SeatedDriver } from "../render/models/car.ts";
import { cabFigureDetail, projectedHeight, SEATED_HEIGHT } from "../render/persona/detail.ts";
import type { Stage } from "../render/stage.ts";
import { applySharedStaticShadow } from "../render/staticShadow.ts";
import type { LevelScene } from "./levelScene.ts";

export type CabMotion = Omit<CarFrame, "heading" | "z" | "ground">;

export class OwnCab {
  private current: CarRig;
  private currentTier: CabTier = "plain";
  private currentLook: CabLook;
  private driverDetail: "full" | "cab" = "cab";
  private readonly driverAt = new Vector3();
  private readonly ground = emptyGround();
  private groundAbove = 0;
  private readonly groundBelow: HeightAt = (x, y) =>
    this.scene.cityView.drawn.height(x, y, this.groundAbove);

  constructor(
    private readonly scene: LevelScene,
    private readonly loadout: Loadout,
    private readonly seated: () => SeatedDriver,
    look: CabLook = DEFAULT_LOOK,
  ) {
    this.currentLook = look;
    this.current = this.build(false);
  }

  get rig(): CarRig {
    return this.current;
  }

  get tier(): CabTier {
    return this.currentTier;
  }

  get look(): CabLook {
    return this.currentLook;
  }

  rebuild(tier: CabTier, look: CabLook = this.currentLook): void {
    const visible = this.current.root.visible;
    this.scene.camera.dispose();
    this.scene.dynamic.remove(this.current.root);
    this.current.dispose();
    this.currentTier = tier;
    this.currentLook = look;
    this.current = this.build(visible);
  }

  place(pose: Pose, dt: number, motion: CabMotion, spin = 0, scaleXZ = 1, scaleY = scaleXZ): void {
    const rig = this.current;
    toScene(pose.x, pose.y, pose.z, rig.root.position);
    rig.root.rotation.y = pose.heading + spin;
    rig.root.scale.set(scaleXZ, scaleY, scaleXZ);
    this.groundAbove = pose.z;
    rig.update(dt, {
      ...motion,
      heading: pose.heading,
      z: pose.z,
      ground: wheelGround(
        this.groundBelow,
        pose.x,
        pose.y,
        pose.z,
        rig.root.rotation.y,
        rig.axles,
        this.ground,
      ),
    });
    rig.body.updateWorldMatrix(true, false);
  }

  drawnPose(pose: Pose): Pose {
    return { ...pose, z: pose.z - this.scene.cityView.drawn.drop(pose.x, pose.y, pose.z) };
  }

  detailDriver(stage: Stage): void {
    const figure = this.current.driver;
    if (!figure) return;
    const distance = figure.root.getWorldPosition(this.driverAt).distanceTo(stage.camera.position);
    const pixels = projectedHeight(distance, stage.camera.fov, stage.height, SEATED_HEIGHT);
    const detail = cabFigureDetail(pixels, this.driverDetail);
    if (detail === this.driverDetail) return;
    this.driverDetail = detail;
    void figure.setDetail(detail);
  }

  dispose(): void {
    this.scene.dynamic.remove(this.current.root);
    this.current.dispose();
  }

  private build(visible: boolean): CarRig {
    const rig = buildCar(this.loadout.car, this.seated(), this.currentTier, this.currentLook);
    applySharedStaticShadow(rig.root);
    this.scene.effects.setCab(this.loadout.car, this.currentLook.parts.exhaust);
    this.driverDetail = "cab";
    rig.root.visible = visible;
    this.scene.dynamic.add(rig.root);
    return rig;
  }
}
