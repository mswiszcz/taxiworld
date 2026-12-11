import {
  CARS,
  CHAOS_ORBS,
  CITY_MOOD_META,
  FINAL_COUNTDOWN_SECONDS,
  IDLE_INPUT,
  ITEMS,
  QUICK_CHAT_COOLDOWN_SECONDS,
  TICK_DT,
  RoadGraph,
  cabBuild,
  forwardSpeedOf,
  lateralSpeedOf,
  nameFromSeed,
  pickPublicMood,
  resolveChaosPedestal,
  speedOf,
  type CarSpec,
  type CityData,
  type CityEvent,
  type CityId,
  type CityMood,
  type CollisionWorld,
  type CustomerView,
  type DriveInput,
  type LicenceGrade,
  type QuickChatId,
  type ShopState,
  type Vec2,
} from "@taxiworld/shared";
import { MathUtils, Vector3, type Object3D } from "three";
import {
  loadColorblind,
  loadGps,
  loadGuideArrow,
  loadTouchLayout,
  saveColorblind,
  saveGps,
  saveGuideArrow,
  saveSoloIntroDone,
  saveTouchLayout,
  type Loadout,
} from "../app/storage.ts";
import { audioEngine } from "../audio/audioEngine.ts";
import { PANIC_ENTER_SECONDS } from "../audio/musicDirector.ts";
import { music } from "../audio/musicPlayer.ts";
import { screechIntensity } from "../audio/sound.ts";
import { spatialCue } from "../audio/spatial.ts";
import { cabLook, type CabLook } from "../game/cabLook.ts";
import { resolveQuickChatWheel } from "../game/quickChatWheel.ts";
import { loadView, nextView, saveView, VIEW_LABELS, type CameraView } from "../game/cameraView.ts";
import { dialMaxMph, toMph } from "../game/dial.ts";
import { ratingWindow } from "../game/fare.ts";
import { formatMoney, itemName, ratingLabel, tipPanel } from "../game/format.ts";
import { shopBuild } from "../game/garage.ts";
import { landmarkMarks, type LandmarkMark } from "../game/landmarkMarks.ts";
import { SOLO_MENU, type MenuSettings } from "../game/menuContext.ts";
import {
  loadMinimapMode,
  MINIMAP_LABELS,
  nextMinimapMode,
  saveMinimapMode,
  type MinimapMode,
  type MinimapStyle,
} from "../game/minimapMode.ts";
import {
  CLOSE_RANGE,
  Navigator,
  bearingTo,
  metresLeft,
  nearestCustomer,
  remainingRoute,
} from "../game/navigation.ts";
import { NitroGauge } from "../game/nitro.ts";
import { ComboMeter, isComboAudioTier } from "../game/tipStack.ts";
import { dropoffLabel, objective } from "../game/objective.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { driftSteerSign, driftStopInput, driftStopped } from "../game/shiftEnd.ts";
import { fareReadout, passengerLabel } from "../game/passengerCopy.ts";
import {
  SoloSession,
  type SoloBotState,
  type SoloEvent,
  type SoloMode,
  type SoloPrompt,
  type SoloResult,
} from "../game/soloSession.ts";
import { Controls } from "../input/controls.ts";
import { DriveInputSampler, NEUTRAL_CONTROLS, type Action } from "../input/mapping.ts";
import { buzz, isTouchMode } from "../input/touchMode.ts";
import { TouchPad, type TouchLayout } from "../input/touchPad.ts";
import { platform } from "../platform/index.ts";
import type { CameraDrive } from "../render/chaseCamera.ts";
import { cabLabels } from "../render/cabSize.ts";
import { loadModel } from "../render/assets.ts";
import { toScene } from "../render/coords.ts";
import {
  JUGGERNAUT_CAMERA_HEIGHT,
  JuggernautMorph,
  type ScaleMode,
} from "../render/juggernautMorph.ts";
import { ChaosOrbBeacon, DestinationBeacon, GuideArrow, PickupRing } from "../render/markers.ts";
import { SpeedCameraView } from "../render/speedCameraView.ts";
import {
  ShiftPhotoAlbum,
  postcardPhotoRequest,
  speedCamPhotoRequest,
} from "../game/shiftPhotos.ts";
import { SpeedCameraTracker, planSpeedCameras } from "../game/speedCameras.ts";
import { cabSize } from "../render/models/car.ts";
import { PASSENGER_HEX } from "../render/models/people.ts";
import { personaBadge } from "../render/persona/badge.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { RouteRibbon } from "../render/routeRibbon.ts";
import type { TrafficPose } from "../render/trafficPoses.ts";
import { BumpWatch, type Bump } from "../render/vfx/comicWords.ts";
import { isElectricCar } from "../render/vfx/cabFx.ts";
import type { CabPose } from "../render/worldView.ts";
import { BoostTint } from "../ui/boostTint.ts";
import { el, setText } from "../ui/dom.ts";
import { Hud } from "../ui/hud.ts";
import { itemIcon } from "../ui/icons.ts";
import { LoadingScreen, WARM_PROGRESS } from "../ui/loadingScreen.ts";
import { Minimap } from "../ui/minimap.ts";
import { NameTags } from "../ui/nameTags.ts";
import { QuickChatWheel } from "../ui/quickChatWheel.ts";
import { TouchControls } from "../ui/touchControls.ts";
import {
  FrameHistory,
  cloneCabPoses,
  cloneTrafficMap,
  type DevVisualFrame,
} from "../dev/frameHistory.ts";
import { Boarding } from "./boarding.ts";
import { CabFeel } from "./cabFeel.ts";
import { Chatter, hailTarget } from "./chatter.ts";
import { GameAudio } from "./gameAudio.ts";
import { PlayerEmotes, type EmoteTarget } from "./playerEmotes.ts";
import { MAX_STEPS_PER_FRAME } from "./lessonSession.ts";
import { LevelScene, loadLevel, nextPaint, type LoadedLevel } from "./levelScene.ts";
import { OwnCab } from "./ownCab.ts";
import { prefetchLevel } from "./preloader.ts";
import { PropBreaks } from "./propBreaks.ts";
import { StreetSmash, smashersFrom } from "./streetSmash.ts";

const SOLO_LEVEL_ID = "london-westminster";
const SELF = 0;
const HUD_BADGE_PIXELS = 72;
const BURST_HEIGHT = 2.2;
const TOP_SPEED_FACTOR = 1.25;
const BUZZ_SHORT = 25;
const BUZZ_LONG = 60;
const GOOD_GRADES: ReadonlySet<LicenceGrade> = new Set(["S", "A", "B"]);
const POP = ["#ff5a3c", "#ffd23f", "#ffffff", "#3dff7a"];
const EMPTY_DEV_CUSTOMERS: ReadonlySet<number> = new Set();

export interface SoloRunSetup {
  mode: SoloMode;
  loadout: Loadout;
  kit: PersonaKit;
  shop: ShopState | null;
}

export interface SoloRunCallbacks {
  playLive: () => void;
  home: () => void;
}

interface Ready {
  city: CityData;
  events: readonly CityEvent[];
  world: CollisionWorld;
  graph: RoadGraph;
  spec: CarSpec;
  scene: LevelScene;
  cab: OwnCab;
  morph: JuggernautMorph;
  feel: CabFeel;
  hud: Hud;
  minimap: Minimap;
  beacon: DestinationBeacon;
  chaosBeacon: ChaosOrbBeacon;
  speedCameras: SpeedCameraTracker;
  speedCameraView: SpeedCameraView;
  shiftPhotos: ShiftPhotoAlbum;
  photoHideObjects: Object3D[];
  pickupRing: PickupRing;
  routeRibbon: RouteRibbon;
  touch: TouchControls;
  smash: StreetSmash;
  props: PropBreaks;
  boarding: Boarding;
  landmarks: LandmarkMark[];
}

function promptText(prompt: SoloPrompt, touch: boolean): string | undefined {
  switch (prompt) {
    case "pickup":
      return touch ? "BRAKE IN RING TO PICK UP" : "SLOW DOWN IN RING TO PICK UP";
    case "nitro":
      return touch ? "HOLD NITRO FOR SPEED!" : "HOLD SHIFT FOR NITRO!";
    case "dropoff":
      return "BRAKE IN THE RING TO DROP OFF!";
    case null:
      return undefined;
  }
}

export class SoloRun {
  private readonly touchPad = new TouchPad({ layout: loadTouchLayout(), enabled: isTouchMode });
  private readonly controls = new Controls([this.touchPad]);
  private readonly sampler = new DriveInputSampler();
  private readonly audio = new GameAudio();
  private readonly nitroGauge = new NitroGauge();
  private readonly comboAudio = new ComboMeter();
  private readonly drive: CameraDrive = { speed: 0, forward: 0, lateral: 0 };
  private colorblind = loadColorblind();
  private readonly arrow = new GuideArrow(loadGuideArrow(), false, this.colorblind);
  private readonly navigator = new Navigator();
  private readonly tags = new NameTags();
  private readonly chatter = new Chatter();
  private readonly emotes = new PlayerEmotes();
  private readonly quickChat: QuickChatWheel;
  private readonly projected = new Vector3();
  private readonly cue = el("div", { class: "solo-cue ink", hidden: true, "aria-live": "polite" });
  private readonly botLooks = new Map<number, CabLook>();
  private readonly remotePoses: CabPose[] = [];
  private readonly emoteTargets: EmoteTarget[] = [];
  private readonly trafficPoses = new Map<number, TrafficPose>();
  private readonly knockedTraffic = new Set<number>();
  private readonly bumps = new BumpWatch();
  private readonly bumpHits: Bump[] = [];
  private readonly minimapCabs: { net: number; x: number; y: number; bot: boolean }[] = [];
  private readonly devHistory = import.meta.env.DEV
    ? new FrameHistory<DevVisualFrame>()
    : undefined;
  private devScrubFrame: DevVisualFrame | undefined;
  private lastLiveInput: DriveInput = IDLE_INPUT;

  private mode: SoloMode;
  private personalGps = loadGps();
  private loading: LoadingScreen | undefined;
  private ready: Ready | undefined;
  private session: SoloSession | undefined;
  private boostTint: BoostTint | undefined;
  private routeRevision = -1;
  private passengerColor: string | undefined;
  private passengerName: string | undefined;
  private fareLandmarkId: string | undefined;
  private fareLandmarkName: string | undefined;
  private lastInput: DriveInput = IDLE_INPUT;
  private pendingUseItem = false;
  private finished = false;
  private shiftEndDrift: { steer: 1 | -1; reducedMotion: boolean } | undefined;
  private playing = false;
  private accumulator = 0;
  private lastFrame = 0;
  private frame = 0;
  private time = 0;
  private lastMinimapAt = -Infinity;
  private lastMinimapMode: MinimapMode | undefined;
  private minimapStyle: MinimapStyle = loadMinimapMode();
  private skipAdaptDprFrames = 0;
  private lastLowSecond: number | undefined;
  private lastEmoteAt = -Infinity;
  private lastCueText: string | undefined;
  private soapIntensity = 0;
  private lastMagnetAuraAt = -Infinity;
  private quakeIntensity = 0;
  private quakePulse = 0;
  private lastScaleMode: ScaleMode = "normal";
  private moodIndex: number;
  private mood: CityMood;
  private disposed = false;

  private readonly drawnHeight = (x: number, y: number, z = Infinity): number =>
    this.ready?.scene.cityView.drawn.height(x, y, z) ?? (Number.isFinite(z) ? z : 0);

  constructor(
    private readonly container: HTMLElement,
    private readonly setup: SoloRunSetup,
    private readonly callbacks: SoloRunCallbacks,
  ) {
    this.mode = setup.mode;
    this.moodIndex = setup.mode === "solo" ? 1 : 0;
    this.mood = pickPublicMood(this.moodIndex);
    const wheelSlots = resolveQuickChatWheel(
      setup.shop?.emoteWheel ?? setup.loadout.emoteWheel,
      setup.shop ? new Set(setup.shop.owned) : undefined,
    );
    this.quickChat = new QuickChatWheel({
      slots: wheelSlots,
      onPick: (emote) => this.sendEmote(emote),
      canOpen: () =>
        Boolean(this.ready) &&
        !this.disposed &&
        !this.finished &&
        !(
          import.meta.env.DEV &&
          (Boolean(this.ready?.scene.devFrozen) || Boolean(this.ready?.scene.devCameraOwnsInput))
        ) &&
        !this.ready!.hud.modal.open,
      onHoverChange: () => this.audio.sound.cue("tick"),
      isCoolingDown: () => this.time - this.lastEmoteAt < QUICK_CHAT_COOLDOWN_SECONDS,
    });
  }

  async start(): Promise<void> {
    const loading = new LoadingScreen({
      kicker: this.mode === "rookie" ? "First Shift" : "Solo Practice",
      name: "Westminster",
    });
    this.loading = loading;
    this.container.replaceChildren(loading.root);
    audioEngine.unlock();

    let level: LoadedLevel;
    try {
      level = await loadLevel(
        SOLO_LEVEL_ID,
        loading,
        "Westminster",
        undefined,
        this.setup.loadout.car,
      );
    } catch (error) {
      console.error(error);
      platform.loadingStop();
      if (!this.disposed) loading.fail("Couldn't load Westminster.", this.backButton());
      return;
    }
    if (this.disposed) return;

    prefetchLevel("london", this.setup.kit, this.setup.loadout.car);

    const { city, quality, world } = level;
    world.resetBroken();
    const scene = new LevelScene(level, world, this.setup.kit);
    scene.setMood(this.mood, 0);
    const graph = new RoadGraph(
      city.roads,
      (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
    );
    const shop = this.setup.shop;
    const spec = CARS[this.setup.loadout.car];
    const look = cabLook(
      shop
        ? shopBuild(shop, this.setup.loadout.car, this.setup.loadout.body)
        : cabBuild(this.setup.loadout.car, this.setup.loadout.body, {}, undefined),
    );

    const session = new SoloSession(
      city,
      world,
      graph,
      spec,
      this.mode,
      undefined,
      level.events,
      this.mood,
    );
    this.session = session;
    for (const bot of session.bots) {
      const botLook = cabLook(cabBuild(bot.car, "hackney", {}, undefined));
      this.botLooks.set(bot.net, botLook);
      scene.worldView.prepareCab(bot.car, botLook);
    }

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
      scene.devPowers = {
        grant: (item) => {
          if (this.session) this.session.item = item;
        },
        trigger: (item) => {
          if (!this.session) return;
          this.session.item = item;
          this.pendingUseItem = true;
        },
        clear: () => {
          if (!this.session) return;
          this.session.effects.length = 0;
          this.session.item = null;
          this.session.clearChaosOrb();
        },
        fillNitro: () => {
          if (this.session) this.session.car.nitro = 1;
        },
        spawnOrb: (orb) => {
          this.session?.devSpawnOrb(orb);
        },
        triggerOrb: (orb) => {
          this.session?.devTriggerOrb(orb);
        },
        state: () =>
          this.session
            ? {
                item: this.session.item,
                effects: this.session.effects,
                hasFare: Boolean(this.session.fare),
                chaosOrb: this.session.activeChaosOrb(),
              }
            : undefined,
      };
      scene.onDevMoodChange = (mood) => {
        this.mood = mood;
        this.session?.setMood(mood);
      };
      scene.onDevStartGame = () => {
        this.ready?.hud.modal.close();
        if (this.finished) this.restart();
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

    const markerEffects = {
      vfx: quality.vfx,
      reducedMotion: scene.reducedMotion,
      bloom: quality.post === "full",
    };
    const beacon = new DestinationBeacon(undefined, markerEffects, "dropoff", this.colorblind);
    const chaosBeacon = new ChaosOrbBeacon(undefined, markerEffects);
    void loadModel("chaos_orbs")
      .then((models) => {
        if (!this.disposed) chaosBeacon.setModels(models);
      })
      .catch(() => undefined);
    const cameraSites = planSpeedCameras(city, world);
    const speedCameras = new SpeedCameraTracker(cameraSites);
    const speedCameraView = new SpeedCameraView(cameraSites, markerEffects);
    void loadModel("speed_camera")
      .then((models) => {
        if (!this.disposed) speedCameraView.setModels(models);
      })
      .catch(() => undefined);
    const shiftPhotos = new ShiftPhotoAlbum({ qualityName: quality.name });
    const pickupRing = new PickupRing(undefined, markerEffects, this.colorblind);
    const feel = new CabFeel(scene, this.audio.sound, music);
    feel.onPunch = (kind, strength) => cab.rig.punch(kind, strength);
    this.minimapStyle = loadMinimapMode();
    const initialMapMode: MinimapMode = isTouchMode() ? "mini" : this.minimapStyle;
    const minimap = new Minimap(city, level.events, initialMapMode, this.colorblind);
    const hud = new Hud({
      minimap: minimap.canvas,
      tags: this.tags.root,
      attribution: city.attribution,
      badge: personaBadge(
        parsedPersona(this.setup.loadout.persona),
        HUD_BADGE_PIXELS,
        this.setup.kit,
      ),
      onPrompt: () => undefined,
      menu: SOLO_MENU,
      colorblind: this.colorblind,
    });
    hud.setMapMode(initialMapMode);
    hud.setMaxMph(dialMaxMph(spec.maxSpeed * TOP_SPEED_FACTOR));
    hud.layer(this.chatter.root, this.emotes.root, this.quickChat.root);
    const touch = new TouchControls(this.touchPad, { items: true });
    const tint = (this.boostTint = new BoostTint(quality.post === "off"));
    const smash = new StreetSmash({
      streetLife: scene.cityView.streetLife,
      groundAt: (x, y) => scene.cityView.drawn.height(x, y),
      sound: this.audio.sound,
      words: scene.words,
      effects: () => scene.effects,
      shake: (amount) => scene.camera.kick(0, amount),
      onOwnSmash: (_at, heavy, time) => feel.smashHit(heavy, time),
      vfx: quality.vfx,
    });
    const props = new PropBreaks(city, world, scene, smash);
    const boarding = new Boarding({
      world,
      kerbSpots: (customer) => scene.worldView.kerbSpots(customer),
      cabPose: (net) => {
        if (net === SELF && this.session) return this.session.car;
        return this.session?.bots.find((bot) => bot.net === net)?.state;
      },
      swingDoor: (net) => {
        if (net === SELF) this.ready?.cab.rig.swingDoor();
      },
    });
    this.arrow.setReducedMotion(scene.reducedMotion);
    const routeRibbon = new RouteRibbon(
      quality.name,
      (x, y, fromZ) => scene.cityView.drawn.height(x, y, fromZ),
      scene.reducedMotion,
    );
    const { director } = scene.effects;
    director.measure(routeRibbon.mesh, "route ribbon");
    director.measure(beacon.root, "beacon");
    director.measure(chaosBeacon.root, "chaos beacon");
    director.measure(pickupRing.root, "pickup ring");
    director.measure(smash.chunks.mesh, "street debris");
    director.measure(smash.shards.mesh, "shards");
    scene.stage.scene.add(
      this.arrow.root,
      routeRibbon.mesh,
      beacon.root,
      chaosBeacon.root,
      speedCameraView.root,
      pickupRing.root,
      scene.effects.root,
      smash.chunks.mesh,
      smash.shards.mesh,
      scene.words.root,
    );
    if (import.meta.env.DEV) {
      scene.devNavObjects.push(
        this.arrow.root,
        routeRibbon.mesh,
        beacon.root,
        chaosBeacon.root,
        pickupRing.root,
      );
    }

    const seated = { persona: parsedPersona(this.setup.loadout.persona), kit: this.setup.kit };
    const cab = new OwnCab(scene, this.setup.loadout, () => seated, look);
    cab.rig.root.visible = true;
    this.audio.sound.setHorn(look.horn);
    this.audio.sound.setCar(spec.id);
    scene.effects.setTrailColor(look.trail);

    this.ready = {
      city,
      events: level.events,
      world,
      graph,
      spec,
      scene,
      cab,
      morph: new JuggernautMorph(scene.reducedMotion),
      feel,
      hud,
      minimap,
      beacon,
      chaosBeacon,
      speedCameras,
      speedCameraView,
      shiftPhotos,
      photoHideObjects: [
        this.arrow.root,
        routeRibbon.mesh,
        beacon.root,
        chaosBeacon.root,
        pickupRing.root,
        scene.words.root,
      ],
      pickupRing,
      routeRibbon,
      touch,
      smash,
      props,
      boarding,
      landmarks: landmarkMarks(city.landmarks),
    };

    this.container.replaceChildren(
      el(
        "div",
        { class: "game" },
        scene.canvas,
        tint.root,
        touch.root,
        hud.root,
        this.cue,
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
    music.setScene("shift");
    this.audio.listen(this.container);
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    await nextPaint();
    await nextPaint();
    if (this.disposed) return;
    this.reveal();
    this.announceMood();
  }

  private announceMood(): void {
    const meta = CITY_MOOD_META[this.mood];
    if (!meta.perk) return;
    this.ready?.hud.shout({
      main: `${meta.icon} ${meta.banner}`,
      value: meta.perk,
      tag: meta.tag,
      tone: "bonus",
      durationMs: 2200,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.setPlaying(false);
    platform.loadingStop();
    music.setPaused(false);
    this.loading?.dispose();
    this.ready?.hud.modal.close();
    this.ready?.hud.dispose();
    this.controls.dispose();
    this.ready?.touch.dispose();
    this.audio.dispose();
    this.ready?.cab.dispose();
    this.ready?.smash.dispose();
    this.ready?.routeRibbon.dispose();
    this.ready?.beacon.dispose();
    this.ready?.chaosBeacon.dispose();
    if (this.ready) this.ready.photoHideObjects.length = 0;
    this.ready?.speedCameraView.dispose();
    this.ready?.shiftPhotos.clear();
    this.ready?.pickupRing.dispose();
    this.arrow.dispose();
    this.quickChat.dispose();
    this.emotes.clear();
    this.chatter.hush();
    this.fareLandmarkId = undefined;
    this.fareLandmarkName = undefined;
    this.ready?.minimap.dispose();
    this.ready?.scene.dispose();
  }

  private reveal(): void {
    platform.loadingStop();
    this.loading?.dispose();
    this.loading = undefined;
  }

  private backButton(): HTMLButtonElement {
    const button = el("button", { type: "button", class: "btn" }, "Back to garage");
    button.addEventListener("click", () => this.exitHome());
    return button;
  }

  private joinLive(): void {
    saveSoloIntroDone(true);
    this.callbacks.playLive();
  }

  private exitHome(): void {
    saveSoloIntroDone(true);
    this.callbacks.home();
  }

  private setPlaying(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing) platform.gameplayStart();
    else platform.gameplayStop();
  }

  private restart(): void {
    const ready = this.ready;
    if (!ready) return;
    saveSoloIntroDone(true);
    ready.hud.modal.close();
    ready.hud.dispose();
    this.comboAudio.reset();
    ready.hud.resetCombo(false);
    ready.world.resetBroken();
    ready.boarding.clear();
    ready.routeRibbon.hide();
    ready.beacon.hide();
    ready.pickupRing.hide();
    ready.morph.reset(false);
    this.soapIntensity = 0;
    this.lastMagnetAuraAt = -Infinity;
    this.quakeIntensity = 0;
    this.quakePulse = 0;
    this.lastScaleMode = "normal";
    ready.scene.cityView.setSoapRoads(0, 0);
    ready.scene.cityView.setEarthquake(0, 0);
    this.moodIndex += 1;
    this.mood = pickPublicMood(this.moodIndex);
    ready.scene.setMood(this.mood, 0);
    ready.scene.camera.releaseCar();
    ready.scene.worldView.holdCheer(false);
    this.shiftEndDrift = undefined;
    this.session = new SoloSession(
      ready.city,
      ready.world,
      ready.graph,
      ready.spec,
      this.mode,
      undefined,
      ready.events,
      this.mood,
    );
    this.routeRevision = -1;
    this.passengerColor = undefined;
    this.passengerName = undefined;
    this.fareLandmarkId = undefined;
    this.fareLandmarkName = undefined;
    ready.speedCameras.reset();
    ready.shiftPhotos.clear();
    this.quickChat.close();
    this.emotes.clear();
    this.chatter.hush();
    this.pendingUseItem = false;
    this.finished = false;
    this.accumulator = 0;
    this.lastLowSecond = undefined;
    this.lastCueText = undefined;
    ready.hud.clearEndCountdown();
    ready.hud.clearSpeedLines();
    ready.scene.stage.resetSpeedFeel();
    this.devHistory?.clear();
    this.devScrubFrame = undefined;
    this.lastLiveInput = IDLE_INPUT;
    this.boostTint?.set(0);
    this.cue.hidden = true;
    music.setScene("shift");
    this.announceMood();
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const realDt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    const ready = this.ready;
    const session = this.session;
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

    if (!ready || !session) return;

    if (devFrozen && !stepping) {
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
    if (stepping) {
      ready.scene.devStepFrames -= 1;
      ready.scene.stage.advanceFrozenTime(TICK_DT);
    }
    this.time += dt;

    const paused = ready.hud.modal.open || this.finished;
    music.setPaused(ready.hud.modal.open || devFrozen);
    this.setPlaying(!this.loading && !paused && !devFrozen && !this.disposed);

    if (paused) {
      this.pendingUseItem = false;
      if (this.finished && !ready.hud.modal.open && this.shiftEndDrift) {
        if (driftStopped(session.car)) {
          this.shiftEndDrift = undefined;
          this.lastInput = IDLE_INPUT;
        } else {
          this.accumulator = Math.min(this.accumulator + dt, TICK_DT * MAX_STEPS_PER_FRAME);
          while (this.accumulator >= TICK_DT) {
            this.accumulator -= TICK_DT;
            this.lastInput = driftStopInput(
              session.car,
              this.shiftEndDrift.steer,
              this.shiftEndDrift.reducedMotion,
            );
            session.driftStep(this.lastInput, TICK_DT);
          }
        }
      } else {
        this.lastInput = IDLE_INPUT;
      }
    } else if (stepping) {
      this.accumulator = 0;
      this.lastInput = this.lastLiveInput;
      const useItem = this.pendingUseItem;
      this.pendingUseItem = false;
      const events = session.step(this.lastInput, useItem, TICK_DT);
      for (const event of events) this.onEvent(event);
    } else {
      this.accumulator = Math.min(this.accumulator + dt, TICK_DT * MAX_STEPS_PER_FRAME);
      while (this.accumulator >= TICK_DT) {
        this.accumulator -= TICK_DT;
        this.lastInput = this.sampler.sample();
        const useItem = this.pendingUseItem;
        this.pendingUseItem = false;
        const events = session.step(this.lastInput, useItem, TICK_DT);
        for (const event of events) this.onEvent(event);
      }
    }

    this.render(session, ready, dt, paused, realDt);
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
    const { scene, cab, beacon, chaosBeacon } = ready;
    const { stage } = scene;
    const visualTime = this.devScrubFrame?.time ?? this.time;
    scene.applyDevCamera(realDt);
    scene.cityView.animate(visualTime, stage.camera.position);
    beacon.animate(visualTime, stage.camera.position);
    chaosBeacon.animate(visualTime, stage.camera.position);
    scene.words.update(visualTime, stage.camera);
    scene.focusDevShadow(cab.rig.root.position);
    stage.render();
  }

  private runCommand(command: Action): void {
    const ready = this.ready;
    const session = this.session;
    if (!ready || !session) return;
    if (command === "minimap") {
      if (ready.hud.modal.open || isTouchMode()) return;
      this.minimapStyle = nextMinimapMode(this.minimapStyle);
      saveMinimapMode(this.minimapStyle);
      ready.hud.setMapMode(this.minimapStyle);
      ready.minimap.setMode(this.minimapStyle);
      ready.hud.flashNotice(`Map: ${MINIMAP_LABELS[this.minimapStyle]}`);
    } else if (command === "fullMap") {
      if (ready.hud.modal.open || isTouchMode()) return;
      const mode: MinimapMode = ready.minimap.mode === "full" ? this.minimapStyle : "full";
      ready.hud.setMapMode(mode);
      ready.minimap.setMode(mode);
      ready.hud.flashNotice(`Map: ${MINIMAP_LABELS[mode]}`);
    } else if (command === "camera") {
      this.setView(nextView(ready.scene.camera.view));
    } else if (command === "guideArrow") {
      if (this.personalGps) this.setGuideArrow(!this.arrow.shown);
      else ready.hud.flashNotice("GPS is off");
    } else if (command === "menu") {
      if (this.quickChat.open) {
        this.quickChat.close();
        return;
      }
      if (this.finished) return;
      if (ready.hud.modal.open) ready.hud.modal.close();
      else {
        const restartBtn = el("button", { type: "button", class: "btn" }, "Restart Solo");
        restartBtn.addEventListener("click", () => this.restart());
        const liveBtn = el("button", { type: "button", class: "btn" }, "Join Live London");
        liveBtn.addEventListener("click", () => this.joinLive());
        ready.hud.modal.showMenu({
          resume: () => ready.hud.modal.close(),
          extraButtons: [restartBtn, liveBtn],
          exit: () => this.exitHome(),
          settings: () => this.settings(),
          setView: (view) => this.setView(view),
          setGps: (on) => this.setGps(on),
          setGuideArrow: (shown) => this.setGuideArrow(shown),
          setColorblind: (on) => this.setColorblind(on),
          audio: audioEngine,
          setTouchLayout: (layout) => this.setTouchLayout(layout),
        });
      }
    } else if (command === "useItem") {
      if (session.item && !ready.hud.modal.open && !this.finished) {
        this.pendingUseItem = true;
      }
    }
  }

  private recordCombo(combo: number): void {
    const entered = this.comboAudio.record(combo, this.time);
    if (entered && isComboAudioTier(entered)) {
      this.audio.sound.comboTier(entered);
    }
  }

  private shatterCombo(hud: Hud): void {
    const broke = this.comboAudio.shown(this.time) > 1;
    this.comboAudio.reset();
    hud.resetCombo(true);
    if (broke) this.audio.sound.comboBreak();
  }

  private sendEmote(emote: QuickChatId): void {
    if (this.disposed || this.finished) return;
    if (this.time - this.lastEmoteAt < QUICK_CHAT_COOLDOWN_SECONDS) return;
    this.lastEmoteAt = this.time;
    this.emotes.show(SELF, emote, this.time);
    this.audio.sound.emote(emote);
  }

  private settings(): MenuSettings {
    return {
      view: this.ready?.scene.camera.view ?? loadView(),
      gps: this.personalGps,
      guideArrow: this.arrow.shown,
      colorblind: this.colorblind,
      touchLayout: this.touchPad.layout,
    };
  }

  private setView(view: CameraView): void {
    const ready = this.ready;
    if (!ready) return;
    ready.scene.camera.view = view;
    saveView(view);
    ready.hud.flashNotice(`Camera: ${VIEW_LABELS[view]}`);
    ready.hud.modal.syncMenu(this.settings());
  }

  private setGps(on: boolean): void {
    this.personalGps = on;
    saveGps(on);
    this.ready?.hud.flashNotice(`GPS: ${on ? "on" : "off"}`);
    this.ready?.hud.modal.syncMenu(this.settings());
  }

  private setGuideArrow(shown: boolean): void {
    this.arrow.shown = shown;
    saveGuideArrow(shown);
    this.ready?.hud.flashNotice(`Guide arrow: ${shown ? "on" : "off"}`);
    this.ready?.hud.modal.syncMenu(this.settings());
  }

  private setColorblind(on: boolean): void {
    this.colorblind = on;
    saveColorblind(on);
    this.arrow.setColorblind(on);
    this.ready?.beacon.setColorblind(on);
    this.ready?.pickupRing.setColorblind(on);
    this.ready?.minimap.setColorblind(on);
    this.ready?.hud.setColorblind(on);
    this.ready?.hud.flashNotice(`Colorblind mode: ${on ? "on" : "off"}`);
    this.ready?.hud.modal.syncMenu(this.settings());
  }

  private setTouchLayout(layout: TouchLayout): void {
    saveTouchLayout(layout);
    this.touchPad.setLayout(layout);
    this.ready?.touch.setLayout(layout);
    this.ready?.hud.flashNotice(
      `Touch controls: ${layout === "arcade" ? "Arcade" : "Floating stick"}`,
    );
    this.ready?.hud.modal.syncMenu(this.settings());
  }

  private onEvent(event: SoloEvent): void {
    const ready = this.ready;
    const session = this.session;
    if (!ready || !session) return;
    const { hud, boarding, scene } = ready;
    const car = session.car;

    switch (event.kind) {
      case "pickup": {
        this.passengerColor = PASSENGER_HEX[event.passenger];
        this.passengerName = nameFromSeed(event.customerId);
        this.fareLandmarkId = ready.city.landmarks[session.fare?.destinationIndex ?? 0]?.id;
        this.fareLandmarkName = event.destination;
        const customer: CustomerView = {
          id: event.customerId,
          x: car.x,
          y: car.y,
          destination: session.fare?.destinationIndex ?? 0,
          passenger: event.passenger,
          stops: 1,
        };
        boarding.board(SELF, event.customerId, 1, customer, this.time);
        this.chatter.say("board", event.customerId, this.time + 0.3, this.fareLandmarkId);
        this.audio.sound.cue("horn");
        this.audio.sound.cue("doorOpen");
        scene.effects.pickupBurst(car.x, car.z, -car.y);
        ready.feel.punch("pickup", 0.85);
        hud.shout({
          main: passengerLabel(event.passenger),
          tag: event.golden ? "FIRST FARE" : undefined,
          sub: `TO ${event.destination.toUpperCase()}`,
          tone: "pickup",
          durationMs: 1800,
        });
        buzz(BUZZ_SHORT);
        return;
      }
      case "dropoff": {
        this.passengerColor = undefined;
        this.passengerName = undefined;
        boarding.alight(SELF, this.time, 0);
        scene.worldView.cheer(this.time);
        const total = event.fareMoney + event.tips;
        this.chatter.say("thanks", Math.round(total * 100), this.time + 0.3, this.fareLandmarkId);
        const dropLandmarkId = this.fareLandmarkId;
        const dropLandmarkName = this.fareLandmarkName ?? "London";
        this.fareLandmarkId = undefined;
        this.fareLandmarkName = undefined;
        this.audio.sound.cue("kaching");
        this.audio.sound.cue("doorClose");
        this.audio.sound.cheer();
        if (event.rating === "speedy") {
          this.audio.sound.speedyBonus();
          if (
            ready.shiftPhotos.queue(
              postcardPhotoRequest(dropLandmarkName, dropLandmarkId, formatMoney(total), total, {
                cabName: ready.spec.name,
              }),
            )
          ) {
            this.audio.sound.cameraShutter(0.55);
          }
        }
        scene.effects.dropoffBurst(car.x, car.z, -car.y);
        scene.effects.confetti(car.x, car.z, -car.y, event.rating === "speedy" ? 1 : 0.6);
        ready.feel.punch("pickup", 0.85);
        hud.shout({
          main: `+${formatMoney(total)}!`,
          tag: ratingLabel(event.rating),
          sub: event.rating === "speedy" ? "NAILED IT!" : "CLEAN RUN",
          tone: "dropoff",
          durationMs: 2200,
        });
        hud.flyDropoffRewards(event.rating, 0, (step) => this.audio.sound.coin(step));
        buzz(BUZZ_LONG);
        return;
      }
      case "fareFailed":
        this.passengerColor = undefined;
        this.passengerName = undefined;
        this.fareLandmarkId = undefined;
        this.fareLandmarkName = undefined;
        this.chatter.hush();
        boarding.alight(SELF, this.time, 0);
        hud.toast("Too slow! Your customer bailed.", "bad");
        this.shatterCombo(hud);
        this.audio.sound.cue("fail");
        return;
      case "tip":
        ready.cab.rig.celebrate();
        scene.worldView.cheer(this.time);
        ready.feel.punch("pickup", 0.45);
        hud.tip(
          tipPanel(event.reason, event.amount, event.combo, {
            airTime: ready.feel.lastAirTime,
            stunts: event.stunts,
          }),
        );
        this.recordCombo(event.combo);
        buzz(BUZZ_SHORT);
        if (event.reason === "air" || event.reason === "stunt" || event.reason === "drift") {
          this.chatter.react(event.reason, Boolean(session.fare), this.time, this.frame);
        }
        return;
      case "parcel": {
        const tier = ITEMS[event.item].tier;
        this.audio.sound.blip(1.5);
        hud.flashItem();
        ready.touch.flashItem();
        hud.shout({
          main: itemName(event.item).toUpperCase(),
          value: "GOT IT!",
          tag: tier.toUpperCase(),
          sub: isTouchMode() ? "TAP ITEM" : "PRESS E TO USE",
          icon: itemIcon(event.item, "hud-shout-icon"),
          tone: `item-${tier}`,
          durationMs: 2100,
        });
        buzz(BUZZ_SHORT);
        return;
      }
      case "itemUsed":
        if (event.item === "driftStorm") {
          this.audio.sound.electricZap();
        } else if (event.item === "superBumper") {
          this.audio.sound.pinball();
        } else {
          this.audio.sound.blip(
            event.item === "midas"
              ? 1.4
              : event.item === "royalEscort"
                ? 1.5
                : event.item === "magnet"
                  ? 1.3
                  : event.item === "oilSlick" || event.item === "rocketSpring"
                    ? 0.9
                    : 0.6,
          );
        }
        if (event.item === "tubeExpress") {
          this.audio.sound.cue("whoosh");
        } else if (event.item === "royalEscort") {
          this.audio.sound.cue("horn");
        } else if (event.item === "midas") {
          ready.scene.words.hit(
            {
              x: session.car.x,
              y: session.car.y,
              z: this.drawnHeight(session.car.x, session.car.y) + 1.5,
              kind: "midas",
              seed: this.frame,
              source: SELF,
              own: true,
            },
            this.time,
          );
        }
        hud.shout({
          main: `${itemName(event.item).toUpperCase()}!`,
          tag:
            event.item === "magnet"
              ? "DRIVE-BY PICKUPS"
              : event.item === "superBumper"
                ? "FRONT 180° PUNT"
                : event.item === "rc"
                  ? "ANKLE-BITER"
                  : "BOOST ACTIVE",
          icon: itemIcon(event.item, "hud-shout-icon"),
          tone: `item-${ITEMS[event.item].tier}`,
          durationMs: 1600,
        });
        this.chatter.sayPower(event.item, Boolean(session.fare), this.time, this.frame);
        return;
      case "midasCash": {
        const z = this.drawnHeight(event.x, event.y);
        ready.scene.effects.moneyBurst(event.x, z + 0.6, -event.y);
        this.audio.sound.coin(1);
        hud.tip({
          key: "smash",
          title: "MIDAS SMASH",
          value: `+${formatMoney(event.money)}`,
          combo: 0,
        });
        return;
      }
      case "tubeExpress": {
        const z = this.drawnHeight(session.car.x, session.car.y);
        ready.scene.effects.shockwave(session.car.x, z, -session.car.y, 10);
        ready.scene.words.hit(
          {
            x: session.car.x,
            y: session.car.y,
            z: z + 1.5,
            kind: "tubeExpress",
            seed: this.frame,
            source: SELF,
            own: true,
          },
          this.time,
        );
        ready.scene.camera.kick(0.35, 0.5);
        this.audio.sound.cue("whoosh");
        return;
      }
      case "trapPlaced": {
        const z = this.drawnHeight(event.x, event.y);
        ready.scene.effects.shockwave(event.x, z, -event.y, 4);
        this.audio.sound.blip(0.9);
        return;
      }
      case "trapHit": {
        const z = this.drawnHeight(event.x, event.y);
        ready.scene.effects.shockwave(event.x, z, -event.y, 7);
        ready.scene.words.hit(
          {
            x: event.x,
            y: event.y,
            z: z + 1.5,
            kind: event.trap,
            seed: this.frame,
            source: SELF,
            own: true,
          },
          this.time,
        );
        hud.tip({
          key: "trap",
          title: event.trap === "oilSlick" ? "OIL SLICK PRANK" : "ROCKET SPRING PRANK",
          value: `+${formatMoney(event.bonus)}`,
          combo: 0,
        });
        this.audio.sound.coin(2);
        return;
      }
      case "bumperPunt": {
        const z = this.drawnHeight(event.x, event.y);
        ready.scene.effects.shockwave(event.x, z, -event.y, 6);
        ready.scene.words.hit(
          {
            x: event.x,
            y: event.y,
            z: z + 1.5,
            kind: "superBumper",
            seed: this.frame,
            source: SELF,
            own: true,
          },
          this.time,
        );
        hud.tip({
          key: "smash",
          title: "SUPER BUMPER",
          value: `+${formatMoney(event.bonus)}`,
          combo: 0,
        });
        ready.scene.camera.kick(0.28, 0.45);
        this.audio.sound.pinball();
        return;
      }
      case "ankleBite": {
        const z = this.drawnHeight(event.x, event.y);
        ready.scene.words.hit(
          {
            x: event.x,
            y: event.y,
            z: z + 1.5,
            kind: "ankleBite",
            seed: this.frame,
            source: SELF,
            own: true,
          },
          this.time,
        );
        hud.tip({
          key: "smash",
          title: "ANKLE-BITE!",
          value: `+${formatMoney(event.money)}`,
          combo: 0,
        });
        ready.scene.camera.kick(0.22, 0.35);
        this.audio.sound.coin(2);
        return;
      }
      case "driftBoost":
        this.audio.sound.blip(event.tier === 2 ? 1.5 : 1.2);
        return;
      case "stuntStarted":
        ready.feel.stuntStart(session.car);
        return;
      case "stuntCompleted":
        ready.feel.stuntComplete(session.car, event.count);
        return;
      case "stuntLanding":
        ready.feel.stuntLand(session.car, event.tier, this.time, SELF);
        return;
      case "stuntSloppy":
        ready.feel.stuntSloppyLand();
        return;
      case "splash":
        hud.toast("SPLASH! Taxis don't swim.", "bad");
        this.shatterCombo(hud);
        hud.impulseSpeedo(-65);
        this.chatter.react("splash", Boolean(session.fare), this.time, this.frame);
        return;
      case "chaosOrbSpawned": {
        const spec = CHAOS_ORBS[event.orb];
        const pedestal = resolveChaosPedestal(
          { id: ready.city.id as CityId, data: ready.city },
          event.landmark,
        );
        const where = pedestal?.name ?? ready.city.landmarks[event.landmark]?.name ?? "London";
        hud.burst(
          [
            `${spec.icon} ${spec.name.toUpperCase()} LIVE!`,
            pedestal?.airborne ? `Jump to ${where}!` : `Race to ${where}!`,
          ],
          "good",
        );
        this.audio.sound.blip(1.5);
        return;
      }
      case "chaosOrbClaimed": {
        const spec = CHAOS_ORBS[event.orb];
        this.chatter.sayChaosClaimed(
          event.net === SELF,
          Boolean(session.fare),
          this.time,
          this.frame,
        );
        if (event.net === SELF) {
          hud.tip({
            key: "chaosOrb",
            title: "ORB BOUNTY",
            value: `+${formatMoney(event.bounty)}`,
            combo: 0,
          });
          hud.shout({
            main: `${spec.icon} ${spec.name.toUpperCase()}!`,
            value: `+${formatMoney(event.bounty)}`,
            tag: spec.claimerPerk.toUpperCase(),
            sub: `STARTS IN ${Math.ceil(event.windup)}s`,
            tone: "item-rare",
            durationMs: 2600,
          });
          this.audio.sound.cheer();
          buzz(BUZZ_LONG);
        } else {
          hud.shout({
            main: `${spec.icon} ${event.claimerName} GRABBED ${spec.short}!`,
            value: `BRACE IN ${Math.ceil(event.windup)}s!`,
            tone: "bonus",
            durationMs: 2600,
          });
          this.audio.sound.cue(
            event.orb === "rushHour" ? "horn" : event.orb === "earthquake" ? "slam" : "whoosh",
          );
        }
        return;
      }
      case "chaosOrbStarted": {
        const spec = CHAOS_ORBS[event.orb];
        const isClaimer = event.claimerNet === SELF;
        hud.shout({
          main: `${spec.icon} ${spec.globalLabel}`,
          value: isClaimer ? spec.claimerPerk.toUpperCase() : "SURVIVE!",
          tone: isClaimer ? "item-rare" : "bonus",
          durationMs: 2200,
        });
        this.chatter.sayChaosStarted(event.orb, Boolean(session.fare), this.time, this.frame);
        if (event.orb === "rushHour") this.audio.sound.cue("horn");
        else if (event.orb === "earthquake") this.audio.sound.cue("slam");
        else this.audio.sound.cue("whoosh");
        return;
      }
      case "quakeTremor": {
        this.quakePulse = 1;
        ready.scene.camera.kick(0.25, 0.65);
        this.audio.sound.cue("slam");
        const car = this.session?.car;
        if (car) {
          ready.scene.effects.quakeTremor(car.x, car.y, this.drawnHeight(car.x, car.y));
        }
        return;
      }
      case "emote":
        this.emotes.show(event.net, event.emote, this.time);
        if (event.net !== SELF) {
          const bot = this.remotePoses.find((remote) => remote.net === event.net);
          if (bot) {
            const spatial = spatialCue(
              bot.x - session.car.x,
              bot.y - session.car.y,
              Math.cos(session.car.heading),
              Math.sin(session.car.heading),
              65,
            );
            if (spatial) this.audio.sound.emote(event.emote, spatial);
          }
        }
        return;
      case "shiftOver":
        this.handleShiftOver(event.result);
        return;
    }
  }

  private handleShiftOver(result: SoloResult): void {
    const ready = this.ready;
    if (!ready || this.finished) return;
    this.finished = true;
    this.cue.hidden = true;
    ready.hud.showTimeUp(this.time);
    ready.scene.stage.resetSpeedFeel();
    this.boostTint?.set(0);
    ready.hud.clearSpeedLines();
    saveSoloIntroDone(true);
    music.setScene("results");
    music.sting(GOOD_GRADES.has(result.grade) ? "goodResult" : "badResult");
    const present = () => {
      if (this.disposed) return;
      this.presentResults(ready, result);
    };
    this.shiftEndDrift = {
      steer: driftSteerSign(this.lastInput.steer),
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
    ready.scene.worldView.holdCheer(true);
    ready.scene.camera.frameCar(present);
  }

  private presentResults(ready: Ready, result: SoloResult): void {
    const joinBtn = el(
      "button",
      {
        type: "button",
        class: `btn${result.mode === "rookie" ? " btn-primary" : ""}`,
      },
      "Join Live London",
    );
    const againBtn = el(
      "button",
      {
        type: "button",
        class: `btn${result.mode === "solo" ? " btn-primary" : ""}`,
      },
      "Play Solo Again",
    );
    const exitBtn = el("button", { type: "button", class: "btn" }, "Back to garage");

    joinBtn.addEventListener("click", () => this.joinLive());
    againBtn.addEventListener("click", () => this.restart());
    exitBtn.addEventListener("click", () => this.exitHome());

    const buttons =
      result.mode === "rookie" ? [joinBtn, againBtn, exitBtn] : [againBtn, joinBtn, exitBtn];

    const shopState = this.setup.shop;
    ready.hud.showResults(
      {
        money: result.money,
        fares: result.fares,
        poaches: 0,
        rank: 1,
        ranked: 1,
        grade: result.grade,
        payout: 0,
        walletEarned: 0,
        guest: false,
        cabName: ready.spec.name,
        photos: ready.shiftPhotos.list(),
        shop: {
          balance: shopState?.balance ?? 0,
          owned: new Set(shopState?.owned ?? []),
          progress: shopState?.progress,
        },
        solo: { mode: result.mode },
      },
      {
        resume: () => (result.mode === "rookie" ? this.joinLive() : this.restart()),
        exit: () => this.exitHome(),
      },
      {
        tick: () => this.audio.sound.cue("tick"),
        slam: () => {
          this.audio.sound.cue("slam");
          const good = GOOD_GRADES.has(result.grade);
          music.sting(good ? "goodResult" : "badResult");
          if (good) this.audio.sound.cheer();
        },
      },
      {},
      buttons,
    );
  }

  private botPose(bot: SoloBotState): CabPose {
    return {
      net: bot.net,
      x: bot.state.x,
      y: bot.state.y,
      z: bot.state.z,
      heading: bot.state.heading,
      vx: bot.state.vx,
      vy: bot.state.vy,
      tier: "plain",
      effects: bot.effects.map((e) => e.kind),
      car: bot.car,
      persona: bot.persona,
      look: this.botLooks.get(bot.net) ?? cabLook(cabBuild(bot.car, "hackney", {}, undefined)),
      vip: false,
      immune: false,
    };
  }

  private render(
    session: SoloSession,
    ready: Ready,
    dt: number,
    paused: boolean,
    realDt = dt,
  ): void {
    const {
      scene,
      cab,
      morph,
      feel,
      hud,
      minimap,
      beacon,
      chaosBeacon,
      pickupRing,
      touch,
      smash,
      props,
      boarding,
    } = ready;
    const { stage, camera, worldView } = scene;
    const car = session.car;
    const pose = { x: car.x, y: car.y, z: car.z, heading: car.heading };
    const ownEffects = session.effects.map((effect) => effect.kind);
    const forward = forwardSpeedOf({ vx: car.vx, vy: car.vy, heading: pose.heading });
    const speed = speedOf(car);
    const braking = this.lastInput.handbrake || (this.lastInput.throttle < 0 && forward > 0.5);
    const reversing = this.lastInput.throttle < 0 && forward < -0.5;

    const juggernaut = ownEffects.includes("juggernaut");
    const scaleMode: ScaleMode = ownEffects.includes("kaiju")
      ? "kaiju"
      : ownEffects.includes("rc")
        ? "rc"
        : "normal";
    const morphPose = morph.update(juggernaut, dt, scaleMode);
    if (scaleMode !== this.lastScaleMode) {
      this.lastScaleMode = scaleMode;
      camera.kick(0.18, 0.28);
      this.audio.sound.blip(scaleMode === "kaiju" ? 0.52 : scaleMode === "rc" ? 1.75 : 1.0);
    }
    const bodyScale = morphPose.scaleXZ;
    cab.rig.root.visible = morphPose.cabVisible;

    const placed = feel.placePose(pose, dt);
    const motion = {
      forward,
      steer: this.lastInput.steer,
      braking,
      reversing,
      airborne: car.airborne,
      drifting: car.drifting,
      boosting: car.boosting,
      stunt: car.stunt,
      stuntProgress: car.stuntProgress,
    };
    const spin = worldView.spinAngle(ownEffects, this.time);
    const scaleXZ = morphPose.cabVisible ? morphPose.scaleXZ : 1;
    const scaleY = morphPose.cabVisible ? morphPose.scaleY : 1;
    cab.place(placed.pose, placed.dt, motion, spin, scaleXZ, scaleY);
    if (morphPose.swapped) {
      const z = this.drawnHeight(pose.x, pose.y) + 1.2;
      worldView.particles.burst(pose.x, z, -pose.y, 24, POP, 7, 0.9);
      camera.kick(0.22, 0.35);
      this.audio.sound.blip(morphPose.form === "bus" ? 0.55 : 1.35);
    }

    const own: CabPose = {
      ...pose,
      net: SELF,
      vx: car.vx,
      vy: car.vy,
      tier: cab.tier,
      effects: ownEffects,
      car: this.setup.loadout.car,
      persona: this.setup.loadout.persona,
      look: cab.look,
      braking,
      reversing,
      immune: false,
      frame: cab.rig.body.matrixWorld,
      morph: morphPose,
    };

    const jumping = boarding.animate(this.time);
    const seated = boarding.riders.seated(SELF, Boolean(session.fare), jumping.hidden);
    cab.rig.seat(seated);

    this.remotePoses.length = 0;
    this.minimapCabs.length = 0;
    for (const bot of session.bots) {
      this.remotePoses.push(this.botPose(bot));
      this.minimapCabs.push({ net: bot.net, x: bot.state.x, y: bot.state.y, bot: true });
    }

    const customers = session.customerViews();
    const parcels = session.parcelViews();
    const traps = session.trapViews();
    session.fillTrafficPoses(this.trafficPoses, this.knockedTraffic);
    worldView.update({
      eye: stage.camera.position,
      lens: { fov: stage.camera.fov, height: stage.height },
      time: this.time,
      dt,
      own,
      remotes: this.remotePoses,
      traffic: this.trafficPoses,
      customers,
      carrying: Boolean(session.fare),
      hiddenCustomers: jumping.hidden,
      jumpers: jumping.figures,
      parcels,
      traps,
    });

    if (import.meta.env.DEV && this.devHistory) {
      if (!scene.devFrozen) this.lastLiveInput = { ...this.lastInput };
      this.devScrubFrame = undefined;
      this.devHistory.push({
        time: this.time,
        skyTime: stage.getVisualTime(),
        own: {
          pose: { ...placed.pose },
          motion: { ...motion },
          spin,
          scaleXZ,
          scaleY,
          cabVisible: morphPose.cabVisible,
          seated,
          net: SELF,
          vx: car.vx,
          vy: car.vy,
          tier: cab.tier,
          effects: [...ownEffects],
          car: this.setup.loadout.car,
          persona: this.setup.loadout.persona,
          look: cab.look,
          immune: false,
          morph: { ...morphPose },
          speedMps: speed,
        },
        remotes: cloneCabPoses(this.remotePoses),
        traffic: cloneTrafficMap(this.trafficPoses),
        customers: customers.map((c) => ({ ...c })),
        parcels: parcels.map((p) => ({ ...p })),
        traps: traps.map((t) => ({ ...t })),
        carrying: Boolean(session.fare),
      });
    }

    const smasherRemotes = this.remotePoses.map((bot) =>
      bot.effects.includes("midas") ? { ...bot, midas: true } : bot,
    );
    const smashers = smashersFrom(
      { ...own, z: car.z, midas: ownEffects.includes("midas") },
      smasherRemotes,
      this.trafficPoses,
      (x, y) => ready.world.groundHeight(x, y),
      this.knockedTraffic,
    );
    if (ownEffects.includes("magnet") && this.time - this.lastMagnetAuraAt >= 0.16) {
      this.lastMagnetAuraAt = this.time;
      scene.effects.magnetAura(pose.x, this.drawnHeight(pose.x, pose.y), -pose.y);
    }
    scene.words.focus(pose.x, pose.y);
    props.sync(smashers, this.time, stage.camera.position);
    for (const bump of this.bumps.update(smashers, this.bumpHits)) {
      scene.words.hit({ ...bump, kind: "bump" }, this.time);
      if (bump.own) feel.bump(bump, pose, this.time);
    }
    smash.update(this.time, dt, smashers, stage.camera.position);

    const position: Vec2 = [pose.x, pose.y];
    const self = session.selfState();
    const overdrive = ownEffects.includes("overdrive");
    const waiting = self.fare ? [] : customers;
    const hailing = nearestCustomer(position, waiting);
    const chaosOrb = session.activeChaosOrb();
    const chaosPedestal = chaosOrb
      ? resolveChaosPedestal({ id: ready.city.id as CityId, data: ready.city }, chaosOrb.landmark)
      : null;
    const chaosLandmark = chaosOrb ? ready.city.landmarks[chaosOrb.landmark] : undefined;
    const gpsActive = this.personalGps;
    const guidance = this.navigator.update(
      this.time,
      position,
      self,
      ready.city.landmarks,
      session.dropoffs,
      gpsActive,
    );
    const destination = guidance?.target;
    const metres = self.fare && guidance ? metresLeft(guidance, position) : undefined;
    const aim =
      guidance && this.personalGps
        ? guidance.target.position
        : this.mode === "rookie" && !session.goldenFareDone && hailing
          ? ([hailing.x, hailing.y] as Vec2)
          : undefined;
    const drawnPose = cab.drawnPose(pose);
    this.showRoute(
      ready.routeRibbon,
      guidance?.route && gpsActive ? guidance.along : undefined,
      drawnPose.z,
      1,
    );

    const fx = feel.update(
      pose,
      {
        speed,
        topSpeed: ready.spec.maxSpeed,
        drifting: car.drifting,
        driftCharge: car.driftCharge,
        handbrake: this.lastInput.handbrake,
        throttle: this.lastInput.throttle,
        forwardSpeed: forward,
        lateralSpeed: lateralSpeedOf(car),
        airborne: car.airborne,
        airTime: car.airTime,
        boosting: car.boosting,
        boostHeld: this.lastInput.nitro,
        overdrive,
        braking,
        electric: isElectricCar(this.setup.loadout.car),
      },
      dt,
      this.time,
      SELF,
    );

    this.drive.speed = speed;
    this.drive.forward = forward;
    this.drive.lateral = cab.rig.lateral;
    if (!scene.applyDevCamera(realDt)) {
      camera.update(cab.rig, pose, this.drive, dt, car.airborne, {
        height: MathUtils.lerp(
          cab.rig.height,
          Math.max(cab.rig.height, JUGGERNAUT_CAMERA_HEIGHT),
          morphPose.lift,
        ),
        bus: morphPose.busVisible,
      });
      camera.settle();
    }
    cab.detailDriver(stage);
    worldView.particles.update(dt, stage.camera.position);

    this.arrow.update(
      drawnPose.x,
      drawnPose.y,
      drawnPose.z,
      aim && bearingTo(position, aim),
      this.time,
      dt,
      stage.camera.position,
      camera.seated ? pose.heading : undefined,
      false,
      {
        busLift: morphPose.lift,
        groundAt: this.drawnHeight,
      },
    );

    if (destination) {
      const [dx, dy] = destination.position;
      beacon.show(
        dx,
        dy,
        this.drawnHeight(dx, dy),
        dropoffLabel(destination.landmark.name, metres),
      );
    } else {
      beacon.hide();
    }
    beacon.animate(this.time, stage.camera.position);

    if (
      chaosOrb &&
      chaosPedestal &&
      (chaosOrb.phase === "telegraph" || chaosOrb.phase === "active")
    ) {
      const [cx, cy] = chaosPedestal.position;
      const cz = chaosPedestal.height ?? this.drawnHeight(cx, cy);
      const spec = CHAOS_ORBS[chaosOrb.kind];
      const live = chaosOrb.phase === "active";
      chaosBeacon.show(
        cx,
        cy,
        cz,
        spec.color,
        live,
        {
          kicker: live
            ? `${spec.icon} ${spec.short} ORB`
            : `${spec.icon} ${spec.short} IN ${Math.max(1, Math.ceil(chaosOrb.remaining))}s`,
          title: live ? "GRAB IT!" : chaosPedestal.name.toUpperCase(),
        },
        { kind: chaosOrb.kind, airborne: chaosPedestal.airborne },
      );
    } else {
      chaosBeacon.hide();
    }
    chaosBeacon.animate(this.time, stage.camera.position);

    const soapActive =
      chaosOrb?.kind === "soapStorm" &&
      (chaosOrb.phase === "windup" || chaosOrb.phase === "running");
    const targetSoap = soapActive ? 1 : 0;
    const soapRate = targetSoap > this.soapIntensity ? dt / 1.5 : dt / 1.2;
    this.soapIntensity =
      this.soapIntensity < targetSoap
        ? Math.min(targetSoap, this.soapIntensity + soapRate)
        : Math.max(targetSoap, this.soapIntensity - soapRate);
    scene.cityView.setSoapRoads(this.soapIntensity, this.time);
    if (this.soapIntensity > 0.05) {
      scene.effects.soapBubbles(
        pose.x,
        pose.y,
        this.drawnHeight(pose.x, pose.y),
        car.vx,
        car.vy,
        dt,
      );
    }
    const quakeActive =
      chaosOrb?.kind === "earthquake" &&
      (chaosOrb.phase === "windup" || chaosOrb.phase === "running");
    const targetQuake = quakeActive ? 1 : 0;
    const quakeRate = targetQuake > this.quakeIntensity ? dt / 1.2 : dt / 1.0;
    this.quakeIntensity =
      this.quakeIntensity < targetQuake
        ? Math.min(targetQuake, this.quakeIntensity + quakeRate)
        : Math.max(targetQuake, this.quakeIntensity - quakeRate);
    this.quakePulse = Math.max(0, this.quakePulse - dt / 0.85);
    scene.cityView.setEarthquake(
      Math.min(1.4, this.quakeIntensity * 0.55 + this.quakePulse * 0.85),
      this.time,
    );

    if (!hailing || Math.hypot(hailing.x - pose.x, hailing.y - pose.y) > CLOSE_RANGE) {
      pickupRing.hide();
    } else {
      pickupRing.show(hailing.x, hailing.y, this.drawnHeight(hailing.x, hailing.y), this.time);
    }

    scene.cityView.animate(this.time, stage.camera.position);
    scene.streetParticles.update(this.time, dt, own, worldView.carThreats, stage.camera.position);
    scene.effects.doubleDecker = morphPose.busVisible;
    scene.effects.bodyScale = bodyScale;
    scene.effects.update(drawnPose, fx, dt, stage.camera, stage.height);
    scene.words.update(this.time, stage.camera);

    const rawCues = feel.boostCues(fx, Math.abs(speed) / (ready.spec.maxSpeed || Infinity), dt);
    const detachedCam = import.meta.env.DEV && scene.devCameraDetached;
    const cues =
      session.finished || detachedCam ? { grade: 0, speedLines: 0, hudBoost: false } : rawCues;
    if (session.finished || detachedCam) stage.resetSpeedFeel();
    this.boostTint?.set(cues.grade);
    if (!session.finished) {
      const flash = ready.speedCameras.update(pose.x, pose.y, pose.z, toMph(speed), this.time);
      if (flash) {
        ready.speedCameraView.triggerFlash(flash.site.id, this.time);
        this.audio.sound.cameraShutter();
        hud.cameraFlash();
        hud.tip({
          key: "speedcam",
          title: `CAUGHT! ${flash.mph} MPH`,
          value: flash.label,
          combo: 0,
        });
        ready.shiftPhotos.queue(
          speedCamPhotoRequest(flash.mph, flash.label, {
            cameraId: flash.site.id + 1,
            cabName: ready.spec.name,
          }),
        );
      }
    }
    ready.speedCameraView.update(this.time);
    scene.focusDevShadow(cab.rig.root.position);
    if (ready.shiftPhotos.hasPending()) {
      const { width, height } = ready.shiftPhotos.captureSize;
      stage.renderCleanSnapshot({
        width,
        height,
        hideObjects: ready.photoHideObjects,
        beforeCapture: () => worldView.hideUiForCapture(),
        onFrame: (canvas) => ready.shiftPhotos.captureFromCanvas(canvas),
      });
      this.skipAdaptDprFrames = 2;
    }
    stage.render();
    if (this.skipAdaptDprFrames > 0) {
      this.skipAdaptDprFrames -= 1;
    } else if (!paused && dt < 0.1) {
      stage.adaptDpr(dt * 1000);
    }

    this.chatter.update(
      this.time,
      { camera: stage.camera, width: stage.width, height: stage.height },
      { ...pose, size: cab.rig },
      hailTarget(
        hailing,
        (customer) => worldView.kerbPoint(customer),
        (x, y) => this.drawnHeight(x, y),
      ),
    );
    const ownLabels = cabLabels(cab.rig);
    const emoteTargets = this.emoteTargets;
    emoteTargets.length = 0;
    emoteTargets.push({
      net: SELF,
      x: pose.x,
      y: pose.y,
      z: pose.z + ownLabels.bubbleHeight + morphPose.tagLift,
      side: "left",
      sideOffset: ownLabels.bubbleSide * 1.35,
    });
    for (const remote of this.remotePoses) {
      const labels = cabLabels(cabSize(remote.car));
      emoteTargets.push({
        net: remote.net,
        x: remote.x,
        y: remote.y,
        z: remote.z + labels.bubbleHeight,
        side: "right",
        sideOffset: labels.bubbleSide * 1.25,
      });
    }
    this.emotes.update(
      this.time,
      { camera: stage.camera, width: stage.width, height: stage.height },
      emoteTargets,
    );

    toScene(pose.x, pose.y, pose.z + BURST_HEIGHT, this.projected);
    this.projected.project(stage.camera);
    hud.anchor(
      ((this.projected.x + 1) / 2) * stage.width,
      ((1 - this.projected.y) / 2) * stage.height,
    );

    const nitro = this.nitroGauge.update(car.nitro, car.boosting, dt);
    if (!paused && nitro.becameReady) this.audio.sound.nitroReady();

    this.audio.sound.drive(
      paused
        ? { speedRatio: 0, throttle: 0, drifting: false, airborne: false, boosting: false, slip: 0 }
        : {
            speedRatio: speed / ready.spec.maxSpeed,
            throttle: this.lastInput.throttle,
            drifting: car.drifting,
            airborne: car.airborne,
            boosting: car.boosting,
            wetness: scene.wetness,
            slip: screechIntensity(
              car.vx,
              car.vy,
              car.heading,
              speed / ready.spec.maxSpeed,
              car.airborne,
              this.lastInput.handbrake,
              this.lastInput.throttle,
            ),
          },
    );
    music.drive(
      paused
        ? undefined
        : {
            speedRatio: speed / ready.spec.maxSpeed,
            throttle: this.lastInput.throttle,
            airborne: car.airborne,
            boosting: car.boosting,
          },
    );
    music.setTimeLeft(!session.finished ? session.timeLeft : undefined);

    if (
      !paused &&
      !session.finished &&
      session.timeLeft > 0 &&
      session.timeLeft <= PANIC_ENTER_SECONDS
    ) {
      const second = Math.ceil(session.timeLeft);
      if (this.lastLowSecond === undefined || second < this.lastLowSecond) {
        this.lastLowSecond = second;
        this.audio.sound.cue(second <= FINAL_COUNTDOWN_SECONDS ? "beep" : "tick");
      }
    } else {
      this.lastLowSecond = undefined;
    }

    const fare = session.fare;
    hud.update({
      time: this.time,
      onShift: !session.finished,
      timeLeft: session.timeLeft,
      money: session.money,
      wallet: 0,
      fares: session.fares,
      poaches: 0,
      mph: toMph(speed),
      nitro,
      mission: undefined,
      rank: 0,
      ranked: 0,
      fare: fare
        ? {
            timeLeft: fare.timeLeft,
            timeLimit: fare.timeLimit,
            rating: ratingLabel(ratingWindow(fare.timeLeft, fare.timeLimit)),
            passenger: fare.passenger,
            label: passengerLabel(fare.passenger),
            readout: fareReadout(
              {
                bonus: 0,
                passenger: fare.passenger,
                stopsLeft: 1,
              },
              formatMoney,
            ),
          }
        : undefined,
      objective: objective({
        onShift: !session.finished,
        destination: fare ? (destination?.landmark.name ?? "the destination") : undefined,
        waiting: waiting.length,
      }),
      passengerColor: this.passengerColor,
      passengerName: this.passengerName,
      item: session.item,
      board: [],
      boardShown: false,
      boost: cues.hudBoost,
      speedLines: cues.speedLines,
      tier: cab.tier,
      rushHour: false,
      chaosOrb: chaosOrb
        ? (() => {
            const spec = CHAOS_ORBS[chaosOrb.kind];
            return {
              icon: spec.icon,
              name: spec.name,
              phase: chaosOrb.phase,
              landmark: chaosPedestal?.name ?? chaosLandmark?.name ?? "London",
              timeLeft: chaosOrb.remaining,
              claimerName: chaosOrb.claimerName,
              isClaimer: chaosOrb.claimerNet === SELF,
              claimerPerk: spec.claimerPerk,
              color: spec.color,
            };
          })()
        : undefined,
    });
    hud.setPrompt(undefined);
    hud.setBanner(
      this.mode === "rookie" ? "First Shift · Westminster" : "Solo Practice · 0 Cab Coins",
    );
    touch.setItem(session.item);
    touch.setNitroReady(nitro.ready);
    touch.setAirborne(car.airborne);

    const cueText = paused ? undefined : promptText(session.currentPrompt, isTouchMode());
    if (cueText !== this.lastCueText) {
      this.lastCueText = cueText;
      this.cue.hidden = !cueText;
      if (cueText) setText(this.cue, cueText);
    }

    if (this.time - this.lastMinimapAt >= 1 / 30 || minimap.mode !== this.lastMinimapMode) {
      this.lastMinimapAt = this.time;
      this.lastMinimapMode = minimap.mode;
      minimap.draw({
        position,
        heading: pose.heading,
        customers: waiting,
        parcels,
        destination: destination?.position,
        route: guidance?.route && gpsActive ? remainingRoute(guidance.route, guidance.along) : [],
        routed: gpsActive,
        cabs: this.minimapCabs,
        landmarks: ready.landmarks,
        routeOpacity: 1,
        chaosOrb:
          chaosOrb &&
          chaosPedestal &&
          (chaosOrb.phase === "telegraph" || chaosOrb.phase === "active")
            ? {
                position: chaosPedestal.position,
                color: CHAOS_ORBS[chaosOrb.kind].color,
                live: chaosOrb.phase === "active",
              }
            : undefined,
        time: this.time,
      });
    }
  }

  private showRoute(ribbon: RouteRibbon, along: number | undefined, z: number, opacity = 1): void {
    if (along === undefined) {
      this.routeRevision = -1;
      return ribbon.hide();
    }
    if (this.navigator.revision !== this.routeRevision) {
      this.routeRevision = this.navigator.revision;
      ribbon.setRoute(this.navigator.route?.points, z);
    }
    ribbon.update(this.time, along, opacity);
  }
}
