import { audioEngine, type AudioBuses, type AudioEngine } from "./audioEngine.ts";
import { mixStore } from "./mix.ts";
import { cachedMusic, pruneMusicCache } from "./musicCache.ts";
import {
  MixEnvelope,
  nextSong,
  OPEN_CUTOFF,
  panicState,
  songRole,
  type DriveState,
  type MusicScene,
  type SongRole,
} from "./musicDirector.ts";
import { SFX_URLS } from "./sfx.ts";
import {
  MUSIC,
  type ClipEntry,
  type MusicCatalogue,
  type SongEntry,
  type StingId,
} from "./tracks.ts";

const TICK_MS = 50;
const MAX_DT = 0.25;
const CROSSFADE = 1.5;
const FADE_IN = 0.3;
const SILENCE_FADE = 0.5;
const PANIC_SONG_FADE = 0.3;
const PANIC_IN = 0.2;
const PANIC_OUT = 0.5;
const PANIC_STOP = 0.3;
const RESUME_FADE = 1.0;
const STING_DUCK = 0.35;
const STING_LEVEL = 0.35;
const DUCK_ATTACK = 0.03;
const DUCK_RELEASE = 0.25;
const MIX_SMOOTHING = 0.3;
const CUTOFF_SMOOTHING = 0.08;
const LEVEL_GLIDE = 0.05;
const RETRY_SECONDS = 5;
const MAX_FAILED_LOADS = 3;
const UNDUCKED_STINGS: ReadonlySet<StingId> = new Set(["go", "panicEnter"]);

interface Deck {
  audio: HTMLAudioElement;
  gain: GainNode;
  song?: SongEntry;
  objectUrl?: string;
  stopAt?: number;
  hiddenPaused: boolean;
  rotated: boolean;
}

interface Graph {
  buses: AudioBuses;
  filter: BiquadFilterNode;
  mix: GainNode;
  duck: GainNode;
  panicGain: GainNode;
  decks: [Deck, Deck];
}

type BufferId = StingId | "panic";
type WarmStage = "menu" | "shift";

function fadeTo(param: AudioParam, value: number, now: number, seconds: number): void {
  const from = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  param.linearRampToValueAtTime(value, now + seconds);
}

function cut(deck: Deck, now: number): void {
  deck.audio.pause();
  deck.gain.gain.cancelScheduledValues(now);
  deck.gain.gain.value = 0;
  deck.stopAt = undefined;
  deck.hiddenPaused = false;
}

function fadeRank(deck: Deck): number {
  if (deck.audio.paused) return deck.stopAt === undefined ? -2 : -1;
  return deck.stopAt ?? Infinity;
}

function playMedia(audio: HTMLAudioElement): void {
  void Promise.resolve(audio.play()).catch(() => undefined);
}

export class MusicPlayer {
  private started = false;
  private primed = false;
  private readonly warmed = new Set<WarmStage>();
  private warming: Promise<void> = Promise.resolve();
  private resolveReady: (buses: AudioBuses) => void = () => undefined;
  private readonly ready = new Promise<AudioBuses>((resolve) => {
    this.resolveReady = resolve;
  });
  private graph?: Graph;
  private buffers = new Map<BufferId, AudioBuffer>();
  private scene: MusicScene = "silent";
  private audible?: 0 | 1;
  private lastSongId?: string;
  private ticket = 0;
  private pendingRole?: SongRole;
  private crossfadeUntil = 0;
  private goPlaying = false;
  private panic = false;
  private panicSource?: AudioBufferSourceNode;
  private panicDeck?: Deck;
  private timeLeft?: number;
  private driveState?: DriveState;
  private paused = false;
  private lastTick?: number;
  private failedLoads = 0;
  private retryAt?: number;
  private readonly envelope = new MixEnvelope();

  constructor(
    private readonly engine: AudioEngine,
    private readonly catalogue: MusicCatalogue = MUSIC,
    private readonly load: (url: string) => Promise<Blob | undefined> = cachedMusic,
    private readonly random: () => number = Math.random,
    private readonly createAudio: () => HTMLAudioElement = () => new Audio(),
    private readonly clock: () => number = () => performance.now() / 1000,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.engine.onReady((buses) => {
      this.build(buses);
      this.resolveReady(buses);
    });
    this.engine.onGesture(() => this.onGesture());
    mixStore.onChange(() => {
      if (this.graph) this.applyLevels(this.graph);
    });
    setInterval(() => {
      if (this.graph) this.tick(this.graph);
    }, TICK_MS);
    document.addEventListener("visibilitychange", () => this.onVisibility());
  }

  warm(stage: WarmStage): void {
    if (this.warmed.has(stage)) return;
    this.warmed.add(stage);
    const work = stage === "menu" ? () => this.warmMenu() : () => this.warmShift();
    this.warming = this.warming.then(work);
  }

  setScene(scene: MusicScene): void {
    if (scene !== this.scene) {
      this.failedLoads = 0;
      this.retryAt = undefined;
    }
    this.scene = scene;
    if (scene !== "shift" && scene !== "school") this.driveState = undefined;
    if (songRole(scene) === undefined) this.timeLeft = undefined;
    this.applyScene();
  }

  setTimeLeft(seconds: number | undefined): void {
    this.timeLeft = seconds;
  }

  drive(state: DriveState | undefined): void {
    this.driveState = state;
  }

  impact(strength: number): void {
    this.envelope.impact(strength);
  }

  spin(): void {
    this.envelope.spin();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  sting(id: StingId): void {
    const graph = this.graph;
    const buffer = this.buffers.get(id);
    if (!graph || !buffer) return;
    const context = graph.buses.context;
    const now = this.now(graph);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = this.catalogue.stings[id].gain * STING_LEVEL;
    source.connect(gain);
    gain.connect(graph.buses.master);
    if (id === "go") this.goPlaying = true;
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (id === "go") {
        this.goPlaying = false;
        this.applyScene();
      }
      if (id === "panicEnter") this.startPanicLoop(graph);
    };
    source.start();
    if (!UNDUCKED_STINGS.has(id) && this.musicAudible(graph)) {
      const duck = graph.duck.gain;
      duck.cancelScheduledValues(now);
      duck.setTargetAtTime(STING_DUCK, now, DUCK_ATTACK);
      duck.setTargetAtTime(1, now + buffer.duration, DUCK_RELEASE);
    }
  }

  private build(buses: AudioBuses): void {
    const context = buses.context;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = OPEN_CUTOFF;
    const mix = context.createGain();
    const duck = context.createGain();
    filter.connect(mix);
    mix.connect(duck);
    duck.connect(buses.music);
    const panicGain = context.createGain();
    panicGain.gain.value = 0;
    panicGain.connect(filter);
    const deck = (): Deck => {
      const audio = this.createAudio();
      audio.preload = "auto";
      const gain = context.createGain();
      gain.gain.value = 0;
      context.createMediaElementSource(audio).connect(gain);
      gain.connect(filter);
      return { audio, gain, hiddenPaused: false, rotated: false };
    };
    this.graph = { buses, filter, mix, duck, panicGain, decks: [deck(), deck()] };
    this.applyScene();
  }

  private applyLevels(graph: Graph): void {
    const now = this.now(graph);
    const deck = this.audibleDeck();
    if (deck?.song && deck.stopAt === undefined && now >= this.crossfadeUntil) {
      deck.gain.gain.setTargetAtTime(deck.song.gain, now, LEVEL_GLIDE);
    }
    if (this.panicSource) {
      graph.panicGain.gain.setTargetAtTime(this.catalogue.panic.gain, now, LEVEL_GLIDE);
    }
  }

  private now(graph: Graph): number {
    return graph.buses.context.currentTime;
  }

  private audibleDeck(): Deck | undefined {
    return this.audible === undefined ? undefined : this.graph?.decks[this.audible];
  }

  private applyScene(): void {
    const graph = this.graph;
    if (!graph) return;
    if (this.scene !== "shift") this.stopPanic(graph);
    const role = songRole(this.scene);
    if (role === undefined) {
      this.silence(graph);
      return;
    }
    if ((this.goPlaying && role === "shift") || this.pendingRole === role) return;
    const deck = this.audibleDeck();
    if (deck?.song?.role === role && !deck.audio.ended) return;
    void this.startNext(role);
  }

  private silence(graph: Graph): void {
    this.ticket += 1;
    this.pendingRole = undefined;
    const now = this.now(graph);
    for (const deck of graph.decks) {
      if (deck.hiddenPaused) cut(deck, now);
      if (deck.audio.paused) continue;
      fadeTo(deck.gain.gain, 0, now, SILENCE_FADE);
      deck.stopAt = now + SILENCE_FADE;
    }
    this.audible = undefined;
  }

  private async startNext(role: SongRole): Promise<void> {
    const pool = this.catalogue.songs.filter((song) => song.role === role);
    const id = nextSong(
      pool.map((song) => song.id),
      this.lastSongId,
      this.random,
    );
    const song = pool.find((entry) => entry.id === id);
    if (!song) return;
    this.ticket += 1;
    const ticket = this.ticket;
    this.pendingRole = role;
    const blob = await this.load(song.url).catch(() => undefined);
    if (ticket !== this.ticket) return;
    this.pendingRole = undefined;
    if (blob && this.graph) {
      this.failedLoads = 0;
      this.retryAt = undefined;
      this.playSong(this.graph, song, blob);
      return;
    }
    this.failedLoads += 1;
    this.retryAt = this.failedLoads < MAX_FAILED_LOADS ? this.clock() + RETRY_SECONDS : undefined;
  }

  private retryLoad(): void {
    const role = songRole(this.scene);
    if (this.retryAt === undefined || role === undefined || this.clock() < this.retryAt) return;
    const deck = this.audibleDeck();
    const audible = deck?.song?.role === role && !deck.audio.paused && !deck.audio.ended;
    if (audible || this.pendingRole !== undefined || this.panic) return;
    if (this.goPlaying && role === "shift") return;
    this.retryAt = undefined;
    void this.startNext(role);
  }

  private playSong(graph: Graph, song: SongEntry, blob: Blob): void {
    const now = this.now(graph);
    const from = this.audibleDeck();
    const index = this.freeDeck(graph);
    const deck = graph.decks[index];
    cut(deck, now);
    if (deck.objectUrl) URL.revokeObjectURL(deck.objectUrl);
    deck.objectUrl = URL.createObjectURL(blob);
    deck.song = song;
    deck.rotated = false;
    deck.audio.src = deck.objectUrl;
    deck.audio.currentTime = 0;
    playMedia(deck.audio);
    const fade = from && !from.audio.paused ? CROSSFADE : FADE_IN;
    fadeTo(deck.gain.gain, song.gain, now, fade);
    if (from) {
      fadeTo(from.gain.gain, 0, now, fade);
      from.stopAt = now + fade;
    }
    this.audible = index;
    this.lastSongId = song.id;
    this.crossfadeUntil = now + fade;
  }

  private freeDeck(graph: Graph): 0 | 1 {
    if (this.audible !== undefined) return this.audible === 0 ? 1 : 0;
    const [first, second] = graph.decks;
    return fadeRank(second) < fadeRank(first) ? 1 : 0;
  }

  private musicAudible(graph: Graph): boolean {
    return (
      this.panicSource !== undefined ||
      graph.decks.some((deck) => deck.song !== undefined && !deck.audio.paused)
    );
  }

  private enterPanic(graph: Graph): void {
    this.panic = true;
    if (!this.buffers.has("panic")) return;
    const now = this.now(graph);
    const deck = this.audibleDeck();
    if (deck) {
      fadeTo(deck.gain.gain, 0, now, PANIC_SONG_FADE);
      deck.stopAt = now + PANIC_SONG_FADE;
      this.panicDeck = deck;
    }
    if (this.buffers.has("panicEnter")) this.sting("panicEnter");
    else this.startPanicLoop(graph);
  }

  private startPanicLoop(graph: Graph): void {
    const buffer = this.buffers.get("panic");
    if (!buffer || !this.panic || this.panicSource) return;
    const { loopStart, loopEnd, gain } = this.catalogue.panic;
    const source = graph.buses.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = loopEnd;
    source.connect(graph.panicGain);
    source.start();
    fadeTo(graph.panicGain.gain, gain, this.now(graph), PANIC_IN);
    this.panicSource = source;
  }

  private fadePanic(graph: Graph, seconds: number): void {
    const source = this.panicSource;
    if (!source) return;
    const now = this.now(graph);
    fadeTo(graph.panicGain.gain, 0, now, seconds);
    source.stop(now + seconds);
    this.panicSource = undefined;
  }

  private leavePanic(graph: Graph): void {
    this.panic = false;
    this.fadePanic(graph, PANIC_OUT);
    const deck = this.panicDeck;
    this.panicDeck = undefined;
    if (!deck?.song) return;
    deck.stopAt = undefined;
    playMedia(deck.audio);
    fadeTo(deck.gain.gain, deck.song.gain, this.now(graph), RESUME_FADE);
  }

  private stopPanic(graph: Graph): void {
    this.panic = false;
    this.panicDeck = undefined;
    this.fadePanic(graph, PANIC_STOP);
  }

  private tick(graph: Graph): void {
    const now = this.now(graph);
    const time = this.clock();
    const dt =
      this.lastTick === undefined ? 0 : Math.min(MAX_DT, Math.max(0, time - this.lastTick));
    this.lastTick = time;
    for (const deck of graph.decks) {
      if (deck.stopAt === undefined || now < deck.stopAt) continue;
      deck.audio.pause();
      deck.stopAt = undefined;
      deck.hiddenPaused = false;
    }
    if (this.scene === "shift") {
      const panic = panicState(this.panic, this.timeLeft);
      if (panic && !this.panic) this.enterPanic(graph);
      else if (!panic && this.panic) this.leavePanic(graph);
    }
    this.rotate(now);
    this.retryLoad();
    const target = this.envelope.update(dt, this.driveState, this.paused);
    graph.mix.gain.setTargetAtTime(target.gain, now, MIX_SMOOTHING);
    graph.filter.frequency.setTargetAtTime(target.cutoff, now, CUTOFF_SMOOTHING);
  }

  private rotate(now: number): void {
    const deck = this.audibleDeck();
    if (!deck?.song || deck.rotated || this.panic || now < this.crossfadeUntil) return;
    const role = songRole(this.scene);
    if (role === undefined || role !== deck.song.role || this.pendingRole !== undefined) return;
    const { duration, currentTime } = deck.audio;
    if (!Number.isFinite(duration) || currentTime < duration - CROSSFADE) return;
    deck.rotated = true;
    void this.startNext(role);
  }

  private onGesture(): void {
    const graph = this.graph;
    if (!graph) return;
    const held = this.panic ? [] : [this.audibleDeck(), this.panicDeck];
    for (const deck of held) {
      if (deck?.song && deck.audio.paused && !deck.audio.ended) playMedia(deck.audio);
    }
    if (this.primed) return;
    this.primed = true;
    for (const deck of graph.decks) {
      if (deck.song) continue;
      playMedia(deck.audio);
      deck.audio.pause();
    }
  }

  private onVisibility(): void {
    const graph = this.graph;
    if (!graph) return;
    for (const deck of graph.decks) {
      if (document.hidden && !deck.audio.paused) {
        deck.audio.pause();
        deck.hiddenPaused = true;
      } else if (!document.hidden && deck.hiddenPaused) {
        deck.hiddenPaused = false;
        playMedia(deck.audio);
      }
    }
  }

  private clips(): [BufferId, ClipEntry][] {
    const { stings, panic } = this.catalogue;
    return [...(Object.entries(stings) as [StingId, ClipEntry][]), ["panic", panic]];
  }

  private async warmMenu(): Promise<void> {
    const clips = this.clips();
    const blobs = await Promise.all(clips.map(([, clip]) => this.fetchClip(clip.url)));
    await this.fetchSongs("menu");
    const { context } = await this.ready;
    for (const [index, [id, clip]] of clips.entries()) {
      const blob = blobs[index];
      if (!blob) continue;
      try {
        this.buffers.set(id, await context.decodeAudioData(await blob.arrayBuffer()));
      } catch (error) {
        console.warn(`music: cannot decode ${clip.url}`, error);
      }
    }
  }

  private async warmShift(): Promise<void> {
    await this.fetchSongs("shift");
    const urls = [
      ...this.catalogue.songs.map((song) => song.url),
      ...this.clips().map(([, clip]) => clip.url),
      ...SFX_URLS,
    ];
    await pruneMusicCache(urls).catch(() => undefined);
  }

  private async fetchSongs(role: SongRole): Promise<void> {
    for (const song of this.catalogue.songs.filter((entry) => entry.role === role)) {
      await this.fetchClip(song.url);
    }
  }

  private async fetchClip(url: string): Promise<Blob | undefined> {
    try {
      const blob = await this.load(url);
      if (!blob) console.warn(`music: cannot load ${url}`);
      return blob;
    } catch (error) {
      console.warn(`music: cannot load ${url}`, error);
      return undefined;
    }
  }
}

export const music = new MusicPlayer(audioEngine);
