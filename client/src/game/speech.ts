export type SpeechMoment = "hail" | "board" | "thanks";

export const SPEECH_LINES: Readonly<Record<SpeechMoment, readonly string[]>> = {
  hail: [
    "TAXI!",
    "Oi! Taxi!",
    "Over here, love!",
    "Cab! Cab!",
    "Yoo-hoo! Taxi!",
    "I'm late for tea!",
  ],
  board: [
    "Let's go!",
    "Beat the clock!",
    "Step on it, guv!",
    "Chop chop, driver!",
    "Hold onto your hat!",
    "Floor it!",
  ],
  thanks: ["Cheers, drive!", "Ta very much!", "Top notch!", "Smashing ride!", "Brilliant, ta!"],
};

function hash(value: number): number {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

export class SpeechPicker {
  private readonly last = new Map<SpeechMoment, string>();

  line(moment: SpeechMoment, speaker: number): string {
    const pool = SPEECH_LINES[moment];
    let index = hash(speaker) % pool.length;
    if (pool[index] === this.last.get(moment)) index = (index + 1) % pool.length;
    const line = pool[index]!;
    this.last.set(moment, line);
    return line;
  }
}

const HAIL_PERIOD = 4.5;
const HAIL_SHOWN = 2;

export function hailShown(time: number, speaker: number): boolean {
  const phase = (time + (hash(speaker) % 1000) / 1000) % HAIL_PERIOD;
  return phase < HAIL_SHOWN;
}
