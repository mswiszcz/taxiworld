import { describe, expect, it } from "vitest";
import { LOOP_STEPS, Sequencer, chordAt, midiToHz, stepNotes } from "./sequencer.ts";

const voices = (step: number) => stepNotes(step).map((note) => note.voice);

describe("midiToHz", () => {
  it("tunes A4 to 440 Hz", () => {
    expect(midiToHz(69)).toBe(440);
  });

  it("doubles per octave", () => {
    expect(midiToHz(81)).toBeCloseTo(880);
  });
});

describe("stepNotes", () => {
  it("kicks and plays the bass on the downbeat", () => {
    expect(voices(0)).toEqual(expect.arrayContaining(["kick", "bass", "lead", "hat"]));
  });

  it("claps on beats two and four", () => {
    expect(voices(4)).toContain("snare");
    expect(voices(12)).toContain("snare");
    expect(voices(8)).not.toContain("snare");
  });

  it("plays the arpeggio on eighth notes only", () => {
    expect(voices(2)).toContain("lead");
    expect(voices(3)).not.toContain("lead");
  });

  it("follows the chord of each bar", () => {
    const bass = (step: number) => stepNotes(step).find((note) => note.voice === "bass")!.midi;
    expect(bass(0)).toBe(chordAt(0).root);
    expect(bass(16)).toBe(chordAt(16).root);
    expect(bass(16)).not.toBe(bass(0));
  });

  it("keeps the lead two octaves up", () => {
    const lead = stepNotes(0).find((note) => note.voice === "lead")!;
    expect(lead.midi).toBe(chordAt(0).root + 24);
  });
});

describe("Sequencer", () => {
  it("schedules steps up to the horizon", () => {
    const sequencer = new Sequencer(120);
    sequencer.start(10);
    const steps = new Set(sequencer.schedule(10.5).map((note) => note.step));
    expect([...steps]).toEqual([0, 1, 2, 3]);
  });

  it("spaces sixteenth notes by tempo", () => {
    const sequencer = new Sequencer(120);
    sequencer.start(0);
    const kicks = sequencer.schedule(1).filter((note) => note.voice === "kick");
    expect(kicks[1]!.time - kicks[0]!.time).toBeCloseTo(0.5);
  });

  it("loops back to the first bar", () => {
    const sequencer = new Sequencer(240);
    sequencer.start(0);
    const notes = sequencer.schedule(LOOP_STEPS * sequencer.stepSeconds + 0.001);
    expect(notes.at(-1)!.step).toBe(0);
  });

  describe("when it falls behind", () => {
    it("skips ahead instead of bursting", () => {
      const sequencer = new Sequencer(120);
      sequencer.start(0);
      sequencer.resync(30);
      expect(sequencer.schedule(30.2).every((note) => note.time >= 30)).toBe(true);
    });
  });
});
