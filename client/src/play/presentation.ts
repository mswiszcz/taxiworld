import { Vector3, type PerspectiveCamera } from "three";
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
import { SpeechPicker, hailShown, type SpeechMoment } from "../game/speech.ts";
import { CameraMoments, type MomentPose } from "../render/cameraMoments.ts";
import { toScene } from "../render/coords.ts";
import { Callouts, dropoffCallout, missionCallout, pickupCallout } from "../ui/callouts.ts";
import type { Hud } from "../ui/hud.ts";
import { SpeechBubbles, type BubbleState } from "../ui/speechBubbles.ts";

const RIDER_SECONDS = 1.9;
const CALLOUT_FADE = 0.85;
const HAIL_RANGE = 90;
const BUBBLE_HEIGHT = 3;
const CAB_BUBBLE_HEIGHT = 1.9;
const CAB_BUBBLE_SIDE = 1.3;
const COUNTDOWN_KEY = -1;

interface Ceremony {
  plan: CeremonyPlan;
  started: number;
  key: number;
  beat: number;
}

interface RiderLine {
  text: string;
  from: number;
  until: number;
}

export interface HailTarget {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface Viewport {
  camera: PerspectiveCamera;
  width: number;
  height: number;
}

export class Presentation {
  readonly moments = new CameraMoments();
  private readonly callouts = new Callouts();
  private readonly bubbles = new SpeechBubbles();
  private readonly speech = new SpeechPicker();
  private readonly hails = new Map<number, string>();
  private readonly projected = new Vector3();
  private ceremony: Ceremony | undefined;
  private rider: RiderLine | undefined;
  private wasOnShift = false;
  private shifts = 0;
  private countdownBeat = -1;

  constructor(
    hud: Hud,
    private readonly sound: Sound,
    private readonly synced = false,
  ) {
    hud.layer(this.bubbles.root, this.callouts.root, this.callouts.live);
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
    this.say("board", customerId, time + callout.seconds * CALLOUT_FADE, nameFromSeed(customerId));
    this.moments.punch(time);
    this.sound.cue("horn");
  }

  dropoff(time: number, result: DropoffResult, stampLine?: string): void {
    const callout = dropoffCallout(dropoffBreakdown(result), stampLine);
    this.callouts.push(callout, time);
    this.say("thanks", Math.round(result.earned * 100), time + callout.seconds * CALLOUT_FADE);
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

  overlay(time: number, view: Viewport, cab: MomentPose | undefined, hail: HailTarget | undefined) {
    this.runCeremony(time);
    this.callouts.update(time);
    const bubbles: BubbleState[] = [];
    if (cab && this.rider && time >= this.rider.from && time < this.rider.until) {
      const x = cab.x + Math.sin(cab.heading) * CAB_BUBBLE_SIDE;
      const y = cab.y - Math.cos(cab.heading) * CAB_BUBBLE_SIDE;
      this.bubble(bubbles, "rider", this.rider.text, x, y, cab.z + CAB_BUBBLE_HEIGHT, view);
    }
    if (hail && cab && Math.hypot(hail.x - cab.x, hail.y - cab.y) < HAIL_RANGE) {
      if (hailShown(time, hail.id)) {
        const text = this.hailLine(hail.id);
        this.bubble(bubbles, "hail", text, hail.x, hail.y, hail.z + BUBBLE_HEIGHT, view, hail.id);
      }
    }
    this.bubbles.update(bubbles);
  }

  private begin(kind: CeremonyKind, time: number): void {
    this.shifts += 1;
    this.ceremony = {
      plan: ceremonyPlan(kind, this.moments.reducedMotion),
      started: time,
      key: this.shifts,
      beat: -1,
    };
    this.rider = undefined;
  }

  private end(): void {
    this.ceremony = undefined;
    this.rider = undefined;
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

  private say(moment: SpeechMoment, speaker: number, from: number, name?: string): void {
    const line = this.speech.line(moment, speaker);
    this.rider = {
      text: name ? `${name}: ${line}` : line,
      from,
      until: from + RIDER_SECONDS,
    };
  }

  private hailLine(id: number): string {
    let line = this.hails.get(id);
    if (!line) {
      line = this.speech.line("hail", id);
      this.hails.clear();
      this.hails.set(id, line);
    }
    return line;
  }

  private bubble(
    out: BubbleState[],
    tone: BubbleState["tone"],
    text: string,
    x: number,
    y: number,
    z: number,
    view: Viewport,
    id = 0,
  ): void {
    toScene(x, y, z, this.projected);
    const distance = this.projected.distanceTo(view.camera.position);
    this.projected.project(view.camera);
    if (this.projected.z > 1 || Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1) {
      return;
    }
    out.push({
      key: `${tone}:${id}`,
      text,
      tone,
      x: ((this.projected.x + 1) / 2) * view.width,
      y: ((1 - this.projected.y) / 2) * view.height,
      scale: Math.min(1.1, Math.max(0.8, 1.3 - distance / 90)),
    });
  }
}
