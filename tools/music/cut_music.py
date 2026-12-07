#!/usr/bin/env python3
import array
import math
import os
import re
import subprocess
import sys
from dataclasses import dataclass

TARGET_LUFS = -16.0
ENCODE_ARGS = ["-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "2"]
ANALYSIS_RATE = 11025
ANALYSIS_FRAME = 256
LOOP_BPM_RANGE = (140, 200)
LOOP_HEAD_SECONDS = 0.6
LOOP_TAIL_SECONDS = 0.3
LOOP_MIN_CONFIDENCE = 1.5
LOOP_MIN_BARS = 2
LOOP_FALLBACK_MARGIN = 0.05
LOUDNESS_RE = re.compile(r"^\s+I:\s+(-?\d+(?:\.\d+)?)\s+LUFS", re.MULTILINE)


@dataclass(frozen=True)
class Cut:
    name: str
    source: str
    start: float
    end: float | None
    kind: str


CUTS = (
    Cut("theme-a.mp3", "British Garage-Rock Instrumental-172.mp3", 0.0, None, "song"),
    Cut("theme-b.mp3", "B-British Indie Garage Rock Instrumental.mp3", 0.0, None, "song"),
    Cut("garage.mp3", "GARAGE-British Indie Rock Style Guide.mp3", 0.0, None, "song"),
    Cut("panic.mp3", "Urgent British Garage-Rock Instrumental.mp3", 90.0, 114.0, "panic"),
    Cut("go.mp3", "Urgent British Garage-Rock Instrumental.mp3", 0.0, 4.0, "sting"),
    Cut("panic-enter.mp3", "Urgent British Garage-Rock Instrumental.mp3", 137.2, 140.2, "sting"),
    Cut("time-up.mp3", "British Garage-Rock Instrumental-172.mp3", 62.4, 65.4, "sting"),
    Cut("good-result.mp3", "British Garage-Rock Instrumental-172.mp3", 31.1, 34.1, "sting"),
    Cut("bad-result.mp3", "B-British Indie Garage Rock Instrumental.mp3", 143.7, None, "sting"),
    Cut("fare-lost.mp3", "GARAGE-British Indie Rock Style Guide.mp3", 58.1, 61.1, "sting"),
)


@dataclass(frozen=True)
class LoopEstimate:
    bpm: float
    confidence: float
    loop_start: float
    loop_end: float
    duration: float
    low_confidence: bool


def run(args: list[str]) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(args, check=True, capture_output=True)
    except FileNotFoundError as error:
        raise RuntimeError(f"{args[0]} is not installed") from error
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode(errors="replace").strip()
        raise RuntimeError(f"{args[0]} failed: {detail}") from error


def probe_duration(path: str) -> float:
    output = run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]
    ).stdout
    return float(output.decode().strip())


def integrated_loudness(path: str) -> float:
    stderr = run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"]
    ).stderr.decode(errors="replace")
    matches = LOUDNESS_RE.findall(stderr)
    if not matches:
        raise RuntimeError(f"no integrated loudness reported for {path}")
    return float(matches[-1])


def encode(cut: Cut, source: str, gain_db: float, output: str) -> None:
    filters = [f"volume={gain_db:.3f}dB"]
    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{cut.start:.3f}", "-i", source]
    if cut.end is not None:
        length = cut.end - cut.start
        args += ["-t", f"{length:.3f}"]
    else:
        length = probe_duration(source) - cut.start
    if cut.kind == "sting":
        filters += ["afade=t=in:d=0.03", f"afade=t=out:st={length - 0.25:.3f}:d=0.25"]
    run([*args, "-af", ",".join(filters), *ENCODE_ARGS, output])


def decode_mono(path: str) -> array.array:
    raw = run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", path,
         "-f", "s16le", "-ac", "1", "-ar", str(ANALYSIS_RATE), "-"]
    ).stdout
    samples = array.array("h")
    samples.frombytes(raw)
    if sys.byteorder == "big":
        samples.byteswap()
    return samples


def frame_energies(samples: array.array) -> list[float]:
    return [
        sum(sample * sample for sample in samples[start:start + ANALYSIS_FRAME]) / ANALYSIS_FRAME
        for start in range(0, len(samples) - ANALYSIS_FRAME + 1, ANALYSIS_FRAME)
    ]


def onset_strength(energies: list[float]) -> list[float]:
    logs = [math.log(energy + 1e-9) for energy in energies]
    return [0.0, *(max(0.0, logs[i] - logs[i - 1]) for i in range(1, len(logs)))]


def estimate_loop(path: str) -> LoopEstimate:
    duration = probe_duration(path)
    onset = onset_strength(frame_energies(decode_mono(path)))
    frames_per_second = ANALYSIS_RATE / ANALYSIS_FRAME
    min_lag = math.ceil(60 / LOOP_BPM_RANGE[1] * frames_per_second)
    max_lag = math.floor(60 / LOOP_BPM_RANGE[0] * frames_per_second)
    correlation = {
        lag: sum(onset[i] * onset[i + lag] for i in range(len(onset) - lag))
        for lag in range(min_lag, max_lag + 1)
    }
    best_lag = max(correlation, key=correlation.__getitem__)
    mean = sum(correlation.values()) / len(correlation)
    confidence = correlation[best_lag] / mean if mean > 0 else 0.0
    beat_seconds = best_lag / frames_per_second
    bar_seconds = 4 * beat_seconds
    head_frames = [i for i in range(len(onset)) if i / frames_per_second < LOOP_HEAD_SECONDS]
    loop_start = max(head_frames, key=onset.__getitem__) / frames_per_second
    bars = math.floor((duration - LOOP_TAIL_SECONDS - loop_start) / bar_seconds)
    bpm = 60 / beat_seconds
    if confidence < LOOP_MIN_CONFIDENCE or bars < LOOP_MIN_BARS:
        return LoopEstimate(bpm, confidence, LOOP_FALLBACK_MARGIN, duration - LOOP_FALLBACK_MARGIN, duration, True)
    return LoopEstimate(bpm, confidence, loop_start, loop_start + bars * bar_seconds, duration, False)


def print_loop(estimate: LoopEstimate) -> None:
    line = (
        f"panic loop: bpm={estimate.bpm:.3f} confidence={estimate.confidence:.3f} "
        f"loopStart={estimate.loop_start:.3f} loopEnd={estimate.loop_end:.3f} "
        f"duration={estimate.duration:.3f}"
    )
    if estimate.low_confidence:
        line += " LOW CONFIDENCE"
    print(line)


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print("usage: cut_music.py <source-folder> <output-folder>", file=sys.stderr)
        return 2
    source_dir, output_dir = argv[1], argv[2]
    try:
        sources = {cut.source for cut in CUTS}
        for name in sorted(sources):
            if not os.path.isfile(os.path.join(source_dir, name)):
                raise RuntimeError(f"missing source file: {os.path.join(source_dir, name)}")
        os.makedirs(output_dir, exist_ok=True)
        gains = {
            name: TARGET_LUFS - integrated_loudness(os.path.join(source_dir, name))
            for name in sorted(sources)
        }
        for cut in CUTS:
            encode(cut, os.path.join(source_dir, cut.source), gains[cut.source], os.path.join(output_dir, cut.name))
        panic_path = os.path.join(output_dir, "panic.mp3")
        for cut in CUTS:
            path = os.path.join(output_dir, cut.name)
            size_kb = os.path.getsize(path) / 1024
            print(f"{cut.name:<18} {probe_duration(path):8.3f}s {size_kb:9.1f} KB")
        print_loop(estimate_loop(panic_path))
    except RuntimeError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
