#!/usr/bin/env python3
import os
import re
import subprocess
import sys
from dataclasses import dataclass

TARGET_LUFS = -16.0
PEAK_CEILING_DBTP = -1.0
ENCODE_ARGS = ["-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "2"]
LOUDNESS_RE = re.compile(r"^\s+I:\s+(-?\d+(?:\.\d+)?)\s+LUFS", re.MULTILINE)
PEAK_RE = re.compile(r"^\s+Peak:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+dBFS", re.MULTILINE)


@dataclass(frozen=True)
class Cut:
    name: str
    source: str
    start: float
    end: float | None
    kind: str


CUTS = (
    Cut("theme-a.mp3", "British Garage-Rock Instrumental-172.mp3", 0.13, None, "song"),
    Cut("theme-b.mp3", "B-British Indie Garage Rock Instrumental.mp3", 0.88, None, "song"),
    Cut("garage.mp3", "GARAGE-British Indie Rock Style Guide.mp3", 0.03, None, "song"),
    Cut("time-up.mp3", "British Garage-Rock Instrumental-172.mp3", 62.4, 65.4, "sting"),
    Cut("good-result.mp3", "British Garage-Rock Instrumental-172.mp3", 31.1, 34.1, "sting"),
    Cut("bad-result.mp3", "B-British Indie Garage Rock Instrumental.mp3", 143.7, None, "sting"),
    Cut("fare-lost.mp3", "GARAGE-British Indie Rock Style Guide.mp3", 58.1, 61.1, "sting"),
)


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


def cut_args(cut: Cut, source: str) -> tuple[list[str], float]:
    args = ["-ss", f"{cut.start:.3f}", "-i", source]
    if cut.end is not None:
        length = cut.end - cut.start
        args += ["-t", f"{length:.3f}"]
    else:
        length = probe_duration(source) - cut.start
    return args, length


def slice_loudness(cut: Cut, source: str) -> tuple[float, float]:
    args, _ = cut_args(cut, source)
    stderr = run(
        ["ffmpeg", "-hide_banner", "-nostats", *args, "-af", "ebur128=peak=true", "-f", "null", "-"]
    ).stderr.decode(errors="replace")
    integrated = LOUDNESS_RE.findall(stderr)
    peak = PEAK_RE.findall(stderr)
    if not integrated or not peak:
        raise RuntimeError(f"no loudness reported for {cut.name}")
    return float(integrated[-1]), float(peak[-1])


def encode(cut: Cut, source: str, output: str) -> float:
    measured, peak = slice_loudness(cut, source)
    gain_db = min(TARGET_LUFS - measured, PEAK_CEILING_DBTP - peak)
    args, length = cut_args(cut, source)
    filters = [f"volume={gain_db:.3f}dB"]
    if cut.kind == "sting":
        filters += ["afade=t=in:d=0.03", f"afade=t=out:st={max(0.0, length - 0.25):.3f}:d=0.25"]
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, "-af", ",".join(filters), *ENCODE_ARGS, output])
    return gain_db


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print("usage: cut_music.py <source-folder> <output-folder>", file=sys.stderr)
        return 2
    source_dir, output_dir = argv[1], argv[2]
    try:
        for name in sorted({cut.source for cut in CUTS}):
            if not os.path.isfile(os.path.join(source_dir, name)):
                raise RuntimeError(f"missing source file: {os.path.join(source_dir, name)}")
        os.makedirs(output_dir, exist_ok=True)
        for cut in CUTS:
            path = os.path.join(output_dir, cut.name)
            gain_db = encode(cut, os.path.join(source_dir, cut.source), path)
            size_kb = os.path.getsize(path) / 1024
            print(f"{cut.name:<18} {probe_duration(path):8.3f}s {size_kb:9.1f} KB gain {gain_db:+6.2f} dB")
    except RuntimeError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
