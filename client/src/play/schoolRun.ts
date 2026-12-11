import {
  IDLE_INPUT,
  LESSONS,
  SCHOOL_LEVEL_ID,
  TICK_DT,
  forwardSpeedOf,
  lateralSpeedOf,
  lessonReadout,
  speedOf,
  starsFor,
  type CarSpec,
  type DriveInput,
  type Lesson,
  type LessonEvent,
  type LessonRun,
} from "@taxiworld/shared";
import {
  loadColorblind,
  loadTouchLayout,
  saveColorblind,
  saveTouchLayout,
  type Loadout,
} from "../app/storage.ts";
import { audioEngine } from "../audio/audioEngine.ts";
import { music } from "../audio/musicPlayer.ts";
import { screechIntensity } from "../audio/sound.ts";
import type { CabLook } from "../game/cabLook.ts";
import { loadView, nextView, saveView, type CameraView } from "../game/cameraView.ts";
import { NOBODY, lessonPeople } from "../game/lessonPeople.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { NitroGauge } from "../game/nitro.ts";
import { nextLessonId } from "../game/school.ts";
import { Controls } from "../input/controls.ts";
import { DriveInputSampler, NEUTRAL_CONTROLS, type Action } from "../input/mapping.ts";
import { buzz, isTouchMode } from "../input/touchMode.ts";
import { TouchPad, type TouchLayout } from "../input/touchPad.ts";
import { platform } from "../platform/index.ts";
import { CameraMoments } from "../render/cameraMoments.ts";
import type { CameraDrive } from "../render/chaseCamera.ts";
import { LessonMarkers } from "../render/lessonMarkers.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { isElectricCar } from "../render/vfx/cabFx.ts";
import type { CabPose } from "../render/worldView.ts";
import { BoostTint } from "../ui/boostTint.ts";
import { el } from "../ui/dom.ts";
import { renderLessonResults, type LessonResultsView } from "../ui/lessonResults.ts";
import { LoadingScreen, WARM_PROGRESS } from "../ui/loadingScreen.ts";
import type { MenuSettings } from "../game/menuContext.ts";
import { SchoolHud } from "../ui/schoolHud.ts";
import { TouchControls } from "../ui/touchControls.ts";
import { FrameHistory, type DevVisualFrame } from "../dev/frameHistory.ts";
import { Boarding } from "./boarding.ts";
import { CabFeel } from "./cabFeel.ts";
import { Chatter } from "./chatter.ts";
import { GameAudio } from "./gameAudio.ts";
import type { LessonSaver } from "./lessonSaver.ts";
import { LessonSession } from "./lessonSession.ts";
import { LevelScene, loadLevel, nextPaint, type LoadedLevel } from "./levelScene.ts";
import { OwnCab } from "./ownCab.ts";
import { PropBreaks } from "./propBreaks.ts";
import { StreetSmash, smashersFrom } from "./streetSmash.ts";

const PLACE = "the Driving School";
const SELF = 0;
const BUZZ_SHORT = 25;
const BUZZ_LONG = 60;
const NO_TRAFFIC = new Map();
const EMPTY_DEV_CUSTOMERS: ReadonlySet<number> = new Set();

export interface SchoolCab {
  spec: CarSpec;
  look: CabLook;
}

export interface SchoolRunSetup {
  lesson: Lesson;
  loadout: Loadout;
  kit: PersonaKit;
  cab: Promise<SchoolCab>;
  saver: LessonSaver;
}

export interface SchoolRunCallbacks {
  back: () => void;
}

interface Ready {
  spec: CarSpec;
  attribution: string;
  scene: LevelScene;
  cab: OwnCab;
  feel: CabFeel;
  markers: LessonMarkers;
  touch: TouchControls;
  smash: StreetSmash;
  props: PropBreaks;
  boarding: Boarding;
}

export class SchoolRun {
  private readonly touchPad = new TouchPad({ layout: loadTouchLayout(), enabled: isTouchMode });
  private readonly controls = new Controls([this.touchPad]);
  private readonly sampler = new DriveInputSampler();
  private readonly audio = new GameAudio();
  private readonly nitro = new NitroGauge();
  private readonly overlay = el("div", { class: "school-run" });
  private readonly drive: CameraDrive = { speed: 0, forward: 0, lateral: 0 };
  private readonly chatter = new Chatter();
  private readonly moments = new CameraMoments();
  private cast = NOBODY;
  private loading: LoadingScreen | undefined;
  private ready: Ready | undefined;
  private colorblind = loadColorblind();
  private lesson: Lesson;
  private session: LessonSession | undefined;
  private hud: SchoolHud | undefined;
  private boostTint: BoostTint | undefined;
  private results: LessonResultsView | undefined;
  private input: DriveInput = IDLE_INPUT;
  private lastLiveInput: DriveInput = IDLE_INPUT;
  private readonly devHistory = import.meta.env.DEV
    ? new FrameHistory<DevVisualFrame>()
    : undefined;
  private devScrubFrame: DevVisualFrame | undefined;
  private countdownShown: number | null | undefined;
  private playing = false;
  private frame = 0;
  private lastFrame = 0;
  private time = 0;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly setup: SchoolRunSetup,
    private readonly callbacks: SchoolRunCallbacks,
  ) {
    this.lesson = setup.lesson;
  }

  async start(): Promise<void> {
    const loading = new LoadingScreen({ kicker: "Driving School", name: this.lesson.name });
    this.loading = loading;
    this.container.replaceChildren(loading.root);
    audioEngine.unlock();
    let level: LoadedLevel;
    let ride: SchoolCab;
    try {
      [level, ride] = await Promise.all([
        loadLevel(SCHOOL_LEVEL_ID, loading, PLACE, undefined, this.setup.loadout.car, {
          traffic: false,
        }),
        this.setup.cab,
      ]);
    } catch (error) {
      console.error(error);
      platform.loadingStop();
      if (!this.disposed) loading.fail("Couldn't load the driving school.", this.backButton());
      return;
    }
    if (this.disposed) return;
    const world = level.world;
    world.resetBroken();
    const scene = new LevelScene(level, world, this.setup.kit);
    if (import.meta.env.DEV) {
      scene.devCab = () => {
        const scrubbed = this.devScrubFrame?.own;
        if (scrubbed) {
          return {
            x: scrubbed.pose.x,
            y: scrubbed.pose.y,
            z: scrubbed.pose.z,
            heading: scrubbed.pose.heading,
            speedMps: scrubbed.speedMps,
            car: scrubbed.car,
          };
        }
        const car = this.session?.car;
        if (!car) return undefined;
        return {
          x: car.x,
          y: car.y,
          z: car.z,
          heading: car.heading,
          speedMps: Math.hypot(car.vx, car.vy),
          car: this.setup.loadout.car,
        };
      };
      scene.onDevStartGame = () => {
        this.hud?.modal.close();
      };
      scene.onDevFreezeChange = (frozen) => {
        if (!frozen) {
          this.devScrubFrame = undefined;
          this.devHistory?.seek(Math.max(0, (this.devHistory.count || 1) - 1));
        }
      };
      scene.onDevStepFrame = (delta) => this.stepDevHistory(delta);
      scene.onDevSeekFrame = (index) => this.seekDevHistory(index);
      scene.devFrameHistory = () => {
        const history = this.devHistory;
        if (!history || history.count === 0) return undefined;
        return {
          index: history.index,
          count: history.count,
          offsetSeconds: (history.index - (history.count - 1)) * TICK_DT,
        };
      };
    }
    const seated = { persona: parsedPersona(this.setup.loadout.persona), kit: this.setup.kit };
    const cab = new OwnCab(scene, this.setup.loadout, () => seated, ride.look);
    cab.rig.root.visible = true;
    const shadows = level.quality.shadowMapSize > 0;
    const markers = new LessonMarkers(
      scene.cityView.drawn,
      level.assets.models,
      level.assets.packAtlas,
      shadows,
      {
        vfx: level.quality.vfx,
        reducedMotion: scene.reducedMotion,
        bloom: level.quality.post === "full",
      },
      this.colorblind,
    );
    const smash = new StreetSmash({
      streetLife: scene.cityView.streetLife,
      groundAt: (x, y) => scene.cityView.drawn.height(x, y),
      sound: this.audio.sound,
      words: scene.words,
      effects: () => scene.effects,
      shake: (amount) => scene.camera.kick(0, amount),
      onOwnSmash: (_at, heavy, time) => this.ready?.feel.smashHit(heavy, time),
      vfx: level.quality.vfx,
    });
    scene.effects.director.measure(markers.root, "lesson markers");
    scene.effects.director.measure(smash.chunks.mesh, "street debris");
    scene.effects.director.measure(smash.shards.mesh, "shards");
    scene.stage.scene.add(
      markers.root,
      scene.effects.root,
      smash.chunks.mesh,
      smash.shards.mesh,
      scene.words.root,
    );
    if (import.meta.env.DEV) {
      scene.devNavObjects.push(markers.root);
    }
    this.audio.sound.setHorn(ride.look.horn);
    this.audio.sound.setCar(ride.spec.id);
    scene.effects.setTrailColor(ride.look.trail);
    const touch = new TouchControls(this.touchPad, { items: false });
    const feel = new CabFeel(scene, this.audio.sound, music);
    feel.onPunch = (kind, strength) => cab.rig.punch(kind, strength);
    this.ready = {
      spec: ride.spec,
      attribution: level.city.attribution,
      scene,
      cab,
      feel,
      markers,
      touch,
      smash,
      props: new PropBreaks(level.city, world, scene, smash),
      boarding: new Boarding({
        world,
        kerbSpots: (customer) => scene.worldView.kerbSpots(customer),
        cabPose: () => this.session?.car,
        swingDoor: () => cab.rig.swingDoor(),
      }),
    };
    const tint = (this.boostTint = new BoostTint(level.quality.post === "off"));
    this.container.replaceChildren(
      el(
        "div",
        { class: "game" },
        scene.canvas,
        tint.root,
        touch.root,
        this.overlay,
        touch.rotateOverlay,
        loading.root,
      ),
    );
    loading.progress(WARM_PROGRESS, "Warming up the engine…");
    try {
      await scene.warm();
    } catch (error) {
      this.reveal();
      throw error;
    }
    if (this.disposed) return;
    music.warm("shift");
    this.audio.listen(this.container);
    window.addEventListener("keydown", this.onKey);
    this.begin(this.lesson);
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    await nextPaint();
    await nextPaint();
    if (this.disposed) return;
    this.reveal();
  }

  private reveal(): void {
    platform.loadingStop();
    this.loading?.dispose();
    this.loading = undefined;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.setPlaying(false);
    platform.loadingStop();
    music.setPaused(false);
    window.removeEventListener("keydown", this.onKey);
    this.setup.saver.detach();
    this.loading?.dispose();
    this.controls.dispose();
    this.audio.dispose();
    if (this.ready) {
      this.ready.touch.dispose();
      this.ready.markers.dispose();
      this.ready.smash.dispose();
      this.ready.cab.dispose();
      this.ready.scene.dispose();
    }
    this.container.replaceChildren();
  }

  private begin(lesson: Lesson): void {
    const ready = this.ready;
    if (!ready) return;
    this.lesson = lesson;
    this.hud?.element.remove();
    this.hud = new SchoolHud(
      lesson,
      { retry: () => this.retry(), quit: () => this.callbacks.back() },
      { keyboard: !isTouchMode(), attribution: ready.attribution },
    );
    this.overlay.replaceChildren(this.chatter.root, this.hud.element);
    this.session = new LessonSession(lesson, ready.spec, ready.scene.world, {
      step: (result, speedBefore, car) =>
        ready.feel.step(result, speedBefore, car, this.time, SELF),
      event: (event) => {
        this.cheer(event);
        this.recast();
      },
      done: (run) => this.finish(run),
    });
    ready.markers.setLesson(lesson);
    this.restart();
  }

  private retry(): void {
    this.session?.retry();
    this.restart();
  }

  private restart(): void {
    this.hud?.modal.close();
    this.setup.saver.detach();
    this.results?.element.remove();
    this.results = undefined;
    this.ready?.touch.setPauseShown(true);
    this.input = IDLE_INPUT;
    this.lastLiveInput = IDLE_INPUT;
    this.devHistory?.clear();
    this.devScrubFrame = undefined;
    this.countdownShown = undefined;
    this.setPlaying(false);
    this.cast = this.session ? lessonPeople(this.session.run) : NOBODY;
    this.chatter.hush();
    this.moments.calmDown();
    if (this.ready) {
      this.ready.smash.reset();
      this.ready.boarding.clear();
      this.ready.scene.expireEffects();
      this.ready.scene.setMood("sunny", 0);
      this.ready.scene.camera.reset();
    }
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && this.container.contains(focused)) focused.blur();
  }

  private finish(run: Readonly<LessonRun>): void {
    this.setPlaying(false);
    this.input = IDLE_INPUT;
    const lesson = this.lesson;
    const stars = run.score === null ? 0 : starsFor(lesson, run.score);
    music.setScene("results");
    music.sting(stars >= 2 ? "goodResult" : "badResult");
    const next = nextLessonId(lesson.id);
    this.celebrate(stars);
    const results = renderLessonResults(
      { lesson, score: run.score, stars },
      {
        retry: () => this.retry(),
        ...(next && { next: () => this.begin(LESSONS[next]) }),
        back: () => this.callbacks.back(),
        saveAgain: () => this.setup.saver.saveAgain(),
      },
    );
    this.results = results;
    this.ready?.touch.setPauseShown(false);
    this.overlay.append(results.element);
    results.focus();
    this.setup.saver.begin({ lesson: lesson.id, score: run.score, stars }, results.setSave);
  }

  private cheer(event: LessonEvent): void {
    const ready = this.ready;
    const car = this.session?.car;
    if (!ready || !car) return;
    const { effects } = ready.scene;
    const [x, y, z] = [car.x, car.z, -car.y];
    const sound = this.audio.sound;
    switch (event) {
      case "gateHit":
        sound.blip(1.5);
        effects.pickupBurst(x, y, z);
        buzz(BUZZ_SHORT);
        return;
      case "gateMiss":
        sound.blip(0.5);
        return;
      case "pickup":
        sound.cue("horn");
        sound.cue("doorOpen");
        effects.pickupBurst(x, y, z);
        ready.feel.punch("pickup", 0.85);
        buzz(BUZZ_SHORT);
        return;
      case "dropoff":
        sound.cue("kaching");
        sound.cue("doorClose");
        effects.dropoffBurst(x, y, z);
        ready.feel.punch("pickup", 0.85);
        buzz(BUZZ_LONG);
        return;
      case "launch":
        sound.cue("whoosh");
        return;
      case "landed":
      case "finished":
      case "timeout":
        return;
    }
  }

  private recast(): void {
    const ready = this.ready;
    const session = this.session;
    if (!ready || !session) return;
    const before = this.cast;
    const after = lessonPeople(session.run);
    this.cast = after;
    if (before.riding?.id === after.riding?.id) return;
    const time = this.time;
    if (before.riding) {
      ready.boarding.alight(SELF, time, 0);
      ready.scene.worldView.cheer(time);
      this.chatter.say("thanks", before.riding.id, time);
      this.moments.punch(time);
    }
    if (after.riding) {
      const rider = after.riding;
      ready.boarding.board(SELF, rider.id, rider.stops, rider, time);
      this.chatter.say("board", rider.id, time);
      this.moments.punch(time);
    }
  }

  private celebrate(stars: number): void {
    const ready = this.ready;
    const car = this.session?.car;
    if (!ready || !car) return;
    if (stars === 0) {
      this.audio.sound.cue("fail");
      return;
    }
    this.audio.sound.cue("kaching");
    ready.scene.effects.confetti(car.x, car.z, -car.y, stars / 3);
    ready.cab.rig.celebrate();
    ready.scene.worldView.cheer(this.time);
    buzz(BUZZ_LONG);
  }

  private setPlaying(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing) platform.gameplayStart();
    else platform.gameplayStop();
  }

  private backButton(): HTMLButtonElement {
    const button = el("button", { type: "button", class: "btn" }, "Back to school");
    button.addEventListener("click", () => this.callbacks.back());
    return button;
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (
      event.code !== "KeyR" ||
      event.repeat ||
      this.results ||
      this.hud?.modal.open ||
      isTextField(event.target)
    ) {
      return;
    }
    event.preventDefault();
    this.retry();
  };

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const realDt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const ready = this.ready;
    const devFrozen = import.meta.env.DEV && Boolean(ready?.scene.devFrozen);
    const stepping = devFrozen && (ready?.scene.devStepFrames ?? 0) > 0;
    const devOwnsInput =
      devFrozen || (import.meta.env.DEV && Boolean(ready?.scene.devCameraOwnsInput));
    if (devOwnsInput) {
      this.sampler.update(NEUTRAL_CONTROLS);
      this.controls.takeCommands();
    } else {
      this.sampler.update(this.controls.poll());
      for (const command of this.controls.takeCommands()) this.runCommand(command);
    }
    const session = this.session;
    const hud = this.hud;
    if (!session || !hud) return;
    if (devFrozen && !stepping && ready) {
      music.setPaused(true);
      this.setPlaying(false);
      this.audio.sound.drive({
        speedRatio: 0,
        throttle: 0,
        drifting: false,
        airborne: false,
        boosting: false,
        slip: 0,
      });
      music.drive(undefined);
      this.renderFrozen(ready, realDt);
      return;
    }
    const dt = stepping ? TICK_DT : realDt;
    if (stepping && ready) {
      ready.scene.devStepFrames -= 1;
      ready.scene.stage.advanceFrozenTime(TICK_DT);
    }
    this.time += dt;
    session.paused = hud.modal.open;
    music.setPaused(session.paused || devFrozen);
    if (session.paused) this.input = IDLE_INPUT;
    session.frame(dt, () => (this.input = stepping ? this.lastLiveInput : this.sampler.sample()));
    this.showCountdown(session.countdown);
    this.setPlaying(session.started && !session.run.done && !session.paused && !devFrozen);
    hud.update(
      Math.max(0, this.lesson.timeLimit - session.run.elapsed),
      lessonReadout(session.run),
    );
    this.render(session, dt, realDt);
  };

  private applyDevHistoryFrame(frame: DevVisualFrame): void {
    const ready = this.ready;
    if (!ready) return;
    const { scene, cab } = ready;
    const { stage, worldView } = scene;
    this.devScrubFrame = frame;
    stage.setFrozenTimeAt(frame.skyTime);
    let ownPose: CabPose | undefined;
    if (frame.own) {
      const own = frame.own;
      cab.rig.root.visible = own.cabVisible;
      cab.rig.seat(own.seated);
      cab.place(own.pose, 0, own.motion, own.spin, own.scaleXZ, own.scaleY);
      ownPose = {
        ...own.pose,
        net: own.net,
        vx: own.vx,
        vy: own.vy,
        tier: own.tier,
        effects: own.effects,
        car: own.car,
        persona: own.persona,
        look: own.look,
        braking: own.motion.braking,
        reversing: own.motion.reversing,
        immune: own.immune,
        frame: cab.rig.body.matrixWorld,
        morph: own.morph,
      };
    }
    worldView.update({
      eye: stage.camera.position,
      lens: { fov: stage.camera.fov, height: stage.height },
      time: frame.time,
      dt: 0,
      own: ownPose,
      remotes: frame.remotes,
      traffic: frame.traffic,
      customers: frame.customers,
      carrying: frame.carrying,
      hiddenCustomers: EMPTY_DEV_CUSTOMERS,
      jumpers: [],
      parcels: frame.parcels,
      traps: frame.traps,
    });
  }

  private stepDevHistory(delta: number): boolean {
    const ready = this.ready;
    const history = this.devHistory;
    if (!ready || !history || history.count === 0) return false;
    const steps = Math.trunc(delta);
    if (steps < 0) {
      if (history.index <= 0) return false;
      const target = history.step(steps);
      if (!target) return false;
      this.applyDevHistoryFrame(target);
      return true;
    }
    if (steps > 0) {
      if (!history.atLatest) {
        const target = history.step(steps);
        if (!target) return false;
        this.applyDevHistoryFrame(target);
        return true;
      }
      this.devScrubFrame = undefined;
      ready.scene.devStepFrames += steps;
      return true;
    }
    return false;
  }

  private seekDevHistory(index: number): boolean {
    const history = this.devHistory;
    if (!history || history.count === 0) return false;
    const target = history.seek(index);
    if (!target) return false;
    this.applyDevHistoryFrame(target);
    return true;
  }

  private renderFrozen(ready: Ready, realDt: number): void {
    const { scene, cab } = ready;
    const { stage } = scene;
    const visualTime = this.devScrubFrame?.time ?? this.time;
    scene.applyDevCamera(realDt);
    scene.cityView.animate(visualTime, stage.camera.position);
    scene.words.update(visualTime, stage.camera);
    scene.focusDevShadow(cab.rig.root.position);
    stage.render();
  }

  private runCommand(command: Action): void {
    const hud = this.hud;
    if (!hud || this.results) return;
    if (command === "camera") {
      if (this.ready) this.setView(nextView(this.ready.scene.camera.view));
    } else if (command === "menu") {
      if (hud.modal.open) hud.modal.close();
      else
        hud.modal.showMenu({
          resume: () => hud.modal.close(),
          exit: () => this.callbacks.back(),
          settings: () => this.settings(),
          setView: (view) => this.setView(view),
          setColorblind: (on) => this.setColorblind(on),
          audio: audioEngine,
          setTouchLayout: (layout) => this.setTouchLayout(layout),
        });
    }
  }

  private settings(): MenuSettings {
    return {
      view: this.ready?.scene.camera.view ?? loadView(),
      colorblind: this.colorblind,
      touchLayout: this.touchPad.layout,
    };
  }

  private setColorblind(on: boolean): void {
    this.colorblind = on;
    saveColorblind(on);
    this.ready?.markers.setColorblind(on);
    this.hud?.modal.syncMenu(this.settings());
  }

  private setView(view: CameraView): void {
    if (!this.ready) return;
    this.ready.scene.camera.view = view;
    saveView(view);
    this.hud?.modal.syncMenu(this.settings());
  }

  private setTouchLayout(layout: TouchLayout): void {
    saveTouchLayout(layout);
    this.touchPad.setLayout(layout);
    this.ready?.touch.setLayout(layout);
    this.hud?.modal.syncMenu(this.settings());
  }

  private showCountdown(value: number | null): void {
    if (value === this.countdownShown) return;
    this.countdownShown = value;
    this.hud?.setCountdown(value);
    if (value === null) return;
    if (value === 0) {
      this.audio.sound.cue("go");
      music.setScene("school");
      return;
    }
    this.audio.sound.cue("beep");
  }

  private render(session: LessonSession, dt: number, realDt = dt): void {
    const ready = this.ready;
    if (!ready) return;
    const { spec, scene, cab, feel, markers, touch, smash, props, boarding } = ready;
    const { stage, camera, worldView } = scene;
    const car = session.car;
    const pose = session.pose();
    const input = this.input;
    const forward = forwardSpeedOf({ vx: car.vx, vy: car.vy, heading: pose.heading });
    const speed = speedOf(car);
    const braking = input.handbrake || (input.throttle < 0 && forward > 0.5);
    const reversing = input.throttle < 0 && forward < -0.5;
    const placed = feel.placePose(pose, dt);
    const motion = {
      forward,
      steer: input.steer,
      braking,
      reversing,
      airborne: car.airborne,
      drifting: car.drifting,
      boosting: car.boosting,
      stunt: car.stunt,
      stuntProgress: car.stuntProgress,
    };
    cab.place(placed.pose, placed.dt, motion);
    const own: CabPose = {
      ...pose,
      net: SELF,
      vx: car.vx,
      vy: car.vy,
      tier: cab.tier,
      effects: [],
      car: this.setup.loadout.car,
      persona: this.setup.loadout.persona,
      look: cab.look,
      braking,
      reversing,
      frame: cab.rig.body.matrixWorld,
    };
    const { waiting, riding } = this.cast;
    const carrying = riding !== undefined;
    const jumping = boarding.animate(this.time);
    const seated = boarding.riders.seated(SELF, carrying, jumping.hidden);
    cab.rig.seat(seated);
    const customers = waiting ? [waiting] : [];
    worldView.update({
      eye: stage.camera.position,
      time: this.time,
      dt,
      own,
      remotes: [],
      traffic: NO_TRAFFIC,
      customers,
      carrying,
      hiddenCustomers: jumping.hidden,
      jumpers: jumping.figures,
      parcels: [],
    });

    if (import.meta.env.DEV && this.devHistory) {
      if (!scene.devFrozen) this.lastLiveInput = { ...input };
      this.devScrubFrame = undefined;
      this.devHistory.push({
        time: this.time,
        skyTime: stage.getVisualTime(),
        own: {
          pose: { ...placed.pose },
          motion: { ...motion },
          spin: 0,
          scaleXZ: 1,
          scaleY: 1,
          cabVisible: true,
          seated,
          net: SELF,
          vx: car.vx,
          vy: car.vy,
          tier: cab.tier,
          effects: [],
          car: this.setup.loadout.car,
          persona: this.setup.loadout.persona,
          look: cab.look,
          immune: false,
          speedMps: speed,
        },
        remotes: [],
        traffic: new Map(),
        customers: customers.map((c) => ({ ...c })),
        parcels: [],
        traps: [],
        carrying,
      });
    }
    const smashers = smashersFrom(
      { ...own, z: car.z },
      [],
      NO_TRAFFIC,
      scene.world.groundHeight.bind(scene.world),
    );
    scene.words.focus(pose.x, pose.y);
    props.sync(smashers, this.time, stage.camera.position);
    smash.update(this.time, dt, smashers, stage.camera.position);
    const fx = feel.update(
      pose,
      {
        speed,
        topSpeed: spec.maxSpeed,
        drifting: car.drifting,
        driftCharge: car.driftCharge,
        handbrake: input.handbrake,
        throttle: input.throttle,
        forwardSpeed: forward,
        lateralSpeed: lateralSpeedOf(car),
        airborne: car.airborne,
        airTime: car.airTime,
        boosting: car.boosting,
        boostHeld: input.nitro,
        overdrive: false,
        braking,
        electric: isElectricCar(spec.id),
      },
      dt,
      this.time,
      SELF,
    );
    this.drive.speed = speed;
    this.drive.forward = forward;
    this.drive.lateral = cab.rig.lateral;
    if (!scene.applyDevCamera(realDt)) {
      camera.update(cab.rig, pose, this.drive, dt, car.airborne);
      this.moments.apply(stage.camera, pose, undefined, this.time);
      camera.settle();
    }
    cab.detailDriver(stage);
    worldView.particles.update(dt, stage.camera.position);
    const drawnPose = cab.drawnPose(pose);
    markers.update(session.run, {
      ...drawnPose,
      time: this.time,
      dt,
      viewer: stage.camera.position,
      mountHeading: camera.seated ? pose.heading : undefined,
    });
    scene.cityView.animate(this.time, stage.camera.position);
    scene.streetParticles.update(this.time, dt, own, worldView.carThreats, stage.camera.position);
    scene.effects.update(drawnPose, fx, dt, stage.camera, stage.height);
    scene.words.update(this.time, stage.camera);
    const detachedCam = import.meta.env.DEV && scene.devCameraDetached;
    if (detachedCam) {
      stage.resetSpeedFeel();
      this.boostTint?.set(0);
    } else {
      this.boostTint?.set(feel.boostCues(fx, Math.abs(speed) / spec.maxSpeed, dt).grade);
    }
    scene.focusDevShadow(cab.rig.root.position);
    stage.render();
    if (!session.paused && dt < 0.1) stage.adaptDpr(dt * 1000);
    this.chatter.update(
      this.time,
      { camera: stage.camera, width: stage.width, height: stage.height },
      { ...pose, size: cab.rig },
      waiting && {
        id: waiting.id,
        x: waiting.x,
        y: waiting.y,
        z: scene.cityView.drawn.height(waiting.x, waiting.y),
      },
    );
    this.audio.sound.drive(
      session.paused
        ? { speedRatio: 0, throttle: 0, drifting: false, airborne: false, boosting: false, slip: 0 }
        : {
            speedRatio: speed / spec.maxSpeed,
            throttle: input.throttle,
            drifting: car.drifting,
            airborne: car.airborne,
            boosting: car.boosting,
            wetness: scene.wetness,
            slip: screechIntensity(
              car.vx,
              car.vy,
              car.heading,
              speed / spec.maxSpeed,
              car.airborne,
              input.handbrake,
              input.throttle,
            ),
          },
    );
    music.drive(
      session.paused
        ? undefined
        : {
            speedRatio: speed / spec.maxSpeed,
            throttle: input.throttle,
            airborne: car.airborne,
            boosting: car.boosting,
          },
    );
    const nitro = this.nitro.update(car.nitro, car.boosting, dt);
    if (!session.paused && nitro.becameReady) this.audio.sound.nitroReady();
    touch.setNitroReady(nitro.ready);
    touch.setAirborne(car.airborne);
  }
}

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
