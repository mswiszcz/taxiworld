import type { PerspectiveCamera } from "three";
import { nameFromSeed, type PassengerKind, type Vec2 } from "@taxiworld/shared";
import type { Cue, Sound } from "../audio/sound.ts";
import {
  ceremonyFrame,
  ceremonyPlan,
  type CeremonyBeat,
  type CeremonyKind,
  type CeremonyPlan,
} from "../game/ceremony.ts";
import { dropoffBreakdown, fareQuote, type DropoffResult } from "../game/presentation.ts";
import { passengerLabel, pickupPitch } from "../game/passengerCopy.ts";
import { CameraMoments, type MomentPose } from "../render/cameraMoments.ts";
import { Callouts, dropoffCallout, missionCallout, pickupCallout } from "../ui/callouts.ts";
import type { Hud } from "../ui/hud.ts";
import { Chatter, type ChatterCab, type HailTarget, type Viewport } from "./chatter.ts";

const CALLOUT_FADE = 0.85;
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
    private readonly synced = false,
  ) {
    hud.layer(this.chatter.root, this.callouts.root, this.callouts.live);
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
    if (beat && beat.index !== this.countdownBeat) this.sound.cue(beat.go ? "go" : "beep");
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
    stops: number,
  ): void {
    const pitch = pickupPitch(passenger, stops);
    const passengerLine = pitch
      ? `${passengerLabel(passenger).toUpperCase()}: ${pitch}`
      : undefined;
    const callout = pickupCallout(fareQuote(from, to, passenger), destination, passengerLine);
    this.callouts.push(callout, time);
    this.chatter.say(
      "board",
      customerId,
      time + callout.seconds * CALLOUT_FADE,
      nameFromSeed(customerId),
    );
    this.moments.punch(time);
    this.sound.cue("horn");
  }

  dropoff(time: number, result: DropoffResult, stampLine?: string): void {
    const callout = dropoffCallout(dropoffBreakdown(result), stampLine);
    this.callouts.push(callout, time);
    this.chatter.say(
      "thanks",
      Math.round(result.earned * 100),
      time + callout.seconds * CALLOUT_FADE,
    );
    this.moments.punch(time);
    this.sound.cue("kaching");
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
      this.sound.cue(frame.beat.go ? "go" : "beep");
    }
    if (frame.done) {
      this.ceremony = undefined;
      this.callouts.beat(undefined, ceremony.key);
    }
  }
}
