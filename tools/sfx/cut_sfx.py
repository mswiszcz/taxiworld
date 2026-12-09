#!/usr/bin/env python3
import array
import math
import os
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass

TARGET_LUFS = -16.0
PEAK_CEILING_DBTP = -1.0
RATE = 44100
ENCODE_ARGS = ["-c:a", "libmp3lame", "-b:a", "128k", "-ar", str(RATE), "-ac", "1"]
FADE_IN = 0.005
FADE_OUT_SHARE = 0.3
FADE_OUT_MAX = 0.3
MEASURE_PAD = 1.0
MAX_CREST_DB = 12.0
ACTIVE_GATE_DB = -24.0
ACTIVE_FRAME_MS = 10
LOOP_CROSSFADE = 0.1
LOOP_PAD = 0.05
LOOP_MAX_TRIM = 0.05
LOOP_MIN_MATCH = 0.9
DEFAULT_SOURCE = os.path.expanduser("~/Downloads/sfx/GDC2023")
DEFAULT_OUTPUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "client", "src", "audio", "sfx")
LOUDNESS_RE = re.compile(r"^\s+I:\s+(-?\d+(?:\.\d+)?)\s+LUFS", re.MULTILINE)
PEAK_RE = re.compile(r"^\s+Peak:\s+(-?(?:\d+(?:\.\d+)?|inf))\s+dBFS", re.MULTILINE)

PPP = "Pole Position Production - "
BUMPER = PPP + "Bumper Cars/Bumper Car - t4 - EXT - IMPACTS - Start Maneuvers Hit Stop Various - ORTF - MKH8040.wav"
CRUZE = "Sonic Bat - Vehicle Essentials/SBve_Chevrolet Cruze Idle 2000RPM 3000RPM 4000RPM 002 Exterior.wav"
CROWN_VIC = PPP + "Ford Crown Victoria 2007/Ford Crown Victoria - t6 - ONBRD - STEADY RPMS - Drive - ENGINE - Left - DPA4061.wav"
ZAFIRA = "Justsoundeffects - Doors/VEHDoor-INT_Opel Zafira Open Close Drivers Door_JSE_DO_Near Mono.wav"
GLASS = "BluezoneCorp - Broken Glass/Bluezone_BC0274_glass_impact_break_"
COINS = "CB Sound Design - Essential Sounds Vol.01 Coins/"
WHOOSH = "Justsoundeffects - Transition Whooshes Vol. 1/WHSH_Whoosh "


@dataclass(frozen=True)
class Cut:
    name: str
    source: str
    start: float
    end: float
    loop: bool = False


CUTS = (
    Cut("engine-idle.mp3", CRUZE, 8.0, 11.0, loop=True),
    Cut("engine-low.mp3", CRUZE, 40.0, 43.0, loop=True),
    Cut("engine-mid.mp3", CRUZE, 62.0, 65.0, loop=True),
    Cut("engine-high.mp3", CRUZE, 78.0, 81.0, loop=True),
    Cut("engine-cv-low.mp3", CROWN_VIC, 42.3, 44.6, loop=True),
    Cut("engine-cv-high.mp3", CROWN_VIC, 82.0, 85.0, loop=True),
    Cut("whoosh-nitro-1.mp3", "Marek Klemczak - ARTA Cinematic Sound FX Pack/WHSH_Whoosh_Chef Audio_Cinematic Sound FX_03.wav", 0.05, 1.4),
    Cut("whoosh-nitro-2.mp3", WHOOSH + "Short 06_JSE_TW1.wav", 0.05, 0.8),
    Cut("whoosh-nitro-3.mp3", WHOOSH + "Low 07_JSE_TW1.wav", 6.85, 8.95),
    Cut("impact-wall-1.mp3", BUMPER, 64.69, 65.5),
    Cut("impact-wall-2.mp3", BUMPER, 26.07, 26.9),
    Cut("impact-bump-1.mp3", BUMPER, 33.61, 34.4),
    Cut("impact-bump-2.mp3", BUMPER, 44.41, 45.2),
    Cut("impact-bump-3.mp3", BUMPER, 76.88, 77.6),
    Cut("splash-1.mp3", "Gladestock Studios - Naval Warfare/GS projectile splash 004.wav", 0.12, 2.45),
    Cut("splash-2.mp3", "Rogue Waves - Druid Magic/MAGElem_Water Spell Splash Attack Medium 2_RogueWaves_DruidMagic.wav", 1.4, 3.3),
    Cut("horn-1.mp3", PPP + "Dodge Viper GTS V10 Race Engine 2014/Dodge Viper GTS Race Engine - t8 - VAR SFX - Horn Various - MS Decoded - RSM191.wav", 0.75, 1.55),
    Cut("horn-2.mp3", PPP + "Ford Crown Victoria 2007/Ford Crown Victoria - t12 - VAR SFX - Horn Various Distant - CSS5.wav", 2.3, 3.9),
    Cut("horn-3.mp3", PPP + "Yamaha Kodiak EPS Grizzly 2019/Yamaha Kodiak - t10 - VAR SFX - Horn - ENGINE - VP88.wav", 6.4, 7.4),
    Cut("door-open-1.mp3", ZAFIRA, 0.4, 1.3),
    Cut("door-close-1.mp3", ZAFIRA, 2.35, 3.0),
    Cut("door-open-2.mp3", ZAFIRA, 3.95, 4.7),
    Cut("door-close-2.mp3", ZAFIRA, 5.9, 6.55),
    Cut("crunch-glass-1.mp3", GLASS + "002.wav", 0.15, 1.0),
    Cut("crunch-glass-2.mp3", GLASS + "falling_debris_004.wav", 0.0, 1.38),
    Cut("crunch-glass-3.mp3", GLASS + "small_014.wav", 0.3, 0.6),
    Cut("crunch-wood-1.mp3", "BluezoneCorp - Forest Textures/Bluezone_BC0279_forest_wood_log_debris_falling_3_007.wav", 0.2, 1.61),
    Cut("crunch-wood-2.mp3", "Eneas Mentzel - Debris & Rubble/DESTRCrsh_scrap wood falling  interior perspective_Eneas Mentzel_Debris & Rubble_05.wav", 1.79, 2.62),
    Cut("crunch-metal-1.mp3", "BluezoneCorp - Demolisher - Robot/Bluezone_BC0290_demolisher_metal_impact_002.wav", 0.05, 1.1),
    Cut("coin-1.mp3", COINS + "coins_9.wav", 0.03, 0.45),
    Cut("coin-2.mp3", COINS + "handling_coins_7.wav", 0.03, 0.5),
    Cut("coin-3.mp3", COINS + "many_coins_12.wav", 0.03, 0.5),
    Cut("trail-bonus.mp3", COINS + "falling_coins_rotation_1.wav", 0.03, 1.34),
    Cut("tick.mp3", "InspectorJ - Essentials 02 Clocks/CLOCKTick_InsJ_Clock-07_Ticking_Single-01.wav", 0.04, 0.3),
    Cut("click-1.mp3", "Sonic Bat - Turning The Page/SBttp_Typewriter 001.wav", 20.07, 20.25),
    Cut("click-2.mp3", "SanojSounds - Essentials Vol.1/MECHSwtch_OscillatorSwitchContactMic_SanojSounds_DolphinEar-2496-082.wav", 0.09, 0.3),
    Cut("click-3.mp3", PPP + "Textron Alterra 500 2017/Textron Alterra 500 - t8 - VAR SFX - Light Switch - MKH8060.wav", 1.67, 1.9),
)


@dataclass(frozen=True)
class Loop:
    samples: array.array
    loop_start: int
    loop_end: int
    match: float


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


def loudness(path: str) -> tuple[float, float]:
    stderr = run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path,
         "-af", f"apad=pad_dur={MEASURE_PAD},ebur128=peak=true", "-f", "null", "-"]
    ).stderr.decode(errors="replace")
    integrated = LOUDNESS_RE.findall(stderr)
    peak = PEAK_RE.findall(stderr)
    if not integrated or not peak:
        raise RuntimeError(f"no loudness reported for {path}")
    return float(integrated[-1]), float(peak[-1])


def read_pcm(source: str, start: float, length: float) -> array.array:
    raw = run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{length:.3f}",
         "-i", source, "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"]
    ).stdout
    samples = array.array("f")
    samples.frombytes(raw)
    if sys.byteorder == "big":
        samples.byteswap()
    return samples


def write_wav(samples: array.array, path: str) -> None:
    data = array.array("f", samples)
    if sys.byteorder == "big":
        data.byteswap()
    try:
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1",
             "-i", "-", "-c:a", "pcm_f32le", path],
            input=data.tobytes(), check=True, capture_output=True)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(f"ffmpeg failed: {error.stderr.decode(errors='replace').strip()}") from error


def apply_fades(samples: array.array) -> array.array:
    out = array.array("f", samples)
    fade_in = min(len(out), round(FADE_IN * RATE))
    fade_out = min(len(out), round(min(FADE_OUT_MAX, FADE_OUT_SHARE * len(out) / RATE) * RATE))
    for i in range(fade_in):
        out[i] *= i / fade_in
    for i in range(fade_out):
        out[len(out) - 1 - i] *= i / fade_out
    return out


def effective_loudness_db(samples: array.array, rate: int = RATE) -> float:
    """Measure gated active RMS loudness, clamped against peak crest for short transients."""
    if not samples:
        return -120.0
    peak = max(abs(x) for x in samples)
    if peak <= 0:
        return -120.0
    frame = max(1, round(rate * ACTIVE_FRAME_MS / 1000))
    energies = [
        sum(x * x for x in samples[i:i + frame]) / len(samples[i:i + frame])
        for i in range(0, len(samples), frame)
    ]
    gate = max(energies) * (10 ** (ACTIVE_GATE_DB / 10))
    active = [energy for energy in energies if energy >= gate]
    active_rms_db = 10 * math.log10(sum(active) / len(active))
    peak_db = 20 * math.log10(peak)
    return max(active_rms_db, peak_db - MAX_CREST_DB)


def correlation(left, right) -> float:
    dot = sum(x * y for x, y in zip(left, right))
    norm = math.sqrt(sum(x * x for x in left) * sum(y * y for y in right))
    return dot / norm if norm else 0.0


def bake_loop(samples: array.array, crossfade: int, pad: int, max_trim: int) -> Loop:
    pre_roll = samples[:crossfade]
    body = array.array("f", samples[crossfade:])
    if crossfade <= 0 or len(body) < max_trim + max(2 * crossfade, pad):
        raise RuntimeError("loop clip too short for its crossfade, trim and pad")

    def tail(trim: int):
        end = len(body) - trim
        return body[end - crossfade:end]

    trim = max(range(max_trim + 1), key=lambda candidate: correlation(tail(candidate), pre_roll))
    match = correlation(tail(trim), pre_roll)
    del body[len(body) - trim:]
    length = len(body)
    coherence = max(0.0, match)
    for k in range(crossfade):
        weight = (k + 0.5) / crossfade
        fade_out, fade_in = 1 - weight, weight
        scale = 1 / math.sqrt(fade_out * fade_out + fade_in * fade_in + 2 * coherence * fade_out * fade_in)
        i = length - crossfade + k
        body[i] = (body[i] * fade_out + pre_roll[k] * fade_in) * scale
    return Loop(body[length - pad:] + body + body[:pad], pad, pad + length, match)


def prepare(cut: Cut, source: str) -> Loop | array.array:
    if not cut.loop:
        return apply_fades(read_pcm(source, cut.start, cut.end - cut.start))
    if cut.start < LOOP_CROSSFADE:
        raise RuntimeError(f"{cut.name}: loop needs {LOOP_CROSSFADE}s of source before its start")
    samples = read_pcm(source, cut.start - LOOP_CROSSFADE, cut.end - cut.start + LOOP_CROSSFADE)
    return bake_loop(samples, round(LOOP_CROSSFADE * RATE), round(LOOP_PAD * RATE), round(LOOP_MAX_TRIM * RATE))


def encode(wav: str, gain_db: float, output: str) -> None:
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav,
         "-af", f"volume={gain_db:.3f}dB", *ENCODE_ARGS, "-map_metadata", "-1", output])


def main(argv: list[str]) -> int:
    if len(argv) > 3:
        print("usage: cut_sfx.py [source-folder] [output-folder]", file=sys.stderr)
        return 2
    source_dir = argv[1] if len(argv) > 1 else DEFAULT_SOURCE
    output_dir = os.path.normpath(argv[2] if len(argv) > 2 else DEFAULT_OUTPUT)
    try:
        for name in sorted({cut.source for cut in CUTS}):
            if not os.path.isfile(os.path.join(source_dir, name)):
                raise RuntimeError(f"missing source file: {os.path.join(source_dir, name)}")
        os.makedirs(output_dir, exist_ok=True)
        with tempfile.TemporaryDirectory() as scratch:
            for cut in CUTS:
                wav = os.path.join(scratch, cut.name + ".wav")
                path = os.path.join(output_dir, cut.name)
                prepared = prepare(cut, os.path.join(source_dir, cut.source))
                write_wav(prepared.samples if isinstance(prepared, Loop) else prepared, wav)
                measured, peak = loudness(wav)
                gain = min(TARGET_LUFS - measured, PEAK_CEILING_DBTP - peak)
                encode(wav, gain, path)
                line = f"{cut.name:<20} {probe_duration(path):6.3f}s {os.path.getsize(path) / 1024:6.1f} KB gain {gain:+6.2f} dB"
                if gain < TARGET_LUFS - measured:
                    line += " PEAK LIMITED"
                if isinstance(prepared, Loop):
                    line += (f" loopStart={prepared.loop_start / RATE:.3f}"
                             f" loopEnd={prepared.loop_end / RATE:.3f} match={prepared.match:.3f}")
                    if prepared.match < LOOP_MIN_MATCH:
                        line += " WEAK MATCH"
                else:
                    scale = 10 ** (gain / 20)
                    effective = effective_loudness_db(array.array("f", (x * scale for x in prepared)), RATE)
                    line += f" level={effective:.1f}"
                print(line)
    except RuntimeError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
