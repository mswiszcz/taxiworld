import type { QuickChatId } from "@taxiworld/shared";
import type { CarId } from "../../../shared/src/roster.ts";
import type { HornVariant } from "../game/cabLook.ts";
import type { ComboAudioTier } from "../game/tipStack.ts";
import { Gearbox } from "./gearbox.ts";
import { audioEngine, type AudioBuses, type AudioEngine } from "./audioEngine.ts";
import { bark } from "./bark.ts";
import { dbToGain, mixStore, type MixStore } from "./mix.ts";
import type { SoundId } from "./mixFile.ts";
import {
  clipGain,
  COMBO_TIER_SFX,
  EMOTE_SFX,
  ENGINE_LOOPS,
  HORN_SFX,
  NITRO_BURN_LOOP,
  SCREECH_LOOP,
  SFX,
  sfxBank,
  WET_SPRAY_LOOP,
  WIND_RUSH_LOOP,
  type LoopClip,
  type SfxBank,
  type SfxClip,
  type SfxId,
} from "./sfx.ts";
import type { SpatialCue } from "./spatial.ts";

const ENGINE_GAIN = 0.055;
const SCREECH_GAIN = 0.07;
const COIN_STEP = 1.06;
const COIN_STEPS = 8;
const IMPACT_PITCH_SPREAD = 0.16;
const CRUNCH_PITCH_SPREAD = 0.3;
const IMPACT_DULLEST = 0.4;
const ENGINE_IDLE_RPM = 820;
const ENGINE_REDLINE_RPM = 4200;
const AIRBORNE_REV = 1.12;
const BURBLE_COOLDOWN_S = 0.65;
const BOV_COOLDOWN_S = 0.45;
const NITRO_EMPTY_COOLDOWN_S = 0.45;
const TRAFFIC_HONK_COOLDOWN_S = 1.4;
const COUNTDOWN_PIP_WINDOW_S = 1.8;
const COUNTDOWN_PIP_FREQS = [523.25, 587.33, 659.25] as const;
const WIND_START_RATIO = 0.55;
const LANDING_WIND_MUTE_S = 0.45;

interface CarEngineProfile {
  pitch: number;
  growl: number;
  brightness: number;
  popLevel: number;
  electric: boolean;
}

const CAR_ENGINES: Record<CarId, CarEngineProfile> = {
  cabbie: { pitch: 1.0, growl: 0.55, brightness: 1.0, popLevel: 0.55, electric: false },
  roadster: { pitch: 1.2, growl: 0.75, brightness: 1.25, popLevel: 0.85, electric: false },
  cruiser: { pitch: 1.05, growl: 0.58, brightness: 1.05, popLevel: 0.58, electric: false },
  hatch: { pitch: 1.32, growl: 0.65, brightness: 1.15, popLevel: 0.7, electric: false },
  tuktuk: { pitch: 1.62, growl: 0.8, brightness: 1.3, popLevel: 0.45, electric: false },
  icecream: { pitch: 0.88, growl: 0.5, brightness: 0.85, popLevel: 0.4, electric: false },
  cabrio: { pitch: 1.15, growl: 0.68, brightness: 1.2, popLevel: 0.75, electric: false },
  limo: { pitch: 0.82, growl: 0.45, brightness: 0.85, popLevel: 0.35, electric: false },
  pickup: { pitch: 0.68, growl: 0.85, brightness: 0.95, popLevel: 1.0, electric: false },
  float: { pitch: 0.95, growl: 0, brightness: 0.9, popLevel: 0, electric: true },
  cart: { pitch: 1.48, growl: 0.16, brightness: 1.0, popLevel: 0, electric: true },
  ecar: { pitch: 1.15, growl: 0, brightness: 1.15, popLevel: 0, electric: true },
};

const FALLBACK_LEVEL: Partial<Record<SoundId, number>> = {
  engine: -28,
  screech: -25,
  thud: -22,
  wall: -16,
  bump: -18,
  splash: -18,
  spin: -23,
  glass: -16,
  wood: -16,
  metal: -16,
  foliage: -26,
  coin: -24,
  trailBonus: -22,
  whoosh: -24,
  closeShave: -22,
  turboBov: -22,
  nitroEmpty: -22,
  trafficHonk: -21,
  comboTier: -20,
  comboBreak: -21,
  slam: -19,
  poach: -20,
  pinball: -20,
  electricZap: -20,
  emote: -20,
  horn: -20,
  kaching: -20,
  click: -26,
  tick: -28,
  bark: -24,
  lastFare: -21,
  slipstream: -20,
};

interface HornVoice {
  wave: OscillatorType;
  notes: readonly (readonly [frequency: number, level: number])[];
  beats: readonly (readonly [start: number, seconds: number, pitch: number])[];
  cutoff: number;
  bend: number;
}

const HORNS: Record<HornVariant, HornVoice> = {
  classic: {
    wave: "square",
    notes: [
      [392, 0.09],
      [494, 0.07],
    ],
    beats: [
      [0, 0.12, 1],
      [0.17, 0.3, 1],
    ],
    cutoff: 1800,
    bend: 1,
  },
  bugle: {
    wave: "sawtooth",
    notes: [
      [523, 0.08],
      [1046, 0.02],
    ],
    beats: [
      [0, 0.1, 1],
      [0.12, 0.1, 1.26],
      [0.24, 0.38, 1.5],
    ],
    cutoff: 2400,
    bend: 1,
  },
  duck: {
    wave: "sawtooth",
    notes: [
      [640, 0.08],
      [960, 0.03],
    ],
    beats: [
      [0, 0.1, 1],
      [0.15, 0.14, 1],
    ],
    cutoff: 1500,
    bend: 0.6,
  },
  bus: {
    wave: "square",
    notes: [
      [220, 0.1],
      [277, 0.08],
    ],
    beats: [[0, 0.6, 1]],
    cutoff: 1100,
    bend: 1,
  },
  foghorn: {
    wave: "sawtooth",
    notes: [
      [73, 0.16],
      [110, 0.06],
    ],
    beats: [[0, 1.1, 1]],
    cutoff: 420,
    bend: 0.94,
  },
  chime: {
    wave: "triangle",
    notes: [
      [1047, 0.07],
      [3141, 0.015],
    ],
    beats: [
      [0, 0.14, 1],
      [0.15, 0.14, 1.26],
      [0.3, 0.14, 1.12],
      [0.45, 0.14, 1.5],
      [0.6, 0.14, 1.33],
      [0.75, 0.32, 1.68],
    ],
    cutoff: 6000,
    bend: 1,
  },
  tuk: {
    wave: "square",
    notes: [
      [1180, 0.06],
      [1770, 0.025],
    ],
    beats: [
      [0, 0.07, 1],
      [0.11, 0.07, 1],
    ],
    cutoff: 2600,
    bend: 1,
  },
};

export type CrunchKind = "wood" | "glass" | "metal" | "foliage";

export type ImpactKind = "wall" | "bump" | "splash" | "spin";

export type Cue =
  | "whoosh"
  | "horn"
  | "kaching"
  | "click"
  | "beep"
  | "go"
  | "tick"
  | "slam"
  | "fail"
  | "doorOpen"
  | "doorClose"
  | "lastFare";

export interface EngineState {
  speedRatio: number;
  throttle: number;
  drifting: boolean;
  airborne: boolean;
  boosting?: boolean;
  slip?: number;
  wetness?: number;
  draftCharge?: number;
  slingshot?: boolean;
}

/** Computes continuous tyre-screech intensity [0, 1] from braking, handbrake, and sideways slip. */
export function screechIntensity(
  vx: number,
  vy: number,
  heading: number,
  speedRatio: number,
  airborne: boolean,
  handbrake: boolean,
  throttle = 0,
): number {
  if (airborne) return 0;
  const speed = Math.hypot(vx, vy);
  if (speed < 5) return 0;
  const forward = vx * Math.cos(heading) + vy * Math.sin(heading);
  const lateral = Math.abs(-vx * Math.sin(heading) + vy * Math.cos(heading));
  const braking = (throttle < -0.2 && forward > 5) || (throttle > 0.2 && forward < -4);
  const brakeScreech = braking
    ? Math.min(1, Math.abs(throttle) * Math.min(1, speed / 18)) * 0.85
    : 0;
  const handbrakeScreech =
    handbrake && speed > 6
      ? Math.min(1, ((speed - 6) / 14) * 0.75 + Math.max(0, (lateral - 3) / 12) * 0.35)
      : 0;
  let cornerScreech = 0;
  if (speedRatio >= 0.25 && speed >= 8) {
    const slipRatio = lateral / speed;
    if (slipRatio >= 0.32 && lateral >= 9.5) {
      const excessSlip = Math.min(1, (slipRatio - 0.32) / 0.35);
      const excessLat = Math.min(1, (lateral - 9.5) / 10);
      cornerScreech = Math.min(
        1,
        (excessSlip * 0.6 + excessLat * 0.4) * Math.min(1, speedRatio * 1.2),
      );
    }
  }
  return Math.min(1, Math.max(brakeScreech, handbrakeScreech, cornerScreech));
}

export interface EngineVoice {
  weight: number;
  rate: number;
}

export function engineMix(rpm: number, loops: readonly { rpm: number }[]): EngineVoice[] {
  const above = loops.findIndex((loop) => loop.rpm >= rpm);
  const high = above === -1 ? loops.length - 1 : above;
  const low = above === -1 ? high : Math.max(0, above - 1);
  const span = loops[high]!.rpm - loops[low]!.rpm;
  const fade = span > 0 ? ((rpm - loops[low]!.rpm) / span) * (Math.PI / 2) : 0;
  return loops.map((loop, i) => ({
    rate: rpm / loop.rpm,
    weight: i === low ? Math.cos(fade) : i === high ? Math.sin(fade) : 0,
  }));
}

interface EngineLoopVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  filter?: BiquadFilterNode;
}

export class Sound {
  private buses: AudioBuses | undefined;
  private noise: AudioBuffer | undefined;
  private engineLow: OscillatorNode | undefined;
  private engineHigh: OscillatorNode | undefined;
  private engineHighGain: GainNode | undefined;
  private engineSynthGain: GainNode | undefined;
  private engineFilter: BiquadFilterNode | undefined;
  private enginePresence: BiquadFilterNode | undefined;
  private engineDrive: WaveShaperNode | undefined;
  private engineGain: GainNode | undefined;
  private screechGain: GainNode | undefined;
  private screechFilter: BiquadFilterNode | undefined;
  private screech: AudioBufferSourceNode | undefined;
  private screechLoop: EngineLoopVoice | undefined;
  private nitroBurnLoop: EngineLoopVoice | undefined;
  private windRushLoop: EngineLoopVoice | undefined;
  private wetSprayLoop: EngineLoopVoice | undefined;
  private comboTierVoice: EngineLoopVoice | undefined;
  private engineLoops: EngineLoopVoice[] | undefined;
  private slipstreamOsc1: OscillatorNode | undefined;
  private slipstreamOsc2: OscillatorNode | undefined;
  private slipstreamOsc2Gain: GainNode | undefined;
  private slipstreamFilter: BiquadFilterNode | undefined;
  private slipstreamGain: GainNode | undefined;
  private readonly gearbox = new Gearbox();
  private carId: CarId = "cabbie";
  private lastThrottle = 0;
  private lastBurbleAt = 0;
  private wasBoosting = false;
  private wasAirborne = false;
  private windMuteUntil = -Infinity;
  private lastBovAt = -Infinity;
  private lastNitroEmptyAt = -Infinity;
  private lastTrafficHonkAt = -Infinity;
  private countdownStep = 0;
  private lastBeepAt = -Infinity;
  private hornVariant: HornVariant = "classic";
  private readonly stopWaiting: () => void;

  constructor(
    private readonly engine: AudioEngine = audioEngine,
    private readonly bank: SfxBank = sfxBank,
    private readonly mix: MixStore = mixStore,
  ) {
    bank.warm();
    this.stopWaiting = engine.onReady((buses) => this.build(buses));
  }

  setHorn(variant: HornVariant): void {
    this.hornVariant = variant;
  }

  /** Plays a one-off horn salute in the requested variant without overwriting the own cab's horn. */
  playHorn(variant: HornVariant): void {
    const context = this.buses?.context;
    if (!context) return;
    const recorded = this.clipPool(HORN_SFX[variant], "horn")?.duration;
    this.engine.duckMusic(Math.max(0.6, recorded ?? this.horn(context.currentTime, variant)));
  }

  /** Selects the active cab's engine voice profile and resets shift state. */
  setCar(carId: CarId): void {
    this.carId = carId;
    this.gearbox.reset();
    this.lastThrottle = 0;
    this.wasBoosting = false;
    this.wasAirborne = false;
    this.windMuteUntil = -Infinity;
  }

  drive(state: EngineState): void {
    const context = this.buses?.context;
    if (!context || !this.engineGain) return;
    const now = context.currentTime;
    const ratio = Math.min(1.2, Math.max(0, state.speedRatio));
    this.driveEngine(state, ratio, now);
    const screech = this.driveScreech(state, ratio, now);
    this.driveNitroBurn(state, ratio, now);
    this.driveWind(state, ratio, now);
    this.driveWetSpray(state, ratio, screech, now);
    this.driveSlipstream(state, now);
  }

  private driveEngine(state: EngineState, ratio: number, now: number): void {
    const profile = CAR_ENGINES[this.carId];
    const loops = this.engineLoops ?? this.startEngineLoops();
    if (profile.electric) {
      if (loops) {
        for (const voice of loops) voice.gain.gain.setTargetAtTime(0, now, 0.04);
      }
      if (this.engineLow && this.engineHigh) {
        this.engineLow.type = "sine";
        this.engineHigh.type = "triangle";
        const freq =
          (115 + Math.min(1.2, ratio) * 525 * profile.pitch) * (state.boosting ? 1.3 : 1);
        this.engineLow.frequency.setTargetAtTime(freq, now, 0.05);
        this.engineHigh.frequency.setTargetAtTime(freq * 2.01, now, 0.05);
      }
      this.engineFilter?.frequency.setTargetAtTime(2600 * profile.brightness, now, 0.08);
      this.enginePresence?.gain.setTargetAtTime(0, now, 0.08);
      const whine =
        ENGINE_GAIN *
        0.6 *
        this.synthGain("engine") *
        (0.04 + ratio * 0.85 + (state.boosting ? 0.35 : 0));
      this.engineSynthGain?.gain.setTargetAtTime(whine, now, 0.05);
      this.engineGain?.gain.setTargetAtTime(1, now, 0.06);
      this.lastThrottle = state.throttle;
      return;
    }

    const note = this.gearbox.update(ratio, state.airborne ? 1 : state.throttle);
    const drifting = state.slip !== undefined ? state.slip > 0.1 : state.drifting;
    const rev =
      (state.airborne ? AIRBORNE_REV : 1) *
      (state.boosting ? 1.14 : 1) *
      (drifting && !state.airborne ? 1.09 : 1);
    const glide = note.shifted ? 0.02 : 0.06;
    const throttleLoad = Math.min(1, Math.max(0, state.throttle) + (state.boosting ? 0.35 : 0));

    if (loops) {
      const rpm = (ENGINE_IDLE_RPM + (ENGINE_REDLINE_RPM - ENGINE_IDLE_RPM) * note.rpm) * rev;
      engineMix(rpm, ENGINE_LOOPS).forEach(({ weight, rate }, i) => {
        const voice = loops[i]!;
        voice.source.playbackRate.setTargetAtTime(rate * profile.pitch, now, glide);
        voice.gain.gain.setTargetAtTime(weight * this.engineLoopGain(i) * 0.65, now, glide);
      });
    }
    if (this.engineLow && this.engineHigh) {
      this.engineLow.type = "sawtooth";
      this.engineHigh.type = "triangle";
      const frequency = note.frequency * rev * profile.pitch;
      this.engineLow.frequency.setTargetAtTime(frequency, now, glide);
      this.engineHigh.frequency.setTargetAtTime(frequency * 1.503, now, glide);
    }
    const growl = loops
      ? ENGINE_GAIN * 0.55 * profile.growl * (0.28 + 0.72 * throttleLoad) * this.synthGain("engine")
      : ENGINE_GAIN * this.synthGain("engine");
    this.engineSynthGain?.gain.setTargetAtTime(growl, now, 0.06);

    const cutoff = Math.min(
      4200,
      Math.max(
        220,
        (260 + note.rpm * 950 + throttleLoad * 720 + (state.boosting ? 900 : 0)) *
          profile.brightness,
      ),
    );
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.enginePresence?.frequency.setTargetAtTime(
      (150 + note.rpm * 340) * profile.pitch,
      now,
      0.06,
    );
    this.enginePresence?.gain.setTargetAtTime(
      1.5 + throttleLoad * 4.5 + (state.boosting ? 2 : 0),
      now,
      0.06,
    );

    const level =
      (0.38 + 0.62 * throttleLoad) * (0.62 + note.rpm * 0.55) * (state.boosting ? 1.15 : 1);
    if (note.shifted === 1 && state.throttle > 0) {
      // Brief torque cut on upshift before the next gear bites.
      this.engineGain?.gain.setTargetAtTime(level * 0.35, now, 0.012);
      this.engineGain?.gain.setTargetAtTime(level, now + 0.055, 0.04);
      this.shiftPop(now, profile.popLevel);
    } else {
      this.engineGain?.gain.setTargetAtTime(level, now, 0.08);
    }

    const lifted = this.lastThrottle > 0.45 && state.throttle <= 0.05 && note.rpm > 0.52;
    const downshifted = note.shifted === -1 && state.throttle <= 0.1;
    if (
      (lifted || downshifted) &&
      now - this.lastBurbleAt > BURBLE_COOLDOWN_S &&
      profile.popLevel > 0
    ) {
      this.lastBurbleAt = now;
      this.clipPool(
        SFX.exhaustBurble,
        "engine",
        profile.popLevel * 0.9,
        0.92 + Math.random() * 0.16,
      );
    }
    this.lastThrottle = state.throttle;
  }

  private driveScreech(state: EngineState, ratio: number, now: number): number {
    const screech = state.airborne
      ? 0
      : state.slip !== undefined
        ? Math.min(1, Math.max(0, state.slip))
        : state.drifting
          ? Math.min(1, ratio * 1.2)
          : 0;
    const screechLoop = this.screechLoop ?? this.startScreechLoop();
    if (screechLoop && SCREECH_LOOP) {
      const level = clipGain(SCREECH_LOOP, this.mix.levels.sfx.screech, this.trim) * screech;
      screechLoop.gain.gain.setTargetAtTime(level, now, screech > 0 ? 0.06 : 0.12);
      screechLoop.source.playbackRate.setTargetAtTime(0.9 + ratio * 0.25, now, 0.08);
    } else {
      const screechLevel = SCREECH_GAIN * this.synthGain("screech") * screech;
      this.screechGain?.gain.setTargetAtTime(screechLevel, now, screech > 0 ? 0.06 : 0.12);
      this.screechFilter?.frequency.setTargetAtTime(1700 + ratio * 900, now, 0.1);
    }
    return screech;
  }

  private driveNitroBurn(state: EngineState, ratio: number, now: number): void {
    const boosting = Boolean(state.boosting);
    const loop = this.nitroBurnLoop ?? this.startNitroBurnLoop();
    if (loop && NITRO_BURN_LOOP) {
      const target = boosting
        ? clipGain(NITRO_BURN_LOOP, this.mix.levels.sfx.nitroBurn, this.trim) *
          (0.72 + Math.min(1, ratio) * 0.35)
        : 0;
      loop.gain.gain.setTargetAtTime(target, now, boosting ? 0.05 : 0.09);
      loop.source.playbackRate.setTargetAtTime(0.9 + ratio * 0.28, now, 0.06);
      loop.filter?.frequency.setTargetAtTime(1600 + ratio * 3400, now, 0.06);
    }
    if (this.wasBoosting && !boosting && ratio > 0.2 && now - this.lastBovAt >= BOV_COOLDOWN_S) {
      this.lastBovAt = now;
      this.turboBov();
    }
    this.wasBoosting = boosting;
  }

  private driveWind(state: EngineState, ratio: number, now: number): void {
    const landed = this.wasAirborne && !state.airborne;
    this.wasAirborne = state.airborne;
    if (landed) this.muteWind(now, LANDING_WIND_MUTE_S);

    const loop = this.windRushLoop ?? this.startWindRushLoop();
    if (!loop || !WIND_RUSH_LOOP) return;
    if (!state.airborne && now < this.windMuteUntil) {
      loop.gain.gain.setTargetAtTime(0, now, 0.025);
      return;
    }
    const speedWind =
      ratio > WIND_START_RATIO ? ((ratio - WIND_START_RATIO) / (1.2 - WIND_START_RATIO)) ** 1.4 : 0;
    const draftWind = Math.min(1, Math.max(0, state.draftCharge ?? 0)) * 0.25;
    const slingshotWind = state.slingshot ? 0.2 : 0;
    const raw = state.airborne
      ? Math.max(speedWind, 0.65 + Math.min(1, ratio) * 0.35)
      : speedWind * (state.boosting ? 1.25 : 1) + draftWind + slingshotWind;
    const wind = Math.min(1, Math.max(0, raw));
    const target = clipGain(WIND_RUSH_LOOP, this.mix.levels.sfx.wind, this.trim) * wind;
    loop.gain.gain.setTargetAtTime(target, now, wind > 0 ? 0.1 : 0.14);
    loop.source.playbackRate.setTargetAtTime(
      0.85 + ratio * 0.35 + (state.airborne ? 0.12 : 0),
      now,
      0.1,
    );
  }

  private muteWind(now: number, seconds: number): void {
    this.windMuteUntil = Math.max(this.windMuteUntil, now + seconds);
    const loop = this.windRushLoop;
    if (!loop) return;
    loop.gain.gain.cancelScheduledValues(now);
    loop.gain.gain.setTargetAtTime(0, now, 0.025);
  }

  private driveWetSpray(state: EngineState, ratio: number, screech: number, now: number): void {
    const loop = this.wetSprayLoop ?? this.startWetSprayLoop();
    if (!loop || !WET_SPRAY_LOOP) return;
    const wetness = Math.min(1, Math.max(0, state.wetness ?? 0));
    const speedFactor = !state.airborne && ratio > 0.08 ? Math.min(1, (ratio - 0.08) / 0.72) : 0;
    const spray = wetness > 0.01 ? Math.min(1, wetness * speedFactor * (1 + screech * 0.45)) : 0;
    const target = clipGain(WET_SPRAY_LOOP, this.mix.levels.sfx.wetSpray, this.trim) * spray;
    loop.gain.gain.setTargetAtTime(target, now, spray > 0 ? 0.09 : 0.14);
    loop.source.playbackRate.setTargetAtTime(0.88 + ratio * 0.32, now, 0.1);
  }

  private ensureSlipstreamNodes(): boolean {
    if (this.slipstreamGain) return true;
    const buses = this.buses;
    if (!buses) return false;
    const { context, sfx } = buses;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 550;
    filter.Q.value = 2.2;
    const gain = context.createGain();
    gain.gain.value = 0;
    const osc1 = context.createOscillator();
    osc1.type = "sine";
    osc1.frequency.value = 220;
    const osc2 = context.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.value = 440;
    const osc2Gain = context.createGain();
    osc2Gain.gain.value = 0.35;
    osc1.connect(filter);
    osc2.connect(osc2Gain).connect(filter);
    filter.connect(gain).connect(sfx);
    osc1.start();
    osc2.start();
    this.slipstreamOsc1 = osc1;
    this.slipstreamOsc2 = osc2;
    this.slipstreamOsc2Gain = osc2Gain;
    this.slipstreamFilter = filter;
    this.slipstreamGain = gain;
    return true;
  }

  private driveSlipstream(state: EngineState, now: number): void {
    const charge = Math.min(1, Math.max(0, state.draftCharge ?? 0));
    if (charge <= 0.01) {
      this.slipstreamGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    if (!this.ensureSlipstreamNodes()) return;
    const f1 = 220 + charge * 440;
    this.slipstreamOsc1!.frequency.setTargetAtTime(f1, now, 0.05);
    this.slipstreamOsc2!.frequency.setTargetAtTime(f1 * 2, now, 0.05);
    this.slipstreamFilter!.frequency.setTargetAtTime(550 + charge * 2250, now, 0.05);
    const level = (0.045 + charge * 0.085) * this.synthGain("slipstream");
    this.slipstreamGain!.gain.setTargetAtTime(level, now, 0.045);
  }

  /** Plays a crisp supersonic whoosh + rising fifth chime on Slingshot launch. */
  slingshot(): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const out = this.out("slipstream");
    this.sweep(now, 0.48, 0.28, 400, 3600, out);
    this.tone("triangle", 523.25, now, 0.14, 0.14, out);
    this.tone("triangle", 783.99, now + 0.06, 0.22, 0.16, out);
    const punch = this.tone("sine", 150, now, 0.16, 0.18, out);
    punch.frequency.exponentialRampToValueAtTime(65, now + 0.16);
  }

  thud(strength: number): void {
    const context = this.buses?.context;
    if (!context) return;
    this.muteWind(context.currentTime, LANDING_WIND_MUTE_S);
    const level = Math.min(1, 0.35 + Math.max(0, strength) * 0.65);
    const pitch = 1 + (Math.random() - 0.5) * 0.12;
    if (this.clip("thud", level, pitch)) return;
    this.thudVoice(context.currentTime, strength, this.out("thud"));
  }

  cue(cue: Cue): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    switch (cue) {
      case "whoosh":
        if (!this.clip("whoosh")) this.sweep(now, 0.5, 0.3, 350, 2600, this.out("whoosh"));
        return;
      case "horn":
        this.playHorn(this.hornVariant);
        return;
      case "kaching":
        if (!this.clip("kaching")) this.kaching(now);
        this.engine.duckMusic(1);
        return;
      case "click":
        if (!this.clip("click")) this.tone("square", 1250, now, 0.035, 0.05, this.out("click"));
        return;
      case "beep": {
        const step =
          now - this.lastBeepAt <= COUNTDOWN_PIP_WINDOW_S
            ? Math.min(COUNTDOWN_PIP_FREQS.length - 1, this.countdownStep + 1)
            : 0;
        this.countdownStep = step;
        this.lastBeepAt = now;
        const freq = COUNTDOWN_PIP_FREQS[step]!;
        const out = this.out("beep");
        this.tone("triangle", freq, now, 0.14, 0.3, out);
        this.tone("sine", freq * 2, now, 0.11, 0.13, out);
        this.burst(now, 0.025, 0.09, "bandpass", 3200, out);
        return;
      }
      case "go": {
        this.countdownStep = 0;
        this.lastBeepAt = -Infinity;
        const out = this.out("go");
        const notes = [523.25, 659.25, 783.99, 1046.5] as const;
        notes.forEach((freq, idx) => {
          const target = idx < 2 ? this.lowpass(3400, 1200, now, 0.42, out) : out;
          this.tone(
            idx < 2 ? "sawtooth" : "triangle",
            freq,
            now + idx * 0.012,
            0.42,
            idx < 2 ? 0.12 : 0.19,
            target,
          );
        });
        const punch = this.tone("sine", 165, now, 0.18, 0.3, out);
        punch.frequency.exponentialRampToValueAtTime(58, now + 0.18);
        this.burst(now, 0.06, 0.14, "bandpass", 4200, out);
        this.engine.duckMusic(0.5);
        return;
      }
      case "lastFare": {
        if (!this.clip("lastFare")) {
          const out = this.out("lastFare");
          this.tone("sine", 1175, now, 0.48, 0.18, out);
          this.tone("sine", 2350, now, 0.32, 0.09, out);
        }
        return;
      }
      case "tick":
        if (!this.clip("tick")) this.tone("square", 1800, now, 0.025, 0.035, this.out("tick"));
        return;
      case "slam": {
        if (!this.clip("slam")) {
          const out = this.out("slam");
          this.thudVoice(now, 1, out);
          this.burst(now + 0.02, 0.7, 0.18, "highpass", 5000, out);
        }
        this.engine.duckMusic(0.8);
        return;
      }
      case "fail": {
        const out = this.out("fail");
        const f1 = this.lowpass(1400, 500, now, 0.16, out);
        const first = this.tone("sawtooth", 329.63, now, 0.16, 0.18, f1);
        first.frequency.exponentialRampToValueAtTime(311.13, now + 0.16);
        const f2 = this.lowpass(1150, 400, now + 0.15, 0.34, out);
        const second = this.tone("sawtooth", 261.63, now + 0.15, 0.34, 0.2, f2);
        second.frequency.exponentialRampToValueAtTime(196, now + 0.49);
        const sub = this.tone("triangle", 130.81, now + 0.15, 0.3, 0.16, out);
        sub.frequency.exponentialRampToValueAtTime(98, now + 0.45);
        return;
      }
      case "doorOpen":
      case "doorClose":
        this.clip(cue);
        return;
    }
  }

  coin(step: number): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const pitch = COIN_STEP ** Math.min(step, COIN_STEPS);
    if (this.clip("coin", 1, pitch)) return;
    const out = this.out("coin");
    this.tone("square", 988 * pitch, now, 0.06, 0.06, out);
    this.tone("square", 1319 * pitch, now + 0.055, 0.22, 0.06, out);
  }

  trailBonus(): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    if (!this.clip("trailBonus")) {
      const out = this.out("trailBonus");
      [1319, 1568, 1976, 2637].forEach((frequency, i) => {
        this.tone("square", frequency, now + i * 0.06, 0.18, 0.05, out);
        this.tone("sine", frequency * 2, now + i * 0.06, 0.3, 0.05, out);
      });
    }
    this.engine.duckMusic(0.6);
  }

  /** Celebrates a speedy drop-off with a crisp bonus chime SFX. */
  speedyBonus(): void {
    const context = this.buses?.context;
    if (!context) return;
    if (this.clipPool(SFX.speedyBonus, "trailBonus", 0.9)) return;
    const now = context.currentTime;
    const out = this.out("trailBonus");
    this.tone("triangle", 1047, now, 0.14, 0.08, out);
    this.tone("sine", 1568, now + 0.07, 0.26, 0.08, out);
  }

  /** Plays a punchy turbo pop + whoosh on drift mini-turbo release. */
  driftTurbo(tier: 1 | 2): void {
    const context = this.buses?.context;
    if (!context) return;
    const pop = this.clipPool(
      SFX.shiftPop,
      "whoosh",
      tier === 2 ? 1.0 : 0.75,
      tier === 2 ? 0.96 : 1.12,
    );
    const whoosh = this.clipPool(
      SFX.whoosh,
      "whoosh",
      tier === 2 ? 0.85 : 0.5,
      tier === 2 ? 1.08 : 1.25,
    );
    if (pop || whoosh) return;
    const now = context.currentTime;
    const out = this.out("whoosh");
    this.burst(now, 0.09, tier === 2 ? 0.28 : 0.18, "lowpass", tier === 2 ? 1400 : 1000, out);
    this.sweep(
      now,
      tier === 2 ? 0.42 : 0.28,
      tier === 2 ? 0.34 : 0.22,
      tier === 2 ? 420 : 520,
      tier === 2 ? 2900 : 2300,
      out,
    );
  }

  crunch(kind: CrunchKind, level: number, spatial?: SpatialCue): void {
    const context = this.buses?.context;
    const rate = 1 + (Math.random() - 0.5) * CRUNCH_PITCH_SPREAD;
    if (!context || this.clip(kind, level, rate, spatial)) return;
    const now = context.currentTime;
    const out = this.out(kind, spatial);
    if (kind === "foliage") {
      this.burst(now, 0.24, 0.32 * level, "bandpass", 1200, out);
      return;
    }
    const body = this.tone("triangle", kind === "wood" ? 140 : 220, now, 0.18, 0.3 * level, out);
    body.frequency.exponentialRampToValueAtTime(55, now + 0.15);
    this.burst(now, 0.22, 0.4 * level, "bandpass", kind === "wood" ? 900 : 1600, out);
    if (kind === "glass") {
      for (const [frequency, delay] of [
        [3520, 0.02],
        [4699, 0.06],
        [3951, 0.11],
      ] as const) {
        this.tone("sine", frequency, now + delay, 0.25, 0.05 * level, out);
      }
      this.burst(now + 0.01, 0.3, 0.2 * level, "highpass", 6000, out);
    }
    if (kind === "metal") this.tone("square", 620, now, 0.2, 0.05 * level, out);
  }

  impact(kind: ImpactKind, strength: number, spatial?: SpatialCue): void {
    const context = this.buses?.context;
    if (!context || !(strength > 0)) return;
    const now = context.currentTime;
    const level = Math.min(1, strength);
    const pitch = 1 + (Math.random() - 0.5) * IMPACT_PITCH_SPREAD;
    if (this.clip(kind, level, pitch, spatial)) return;
    const bright = (IMPACT_DULLEST + (1 - IMPACT_DULLEST) * level) * pitch;
    const out = this.out(kind, spatial);
    switch (kind) {
      case "wall": {
        const body = this.tone("sine", 95 * pitch, now, 0.22, 0.4 * level, out);
        body.frequency.exponentialRampToValueAtTime(42, now + 0.18);
        this.burst(now, 0.16, 0.45 * level, "bandpass", 2800 * bright, out);
        this.tone("square", 415 * pitch, now, 0.14, 0.07 * level, out);
        this.tone("square", 623 * pitch, now, 0.1, 0.05 * level * bright, out);
        return;
      }
      case "bump": {
        const body = this.tone("triangle", 180 * pitch, now, 0.16, 0.35 * level, out);
        body.frequency.exponentialRampToValueAtTime(70, now + 0.12);
        this.burst(now, 0.1, 0.3 * level, "lowpass", 1500 * bright, out);
        return;
      }
      case "splash": {
        const plunge = this.tone("sine", 160 * pitch, now, 0.4, 0.3 * level, out);
        plunge.frequency.exponentialRampToValueAtTime(45, now + 0.35);
        const spray = this.burst(now, 0.7, 0.4 * level, "bandpass", 3200 * bright, out);
        spray.Q.value = 0.8;
        spray.frequency.exponentialRampToValueAtTime(500, now + 0.6);
        return;
      }
      case "spin": {
        const whirl = this.tone("sawtooth", 700 * pitch, now, 0.6, 0.09 * level, out);
        whirl.frequency.exponentialRampToValueAtTime(180 * pitch, now + 0.55);
        this.sweep(now, 0.6, 0.2 * level, 1400 * pitch, 2600 * bright, out);
        return;
      }
    }
  }

  /** Plays a crisp cyan (tier 1) or golden (tier 2) harmonic lock when a drift boost tier arms. */
  driftTier(tier: 1 | 2): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const out = this.out("driftTier");
    if (tier === 1) {
      const chirp = this.tone("triangle", 440, now, 0.08, 0.22, out);
      chirp.frequency.exponentialRampToValueAtTime(880, now + 0.08);
      this.tone("sine", 1174.66, now + 0.045, 0.19, 0.23, out);
      this.burst(now, 0.04, 0.08, "bandpass", 4800, out);
      return;
    }
    this.burst(now, 0.055, 0.15, "bandpass", 2400, out);
    const leadFilter = this.lowpass(3200, 1200, now, 0.09, out);
    const lead = this.tone("sawtooth", 587.33, now, 0.09, 0.13, leadFilter);
    lead.frequency.exponentialRampToValueAtTime(1174.66, now + 0.09);
    const chord = [880, 1318.51, 1760] as const;
    chord.forEach((freq, idx) => {
      this.tone("triangle", freq, now + 0.03 + idx * 0.015, 0.28, 0.18, out);
    });
  }

  /** Plays a crisp rising air-zip when triggering a mid-air stunt flip. */
  stuntFlip(): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const out = this.out("whoosh");
    const zip = this.tone("triangle", 260, now, 0.16, 0.18, out);
    zip.frequency.exponentialRampToValueAtTime(740, now + 0.15);
    this.sweep(now, 0.22, 0.22, 600, 2400, out);
  }

  /** Plays an ascending harmonic lock chime when a mid-air stunt rotation completes. */
  stuntLock(count = 1): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const out = this.out("driftTier");
    const lift = Math.min(1.5, 1 + Math.max(0, count - 1) * 0.18);
    this.tone("triangle", 659.25 * lift, now, 0.11, 0.18, out);
    this.tone("sine", 987.77 * lift, now + 0.04, 0.18, 0.22, out);
    if (count >= 2) {
      this.tone("triangle", 1318.51 * lift, now + 0.08, 0.22, 0.2, out);
    }
  }

  /** Plays an ascending double sparkle chirp when the nitro tank crosses back into ready. */
  nitroReady(): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const out = this.out("nitroReady");
    this.tone("sine", 880, now, 0.12, 0.2, out);
    this.tone("triangle", 1318.51, now + 0.075, 0.22, 0.24, out);
    this.tone("sine", 2637.02, now + 0.075, 0.16, 0.09, out);
    this.burst(now + 0.05, 0.06, 0.07, "bandpass", 5600, out);
  }

  /** Plays the close-shave pass-by whoosh, optionally panned toward the grazed vehicle. */
  closeShave(spatial?: SpatialCue): void {
    const context = this.buses?.context;
    if (!context) return;
    const rate = 0.95 + Math.random() * 0.13;
    if (this.clip("closeShave", 1, rate, spatial)) return;
    this.sweep(context.currentTime, 0.36, 0.26, 480, 2600, this.out("closeShave", spatial));
  }

  /** Plays the turbo blow-off valve release hiss when nitro ends. */
  turboBov(): void {
    const context = this.buses?.context;
    if (!context) return;
    const rate = 0.94 + Math.random() * 0.12;
    if (this.clip("turboBov", 1, rate)) return;
    this.burst(context.currentTime, 0.16, 0.18, "bandpass", 3600, this.out("turboBov"));
  }

  /** Plays a dry valve sputter when pressing nitro on an empty tank (rate-limited). */
  nitroEmpty(): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    if (now - this.lastNitroEmptyAt < NITRO_EMPTY_COOLDOWN_S) return;
    this.lastNitroEmptyAt = now;
    if (this.clip("nitroEmpty", 1, 0.96 + Math.random() * 0.08)) return;
    this.burst(now, 0.07, 0.16, "bandpass", 1200, this.out("nitroEmpty"));
  }

  /** Plays a reactive irritated traffic horn on close shaves or traffic bumps (rate-limited). */
  trafficHonk(spatial?: SpatialCue): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    if (now - this.lastTrafficHonkAt < TRAFFIC_HONK_COOLDOWN_S) return;
    this.lastTrafficHonkAt = now;
    const rate = 0.88 + Math.random() * 0.26;
    if (this.clip("trafficHonk", 1, rate, spatial)) return;
    this.tone("sawtooth", 390 * rate, now, 0.18, 0.12, this.out("trafficHonk", spatial));
  }

  /** Plays the tier-entry ignition sound when crossing into Fire, Overdrive, or Unstoppable. */
  comboTier(tier: ComboAudioTier): void {
    const context = this.buses?.context;
    if (!context) return;
    this.stopComboTierVoice();
    const voice = this.clipPool(COMBO_TIER_SFX[tier], "comboTier", 1, 1, undefined, (done) => {
      if (this.comboTierVoice?.source === done.source) this.comboTierVoice = undefined;
    });
    if (voice) {
      this.comboTierVoice = { source: voice.source, gain: voice.gain };
      return;
    }
    const now = context.currentTime;
    const out = this.out("comboTier");
    const [startHz, endHz] =
      tier === "unstoppable" ? [420, 2800] : tier === "overdrive" ? [340, 2200] : [220, 1400];
    this.sweep(now, 0.35, 0.24, startHz, endHz, out);
  }

  /** Plays a deflating sting when an active style combo breaks. */
  comboBreak(): void {
    const context = this.buses?.context;
    if (!context) return;
    this.stopComboTierVoice();
    if (this.clip("comboBreak")) return;
    this.burst(context.currentTime, 0.24, 0.16, "bandpass", 1800, this.out("comboBreak"));
  }

  /** Plays the poach / yoink stinger, pitched brighter for the thief than the victim. */
  poach(won: boolean): void {
    const context = this.buses?.context;
    if (!context) return;
    if (this.clip("poach", 1, won ? 1.04 : 0.88)) return;
    this.blip(won ? 1.8 : 0.5);
  }

  /** Plays a bouncy pinball bumper hit. */
  pinball(): void {
    const context = this.buses?.context;
    if (!context) return;
    if (this.clip("pinball", 1, 0.94 + Math.random() * 0.18)) return;
    this.blip(1.9);
  }

  /** Plays a sharp electric arc zap for Drift Storm activations and hits. */
  electricZap(): void {
    const context = this.buses?.context;
    if (!context) return;
    if (this.clip("electricZap", 1, 0.92 + Math.random() * 0.22)) return;
    this.blip(2.1);
  }

  /** Plays the dedicated sound effect for a Quick-Chat emote, optionally spatialized for rivals. */
  emote(id: QuickChatId, spatial?: SpatialCue): void {
    const context = this.buses?.context;
    if (!context) return;
    if (!spatial) this.engine.duckMusic(0.6);
    if (this.clipPool(EMOTE_SFX[id], "emote", 1, 1, spatial)) return;
    this.blip(spatial ? 1.1 : 1.25);
  }

  blip(pitch = 1): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const oscillator = this.tone("square", 660 * pitch, now, 0.2, 0.07, this.out("blip"));
    oscillator.frequency.exponentialRampToValueAtTime(1320 * pitch, now + 0.12);
  }

  bark(volume: number): void {
    if (this.buses?.context.state !== "running") return;
    if (this.clip("bark", Math.min(1, Math.max(0, volume)))) return;
    bark(this.buses.context, this.out("bark"), volume);
  }

  cheer(): void {
    this.clip("cheer", 1, 1 + (Math.random() - 0.5) * 0.1);
  }

  /** Mechanical GATSO shutter + strobe chirp for speed traps and drop-off postcards. */
  cameraShutter(volume = 1): void {
    const context = this.buses?.context;
    if (!context || context.state !== "running") return;
    const now = context.currentTime;
    const level = Math.min(1, Math.max(0, volume));
    if (!(level > 0)) return;
    const out = this.buses!.sfx;
    this.burst(now, 0.022, 0.34 * level, "bandpass", 2400, out);
    this.burst(now + 0.048, 0.026, 0.28 * level, "bandpass", 3400, out);
    const chirp = this.tone("triangle", 1900, now + 0.01, 0.06, 0.07 * level, out);
    chirp.frequency.exponentialRampToValueAtTime(2600, now + 0.06);
  }

  dispose(): void {
    this.stopWaiting();
    this.engineLow?.stop();
    this.engineHigh?.stop();
    this.screech?.stop();
    this.slipstreamOsc1?.stop();
    this.slipstreamOsc2?.stop();
    this.stopLoopVoice(this.screechLoop);
    this.screechLoop = undefined;
    this.stopLoopVoice(this.nitroBurnLoop);
    this.nitroBurnLoop = undefined;
    this.stopLoopVoice(this.windRushLoop);
    this.windRushLoop = undefined;
    this.stopLoopVoice(this.wetSprayLoop);
    this.wetSprayLoop = undefined;
    this.stopComboTierVoice();
    this.stopEngineLoops();
    this.lastThrottle = 0;
    this.lastBurbleAt = 0;
    this.wasBoosting = false;
    this.wasAirborne = false;
    this.windMuteUntil = -Infinity;
    this.lastBovAt = -Infinity;
    this.lastNitroEmptyAt = -Infinity;
    this.lastTrafficHonkAt = -Infinity;
    this.countdownStep = 0;
    this.lastBeepAt = -Infinity;
    for (const node of [
      this.engineLow,
      this.engineHigh,
      this.engineHighGain,
      this.engineSynthGain,
      this.engineFilter,
      this.enginePresence,
      this.engineDrive,
      this.engineGain,
      this.screech,
      this.screechFilter,
      this.screechGain,
      this.slipstreamOsc1,
      this.slipstreamOsc2,
      this.slipstreamOsc2Gain,
      this.slipstreamFilter,
      this.slipstreamGain,
    ]) {
      node?.disconnect();
    }
    this.slipstreamOsc1 = undefined;
    this.slipstreamOsc2 = undefined;
    this.slipstreamOsc2Gain = undefined;
    this.slipstreamFilter = undefined;
    this.slipstreamGain = undefined;
    this.buses = undefined;
  }

  private build(buses: AudioBuses): void {
    const { context, sfx, engine } = buses;
    this.buses = buses;
    this.noise = noiseBuffer(context);

    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 340;
    this.engineFilter.Q.value = 1.4;
    this.enginePresence = context.createBiquadFilter();
    this.enginePresence.type = "peaking";
    this.enginePresence.frequency.value = 240;
    this.enginePresence.Q.value = 1.2;
    this.enginePresence.gain.value = 3;
    this.engineGain = context.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.enginePresence);
    if (typeof context.createWaveShaper === "function") {
      this.engineDrive = context.createWaveShaper();
      this.engineDrive.curve = exhaustCurve(2.2);
      this.engineDrive.oversample = "2x";
      this.enginePresence.connect(this.engineDrive).connect(this.engineGain).connect(engine);
    } else {
      this.enginePresence.connect(this.engineGain).connect(engine);
    }
    this.engineSynthGain = context.createGain();
    this.engineSynthGain.gain.value = 0;
    this.engineSynthGain.connect(this.engineFilter);
    this.engineLow = context.createOscillator();
    this.engineLow.type = "sawtooth";
    this.engineHigh = context.createOscillator();
    this.engineHigh.type = "triangle";
    this.engineHighGain = context.createGain();
    this.engineHighGain.gain.value = 0.35;
    this.engineLow.connect(this.engineSynthGain);
    this.engineHigh.connect(this.engineHighGain).connect(this.engineSynthGain);
    this.engineLow.start();
    this.engineHigh.start();

    const screech = context.createBufferSource();
    this.screech = screech;
    screech.buffer = this.noise;
    screech.loop = true;
    this.screechFilter = context.createBiquadFilter();
    this.screechFilter.type = "bandpass";
    this.screechFilter.Q.value = 9;
    this.screechFilter.frequency.value = 2000;
    this.screechGain = context.createGain();
    this.screechGain.gain.value = 0;
    screech.connect(this.screechFilter).connect(this.screechGain).connect(sfx);
    screech.start();
  }

  private startEngineLoops(): EngineLoopVoice[] | undefined {
    const buffers = ENGINE_LOOPS.map((loop) => this.bank.buffer(loop.url));
    const context = this.buses?.context;
    const out = this.engineFilter ?? this.engineGain;
    if (!context || !out || !buffers.every((buffer) => buffer !== undefined)) return undefined;
    this.engineLoops = ENGINE_LOOPS.map((loop, i) => {
      const source = context.createBufferSource();
      source.buffer = buffers[i]!;
      source.loop = true;
      source.loopStart = loop.loopStart;
      source.loopEnd = loop.loopEnd;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(out);
      source.start(0, loop.loopStart);
      return { source, gain };
    });
    return this.engineLoops;
  }

  private startScreechLoop(): EngineLoopVoice | undefined {
    const context = this.buses?.context;
    const sfx = this.buses?.sfx;
    const buffer = SCREECH_LOOP ? this.bank.buffer(SCREECH_LOOP.url) : undefined;
    if (!context || !sfx || !SCREECH_LOOP || !buffer) return undefined;
    this.screech?.stop();
    this.screech?.disconnect();
    this.screechFilter?.disconnect();
    this.screechGain?.disconnect();
    this.screech = this.screechFilter = this.screechGain = undefined;
    this.screechLoop = this.startLoopVoice(SCREECH_LOOP, sfx);
    return this.screechLoop;
  }

  private startNitroBurnLoop(): EngineLoopVoice | undefined {
    const engine = this.buses?.engine;
    if (!engine || !NITRO_BURN_LOOP) return undefined;
    this.nitroBurnLoop = this.startLoopVoice(NITRO_BURN_LOOP, engine, 2200);
    return this.nitroBurnLoop;
  }

  private startWindRushLoop(): EngineLoopVoice | undefined {
    const sfx = this.buses?.sfx;
    if (!sfx || !WIND_RUSH_LOOP) return undefined;
    this.windRushLoop = this.startLoopVoice(WIND_RUSH_LOOP, sfx);
    return this.windRushLoop;
  }

  private startWetSprayLoop(): EngineLoopVoice | undefined {
    const sfx = this.buses?.sfx;
    if (!sfx || !WET_SPRAY_LOOP) return undefined;
    this.wetSprayLoop = this.startLoopVoice(WET_SPRAY_LOOP, sfx);
    return this.wetSprayLoop;
  }

  private startLoopVoice(
    clip: LoopClip,
    bus: AudioNode,
    lowpassHz?: number,
  ): EngineLoopVoice | undefined {
    const context = this.buses?.context;
    const buffer = this.bank.buffer(clip.url);
    if (!context || !buffer) return undefined;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = clip.loopStart;
    source.loopEnd = clip.loopEnd;
    const gain = context.createGain();
    gain.gain.value = 0;
    let filter: BiquadFilterNode | undefined;
    if (lowpassHz !== undefined) {
      filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpassHz;
      source.connect(gain).connect(filter).connect(bus);
    } else {
      source.connect(gain).connect(bus);
    }
    source.start(0, clip.loopStart);
    return { source, gain, filter };
  }

  private stopComboTierVoice(): void {
    const voice = this.comboTierVoice;
    if (!voice) return;
    this.comboTierVoice = undefined;
    voice.source.onended = null;
    try {
      voice.source.stop();
    } catch {
      // Ignore if already stopped.
    }
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  private stopLoopVoice(voice: EngineLoopVoice | undefined): void {
    if (!voice) return;
    voice.source.stop();
    voice.source.disconnect();
    voice.gain.disconnect();
    voice.filter?.disconnect();
  }

  private stopEngineLoops(): void {
    for (const { source, gain } of this.engineLoops ?? []) {
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    this.engineLoops = undefined;
  }

  private clip(id: SfxId & SoundId, level = 1, rate = 1, spatial?: SpatialCue): number | undefined {
    return this.clipPool(SFX[id], id, level, rate, spatial)?.duration;
  }

  private clipPool(
    pool: readonly SfxClip[],
    mixKey: SoundId,
    level = 1,
    rate = 1,
    spatial?: SpatialCue,
    onDone?: (voice: EngineLoopVoice) => void,
  ): { source: AudioBufferSourceNode; gain: GainNode; duration: number } | undefined {
    const buses = this.buses;
    const picked = buses && this.bank.pick(pool);
    if (!buses || !picked) return undefined;
    const { context } = buses;
    const bus = mixKey === "engine" ? buses.engine : buses.sfx;
    const source = context.createBufferSource();
    source.buffer = picked.buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value =
      clipGain(picked.clip, this.mix.levels.sfx[mixKey], this.trim) * level * (spatial?.gain ?? 1);
    const head = spatial ? this.spatialize(context, gain, spatial) : undefined;
    if (head) {
      source.connect(head.input);
      gain.connect(bus);
    } else {
      source.connect(gain).connect(bus);
    }
    const voice: EngineLoopVoice = { source, gain };
    source.onended = () => {
      onDone?.(voice);
      source.disconnect();
      head?.nodes.forEach((node) => node.disconnect());
      gain.disconnect();
    };
    source.start();
    return { source, gain, duration: picked.buffer.duration / rate };
  }

  private tone(
    type: OscillatorType,
    frequency: number,
    at: number,
    seconds: number,
    level: number,
    out: AudioNode,
  ): OscillatorNode {
    const context = this.buses!.context;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    oscillator.connect(gain).connect(out);
    oscillator.start(at);
    oscillator.stop(at + seconds + 0.02);
    return oscillator;
  }

  private burst(
    at: number,
    seconds: number,
    level: number,
    type: BiquadFilterType,
    frequency: number,
    out: AudioNode,
  ): BiquadFilterNode {
    const context = this.buses!.context;
    const source = context.createBufferSource();
    source.buffer = this.noise ?? null;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, at);
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random());
    source.stop(at + seconds + 0.02);
    return filter;
  }

  private lowpass(
    fromHz: number,
    toHz: number,
    at: number,
    seconds: number,
    out: AudioNode,
  ): BiquadFilterNode {
    const filter = this.buses!.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(fromHz, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, toHz), at + seconds);
    filter.connect(out);
    return filter;
  }

  private sweep(
    at: number,
    seconds: number,
    level: number,
    from: number,
    to: number,
    out: AudioNode,
  ): void {
    const filter = this.burst(at, seconds, level, "bandpass", from, out);
    filter.Q.value = 1.4;
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.35);
    filter.frequency.exponentialRampToValueAtTime(from, at + seconds);
  }

  private horn(at: number, variant: HornVariant = this.hornVariant): number {
    const context = this.buses!.context;
    const voice = HORNS[variant];
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = voice.cutoff;
    filter.connect(this.out("horn"));
    let end = 0;
    for (const [start, seconds, pitch] of voice.beats) {
      end = Math.max(end, start + seconds);
      for (const [frequency, level] of voice.notes) {
        const tone = this.tone(voice.wave, frequency * pitch, at + start, seconds, level, filter);
        if (voice.bend !== 1) {
          tone.frequency.exponentialRampToValueAtTime(
            frequency * pitch * voice.bend,
            at + start + seconds,
          );
        }
      }
    }
    return end;
  }

  private kaching(at: number): void {
    const out = this.out("kaching");
    this.burst(at, 0.07, 0.35, "highpass", 2500, out);
    this.tone("square", 220, at, 0.06, 0.12, out);
    for (const [frequency, delay] of [
      [1568, 0.07],
      [2093, 0.09],
      [3136, 0.11],
    ] as const) {
      this.tone("sine", frequency, at + delay, 0.75, 0.16, out);
    }
  }

  private thudVoice(at: number, strength: number, out: AudioNode): void {
    const level = 0.2 + Math.min(1, strength) * 0.35;
    const body = this.tone("sine", 110, at, 0.32, level, out);
    body.frequency.exponentialRampToValueAtTime(38, at + 0.25);
    this.burst(at, 0.12, level * 0.6, "lowpass", 600, out);
  }

  private shiftPop(at: number, popLevel = 0.6): void {
    if (popLevel <= 0) return;
    if (this.clipPool(SFX.shiftPop, "engine", popLevel * 1.35, 0.92 + Math.random() * 0.16)) return;
    this.burst(at, 0.08, 0.06 * popLevel, "lowpass", 900, this.out("engine"));
  }

  private get trim(): number {
    return this.mix.levels.clips.trim;
  }

  private engineLoopGain(index: number): number {
    return clipGain(ENGINE_LOOPS[index]!, this.mix.levels.sfx.engine, this.trim);
  }

  private synthGain(id: SoundId): number {
    return dbToGain(this.mix.levels.sfx[id] - (FALLBACK_LEVEL[id] ?? 0));
  }

  private spatialize(
    context: AudioContext,
    gain: GainNode,
    spatial: SpatialCue,
  ): { input: AudioNode; nodes: AudioNode[] } {
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = spatial.cutoff;
    if (typeof context.createStereoPanner === "function") {
      const panner = context.createStereoPanner();
      panner.pan.value = spatial.pan;
      filter.connect(panner).connect(gain);
      return { input: filter, nodes: [filter, panner] };
    }
    filter.connect(gain);
    return { input: filter, nodes: [filter] };
  }

  private out(id: SoundId, spatial?: SpatialCue): AudioNode {
    const { context } = this.buses!;
    const bus = id === "engine" ? this.buses!.engine : this.buses!.sfx;
    const gain = context.createGain();
    gain.gain.value = this.synthGain(id) * (spatial?.gain ?? 1);
    gain.connect(bus);
    return spatial ? this.spatialize(context, gain, spatial).input : gain;
  }
}

function exhaustCurve(drive = 2.2): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function noiseBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
