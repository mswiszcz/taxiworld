#!/usr/bin/env python3
"""Batch-generate and build Taxiworld SFX & Cab-Radio Announcer clips via ElevenLabs."""

import argparse
import array
import base64
from dataclasses import dataclass
import html
import json
import math
import os
import random
import ssl
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

SFX_DIR = os.path.dirname(os.path.abspath(__file__))
if SFX_DIR not in sys.path:
    sys.path.insert(0, SFX_DIR)

import cut_sfx

REPO_ROOT = os.path.normpath(os.path.join(SFX_DIR, "..", ".."))
DEFAULT_RAW_DIR = os.path.join(REPO_ROOT, "sfx-raw")
DEFAULT_OUT_DIR = os.path.join(REPO_ROOT, "client", "src", "audio", "sfx")
DEFAULT_LEVELS_FILE = os.path.join(REPO_ROOT, "client", "src", "audio", "sfxLevels.json")
API_BASE = "https://api.elevenlabs.io/v1"
SFX_OUTPUT_FORMAT = "mp3_44100_192"
TTS_OUTPUT_FORMAT = "mp3_44100_128"
SFX_MODEL_ONESHOT = "eleven_text_to_sound_v3"
SFX_MODEL_LOOP = "eleven_text_to_sound_v2"
VOICE_DESIGN_MODEL = "eleven_ttv_v3"
TTS_MODEL = "eleven_v3"
DEFAULT_PROMPT_INFLUENCE = 0.55
SFX_CREDITS_PER_SEC = 40
TTS_CREDITS_PER_CHAR = 1
VOICE_DESIGN_CREDITS = 200
RADIO_FILTER = (
    "highpass=f=380,lowpass=f=3200,"
    "acompressor=threshold=-18dB:ratio=4:attack=5:release=60,"
    "asoftclip=type=tanh:threshold=0.7"
)


@dataclass(frozen=True)
class SfxSpec:
    name: str
    prompt: str
    duration: float
    loop: bool = False

    @property
    def model_id(self) -> str:
        return SFX_MODEL_LOOP if self.loop else SFX_MODEL_ONESHOT


@dataclass(frozen=True)
class AnnouncerLine:
    name: str
    text: str


VOICE_STYLES: dict[str, tuple[str, str]] = {
    "arcade": (
        "Explosive, booming 1990s arcade racing game announcer. Deep gravelly male voice shouting with maximum high-octane stadium energy, dramatic punchy cadence, and hype excitement on every single word.",
        "THREE! TWO! ONE! GO! Step on it! Ten seconds left on the clock! Speedy delivery! Poached! Top shift! Time's up!",
    ),
    "mc": (
        "Cheeky, fast-talking British stadium and gameshow MC. Bright, crisp, cocky London accent bursting with playful energy and theatrical flair, projecting loudly to a roaring crowd with punchy, clipped delivery.",
        "Three, two, one — GO! Come on then, ten seconds left on the clock! Speedy delivery! Fare stolen! Top shift, time's up!",
    ),
    "tannoy": (
        "Stylized retro synthetic British railway station Tannoy PA announcer. Crisp, brisk, slightly metallic and robotic female RP British voice with clipped, authoritative transit broadcast cadence and upbeat precision.",
        "Attention drivers. Three, two, one, GO! Ten seconds remaining on shift. Last fare aboard. Speedy delivery confirmed. Time is up.",
    ),
}

VOICE_DESCRIPTION, VOICE_PREVIEW_TEXT = VOICE_STYLES["arcade"]

SFX_SPECS: tuple[SfxSpec, ...] = (
    # Car-vs-car bumps
    SfxSpec("impact-bump-1", "Punchy arcade car fender bump impact, short metallic crunch and rubber bumper thud, dry exterior street recording, no siren, no engine hum", 0.7),
    SfxSpec("impact-bump-2", "Medium car-to-car side-swipe bumper collision, tight metal dent and plastic bumper thump, dry exterior street recording, no engine hum", 0.7),
    SfxSpec("impact-bump-3", "Heavy taxi front bumper ramming another car, crisp sheet metal crunch and heavy rubber thud, dry exterior, no siren, no music", 0.7),
    SfxSpec("impact-bump-4", "Quick arcade car tap collision, sharp bumper knock and brief chassis rattle, dry exterior street foley", 0.7),
    # Car-vs-wall hits
    SfxSpec("impact-wall-1", "Heavy car bumper crashing into stone wall with brief metal scrape, punchy exterior impact, dry tight decay, no glass shatter", 0.8),
    SfxSpec("impact-wall-2", "Car slamming front corner into concrete kerb wall, solid low chassis thump and short bumper crunch, dry exterior", 0.8),
    SfxSpec("impact-wall-3", "Car scraping hard against brick wall at speed, sharp metallic graze and solid thud, dry exterior", 0.8),
    # Driving physics & vehicle SFX
    SfxSpec("screech-1", "Continuous steady high-pitched rubber car tires squealing and screeching smoothly while drifting on dry tarmac, constant sustained intensity with no fade, no engine roar, no music, no voices", 3.0, loop=True),
    SfxSpec("thud-1", "Heavy taxi suspension bottoming out after jump, deep punchy chassis thump and tyre slap on asphalt, dry exterior", 0.6),
    SfxSpec("thud-2", "Car landing hard on four wheels onto tarmac after big air jump, tight suspension compression thud, dry exterior", 0.6),
    SfxSpec("spin-1", "Sudden car tyre skid spin-out screech on asphalt, short dramatic rubber squeal burst, dry exterior, no engine", 0.9),
    SfxSpec("spin-2", "Sharp screeching 360 car spin-out skid on tarmac street, crisp exterior foley, no music", 0.9),
    SfxSpec("splash-1", "Heavy car plunging into deep river water, big punchy water splash and spray, dry exterior", 1.6),
    SfxSpec("splash-2", "Vehicle splashing hard into river Thames water, massive wet impact and spray tail, exterior", 1.6),
    SfxSpec("whoosh-nitro-1", "Turbocharged car exhaust flame pop followed by rushing nitro boost wind burst, punchy arcade exterior", 1.0),
    SfxSpec("whoosh-nitro-2", "Fast street racer nitro ignition whoosh and brief turbo spool hiss, crisp exterior foley", 1.0),
    SfxSpec("whoosh-nitro-3", "Punchy car boost exhaust crackle and high-speed wind rush, dry exterior", 1.0),
    SfxSpec("shift-pop-1", "Crisp sporty car exhaust upshift crackle pop bang, tight percussive muffled exhaust snap, dry exterior", 0.5),
    SfxSpec("shift-pop-2", "Quick rally car gear shift exhaust backfire pop, punchy short exhaust thump crackle, dry exterior", 0.5),
    SfxSpec("exhaust-burble-1", "Short sporty car off-throttle exhaust decel burble and light crackle pops, dry exterior", 0.7),
    SfxSpec("door-open-1", "Exterior car door latch handle click and brisk swing open on city street, dry", 0.7),
    SfxSpec("door-open-2", "London cab exterior passenger door handle pull and quick unlatch open, dry street", 0.7),
    SfxSpec("door-close-1", "Solid exterior taxi car door slamming shut with tight latch clunk, dry street", 0.6),
    SfxSpec("door-close-2", "Brisk exterior car passenger door slam shut, punchy and tight, dry street", 0.6),
    # Street prop smashes (5 materials)
    SfxSpec("crunch-metal-1", "Metal rubbish bin struck by car and clattering on tarmac, crisp hollow tinny clang, dry exterior", 0.8),
    SfxSpec("crunch-metal-2", "Steel street sign post knocked over and ringing briefly on asphalt, punchy exterior metal crash, dry", 0.8),
    SfxSpec("crunch-metal-3", "Cast iron bollard snapped and bouncing metallic clatter on street, dry exterior", 0.8),
    SfxSpec("crunch-wood-1", "Wooden market crate smashed apart by car, crisp dry wood splintering and brief debris scatter, exterior", 0.8),
    SfxSpec("crunch-wood-2", "Park wooden bench splintering on impact, punchy dry timber crack and tumble, exterior, no room reverb", 0.8),
    SfxSpec("crunch-wood-3", "Wooden market stall collapsing from fast vehicle hit, sharp wood snap and clatter, dry exterior", 0.8),
    SfxSpec("crunch-glass-1", "Red telephone box glass panes shattering outdoors, crisp bright glass break, dry exterior", 0.8),
    SfxSpec("crunch-glass-2", "Bus shelter glass panel smashing cleanly on street, punchy exterior shatter, dry", 0.8),
    SfxSpec("crunch-glass-3", "Outdoor street lamp glass globe popping and shattering on pavement, crisp dry", 0.8),
    SfxSpec("crunch-foliage-1", "Car brushing fast through thick garden hedge bush, leafy whoosh rustle and light twig snap, dry exterior", 0.6),
    SfxSpec("crunch-foliage-2", "Fast vehicle clipping leafy shrub planter, crisp foliage rustle and soft branch snap, dry exterior", 0.6),
    # Feedback & world SFX
    SfxSpec("kaching-1", "Crisp vintage mechanical brass cash register bell ding and drawer pop, punchy joyful arcade reward, dry", 0.9),
    SfxSpec("kaching-2", "Bright antique mechanical till cash register cha-ching bell and drawer slam, crisp dry", 0.9),
    SfxSpec("coin-1", "Single bright brass arcade coin pickup clink chime, crisp and tight, dry", 0.5),
    SfxSpec("coin-2", "Clean metallic gold coin collect ting, bright and punchy, dry", 0.5),
    SfxSpec("coin-3", "Quick bright brass coin chime pickup, crisp arcade foley, dry", 0.5),
    SfxSpec("trail-bonus", "Celebratory cascade of brass coins spilling into a jackpot pile, bright punchy arcade reward, dry", 1.2),
    SfxSpec("speedy-bonus-1", "Bright punchy joyful arcade bonus chime ding fanfare, two crisp ascending bell notes celebrating a speedy reward, clean dry", 0.8),
    SfxSpec("speedy-bonus-2", "Crisp upbeat arcade speedy delivery chime sparkle, short bright ascending twin chime ping, clean dry", 0.8),
    SfxSpec("tick", "Single crisp mechanical taxi meter clock click tick, tight dry mechanical", 0.5),
    SfxSpec("click-1", "Tactile retro dashboard toggle switch click, crisp dry mechanical", 0.5),
    SfxSpec("click-2", "Clean mechanical push-button click, short tight tactile switch, dry", 0.5),
    SfxSpec("cheer-1", "Brief joyful outdoor street crowd cheer and celebratory whoop burst, upbeat London crowd, quick decay", 1.4),
    SfxSpec("cheer-2", "Small enthusiastic sidewalk crowd cheering and clapping briefly outdoors, upbeat quick fade", 1.4),
    SfxSpec("cheer-3", "Playful street onlookers cheering and whistling briefly in excitement, dry exterior", 1.4),
    SfxSpec("bark-1", "Energetic small terrier dog sharp double bark outdoors on street, dry", 0.6),
    SfxSpec("bark-2", "Playful London street dog two quick barks, crisp exterior, dry", 0.6),
    # 7 cosmetic garage horns
    SfxSpec("horn-classic", "Classic London black cab dual-tone car horn beep-beep, crisp exterior street recording, dry", 0.7),
    SfxSpec("horn-bugle", "Playful brass cavalry bugle charge fanfare horn toot on car, crisp exterior, dry", 0.9),
    SfxSpec("horn-duck", "Comedic rubber duck quack double car horn honk, playful exterior, dry", 0.7),
    SfxSpec("horn-bus", "Deep London double-decker bus air horn blast, punchy exterior street recording, dry", 0.9),
    SfxSpec("horn-foghorn", "Deep Thames riverboat foghorn blast, resonant brass horn, exterior", 1.3),
    SfxSpec("horn-chime", "Cheerful vintage ice cream van musical chime horn jingle, crisp exterior, dry", 1.2),
    SfxSpec("horn-tuk", "Nimble high-pitched tuk-tuk scooter double beep-beep horn, crisp exterior, dry", 0.6),
)

ANNOUNCER_LINES: tuple[AnnouncerLine, ...] = (
    AnnouncerLine("announce-count3", "Three!"),
    AnnouncerLine("announce-count2", "Two!"),
    AnnouncerLine("announce-count1", "One!"),
    AnnouncerLine("announce-go", "GO!"),
    AnnouncerLine("announce-ten-seconds", "Ten seconds!"),
    AnnouncerLine("announce-last-fare", "Last fare!"),
    AnnouncerLine("announce-time-up", "Time's up!"),
    AnnouncerLine("announce-poached", "Poached!"),
    AnnouncerLine("announce-stolen", "Fare stolen!"),
    AnnouncerLine("announce-good-shift", "Top shift!"),
    AnnouncerLine("announce-good-shift-2", "Top shift!"),
    AnnouncerLine("announce-bad-shift", "Warm-up done — go again!"),
)


def estimate_credits(
    specs: tuple[SfxSpec, ...] = SFX_SPECS,
    lines: tuple[AnnouncerLine, ...] = ANNOUNCER_LINES,
    takes: int = 2,
) -> dict[str, int]:
    """Estimate ElevenLabs credit spend for SFX, voice design, and announcer takes."""
    sfx_seconds = sum(spec.duration for spec in specs) * takes
    sfx_credits = math.ceil(sfx_seconds * SFX_CREDITS_PER_SEC)
    tts_chars = sum(len(line.text) for line in lines) * takes
    tts_credits = math.ceil(tts_chars * TTS_CREDITS_PER_CHAR)
    voice_credits = VOICE_DESIGN_CREDITS
    return {
        "sfx_clips": len(specs),
        "sfx_seconds": round(sfx_seconds, 1),
        "sfx_credits": sfx_credits,
        "announcer_clips": len(lines),
        "tts_chars": tts_chars,
        "tts_credits": tts_credits,
        "voice_design_credits": voice_credits,
        "total_credits": sfx_credits + tts_credits + voice_credits,
    }


def load_api_key(dotenv_path: str = os.path.join(REPO_ROOT, ".env")) -> str:
    """Resolve ELEVENLABS_API_KEY from environment or local .env without logging it."""
    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if key:
        return key
    if os.path.isfile(dotenv_path):
        with open(dotenv_path, encoding="utf-8") as handle:
            for line in handle:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                name, value = line.split("=", 1)
                if name.strip() == "ELEVENLABS_API_KEY":
                    resolved = value.strip().strip('"').strip("'")
                    if resolved:
                        return resolved
    raise RuntimeError(
        "ELEVENLABS_API_KEY not found in environment or .env. "
        "Export ELEVENLABS_API_KEY=... or add it to .env first."
    )


def _ssl_context() -> ssl.SSLContext:
    """Use macOS system CA bundle when Python's default verify path is absent."""
    if ssl.get_default_verify_paths().cafile is None and os.path.isfile("/etc/ssl/cert.pem"):
        return ssl.create_default_context(cafile="/etc/ssl/cert.pem")
    return ssl.create_default_context()


def api_request(url: str, payload: dict, api_key: str, binary: bool = False) -> bytes | dict:
    """Perform a JSON POST against the ElevenLabs REST API."""
    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg" if binary else "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=120, context=_ssl_context()) as response:
            raw = response.read()
            return raw if binary else json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ElevenLabs API {error.code} on {url}: {detail[:300]}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"ElevenLabs network error on {url}: {error.reason}") from error


def load_json(path: str, default: dict) -> dict:
    if not os.path.isfile(path):
        return dict(default)
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def save_json(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2)
        handle.write("\n")


def read_pcm_filtered(source: str, audio_filter: str | None = None) -> array.array:
    """Decode any audio file to 44.1 kHz mono float32 PCM, optionally applying an ffmpeg filter."""
    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", source]
    if audio_filter:
        args += ["-af", audio_filter]
    args += ["-f", "f32le", "-ac", "1", "-ar", str(cut_sfx.RATE), "-"]
    raw = cut_sfx.run(args).stdout
    samples = array.array("f")
    samples.frombytes(raw)
    if sys.byteorder == "big":
        samples.byteswap()
    return samples


def trim_silence(
    samples: array.array,
    threshold_db: float = -42.0,
    pad_ms: float = 20.0,
    rate: int = cut_sfx.RATE,
) -> array.array:
    """Trim leading and trailing silence relative to peak amplitude, keeping a short pad."""
    if not samples:
        return samples
    peak = max(abs(x) for x in samples)
    if peak <= 0:
        return samples
    threshold = peak * (10 ** (threshold_db / 20))
    first = next((i for i, x in enumerate(samples) if abs(x) >= threshold), 0)
    last = next((i for i in range(len(samples) - 1, -1, -1) if abs(samples[i]) >= threshold), len(samples) - 1)
    pad = round(pad_ms * rate / 1000)
    start = max(0, first - pad)
    end = min(len(samples), last + 1 + pad)
    return array.array("f", samples[start:end])


def merge_sfx_levels(
    existing: dict,
    built_clips: dict[str, float],
    screech_loop: dict | None = None,
) -> dict:
    """Merge newly built clip levels into sfxLevels.json without discarding unbuilt clips."""
    merged = {
        "clips": dict(existing.get("clips", {})),
    }
    merged["clips"].update({name: round(level, 1) for name, level in built_clips.items()})
    merged["clips"] = dict(sorted(merged["clips"].items()))
    if screech_loop is not None:
        merged["screechLoop"] = screech_loop
    elif "screechLoop" in existing:
        merged["screechLoop"] = existing["screechLoop"]
    return merged


def render_audition_html(raw_dir: str, picks: dict[str, str]) -> str:
    """Render a self-contained audition.html page for listening to all generated takes."""
    sections: list[str] = []
    for title, folder, names in (
        ("Sound Effects", "sfx", [spec.name for spec in SFX_SPECS]),
        ("Cab-Radio Announcer", "announcer", [line.name for line in ANNOUNCER_LINES]),
    ):
        rows: list[str] = []
        sub = os.path.join(raw_dir, folder)
        for name in names:
            takes: list[str] = []
            if os.path.isdir(sub):
                takes = sorted(
                    f for f in os.listdir(sub)
                    if f.startswith(f"{name}__take") and f.endswith(".mp3")
                )
            if not takes:
                continue
            picked = picks.get(name, takes[0])
            players = "".join(
                f"<label>{html.escape(t)} {'[PICKED]' if t == picked else ''}"
                f"<audio controls preload='none' src='{html.escape(folder + '/' + t)}'></audio></label>"
                for t in takes
            )
            rows.append(f"<div class='cue'><h3>{html.escape(name)}</h3><div class='takes'>{players}</div></div>")
        if rows:
            sections.append(f"<section><h2>{title}</h2>{''.join(rows)}</section>")
    body = "".join(sections) or "<p>No raw takes generated yet in sfx-raw/.</p>"
    return (
        "<!doctype html><html><meta charset='utf-8'><title>Taxiworld SFX Audition</title>"
        "<style>body{font:14px/1.4 system-ui;max-width:980px;margin:2rem auto;padding:0 1rem;background:#14151a;color:#eee}"
        "h2{border-bottom:1px solid #333;padding-bottom:.4rem} .cue{margin:1rem 0;padding:.8rem;background:#1e2028;border-radius:8px}"
        ".takes{display:flex;flex-wrap:wrap;gap:1rem} label{display:flex;flex-direction:column;gap:.3rem;font-size:12px;color:#bbb}"
        "</style><h1>Taxiworld ElevenLabs Audition</h1>"
        "<p>Update winning filenames in <code>sfx-raw/picks.json</code>, then run <code>python3 tools/sfx/elevenlabs_sfx.py build</code>.</p>"
        f"{body}</html>\n"
    )


def cmd_dry_run(args: argparse.Namespace) -> int:
    summary = estimate_credits(takes=args.takes)
    print(f"SFX specs ({summary['sfx_clips']} clips x {args.takes} takes = {summary['sfx_seconds']}s):")
    for spec in SFX_SPECS:
        mode = "loop v2" if spec.loop else "oneshot v3"
        print(f"  {spec.name:<20} {spec.duration:4.1f}s  [{mode}]  {spec.prompt[:72]}")
    print(f"\nAnnouncer ({summary['announcer_clips']} lines x {args.takes} takes = {summary['tts_chars']} chars):")
    for line in ANNOUNCER_LINES:
        print(f"  {line.name:<20} {line.text}")
    print(
        f"\nEstimated credits (takes={args.takes}): "
        f"SFX ~{summary['sfx_credits']:,} + VoiceDesign ~{summary['voice_design_credits']} "
        f"+ Announcer ~{summary['tts_credits']:,} = ~{summary['total_credits']:,} credits"
    )
    return 0


def cmd_sfx(args: argparse.Namespace) -> int:
    api_key = load_api_key()
    raw_sfx = os.path.join(args.raw_dir, "sfx")
    os.makedirs(raw_sfx, exist_ok=True)
    picks_path = os.path.join(args.raw_dir, "picks.json")
    picks = load_json(picks_path, {})
    specs = [s for s in SFX_SPECS if not args.only or s.name.startswith(args.only)]
    if not specs:
        raise RuntimeError(f"no SFX specs match --only {args.only!r}")
    for spec in specs:
        for take in range(1, args.takes + 1):
            filename = f"{spec.name}__take{take}.mp3"
            dest = os.path.join(raw_sfx, filename)
            if os.path.isfile(dest) and not args.force:
                print(f"skip  {filename} (exists)")
                picks.setdefault(spec.name, filename)
                continue
            payload = {
                "text": spec.prompt,
                "model_id": spec.model_id,
                "duration_seconds": spec.duration,
                "prompt_influence": DEFAULT_PROMPT_INFLUENCE,
            }
            if spec.loop:
                payload["loop"] = True
            url = f"{API_BASE}/sound-generation?output_format={SFX_OUTPUT_FORMAT}"
            audio = api_request(url, payload, api_key, binary=True)
            assert isinstance(audio, bytes)
            with open(dest, "wb") as handle:
                handle.write(audio)
            picks.setdefault(spec.name, filename)
            print(f"wrote {filename} ({len(audio) / 1024:.1f} KB)")
    save_json(picks_path, picks)
    return 0


def render_radio_preview(source: str, dest: str) -> None:
    """Apply cab-radio bandpass/compression/softclip EQ to a raw voice preview."""
    cut_sfx.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            source,
            "-af",
            RADIO_FILTER,
            "-ac",
            "1",
            "-b:a",
            "128k",
            dest,
        ]
    )


def render_voice_audition_html(previews: list[dict[str, str]]) -> str:
    """Render an HTML audition page grouping voice previews by style with Raw and Cab-Radio players."""
    by_style: dict[str, list[dict[str, str]]] = {}
    for entry in previews:
        by_style.setdefault(entry.get("style", "custom"), []).append(entry)
    sections: list[str] = []
    for style, items in by_style.items():
        cards: list[str] = []
        for entry in items:
            pid = entry.get("id", entry.get("index", ""))
            raw_rel = os.path.basename(entry.get("file", ""))
            radio_rel = os.path.basename(entry.get("radio_file", ""))
            raw_player = (
                f"<label>Raw<audio controls preload='none' src='{html.escape(raw_rel)}'></audio></label>"
                if raw_rel
                else ""
            )
            radio_player = (
                f"<label>Cab-Radio EQ<audio controls preload='none' src='{html.escape(radio_rel)}'></audio></label>"
                if radio_rel
                else ""
            )
            cards.append(
                f"<div class='cue'><h3>{html.escape(pid)}</h3>"
                f"<div class='takes'>{radio_player}{raw_player}</div></div>"
            )
        sections.append(f"<section><h2>Style: {html.escape(style)}</h2>{''.join(cards)}</section>")
    body = "".join(sections) or "<p>No voice previews generated yet.</p>"
    return (
        "<!doctype html><html><meta charset='utf-8'><title>Taxiworld Voice Audition</title>"
        "<style>body{font:14px/1.4 system-ui;max-width:980px;margin:2rem auto;padding:0 1rem;background:#14151a;color:#eee}"
        "h2{border-bottom:1px solid #333;padding-bottom:.4rem} .cue{margin:1rem 0;padding:.8rem;background:#1e2028;border-radius:8px}"
        ".takes{display:flex;flex-wrap:wrap;gap:1rem} label{display:flex;flex-direction:column;gap:.3rem;font-size:12px;color:#bbb}"
        "</style><h1>Taxiworld ElevenLabs Voice Design Audition</h1>"
        "<p>Pick a voice ID (e.g. <code>arcade-1</code>, <code>mc-2</code>, <code>tannoy-3</code>) and run <code>python3 tools/sfx/elevenlabs_sfx.py voice-save &lt;id&gt;</code>.</p>"
        f"{body}</html>\n"
    )


def cmd_voice_design(args: argparse.Namespace) -> int:
    api_key = load_api_key()
    preview_dir = os.path.join(args.raw_dir, "voice-previews")
    os.makedirs(preview_dir, exist_ok=True)
    meta_path = os.path.join(preview_dir, "previews.json")
    existing_meta = load_json(meta_path, {})
    existing_previews: list[dict[str, str]] = list(existing_meta.get("previews", []))
    styles = list(VOICE_STYLES.keys()) if args.style == "all" else [args.style]

    kept = [
        p
        for p in existing_previews
        if (args.force and p.get("style") not in styles)
        or (not args.force and p.get("style") not in styles)
    ]
    if not args.force:
        already_styles = {p.get("style") for p in existing_previews}
        styles = [s for s in styles if s not in already_styles]
        if not styles:
            print(f"Voice previews already exist in {preview_dir} (use --force to regenerate).")
            return 0
        kept = existing_previews

    generated: list[dict[str, str]] = []
    for style in styles:
        default_desc, preview_text = VOICE_STYLES[style]
        voice_description = args.prompt or default_desc
        used_seed = args.seed if args.seed is not None else random.randint(1, 2147483647)
        response = api_request(
            f"{API_BASE}/text-to-voice/design",
            {
                "voice_description": voice_description,
                "model_id": VOICE_DESIGN_MODEL,
                "text": preview_text,
                "loudness": 0.7,
                "guidance_scale": args.guidance_scale,
                "seed": used_seed,
            },
            api_key,
        )
        assert isinstance(response, dict)
        previews = response.get("previews", [])
        if not previews:
            raise RuntimeError(f"ElevenLabs returned no voice previews for style '{style}'")
        for index, entry in enumerate(previews, start=1):
            voice_id = entry["generated_voice_id"]
            audio = base64.b64decode(entry["audio_base_64"])
            pid = f"{style}-{index}"
            mp3_path = os.path.join(preview_dir, f"{pid}.mp3")
            radio_path = os.path.join(preview_dir, f"{pid}-radio.mp3")
            with open(mp3_path, "wb") as handle:
                handle.write(audio)
            render_radio_preview(mp3_path, radio_path)
            generated.append(
                {
                    "id": pid,
                    "style": style,
                    "index": str(index),
                    "generated_voice_id": voice_id,
                    "voice_description": voice_description,
                    "seed": str(used_seed),
                    "file": mp3_path,
                    "radio_file": radio_path,
                }
            )
            print(f"{pid}: {mp3_path} / {radio_path} (id={voice_id}, seed={used_seed}, {len(audio) / 1024:.1f} KB)")

    all_previews = kept + generated
    save_json(meta_path, {"previews": all_previews})
    audition_path = os.path.join(preview_dir, "audition-voices.html")
    with open(audition_path, "w", encoding="utf-8") as handle:
        handle.write(render_voice_audition_html(all_previews))
    print(f"Open {audition_path}, then run: voice-save <id>")
    return 0


def cmd_voice_save(args: argparse.Namespace) -> int:
    api_key = load_api_key()
    meta_path = os.path.join(args.raw_dir, "voice-previews", "previews.json")
    meta = load_json(meta_path, {})
    previews = meta.get("previews", [])
    choice = str(args.choice)
    match = next(
        (p for p in previews if p.get("id") == choice or str(p.get("index")) == choice),
        None,
    )
    if not match:
        raise RuntimeError(f"preview {choice!r} not found in {meta_path}; run voice-design first")
    response = api_request(
        f"{API_BASE}/text-to-voice",
        {
            "voice_name": args.name,
            "voice_description": match.get("voice_description", VOICE_DESCRIPTION),
            "generated_voice_id": match["generated_voice_id"],
        },
        api_key,
    )
    assert isinstance(response, dict)
    voice_id = response["voice_id"]
    voice_file = os.path.join(args.raw_dir, "voice.json")
    save_json(voice_file, {"voice_id": voice_id, "name": args.name, "choice": match.get("id", choice)})
    print(f"Saved voice '{args.name}' ({match.get('id', choice)}) -> voice_id={voice_id} ({voice_file})")
    return 0


def cmd_announcer(args: argparse.Namespace) -> int:
    api_key = load_api_key()
    voice_file = os.path.join(args.raw_dir, "voice.json")
    voice_data = load_json(voice_file, {})
    voice_id = args.voice_id or voice_data.get("voice_id")
    if not voice_id:
        raise RuntimeError(f"no voice_id found in {voice_file}; run voice-design + voice-save first (or pass --voice-id)")
    raw_ann = os.path.join(args.raw_dir, "announcer")
    os.makedirs(raw_ann, exist_ok=True)
    picks_path = os.path.join(args.raw_dir, "picks.json")
    picks = load_json(picks_path, {})
    lines = [line for line in ANNOUNCER_LINES if not args.only or line.name.startswith(args.only)]
    if not lines:
        raise RuntimeError(f"no announcer lines match --only {args.only!r}")
    for line in lines:
        for take in range(1, args.takes + 1):
            filename = f"{line.name}__take{take}.mp3"
            dest = os.path.join(raw_ann, filename)
            if os.path.isfile(dest) and not args.force:
                print(f"skip  {filename} (exists)")
                picks.setdefault(line.name, filename)
                continue
            payload = {
                "text": line.text,
                "model_id": args.model,
                "voice_settings": {
                    "stability": 0.5,
                    "similarity_boost": 0.8,
                    "style": 0.45,
                    "use_speaker_boost": True,
                },
            }
            url = f"{API_BASE}/text-to-speech/{voice_id}?output_format={TTS_OUTPUT_FORMAT}"
            audio = api_request(url, payload, api_key, binary=True)
            assert isinstance(audio, bytes)
            with open(dest, "wb") as handle:
                handle.write(audio)
            picks.setdefault(line.name, filename)
            print(f"wrote {filename} ({len(audio) / 1024:.1f} KB)")
    save_json(picks_path, picks)
    return 0


def cmd_audition(args: argparse.Namespace) -> int:
    picks = load_json(os.path.join(args.raw_dir, "picks.json"), {})
    html_text = render_audition_html(args.raw_dir, picks)
    os.makedirs(args.raw_dir, exist_ok=True)
    out = os.path.join(args.raw_dir, "audition.html")
    with open(out, "w", encoding="utf-8") as handle:
        handle.write(html_text)
    print(f"Wrote {out}")
    return 0


def resolve_raw_take(folder: str, name: str, picks: dict[str, str]) -> str | None:
    if not os.path.isdir(folder):
        return None
    picked = picks.get(name)
    if picked and os.path.isfile(os.path.join(folder, picked)):
        return os.path.join(folder, picked)
    fallback = os.path.join(folder, f"{name}__take1.mp3")
    return fallback if os.path.isfile(fallback) else None


def build_clip(
    name: str,
    source: str,
    output: str,
    scratch: str,
    *,
    loop: bool = False,
    radio: bool = False,
) -> tuple[float, dict | None]:
    """Process one raw take into a levelled mono MP3 and return (effective_level_db, loop_meta)."""
    pcm = read_pcm_filtered(source, RADIO_FILTER if radio else None)
    loop_meta: dict | None = None
    if loop:
        crossfade = round(cut_sfx.LOOP_CROSSFADE * cut_sfx.RATE)
        pad = round(cut_sfx.LOOP_PAD * cut_sfx.RATE)
        max_trim = round(cut_sfx.LOOP_MAX_TRIM * cut_sfx.RATE)
        if len(pcm) <= crossfade:
            raise RuntimeError(f"{name}: loop source too short")
        loop_in = array.array("f", pcm[-crossfade:]) + pcm
        baked = cut_sfx.bake_loop(loop_in, crossfade, pad, max_trim)
        samples = baked.samples
        loop_meta = {
            "name": name,
            "loopStart": round(baked.loop_start / cut_sfx.RATE, 3),
            "loopEnd": round(baked.loop_end / cut_sfx.RATE, 3),
        }
    else:
        samples = cut_sfx.apply_fades(trim_silence(pcm))
    wav = os.path.join(scratch, f"{name}.wav")
    cut_sfx.write_wav(samples, wav)
    measured, peak = cut_sfx.loudness(wav)
    gain = min(cut_sfx.TARGET_LUFS - measured, cut_sfx.PEAK_CEILING_DBTP - peak)
    cut_sfx.encode(wav, gain, output)
    if loop_meta is not None:
        final_pcm = read_pcm_filtered(output)
        # Keep integrated loudness for continuous loops.
        final_lufs, _ = cut_sfx.loudness(output)
        loop_meta["lufs"] = round(final_lufs, 1)
        _ = final_pcm
        return round(final_lufs, 1), loop_meta
    scale = 10 ** (gain / 20)
    scaled = array.array("f", (x * scale for x in samples))
    level = round(cut_sfx.effective_loudness_db(scaled, cut_sfx.RATE), 1)
    return level, None


def cmd_build(args: argparse.Namespace) -> int:
    picks = load_json(os.path.join(args.raw_dir, "picks.json"), {})
    os.makedirs(args.out_dir, exist_ok=True)
    built_clips: dict[str, float] = {}
    screech_loop: dict | None = None
    with tempfile.TemporaryDirectory() as scratch:
        for spec in SFX_SPECS:
            if args.only and not spec.name.startswith(args.only):
                continue
            src = resolve_raw_take(os.path.join(args.raw_dir, "sfx"), spec.name, picks)
            if not src:
                continue
            out = os.path.join(args.out_dir, f"{spec.name}.mp3")
            level, loop_meta = build_clip(spec.name, src, out, scratch, loop=spec.loop)
            built_clips[spec.name] = level
            if spec.name == "screech-1" and loop_meta is not None:
                screech_loop = loop_meta
            print(f"built {spec.name + '.mp3':<24} level={level:5.1f} dB")
        for line in ANNOUNCER_LINES:
            if args.only and not line.name.startswith(args.only):
                continue
            src = resolve_raw_take(os.path.join(args.raw_dir, "announcer"), line.name, picks)
            if not src:
                continue
            out = os.path.join(args.out_dir, f"{line.name}.mp3")
            level, _ = build_clip(line.name, src, out, scratch, radio=True)
            built_clips[line.name] = level
            print(f"built {line.name + '.mp3':<24} level={level:5.1f} dB (radio)")
    if not built_clips:
        print("No matching raw takes found in sfx-raw/ to build.")
        return 0
    existing = load_json(args.levels_file, {"clips": {}})
    merged = merge_sfx_levels(existing, built_clips, screech_loop)
    save_json(args.levels_file, merged)
    print(f"Updated {args.levels_file} ({len(built_clips)} clips built).")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Print manifest and credit estimate without calling API")
    parser.add_argument("--raw-dir", default=DEFAULT_RAW_DIR)
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR)
    parser.add_argument("--levels-file", default=DEFAULT_LEVELS_FILE)
    parser.add_argument("--takes", type=int, default=2)
    sub = parser.add_subparsers(dest="command")

    p_sfx = sub.add_parser("sfx", help="Generate SFX takes via ElevenLabs Sound Generation")
    p_sfx.add_argument("--only", help="Only generate clips whose name starts with prefix")
    p_sfx.add_argument("--takes", type=int, default=2)
    p_sfx.add_argument("--force", action="store_true")

    p_vd = sub.add_parser("voice-design", help="Generate synthetic announcer voice previews (v3)")
    p_vd.add_argument("--style", choices=[*VOICE_STYLES.keys(), "all"], default="all")
    p_vd.add_argument("--prompt", help="Override voice description prompt")
    p_vd.add_argument("--seed", type=int, help="Optional RNG seed (default random per call)")
    p_vd.add_argument("--guidance-scale", type=float, default=5.0)
    p_vd.add_argument("--force", action="store_true")

    p_vs = sub.add_parser("voice-save", help="Save chosen voice preview (e.g. arcade-1, mc-2, tannoy-3)")
    p_vs.add_argument("choice", help="Preview id (arcade-1, mc-2, tannoy-3) or index (1, 2, 3)")
    p_vs.add_argument("--name", default="Taxiworld Cab Radio")

    p_ann = sub.add_parser("announcer", help="Generate announcer & countdown clips via TTS")
    p_ann.add_argument("--only", help="Only generate lines whose name starts with prefix")
    p_ann.add_argument("--takes", type=int, default=2)
    p_ann.add_argument("--voice-id", help="Override voice_id from sfx-raw/voice.json")
    p_ann.add_argument("--model", default=TTS_MODEL)
    p_ann.add_argument("--force", action="store_true")

    sub.add_parser("audition", help="Generate sfx-raw/audition.html for comparing takes")

    p_build = sub.add_parser("build", help="Process picked raw takes into client/src/audio/sfx/")
    p_build.add_argument("--only", help="Only build clips whose name starts with prefix")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        if args.dry_run or args.command is None:
            return cmd_dry_run(args)
        handlers = {
            "sfx": cmd_sfx,
            "voice-design": cmd_voice_design,
            "voice-save": cmd_voice_save,
            "announcer": cmd_announcer,
            "audition": cmd_audition,
            "build": cmd_build,
        }
        return handlers[args.command](args)
    except RuntimeError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
