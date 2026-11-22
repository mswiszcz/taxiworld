import { describe, expect, it } from "vitest";
import { SPEECH_LINES, SpeechPicker, hailShown } from "./speech.ts";

describe("SpeechPicker", () => {
  it("picks a line from the moment's pool", () => {
    expect(SPEECH_LINES.board).toContain(new SpeechPicker().line("board", 7));
  });

  it("gives a customer the same line", () => {
    expect(new SpeechPicker().line("hail", 42)).toBe(new SpeechPicker().line("hail", 42));
  });

  it("varies lines between customers", () => {
    const picker = new SpeechPicker();
    const lines = new Set(Array.from({ length: 30 }, (_, id) => picker.line("hail", id)));
    expect(lines.size).toBeGreaterThan(3);
  });

  it("never repeats a line back to back", () => {
    const picker = new SpeechPicker();
    let previous = "";
    for (let id = 0; id < 50; id++) {
      const line = picker.line("thanks", id % 3);
      expect(line).not.toBe(previous);
      previous = line;
    }
  });
});

describe("hailShown", () => {
  it("shows the bubble part of the time", () => {
    const shown = Array.from({ length: 90 }, (_, i) => hailShown(i * 0.1, 5)).filter(Boolean);
    expect(shown.length).toBeGreaterThan(20);
    expect(shown.length).toBeLessThan(70);
  });
});
