import { describe, expect, it } from "vitest";
import london from "../../../shared/data/london.json";
import {
  allSpeechLines,
  hailShown,
  LANDMARK_SPEECH,
  SPEECH_LINES,
  SpeechPicker,
} from "./speech.ts";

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

  it("picks destination-dependent lines when given a known landmarkId", () => {
    const picker = new SpeechPicker();
    const pool = LANDMARK_SPEECH["big-ben"]!;
    let previous = "";
    for (let id = 0; id < 12; id++) {
      const line = picker.line("board", id % 2, "big-ben");
      expect(pool).toContain(line);
      expect(line).not.toBe(previous);
      previous = line;
    }
  });

  it("falls back to general boarding lines for unknown or omitted landmarkId", () => {
    const picker = new SpeechPicker();
    expect(SPEECH_LINES.board).toContain(picker.line("board", 7));
    expect(SPEECH_LINES.board).toContain(picker.line("board", 7, "not-a-real-landmark"));
  });
});

describe("speech catalog", () => {
  it("provides at least 100 unique non-empty lines with no duplicates", () => {
    const lines = allSpeechLines();
    expect(lines.length).toBeGreaterThanOrEqual(100);
    for (const line of lines) expect(line.trim().length).toBeGreaterThan(0);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("covers every London landmark with at least 2 dedicated lines", () => {
    for (const landmark of london.landmarks) {
      const lines = LANDMARK_SPEECH[landmark.id];
      expect(lines, `missing speech lines for ${landmark.id}`).toBeDefined();
      expect(lines!.length, `too few lines for ${landmark.id}`).toBeGreaterThanOrEqual(2);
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
