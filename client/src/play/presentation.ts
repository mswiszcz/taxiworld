import type { PerspectiveCamera } from "three";
import type { ChaosOrbKind, ItemId, PassengerKind, Vec2 } from "@taxiworld/shared";
import type { Cue, Sound } from "../audio/sound.ts";
import type { DrivingReactionKind } from "../game/speech.ts";
import {
  ceremonyFrame,
  ceremonyPlan,
  type CeremonyBeat,
  type CeremonyKind,
  type CeremonyPlan,
} from "../game/ceremony.ts";
import { formatMoney } from "../game/format.ts";
import { dropoffBreakdown, fareQuote, type DropoffResult } from "../game/presentation.ts";
import { CameraMoments, type MomentPose } from "../render/cameraMoments.ts";
import { Callouts, dropoffCallout, missionCallout } from "../ui/callouts.ts";
import type { Hud } from "../ui/hud.ts";
import { Chatter, type ChatterCab, type HailTarget, type Viewport } from "./chatter.ts";

const CALLOUT_FADE = 0.85;
const BOARD_CHATTER_DELAY = 0.3;
const COUNTDOWN_KEY = -1;

interface Ceremony {
  plan: CeremonyPlan;
  started: number;
  key: number;
  beat: number;
}

export class Presentation {
  readonly moments = new CameraMoments();
  private readonly callouts = new Callouts();
  private readonly chatter = new Chatter();
  private ceremony: Ceremony | undefined;
  private wasOnShift = false;
  private shifts = 0;
  private countdownBeat = -1;

  constructor(
    hud: Hud,
    private readonly sound: Sound,
    private readonly synced: boolean,
    private readonly onGo: () => void,
  ) {
    hud.layer(this.chatter.root, this.callouts.root, this.callouts.live);
  }

  get ceremonyRunning(): boolean {
    return this.ceremony !== undefined;
  }

  welcome(resumed: boolean): void {
    this.wasOnShift = resumed;
  }

  shift(onShift: boolean, time: number): CeremonyKind | undefined {
    let began: CeremonyKind | undefined;
    if (onShift && !this.wasOnShift && !this.synced) {
      began = this.shifts === 0 ? "first" : "next";
      this.begin(began, time);
    }
    if (!onShift && this.wasOnShift) this.end();
    this.wasOnShift = onShift;
    return began;
  }

  countdown(beat: CeremonyBeat | undefined): void {
    this.callouts.beat(beat, COUNTDOWN_KEY);
    if (beat && beat.index !== this.countdownBeat) this.beat(beat.label, beat.go);
    this.countdownBeat = beat?.index ?? -1;
  }

  inputLocked(time: number): boolean {
    const ceremony = this.ceremony;
    return ceremony ? ceremonyFrame(ceremony.plan, time - ceremony.started).inputLocked : false;
  }

  pickup(
    time: number,
    customerId: number,
    from: Vec2,
    to: Vec2,
    destination: string,
    passenger: PassengerKind,
    landmarkId?: string,
  ): void {
    const quote = fareQuote(from, to, passenger);
    this.callouts.announce(`Pick up! ${formatMoney(quote)} fare to ${destination}`);
    this.chatter.say("board", customerId, time + BOARD_CHATTER_DELAY, landmarkId);
    this.moments.punch(time);
    this.sound.cue("horn");
    this.sound.cue("doorOpen");
  }

  dropoff(time: number, result: DropoffResult, landmarkId?: string): void {
    const breakdown = dropoffBreakdown(result);
    const callout = dropoffCallout(breakdown);
    this.callouts.push(callout, time);
    this.chatter.say(
      "thanks",
      Math.round(result.earned * 100),
      time + callout.seconds * CALLOUT_FADE,
      landmarkId,
    );
    this.moments.punch(time);
    this.sound.cue("kaching");
    this.sound.cue("doorClose");
  }

  power(time: number, item: ItemId, hasPassenger: boolean, seed?: number): void {
    this.chatter.sayPower(item, hasPassenger, time, seed);
  }

  chaosClaimed(time: number, claimedBySelf: boolean, hasPassenger: boolean, seed?: number): void {
    this.chatter.sayChaosClaimed(claimedBySelf, hasPassenger, time, seed);
  }

  chaosStarted(time: number, orb: ChaosOrbKind, hasPassenger: boolean, seed?: number): void {
    this.chatter.sayChaosStarted(orb, hasPassenger, time, seed);
  }

  react(time: number, kind: DrivingReactionKind, hasPassenger: boolean, seed?: number): void {
    this.chatter.react(kind, hasPassenger, time, seed);
  }

  mission(time: number, text: string, reward: number): void {
    this.callouts.push(missionCallout(text, reward), time);
    this.sound.trailBonus();
  }

  cue(cue: Cue): void {
    this.sound.cue(cue);
  }

  camera(camera: PerspectiveCamera, pose: MomentPose, time: number): void {
    const ceremony = this.ceremony;
    const frame = ceremony && ceremonyFrame(ceremony.plan, time - ceremony.started);
    this.moments.apply(camera, pose, frame?.swoop, time);
  }

  overlay(time: number, view: Viewport, cab: ChatterCab | undefined, hail: HailTarget | undefined) {
    this.runCeremony(time);
    this.callouts.update(time);
    this.chatter.update(time, view, cab, hail);
  }

  private beat(_label: string, go: boolean): void {
    if (go) {
      this.sound.cue("go");
      this.onGo();
      return;
    }
    this.sound.cue("beep");
  }

  private begin(kind: CeremonyKind, time: number): void {
    this.shifts += 1;
    this.ceremony = {
      plan: ceremonyPlan(kind, this.moments.reducedMotion),
      started: time,
      key: this.shifts,
      beat: -1,
    };
    this.chatter.hush();
  }

  private end(): void {
    this.ceremony = undefined;
    this.chatter.hush();
    this.callouts.clear();
  }

  private runCeremony(time: number): void {
    const ceremony = this.ceremony;
    if (!ceremony) return;
    const frame = ceremonyFrame(ceremony.plan, time - ceremony.started);
    this.callouts.beat(frame.beat, ceremony.key);
    if (frame.beat && frame.beat.index !== ceremony.beat) {
      ceremony.beat = frame.beat.index;
      this.beat(frame.beat.label, frame.beat.go);
    }
    if (frame.done) {
      this.ceremony = undefined;
      this.callouts.beat(undefined, ceremony.key);
    }
  }
}
