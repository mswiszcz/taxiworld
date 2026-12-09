import type { HornVariant } from "../game/cabLook.ts";
import { Gearbox } from "./gearbox.ts";
import { audioEngine, type AudioBuses, type AudioEngine } from "./audioEngine.ts";
import { bark } from "./bark.ts";
import { dbToGain, mixStore, type MixStore } from "./mix.ts";
import type { SoundId } from "./mixFile.ts";
import { clipGain, ENGINE_LOOPS, SFX, sfxBank, type SfxBank, type SfxId } from "./sfx.ts";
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

const FALLBACK_LEVEL: Partial<Record<SoundId, number>> = {
  engine: -28,
  wall: -16,
  bump: -18,
  splash: -18,
  glass: -16,
  wood: -16,
  metal: -16,
  coin: -24,
  trailBonus: -22,
  whoosh: -24,
  horn: -20,
  click: -26,
  tick: -28,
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

export type CrunchKind = "wood" | "glass" | "metal";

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
  | "doorClose";

export interface EngineState {
  speedRatio: number;
  throttle: number;
  drifting: boolean;
  airborne: boolean;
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
}

export class Sound {
  private buses: AudioBuses | undefined;
  private noise: AudioBuffer | undefined;
  private engineLow: OscillatorNode | undefined;
  private engineHigh: OscillatorNode | undefined;
  private engineFilter: BiquadFilterNode | undefined;
  private engineGain: GainNode | undefined;
  private screechGain: GainNode | undefined;
  private screechFilter: BiquadFilterNode | undefined;
  private screech: AudioBufferSourceNode | undefined;
  private engineLoops: EngineLoopVoice[] | undefined;
  private readonly gearbox = new Gearbox();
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

  drive(state: EngineState): void {
    const context = this.buses?.context;
    if (!context || !this.engineGain) return;
    const now = context.currentTime;
    const ratio = Math.min(1.2, Math.max(0, state.speedRatio));
    const note = this.gearbox.update(ratio, state.airborne ? 1 : state.throttle);
    const rev = state.airborne ? AIRBORNE_REV : 1;
    const glide = note.shifted ? 0.02 : 0.06;
    const loops = this.engineLoops ?? this.startEngineLoops();
    if (loops) {
      const rpm = (ENGINE_IDLE_RPM + (ENGINE_REDLINE_RPM - ENGINE_IDLE_RPM) * note.rpm) * rev;
      engineMix(rpm, ENGINE_LOOPS).forEach(({ weight, rate }, i) => {
        const voice = loops[i]!;
        voice.source.playbackRate.setTargetAtTime(rate, now, glide);
        voice.gain.gain.setTargetAtTime(weight * this.engineLoopGain(i), now, glide);
      });
    } else {
      const frequency = note.frequency * rev;
      this.engineLow?.frequency.setTargetAtTime(frequency, now, glide);
      this.engineHigh?.frequency.setTargetAtTime(frequency * 2.01, now, glide);
      this.engineFilter?.frequency.setTargetAtTime(300 + note.rpm * 900, now, 0.08);
    }
    const load = 0.55 + 0.45 * Math.max(0, state.throttle);
    const base = loops ? 1 : ENGINE_GAIN * this.synthGain("engine");
    const level = base * load * (0.6 + note.rpm * 0.6);
    this.engineGain.gain.setTargetAtTime(level, now, 0.1);
    const screech = state.drifting && !state.airborne ? Math.min(1, ratio * 1.6) : 0;
    const screechLevel = SCREECH_GAIN * this.synthGain("screech") * screech;
    this.screechGain?.gain.setTargetAtTime(screechLevel, now, screech > 0 ? 0.05 : 0.12);
    this.screechFilter?.frequency.setTargetAtTime(1700 + ratio * 900, now, 0.1);
    if (note.shifted === 1 && state.throttle > 0) this.shiftPop(now);
  }

  thud(strength: number): void {
    const context = this.buses?.context;
    if (context) this.thudVoice(context.currentTime, strength, this.out("thud"));
  }

  cue(cue: Cue): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    switch (cue) {
      case "whoosh":
        if (!this.clip("whoosh")) this.sweep(now, 0.5, 0.3, 350, 2600, this.out("whoosh"));
        return;
      case "horn": {
        const recorded = this.hornVariant === "classic" ? this.clip("horn") : undefined;
        this.engine.duckMusic(Math.max(0.6, recorded ?? this.horn(now)));
        return;
      }
      case "kaching":
        this.kaching(now);
        this.engine.duckMusic(1);
        return;
      case "click":
        if (!this.clip("click")) this.tone("square", 1250, now, 0.035, 0.05, this.out("click"));
        return;
      case "beep":
        this.tone("triangle", 660, now, 0.16, 0.22, this.out("beep"));
        return;
      case "go": {
        const out = this.out("go");
        this.tone("triangle", 1320, now, 0.45, 0.24, out);
        this.tone("triangle", 1980, now + 0.02, 0.4, 0.1, out);
        this.engine.duckMusic(0.5);
        return;
      }
      case "tick":
        if (!this.clip("tick")) this.tone("square", 1800, now, 0.025, 0.035, this.out("tick"));
        return;
      case "slam": {
        const out = this.out("slam");
        this.thudVoice(now, 1, out);
        this.burst(now + 0.02, 0.7, 0.18, "highpass", 5000, out);
        this.engine.duckMusic(0.8);
        return;
      }
      case "fail": {
        const wah = this.tone("sawtooth", 330, now, 0.5, 0.12, this.out("fail"));
        wah.frequency.exponentialRampToValueAtTime(140, now + 0.45);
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

  crunch(kind: CrunchKind, level: number, spatial?: SpatialCue): void {
    const context = this.buses?.context;
    const rate = 1 + (Math.random() - 0.5) * CRUNCH_PITCH_SPREAD;
    if (!context || this.clip(kind, level, rate, spatial)) return;
    const now = context.currentTime;
    const out = this.out(kind, spatial);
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
    if (kind !== "spin" && this.clip(kind, level, pitch, spatial)) return;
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

  blip(pitch = 1): void {
    const context = this.buses?.context;
    if (!context) return;
    const now = context.currentTime;
    const oscillator = this.tone("square", 660 * pitch, now, 0.2, 0.07, this.out("blip"));
    oscillator.frequency.exponentialRampToValueAtTime(1320 * pitch, now + 0.12);
  }

  bark(volume: number): void {
    if (this.buses?.context.state === "running") bark(this.buses.context, this.out("bark"), volume);
  }

  dispose(): void {
    this.stopWaiting();
    this.engineLow?.stop();
    this.engineHigh?.stop();
    this.screech?.stop();
    this.stopEngineLoops();
    for (const node of [
      this.engineLow,
      this.engineHigh,
      this.engineFilter,
      this.engineGain,
      this.screech,
      this.screechFilter,
      this.screechGain,
    ]) {
      node?.disconnect();
    }
    this.buses = undefined;
  }

  private build(buses: AudioBuses): void {
    const { context, sfx } = buses;
    this.buses = buses;
    this.noise = noiseBuffer(context);

    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 400;
    this.engineFilter.Q.value = 4;
    this.engineGain = context.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(sfx);
    this.engineLow = context.createOscillator();
    this.engineLow.type = "sawtooth";
    this.engineHigh = context.createOscillator();
    this.engineHigh.type = "square";
    const highLevel = context.createGain();
    highLevel.gain.value = 0.25;
    this.engineLow.connect(this.engineFilter);
    this.engineHigh.connect(highLevel).connect(this.engineFilter);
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
    const out = this.engineGain;
    if (!context || !out || !buffers.every((buffer) => buffer !== undefined)) return undefined;
    this.engineLow?.stop();
    this.engineHigh?.stop();
    this.engineLow?.disconnect();
    this.engineHigh?.disconnect();
    this.engineFilter?.disconnect();
    this.engineLow = this.engineHigh = this.engineFilter = undefined;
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

  private stopEngineLoops(): void {
    for (const { source, gain } of this.engineLoops ?? []) {
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    this.engineLoops = undefined;
  }

  private clip(id: SfxId, level = 1, rate = 1, spatial?: SpatialCue): number | undefined {
    const buses = this.buses;
    const picked = buses && this.bank.pick(SFX[id]);
    if (!buses || !picked) return undefined;
    const { context, sfx } = buses;
    const source = context.createBufferSource();
    source.buffer = picked.buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value =
      clipGain(picked.clip, this.mix.levels.sfx[id], this.trim) * level * (spatial?.gain ?? 1);
    const head = spatial ? this.spatialize(context, gain, spatial) : undefined;
    if (head) {
      source.connect(head.input);
      gain.connect(sfx);
    } else {
      source.connect(gain).connect(sfx);
    }
    source.onended = () => {
      source.disconnect();
      head?.nodes.forEach((node) => node.disconnect());
      gain.disconnect();
    };
    source.start();
    return picked.buffer.duration / rate;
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

  private horn(at: number): number {
    const context = this.buses!.context;
    const voice = HORNS[this.hornVariant];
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

  private shiftPop(at: number): void {
    this.burst(at, 0.08, 0.06, "lowpass", 900, this.out("engine"));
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
    const { context, sfx } = this.buses!;
    const gain = context.createGain();
    gain.gain.value = this.synthGain(id) * (spatial?.gain ?? 1);
    gain.connect(sfx);
    return spatial ? this.spatialize(context, gain, spatial).input : gain;
  }
}

function noiseBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
