export type Voice = "kick" | "snare" | "hat" | "bass" | "lead";

export interface NoteEvent {
  voice: Voice;
  step: number;
  time: number;
  midi: number;
  velocity: number;
}

interface Chord {
  root: number;
  third: number;
}

export const STEPS_PER_BAR = 16;
const CHORDS: readonly Chord[] = [
  { root: 45, third: 4 },
  { root: 42, third: 3 },
  { root: 38, third: 4 },
  { root: 40, third: 4 },
];
export const LOOP_STEPS = STEPS_PER_BAR * CHORDS.length;
const KICKS = new Set([0, 4, 8, 12, 14]);
const SNARES = new Set([4, 12]);
const BASS: ReadonlyMap<number, number> = new Map([
  [0, 0],
  [3, 0],
  [6, 12],
  [8, 0],
  [10, 7],
  [11, 0],
  [14, 12],
]);
const ARPEGGIO = [0, 2, 1, 2, 3, 2, 1, 2];
const LEAD_OCTAVES = 24;

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function chordAt(step: number): Chord {
  const bar = Math.floor((((step % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS) / STEPS_PER_BAR);
  return CHORDS[bar]!;
}

export function stepNotes(step: number): Omit<NoteEvent, "time">[] {
  const local = step % STEPS_PER_BAR;
  const chord = chordAt(step);
  const tones = [0, chord.third, 7, 12];
  const notes: Omit<NoteEvent, "time">[] = [];
  if (KICKS.has(local))
    notes.push({ voice: "kick", step, midi: 36, velocity: local === 14 ? 0.6 : 1 });
  if (SNARES.has(local)) notes.push({ voice: "snare", step, midi: 38, velocity: 1 });
  notes.push({ voice: "hat", step, midi: 42, velocity: local % 4 === 2 ? 0.9 : 0.35 });
  const bass = BASS.get(local);
  if (bass !== undefined) {
    notes.push({ voice: "bass", step, midi: chord.root + bass, velocity: local === 0 ? 1 : 0.75 });
  }
  if (local % 2 === 0) {
    const tone = tones[ARPEGGIO[local / 2]!]!;
    notes.push({ voice: "lead", step, midi: chord.root + LEAD_OCTAVES + tone, velocity: 0.7 });
  }
  return notes;
}

export class Sequencer {
  private step = 0;
  private nextTime = 0;

  constructor(private readonly bpm: number) {}

  get stepSeconds(): number {
    return 60 / this.bpm / 4;
  }

  start(at: number): void {
    this.step = 0;
    this.nextTime = at;
  }

  schedule(until: number): NoteEvent[] {
    const events: NoteEvent[] = [];
    while (this.nextTime < until) {
      for (const note of stepNotes(this.step)) events.push({ ...note, time: this.nextTime });
      this.step = (this.step + 1) % LOOP_STEPS;
      this.nextTime += this.stepSeconds;
    }
    return events;
  }

  resync(now: number): void {
    if (this.nextTime < now) this.nextTime = now;
  }
}
