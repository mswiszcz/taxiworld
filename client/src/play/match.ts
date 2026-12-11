import { MathUtils, Vector3, type Object3D } from "three";
import {
  BASH,
  CAB_PERKS,
  CAB_SEATS,
  CARS,
  CHAOS_ORBS,
  CITY_MOOD_META,
  DEFAULT_CITY_MOOD,
  DEFAULT_QUICK_CHAT_WHEEL,
  DROPOFF_RADIUS,
  FINAL_COUNTDOWN_SECONDS,
  IDLE_INPUT,
  ITEMS,
  LIVE_EVENTS,
  LIVE_EVENT_CONFIG,
  PARTY,
  PARTY_MAPS,
  PASSENGERS,
  PICKUP_RADIUS,
  POACH,
  PODIUM_EMOTE_COOLDOWN_SECONDS,
  QUICK_CHAT_COOLDOWN_SECONDS,
  RUSH_HOUR,
  RoadGraph,
  SLIPSTREAM,
  TICK_DT,
  adsLoadedMessages,
  bashLockRange,
  bashLungeDirection,
  cabTierBonus,
  canStartBash,
  dropoffPoints,
  findDraftLeader,
  hasEffect,
  nameFromSeed,
  resolveChaosPedestal,
  selectBashTarget,
  forwardSpeedOf,
  lateralSpeedOf,
  speedOf,
  stepDraftCharge,
  tierForRep,
  type BashCandidate,
  type CabTier,
  type CarId,
  type CarSpec,
  type CityData,
  type CityEventsResponse,
  type CityMood,
  type CollisionWorld,
  type AdAssignment,
  type CityId,
  type CustomerView,
  type DraftCandidate,
  type DriveInput,
  type GameEvent,
  type Landmark,
  type LicenceGrade,
  type OwnerProgress,
  type PartySettings,
  type PodiumEntry,
  type QuickChatId,
  type SelfState,
  type ServerMessage,
  type Snapshot,
  type TourStopLoad,
  type Vec2,
  type RosterEntry,
  type ShopState,
  type WelcomeMessage,
} from "@taxiworld/shared";
import {
  claimAdTestDrive,
  claimPodiumBoost,
  fetchChallenges,
  pokiProfile,
  postFirstDrive,
} from "../app/api.ts";
import {
  claimFirstPassengerPickup,
  loadColorblind,
  loadGps,
  loadGuideArrow,
  loadTouchLayout,
  saveColorblind,
  saveGps,
  saveGuideArrow,
  saveTouchLayout,
  type Loadout,
  type Session,
} from "../app/storage.ts";
import { audioEngine } from "../audio/audioEngine.ts";
import { PANIC_ENTER_SECONDS, type MusicScene } from "../audio/musicDirector.ts";
import { music } from "../audio/musicPlayer.ts";
import { screechIntensity } from "../audio/sound.ts";
import { NEAR_CUTOFF, spatialCue } from "../audio/spatial.ts";
import { boardRows, type BoardRow } from "../game/board.ts";
import { cityEventsLine } from "../game/cityEventsLine.ts";
import type { CabLook } from "../game/cabLook.ts";
import { loadView, nextView, saveView, VIEW_LABELS, type CameraView } from "../game/cameraView.ts";
import { ratingWindow } from "../game/fare.ts";
import { dialMaxMph, toMph } from "../game/dial.ts";
import { claimableBonus, podiumBoost } from "../game/doubleCoins.ts";
import { FirstDrive } from "../game/firstDrive.ts";
import {
  arrestNotice,
  formatMoney,
  itemName,
  poachNotice,
  ratingLabel,
  tipPanel,
} from "../game/format.ts";
import { inGameplay } from "../game/gameplay.ts";
import { dropoffFollowUp, fareReadout, passengerLabel } from "../game/passengerCopy.ts";
import { fareQuote } from "../game/presentation.ts";
import { ComboMeter, isComboAudioTier } from "../game/tipStack.ts";
import {
  CLOSE_RANGE,
  Navigator,
  bearingTo,
  gpsOn,
  metresLeft,
  nearestCustomer,
  remainingRoute,
  unheldCustomers,
} from "../game/navigation.ts";
import { NitroGauge } from "../game/nitro.ts";
import { dropoffLabel, objective, tourHopOffLabel } from "../game/objective.ts";
import { partyRank } from "../game/partyBoard.ts";
import { hudMode, type HudMode } from "../game/partyHud.ts";
import { countdownBeat, isBenched, secondsToGo } from "../game/partyCountdown.ts";
import { landmarkMarks, type LandmarkMark } from "../game/landmarkMarks.ts";
import {
  loadMinimapMode,
  MINIMAP_LABELS,
  nextMinimapMode,
  saveMinimapMode,
  type MinimapMode,
  type MinimapStyle,
} from "../game/minimapMode.ts";
import { tagOpacity, tagScale } from "../game/screenSpace.ts";
import { missionCard } from "../game/wallet.ts";
import { nextCab, resultsBalance } from "../game/nextCab.ts";
import { Controls } from "../input/controls.ts";
import { DriveInputSampler, NEUTRAL_CONTROLS, lockedInput, type Action } from "../input/mapping.ts";
import { buzz, isTouchMode } from "../input/touchMode.ts";
import { TouchPad, type TouchLayout } from "../input/touchPad.ts";
import { INTERPOLATION_DELAY_MS, InterpolationBuffer, type Pose } from "../net/interpolation.ts";
import { CarPredictor, TrafficTrack } from "../net/prediction.ts";
import { TrafficLead } from "../net/trafficLead.ts";
import type { ConnectionStatus } from "../net/socket.ts";
import { Roster, readSnapshot, type RemoteCab } from "../net/worldModel.ts";
import { platform } from "../platform/index.ts";
import { cabLabels } from "../render/cabSize.ts";
import type { CameraDrive } from "../render/chaseCamera.ts";
import { loadModel } from "../render/assets.ts";
import { toScene } from "../render/coords.ts";
import { Fauna } from "../render/fauna/fauna.ts";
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
import { createPodiumStreetFlight, podiumWorldCameraPose } from "../game/podiumFlight.ts";
import { podiumCameraFrame, resolvePodiumAnchor } from "../game/podiumLayout.ts";
import {
  PodiumStage,
  preloadPodiumSet,
  type PodiumCameraFlight,
  type PodiumSpectator,
} from "../render/podiumStage.ts";
import { RouteRibbon } from "../render/routeRibbon.ts";
import { Stage } from "../render/stage.ts";
import { BoostTint } from "../ui/boostTint.ts";
import { BumpWatch, TrafficHits, type Bump, type HitKind } from "../render/vfx/comicWords.ts";
import { isElectricCar } from "../render/vfx/cabFx.ts";
import type { TrafficPose } from "../render/trafficPoses.ts";
import {
  JUGGERNAUT_CAMERA_HEIGHT,
  JuggernautMorph,
  type ScaleMode,
} from "../render/juggernautMorph.ts";
import type { CabPose, WorldView } from "../render/worldView.ts";
import { personaBadge } from "../render/persona/badge.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { resolveQuickChatWheel } from "../game/quickChatWheel.ts";
import { adBreak, adBreakActive, midgameThen } from "../ui/adBreak.ts";
import { el } from "../ui/dom.ts";
import { Hud } from "../ui/hud.ts";
import { itemIcon } from "../ui/icons.ts";
import type { MenuSettings } from "../game/menuContext.ts";
import { LoadingScreen, WARM_PROGRESS } from "../ui/loadingScreen.ts";
import { Minimap } from "../ui/minimap.ts";
import { NameTags, type TagState } from "../ui/nameTags.ts";
import { WorldPopups } from "../ui/popups.ts";
import { QuickChatWheel } from "../ui/quickChatWheel.ts";
import type { PodiumEmoteControls, ResultsExtras } from "../ui/resultsCard.ts";
import { TouchControls } from "../ui/touchControls.ts";
import {
  FrameHistory,
  cloneCabPoses,
  cloneTrafficMap,
  extrapolateVisualFrame,
  type DevVisualFrame,
} from "../dev/frameHistory.ts";
import { Boarding } from "./boarding.ts";
import { hailTarget } from "./chatter.ts";
import { CabFeel, nearestGrazedVehicle, type BoostCues } from "./cabFeel.ts";
import { impactStrength } from "./impact.ts";
import { CoinRun } from "./coinRun.ts";
import { GameAudio } from "./gameAudio.ts";
import { PlayerEmotes, type EmoteTarget } from "./playerEmotes.ts";
import {
  LevelScene,
  cachedCoinSites,
  hasStandbyLevelScene,
  loadLevel,
  nextPaint,
  recordLoadTimings,
  takeStandbyLevelScene,
  type LoadedLevel,
  type StandbyLevelScene,
} from "./levelScene.ts";
import { loadDayEvents } from "./preloader.ts";
import { MAX_STEPS_PER_FRAME } from "./lessonSession.ts";
import { OwnCab } from "./ownCab.ts";
import type { MatchConnector, MatchLink } from "./partyRounds.ts";
import { Presentation } from "./presentation.ts";
import { PropBreaks } from "./propBreaks.ts";
import { StreetSmash, smashersFrom, type SmashingCab } from "./streetSmash.ts";

const HUD_BADGE_PIXELS = 72;
const CAB_PROGRESS = 0.98;
const BURST_HEIGHT = 2.2;
const POP = ["#ff5a3c", "#ffd23f", "#ffffff", "#3dff7a"];
const TOP_SPEED_FACTOR = 1.25;
const BUZZ_SHORT = 25;
const BUZZ_LONG = 60;
const GOOD_GRADES: ReadonlySet<LicenceGrade> = new Set(["S", "A", "B"]);
const REMOTE_BUMP_RANGE = 50;
const REMOTE_BUMP_GAIN = 0.75;
const REMOTE_BUMP_COOLDOWN = 0.15;

export interface MatchCallbacks {
  exit: () => void;
  unauthorized: () => void;
  carLocked: (message: string) => void;
  testDrive?: (car: CarId) => void;
  nextOwnedShift?: () => void;
}

export interface MatchSetup {
  city: CityId;
  day?: string;
  connect: MatchConnector;
  shop?: ShopState | null;
  testDrive?: boolean;
  fromRookie?: boolean;
  hotShift?: boolean;
  party?: {
    startTick: number | null;
    board: () => BoardRow[];
    covered: () => boolean;
    settings: () => PartySettings | undefined;
  };
}

const firstDrive = new FirstDrive();
const PUBLIC_PLACE = "London";
const EMPTY_DEV_CUSTOMERS: ReadonlySet<number> = new Set();

export class Match {
  private readonly touchPad = new TouchPad({ layout: loadTouchLayout(), enabled: isTouchMode });
  private readonly controls = new Controls([this.touchPad]);
  private readonly sampler = new DriveInputSampler();
  private readonly audio = new GameAudio();
  private readonly roster = new Roster();
  private readonly cabBuffer = new InterpolationBuffer<number, RemoteCab>();
  private readonly trafficBuffer = new InterpolationBuffer<number, TrafficPose>();
  private readonly trafficLead = new TrafficLead<TrafficPose>();
  private readonly trafficHits = new TrafficHits();
  private readonly tags = new NameTags();
  private readonly projected = new Vector3();
  private readonly popups = new WorldPopups();
  private coinRun: CoinRun | undefined;
  private smash: StreetSmash | undefined;
  private landmarks: LandmarkMark[] = [];
  private readonly shop:
    { balance: number; owned: ReadonlySet<string>; progress?: OwnerProgress } | undefined;
  private readonly bumps = new BumpWatch();
  private readonly bumpHits: Bump[] = [];
  private scene: LevelScene | undefined;
  private feel: CabFeel | undefined;
  private fauna: Fauna | undefined;
  private world: CollisionWorld | undefined;
  private readonly drawnHeight = (x: number, y: number, z = Infinity): number =>
    this.scene?.cityView.drawn.height(x, y, z) ?? (Number.isFinite(z) ? z : 0);
  private readonly groundHeight2d = (x: number, y: number): number =>
    this.world?.groundHeight(x, y) ?? 0;
  private readonly remotePoses: CabPose[] = [];
  private readonly tagStateScratch: TagState[] = [];
  private readonly emoteTargetScratch: EmoteTarget[] = [];
  private readonly emotes = new PlayerEmotes();
  private quickChat: QuickChatWheel | undefined;
  private emoteWheelSlots: QuickChatId[] = [...DEFAULT_QUICK_CHAT_WHEEL];
  private readonly localEmoteEchoes: { emote: QuickChatId; at: number }[] = [];
  private lastEmoteAt = -Infinity;
  private props: PropBreaks | undefined;
  private city: CityData | undefined;
  private loaded: CityEventsResponse | undefined;
  private eventsAnnounced = false;
  private dropoffs: Vec2[] = [];
  private hud: Hud | undefined;
  private boostTint: BoostTint | undefined;
  private show: Presentation | undefined;
  private loading: LoadingScreen | undefined;
  private onDrivable: (() => void) | undefined;
  private touch: TouchControls | undefined;
  private minimap: Minimap | undefined;
  private link: MatchLink | undefined;
  private ownCab: OwnCab | undefined;
  private readonly drive: CameraDrive = { speed: 0, forward: 0, lateral: 0 };
  private spec: CarSpec | undefined;
  private readonly nitroGauge = new NitroGauge();
  private colorblind = loadColorblind();
  private readonly arrow = new GuideArrow(loadGuideArrow(), false, this.colorblind);
  private personalGps = loadGps();
  private beacon: DestinationBeacon | undefined;
  private eventBeacon: DestinationBeacon | undefined;
  private chaosBeacon: ChaosOrbBeacon | undefined;
  private speedCameras: SpeedCameraTracker | undefined;
  private speedCameraView: SpeedCameraView | undefined;
  private shiftPhotos: ShiftPhotoAlbum | undefined;
  private photoHideObjects: Object3D[] = [];
  private skipAdaptDprFrames = 0;
  private podium: PodiumStage | undefined;
  private podiumSceneHidden = false;
  private podiumWorldHidden = false;
  private roadGraph: RoadGraph | undefined;
  private savedCameraNear: number | undefined;
  private soapIntensity = 0;
  private lastMagnetAuraAt = -Infinity;
  private quakeIntensity = 0;
  private quakePulse = 0;
  private lastScaleMode: ScaleMode = "normal";
  private pickupRing: PickupRing | undefined;
  private passengerColor: string | undefined;
  private passengerName: string | undefined;
  private readonly navigator = new Navigator();
  private routeRibbon: RouteRibbon | undefined;
  private routeRevision = -1;
  private predictor: CarPredictor | undefined;
  private trafficTrack: TrafficTrack | undefined;
  private selfNet = 0;
  private snapshot: Snapshot | undefined;
  private remotes = new Map<number, RemoteCab>();
  private lastTraffic: ReadonlyMap<number, TrafficPose> = new Map();
  private readonly poachHolds = new Map<number, number>();
  private readonly comboAudio = new ComboMeter();
  private boarding: Boarding | undefined;
  private seq = 0;
  private tickRate = 0;
  private snapshotAt = 0;
  private countdownDone = false;
  private lastInput: DriveInput = IDLE_INPUT;
  private lastLiveInput: DriveInput = IDLE_INPUT;
  private readonly devHistory = import.meta.env.DEV
    ? new FrameHistory<DevVisualFrame>()
    : undefined;
  private devScrubFrame: DevVisualFrame | undefined;
  private accumulator = 0;
  private lastFrame = 0;
  private frame = 0;
  private time = 0;
  private lastMinimapAt = -Infinity;
  private lastMinimapMode: MinimapMode | undefined;
  private minimapStyle: MinimapStyle = loadMinimapMode();
  private status: ConnectionStatus = { kind: "connecting" };
  private disposed = false;
  private resultsDue = false;
  private watchedPodiumAd = false;
  private rushAnnounced = false;
  private mood: CityMood = DEFAULT_CITY_MOOD;
  private rushMoodBlend = 0;
  private devRushOverride: number | undefined;
  private lastStreakTier: CabTier = "plain";
  private musicScene: MusicScene = "silent";
  private partyClockLow = false;
  private lastRemoteBump = -Infinity;
  private ownMorph: JuggernautMorph | undefined;
  private lastLowSecond: number | undefined;
  private lockedBashTarget: BashCandidate | null = null;
  private localBashCooldownUntil = -Infinity;
  private incomingBashThreat: { net: number; until: number } | null = null;
  private localDraftCharge = 0;
  private localDraftLeaderNet: number | null = null;
  private localSlingshotUntil = -Infinity;
  private slipstreamActive = false;
  private slipstreamRemaining = 0;
  private devBridge: import("../dev/devBridge.ts").DevBridge | undefined;

  constructor(
    private readonly container: HTMLElement,
    private readonly session: Session,
    private readonly loadout: Loadout,
    private readonly kit: PersonaKit,
    private readonly callbacks: MatchCallbacks,
    private readonly setup: MatchSetup,
  ) {
    this.shop = setup.party
      ? undefined
      : {
          balance: setup.shop?.balance ?? 0,
          owned: new Set(setup.shop?.owned ?? []),
          progress: setup.shop?.progress ? { ...setup.shop.progress } : undefined,
        };
  }

  private get place(): string {
    return this.setup.party || this.setup.hotShift
      ? PARTY_MAPS[this.setup.city].name
      : PUBLIC_PLACE;
  }

  async start(): Promise<void> {
    const matchStart = performance.now();
    if (import.meta.env.DEV) {
      void import("../dev/devBridge.ts").then(({ devBridge }) => {
        if (!this.disposed) this.devBridge = devBridge;
      });
    }
    const loading = new LoadingScreen(
      this.setup.party
        ? { kicker: "Party map", name: this.place }
        : this.setup.hotShift
          ? { kicker: "Daily Hot Shift", name: this.place }
          : undefined,
    );
    this.loading = loading;
    this.container.replaceChildren(loading.root);
    audioEngine.unlock();
    let level: LoadedLevel;
    let loaded: CityEventsResponse;
    let standbyHit: StandbyLevelScene | undefined;
    const dayEvents = loadDayEvents(this.setup.city, this.setup.day);
    let linkReady = false;
    const queuedMessages: ServerMessage[] = [];
    const connectEarly = (day: string) => {
      if (this.disposed || this.link) return;
      this.link = this.setup.connect(
        {
          message: (message) => {
            if (linkReady) this.onMessage(message);
            else queuedMessages.push(message);
          },
          status: (status) => {
            this.status = status;
            if (import.meta.env.DEV) {
              this.devBridge?.recordNetSample(
                status.kind,
                this.snapshotAt ? performance.now() - this.snapshotAt : undefined,
                this.predictor?.pendingCount ?? 0,
              );
            }
          },
        },
        day,
      );
    };
    void dayEvents.then(
      (day) => connectEarly(day.day),
      () => undefined,
    );
    try {
      if (hasStandbyLevelScene(this.setup.city)) {
        loaded = await dayEvents;
        standbyHit = takeStandbyLevelScene(this.setup.city, loaded.day);
        level = standbyHit
          ? standbyHit.level
          : await loadLevel(this.setup.city, loading, this.place, dayEvents, this.loadout.car);
      } else {
        level = await loadLevel(this.setup.city, loading, this.place, dayEvents, this.loadout.car);
        loaded = await dayEvents;
      }
    } catch (error) {
      console.error(error);
      this.link?.close();
      this.link = undefined;
      platform.loadingStop();
      loading.fail("Couldn't load the city. Is the server running?", this.backButton());
      return;
    }
    if (this.disposed) return;
    const { city, quality, world } = level;
    world.resetBroken();
    this.city = city;
    this.loaded = loaded;
    this.world = world;
    this.trafficTrack = new TrafficTrack(world);

    const sceneStart = performance.now();
    const scene = standbyHit ? standbyHit.scene : new LevelScene(level, world, this.kit);
    const levelSceneMs = standbyHit ? 0 : Math.round(performance.now() - sceneStart);
    this.scene = scene;
    void preloadPodiumSet();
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
        if (!this.city || !this.world) return undefined;
        const pose = this.ownPose(this.city, this.world);
        const state = this.predictor?.state;
        return {
          ...pose,
          speedMps: state ? Math.hypot(state.vx, state.vy) : 0,
          car: this.loadout.car,
        };
      };
      scene.devPowers = {
        grant: (item) => this.link?.send({ t: "devPower", action: "grant", item }),
        trigger: (item) => this.link?.send({ t: "devPower", action: "trigger", item }),
        spawnOrb: (orb) => this.link?.send({ t: "devPower", action: "spawnOrb", orb }),
        triggerOrb: (orb) => this.link?.send({ t: "devPower", action: "triggerOrb", orb }),
        clear: () => this.link?.send({ t: "devPower", action: "clear" }),
        fillNitro: () => this.link?.send({ t: "devPower", action: "fillNitro" }),
        state: () => {
          const self = this.snapshot?.self;
          return self
            ? {
                item: self.item,
                effects: self.effects,
                hasFare: Boolean(self.fare),
                chaosOrb: this.snapshot?.chaosOrb,
              }
            : undefined;
        },
      };
      scene.onDevMoodChange = (mood, rushBlend) => {
        this.mood = mood;
        this.predictor?.setMood(mood);
        if (rushBlend !== this.rushMoodBlend) {
          this.devRushOverride = rushBlend;
          this.rushMoodBlend = rushBlend;
        }
      };
      scene.onDevStartGame = () => {
        this.hud?.modal.close();
        if (!this.snapshot?.self.onShift) this.startShift();
      };
      scene.canDevStartShift = () =>
        Boolean(this.predictor && !this.snapshot?.self.onShift && !this.setup.party);
      scene.onDevFreezeChange = (frozen) => {
        if (!frozen) {
          this.devScrubFrame = undefined;
          this.devHistory?.trimWhere((frame) => Boolean(frame.extrapolated));
          if (this.snapshot && this.ownCab && this.snapshot.self.tier !== this.ownCab.tier) {
            this.ownCab.rebuild(this.snapshot.self.tier);
          }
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
    const beacon = (this.beacon = new DestinationBeacon(
      undefined,
      markerEffects,
      "dropoff",
      this.colorblind,
    ));
    const eventBeacon = (this.eventBeacon = new DestinationBeacon(16, markerEffects, "event"));
    const chaosBeacon = (this.chaosBeacon = new ChaosOrbBeacon(undefined, markerEffects));
    void loadModel("chaos_orbs")
      .then((models) => {
        if (!this.disposed) chaosBeacon.setModels(models);
      })
      .catch(() => undefined);
    const cameraSites = planSpeedCameras(city, world);
    this.speedCameras = new SpeedCameraTracker(cameraSites);
    const speedCameraView = (this.speedCameraView = new SpeedCameraView(
      cameraSites,
      markerEffects,
    ));
    void loadModel("speed_camera")
      .then((models) => {
        if (!this.disposed) speedCameraView.setModels(models);
      })
      .catch(() => undefined);
    this.shiftPhotos = new ShiftPhotoAlbum({ qualityName: quality.name });
    const pickupRing = (this.pickupRing = new PickupRing(
      undefined,
      markerEffects,
      this.colorblind,
    ));
    this.feel = new CabFeel(scene, this.audio.sound, music);
    this.feel.onPunch = (kind, strength) => this.ownCab?.rig.punch(kind, strength);
    const minimapStart = performance.now();
    this.minimapStyle = loadMinimapMode();
    const initialMapMode: MinimapMode = isTouchMode() ? "mini" : this.minimapStyle;
    this.minimap = new Minimap(city, level.events, initialMapMode, this.colorblind);
    const minimapMs = Math.round(performance.now() - minimapStart);
    this.hud = new Hud({
      minimap: this.minimap.canvas,
      tags: this.tags.root,
      attribution: city.attribution,
      badge: personaBadge(parsedPersona(this.loadout.persona), HUD_BADGE_PIXELS, this.kit),
      onPrompt: () => this.startShift(),
      colorblind: this.colorblind,
    });
    this.hud.setMapMode(initialMapMode);
    this.show = new Presentation(this.hud, this.audio.sound, Boolean(this.setup.party), () =>
      this.setMusicScene("shift"),
    );
    this.touch = new TouchControls(this.touchPad);
    const tint = (this.boostTint = new BoostTint(quality.post === "off"));
    this.container.replaceChildren(
      el(
        "div",
        { class: "game" },
        scene.canvas,
        tint.root,
        this.touch.root,
        this.hud.root,
        this.touch.rotateOverlay,
        loading.root,
      ),
    );
    if (standbyHit) scene.stage.resize();

    scene.cityView.ads.onShown = (ads) => this.sendAdsLoaded(ads);
    const wheelSlots = resolveQuickChatWheel(
      this.setup.shop?.emoteWheel ?? this.loadout.emoteWheel,
      this.shop?.owned,
    );
    this.emoteWheelSlots = wheelSlots;
    this.quickChat = new QuickChatWheel({
      slots: wheelSlots,
      onPick: (emote) => this.sendEmote(emote),
      canOpen: () =>
        Boolean(this.hud) &&
        !this.disposed &&
        !adBreakActive() &&
        !(
          import.meta.env.DEV &&
          (Boolean(this.scene?.devFrozen) || Boolean(this.scene?.devCameraOwnsInput))
        ) &&
        ((!this.hud!.modal.open && !this.resultsDue && !this.podium) || this.canPodiumEmote()),
      onHoverChange: () => this.audio.sound.cue("tick"),
      isCoolingDown: () =>
        this.time - this.lastEmoteAt <
        (this.podium ? PODIUM_EMOTE_COOLDOWN_SECONDS : QUICK_CHAT_COOLDOWN_SECONDS),
    });
    this.hud.layer(this.popups.root, this.emotes.root, this.quickChat.root);
    const coinStart = performance.now();
    this.coinRun = new CoinRun({
      sites: cachedCoinSites(city, world),
      sound: this.audio.sound,
      hud: this.hud,
      popups: this.popups,
      particles: scene.worldView.particles,
      effects: () => this.scene?.effects,
      reducedMotion: scene.reducedMotion,
      vfx: quality.vfx,
      shadows: quality.shadowMapSize > 0,
    });
    const coinRunMs = Math.round(performance.now() - coinStart);
    this.smash = new StreetSmash({
      streetLife: scene.cityView.streetLife,
      groundAt: (x, y) => scene.cityView.drawn.height(x, y),
      sound: this.audio.sound,
      words: scene.words,
      effects: () => this.scene?.effects,
      shake: (amount) => this.scene?.camera.kick(0, amount),
      onOwnSmash: (_at, heavy, time) => this.feel?.smashHit(heavy, time),
      vfx: quality.vfx,
    });
    this.props = new PropBreaks(city, world, scene, this.smash);
    this.boarding = new Boarding({
      world,
      kerbSpots: (customer) => scene.worldView.kerbSpots(customer),
      cabPose: (net) => this.cabPose(net),
      swingDoor: (net) => {
        if (net === this.selfNet) this.ownCab?.rig.swingDoor();
      },
    });
    this.arrow.setReducedMotion(scene.reducedMotion);
    this.routeRibbon = new RouteRibbon(
      quality.name,
      (x, y, fromZ) => scene.cityView.drawn.height(x, y, fromZ),
      scene.reducedMotion,
    );
    const { director } = scene.effects;
    director.measure(this.routeRibbon.mesh, "route ribbon");
    director.measure(beacon.root, "beacon");
    director.measure(eventBeacon.root, "event beacon");
    director.measure(chaosBeacon.root, "chaos beacon");
    director.measure(pickupRing.root, "pickup ring");
    director.measure(this.coinRun.view.root, "coins");
    director.measure(this.smash.chunks.mesh, "street debris");
    director.measure(this.smash.shards.mesh, "shards");
    scene.stage.scene.add(
      this.arrow.root,
      this.routeRibbon.mesh,
      beacon.root,
      eventBeacon.root,
      chaosBeacon.root,
      speedCameraView.root,
      pickupRing.root,
      scene.effects.root,
      this.coinRun.view.root,
      this.smash.chunks.mesh,
      this.smash.shards.mesh,
      scene.words.root,
    );
    this.photoHideObjects = [
      this.arrow.root,
      this.routeRibbon.mesh,
      beacon.root,
      eventBeacon.root,
      chaosBeacon.root,
      pickupRing.root,
      this.coinRun.view.root,
      scene.words.root,
    ];
    if (import.meta.env.DEV) {
      scene.devNavObjects.push(
        this.arrow.root,
        this.routeRibbon.mesh,
        beacon.root,
        eventBeacon.root,
        chaosBeacon.root,
        pickupRing.root,
      );
    }
    this.ownCab = new OwnCab(scene, this.loadout, () => ({
      persona: parsedPersona(this.roster.get(this.selfNet)?.persona ?? this.loadout.persona),
      kit: this.kit,
    }));
    this.ownMorph = new JuggernautMorph(scene.reducedMotion);
    loading.progress(WARM_PROGRESS, "Warming up the engine…");
    const warmStart = performance.now();
    let warmTimings = { compileMs: 0, firstRenderMs: 0 };
    try {
      warmTimings = standbyHit ? await standbyHit.warmed : await scene.warm();
    } catch (error) {
      this.reveal();
      throw error;
    } finally {
      const warmMs = Math.round(performance.now() - warmStart);
      recordLoadTimings({
        ...level.timings,
        levelSceneMs,
        ...scene.timings,
        minimapMs,
        coinRunMs,
        warmMs,
        ...warmTimings,
        usedStandby: Boolean(standbyHit),
        matchTotalMs: Math.round(performance.now() - matchStart),
      });
    }
    if (this.disposed) return;
    music.warm("shift");

    this.audio.listen(this.container);
    connectEarly(loaded.day);
    linkReady = true;
    for (const queued of queuedMessages) this.onMessage(queued);
    queuedMessages.length = 0;
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    await nextPaint();
    if (this.disposed) return;
    this.fauna = new Fauna({
      city,
      world,
      ground: scene.cityView.drawn,
      owners: scene.worldView,
      waterLevel: scene.cityView.surface.waterLevel,
      quality: quality.name,
      bark: (volume) => this.audio.sound.bark(volume),
    });
    scene.stage.scene.add(this.fauna.root);
    const graph = new RoadGraph(
      city.roads,
      (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
    );
    this.roadGraph = graph;
    this.navigator.useGraph(graph);
    this.dropoffs = dropoffPoints(city, world, graph).map(
      (point, i) => point ?? city.landmarks[i]!.position,
    );
    this.landmarks = landmarkMarks(city.landmarks);
    await this.untilDrivable();
    await nextPaint();
    await nextPaint();
    if (this.disposed) return;
    this.reveal();
  }

  private untilDrivable(): Promise<void> {
    if (this.predictor) return Promise.resolve();
    return new Promise((resolve) => (this.onDrivable = resolve));
  }

  private reveal(): void {
    platform.loadingStop();
    this.loading?.dispose();
    this.loading = undefined;
  }

  private showLoadingStatus(): void {
    const { loading } = this;
    if (!loading) return;
    if (this.status.kind === "closed") {
      this.loading = undefined;
      platform.loadingStop();
      loading.fail("Lost the dispatcher. Is the server running?", this.backButton());
      return;
    }
    loading.progress(CAB_PROGRESS, this.bannerText() ?? "Waiting for the dispatcher…");
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    platform.loadingStop();
    platform.gameplayStop();
    this.hud?.modal.close();
    this.hud?.dispose();
    music.setPaused(false);
    this.loading?.dispose();
    this.link?.close();
    this.controls.dispose();
    this.quickChat?.dispose();
    this.emotes.clear();
    this.touch?.dispose();
    this.audio.dispose();
    this.ownCab?.dispose();
    this.disposePodium();
    this.coinRun?.dispose();
    this.smash?.dispose();
    this.routeRibbon?.dispose();
    this.beacon?.dispose();
    this.eventBeacon?.dispose();
    this.chaosBeacon?.dispose();
    this.photoHideObjects.length = 0;
    this.speedCameraView?.dispose();
    this.shiftPhotos?.clear();
    this.arrow.dispose();
    this.pickupRing?.dispose();
    this.fauna?.dispose();
    this.minimap?.dispose();
    this.scene?.dispose();
    this.container.replaceChildren();
  }

  private backButton(): HTMLButtonElement {
    const button = el("button", { type: "button", class: "btn" }, "Back to garage");
    button.addEventListener("click", () => this.callbacks.exit());
    return button;
  }

  private onMessage(message: ServerMessage): void {
    switch (message.t) {
      case "welcome":
        this.onWelcome(message);
        return;
      case "snapshot":
        this.onSnapshot(readSnapshot(message, this.roster, this.selfNet));
        return;
      case "events":
        for (const event of message.events) this.onEvent(event);
        return;
      case "ads":
        this.scene?.cityView.ads.apply(message.ads);
        return;
      case "error":
        if (message.code === "unauthorized") this.callbacks.unauthorized();
        else if (message.code === "carLocked") this.callbacks.carLocked(message.message);
        else console.warn("Server rejected a message:", message.message);
        return;
    }
  }

  private announceEvents(): void {
    if (this.eventsAnnounced || !this.loaded) return;
    this.eventsAnnounced = true;
    const line = cityEventsLine(this.place, this.loaded.events);
    if (line) this.hud?.toast(line);
  }

  private onWelcome(message: WelcomeMessage): void {
    if (message.day !== this.loaded?.day) {
      console.error(`Welcome for day ${message.day} arrived while ${this.loaded?.day} is loaded.`);
      this.callbacks.exit();
      return;
    }
    if (this.setup.party) this.announceEvents();
    this.selfNet = message.net;
    this.tickRate = message.tickRate;
    this.roster.reset(message.roster);
    for (const entry of message.roster) if (entry.net !== message.net) this.prepareCab(entry);
    this.spec = message.spec;
    this.audio.sound.setCar(message.spec.id);
    this.hud?.setMaxMph(dialMaxMph(message.spec.maxSpeed * TOP_SPEED_FACTOR));
    this.dressOwnCab(this.roster.look(message.net));
    this.predictor = undefined;
    this.seq = 0;
    this.cabBuffer.clear();
    this.trafficBuffer.clear();
    this.trafficLead.clear();
    this.trafficHits.clear();
    this.props?.reset(message.brokenProps);
    this.scene?.cityView.ads.resetReports();
    this.scene?.cityView.ads.apply(message.ads);
    this.coinRun?.reset();
    this.mood = message.mood ?? DEFAULT_CITY_MOOD;
    this.devRushOverride = undefined;
    if (!message.resumed) this.rushMoodBlend = 0;
    this.scene?.setMood(this.mood, this.rushMoodBlend);
    this.show?.welcome(message.resumed);
    if (message.resumed) return;
    this.disposePodium();
    this.hud?.modal.close();
    this.hud?.dispose();
    this.watchedPodiumAd = false;
    this.speedCameras?.reset();
    this.shiftPhotos?.clear();
    this.rushAnnounced = false;
    this.lastStreakTier = "plain";
    this.lockedBashTarget = null;
    this.localBashCooldownUntil = -Infinity;
    this.incomingBashThreat = null;
    this.ownMorph?.reset(false);
    const moodMeta = CITY_MOOD_META[this.mood];
    if (message.chargedStart) {
      this.hud?.shout({
        main: "CHARGED START!",
        value: ITEMS[message.chargedStart].name.toUpperCase(),
        tag: "2× COINS ACTIVE",
        sub: message.hotDrop ? "HOT DROP FULL NITRO + RARE POWER!" : "2× COINS + RARE POWER READY!",
        tone: "pickup",
        durationMs: 2600,
      });
      if (moodMeta.perk) this.hud?.toast(`${moodMeta.icon} ${moodMeta.banner} · ${moodMeta.perk}`);
    } else if (message.hotDrop) {
      this.hud?.shout({
        main: "HOT DROP!",
        value: "FULL NITRO",
        tag: "WAVE LIVE",
        sub: "GO CATCH THE LEADERS!",
        tone: "pickup",
        durationMs: 2200,
      });
      if (moodMeta.perk) this.hud?.toast(`${moodMeta.icon} ${moodMeta.banner} · ${moodMeta.perk}`);
    } else if (moodMeta.perk) {
      this.hud?.shout({
        main: `${moodMeta.icon} ${moodMeta.banner}`,
        value: moodMeta.perk,
        tag: moodMeta.tag,
        tone: "bonus",
        durationMs: 2200,
      });
    }
  }

  private sendAdsLoaded(ads: AdAssignment[]): void {
    for (const message of adsLoadedMessages(ads)) this.link?.send(message);
  }

  private dressOwnCab(look: CabLook): void {
    this.audio.sound.setHorn(look.horn);
    this.scene?.effects.setTrailColor(look.trail);
    this.ownCab?.rebuild(this.ownCab.tier, look);
  }

  private onSnapshot(frame: ReturnType<typeof readSnapshot>): void {
    const now = performance.now();
    const { snapshot, own } = frame;
    this.snapshotAt = now;
    if (this.setup.party && this.pastGo(now, snapshot.tick)) {
      for (const [net, cab] of frame.remotes) if (isBenched(cab)) frame.remotes.delete(net);
    }
    const traffic = this.trafficTrack?.observe(snapshot.tick, snapshot.traffic) ?? [];
    if (own && this.world && this.spec) {
      const server = { ...own, nitro: snapshot.self.nitro, boosting: snapshot.self.boosting };
      const stopZone = this.stopZoneFor(snapshot);
      if (this.predictor) {
        this.predictor.setTraffic(traffic);
        this.predictor.setStopZone(stopZone);
        this.predictor.setPassenger(snapshot.self.fare?.passenger ?? null);
        this.predictor.reconcile(server, snapshot.self.lastInputSeq, snapshot.self.effects);
      } else {
        this.predictor = new CarPredictor(
          this.spec,
          this.world,
          server,
          snapshot.self.effects,
          this.mood,
        );
        this.predictor.setStopZone(stopZone);
        this.predictor.setPassenger(snapshot.self.fare?.passenger ?? null);
        this.ownMorph?.reset(
          snapshot.self.effects.some(
            (effect) => effect.kind === "juggernaut" || effect.kind === "tourBus",
          ),
        );
        this.scene?.camera.reset();
        this.onDrivable?.();
        this.onDrivable = undefined;
      }
    }
    this.cabBuffer.push(now, snapshot.tick, frame.remotes);
    this.trafficBuffer.push(
      now,
      snapshot.tick,
      snapshot.traffic.map((car) => [
        car.id,
        { x: car.x, y: car.y, z: car.lift, heading: car.heading, deck: car.deck },
      ]),
    );
    this.remotes = frame.remotes;
    this.snapshot = snapshot;
    if (!snapshot.self.onShift) {
      this.localDraftCharge = 0;
      this.localDraftLeaderNet = null;
      this.localSlingshotUntil = -Infinity;
      this.slipstreamActive = false;
      this.slipstreamRemaining = 0;
      this.predictor?.setDraft(false, 0);
    } else if (snapshot.self.draft !== undefined && snapshot.self.draft > 0) {
      this.localDraftCharge = snapshot.self.draft;
      this.localDraftLeaderNet = snapshot.self.draftLeader ?? null;
    } else {
      this.localDraftCharge = 0;
      this.localDraftLeaderNet = null;
    }
    const devFrozen = import.meta.env.DEV && Boolean(this.scene?.devFrozen);
    if (!devFrozen) {
      if (snapshot.self.onShift && (this.scene?.camera.framingCar || this.podium)) {
        this.releaseShiftShot();
      }
      this.coinRun?.snapshot(snapshot.coins, this.time);
      const began = this.show?.shift(snapshot.self.onShift, this.time);
      if (began === "first") this.announceEvents();
      if (snapshot.self.onShift) this.joinShiftMusic(now, snapshot.tick);
      if (this.ownCab && snapshot.self.tier !== this.ownCab.tier) {
        this.ownCab.rebuild(snapshot.self.tier);
      }
    }
  }

  private stopZoneFor(snapshot: Snapshot): ((x: number, y: number) => boolean) | undefined {
    const self = snapshot.self;
    if (!self.onShift) return undefined;
    const isTourBus = self.effects.some((effect) => effect.kind === "tourBus");
    const isPolice = self.effects.some((effect) => effect.kind === "policeSiren");
    const radius =
      PICKUP_RADIUS * (this.spec?.perk?.id === "kerbGlide" ? CAB_PERKS.kerbGlidePickupFactor : 1);
    if (self.fare) {
      const dropoff = this.dropoffs[self.fare.destination];
      if (isTourBus) {
        if (!dropoff) return undefined;
        return (x, y) => Math.hypot(dropoff[0] - x, dropoff[1] - y) <= DROPOFF_RADIUS;
      }
      const usedSeats =
        1 + self.fare.stopsLeft + (self.queued?.reduce((sum, q) => sum + q.stops, 0) ?? 0);
      const hasRobber =
        self.fare.role === "robber" ||
        Boolean(self.queued?.some((queued) => queued.role === "robber"));
      const canBoardEvent =
        self.fare.role !== "arrested" && usedSeats < CAB_SEATS && self.timeLeft > 0;
      const eventCustomers = canBoardEvent
        ? unheldCustomers(snapshot.customers, this.poachHolds, this.time).filter(
            (c) =>
              c.role !== undefined &&
              c.role !== "tourist" &&
              !(c.role === "robber" && (isPolice || hasRobber)),
          )
        : [];
      if (!dropoff && eventCustomers.length === 0) return undefined;
      return (x, y) =>
        (dropoff !== undefined && Math.hypot(dropoff[0] - x, dropoff[1] - y) <= DROPOFF_RADIUS) ||
        eventCustomers.some((c) => Math.hypot(c.x - x, c.y - y) <= radius);
    }
    if (isTourBus || self.timeLeft <= 0) return undefined;
    const available = unheldCustomers(snapshot.customers, this.poachHolds, this.time).filter(
      (c) => c.role !== "tourist" && !(c.role === "robber" && isPolice),
    );
    if (available.length === 0) return undefined;
    return (x, y) => available.some((c) => Math.hypot(c.x - x, c.y - y) <= radius);
  }

  private prepareCab(entry: RosterEntry): void {
    this.scene?.worldView.prepareCab(entry.car, this.roster.look(entry.net));
  }

  private onEvent(event: GameEvent): void {
    this.roster.apply(event);
    if (event.kind === "joined") this.prepareCab(event.player);
    if (event.kind === "propRestored") {
      this.props?.mirror.restored(event.prop);
      return;
    }
    if (event.kind === "propBroken") {
      this.props?.mirror.broke(event.prop);
      return;
    }
    const hud = this.hud;
    if (!hud) return;
    if (event.kind === "liveEventStarted") {
      const spec = LIVE_EVENTS[event.event];
      const siteCount = event.sites?.length ?? 1;
      const where =
        siteCount > 1
          ? spec.category === "hotPotato"
            ? "MINISTER & RED BRIEFCASE"
            : `${siteCount} SITES ACROSS LONDON`
          : (this.landmarkName(event.landmark) ?? "London").toUpperCase();
      hud.shout({
        main: `${spec.icon} ${spec.title.toUpperCase()}!`,
        value:
          spec.category === "heist"
            ? "LIVE!"
            : spec.category === "hotPotato"
              ? `£${LIVE_EVENT_CONFIG.hotPotatoBaseBounty}+ JACKPOT`
              : spec.category === "touristFlood"
                ? "BUS PORTALS!"
                : "3× FARES",
        tag: where,
        sub: spec.calloutSub.toUpperCase(),
        tone: spec.category === "vipGathering" ? "bonus" : "item-rare",
        durationMs: 2800,
      });
      this.audio.sound.cue(spec.category === "vipGathering" ? "whoosh" : "horn");
      return;
    }
    if (event.kind === "hotPotatoPassed") {
      const who = event.net === this.selfNet ? "YOU" : this.roster.name(event.net).toUpperCase();
      const itemTag = event.item === "briefcase" ? "💼 RED BRIEFCASE" : "🎩 THE MINISTER";
      hud.shout({
        main: `🔥 ${who} YOINKED ${event.item === "briefcase" ? "THE BRIEFCASE!" : "THE MINISTER!"}`,
        value: `£${event.jackpot}`,
        tag: itemTag,
        sub:
          event.net === this.selfNet
            ? "DELIVER SOLO OR REUNITE BOTH FOR 2× JACKPOT!"
            : "STEAL & REUNITE BOTH FOR 2× JACKPOT!",
        tone: event.net === this.selfNet ? "item-rare" : "bonus",
        durationMs: 2400,
      });
      this.audio.sound.blip(1.1 + event.passes * 0.12);
      if (event.net === this.selfNet) {
        this.passengerColor = event.item === "briefcase" ? "#f59e0b" : "#ff5722";
      }
      return;
    }
    if (event.kind === "chaosOrbSpawned") {
      const spec = CHAOS_ORBS[event.orb];
      const pedestal = this.city
        ? resolveChaosPedestal({ id: this.setup.city, data: this.city }, event.landmark)
        : null;
      const where = pedestal?.name ?? this.landmarkName(event.landmark) ?? "London";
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
    if (event.kind === "chaosOrbStarted") {
      const spec = CHAOS_ORBS[event.orb];
      const isClaimer = event.claimerNet === this.selfNet;
      hud.shout({
        main: `${spec.icon} ${spec.globalLabel}`,
        value: isClaimer ? spec.claimerPerk.toUpperCase() : "SURVIVE!",
        tone: isClaimer ? "item-rare" : "bonus",
        durationMs: 2200,
      });
      this.show?.chaosStarted(
        this.time,
        event.orb,
        Boolean(this.snapshot?.self.fare),
        this.snapshot?.tick,
      );
      if (event.orb === "rushHour") this.audio.sound.cue("horn");
      else if (event.orb === "earthquake") this.audio.sound.cue("slam");
      else this.audio.sound.cue("whoosh");
      return;
    }
    if (event.kind === "quakeTremor") {
      this.quakePulse = 1;
      this.scene?.camera.kick(0.25, 0.65);
      this.audio.sound.cue("slam");
      const car = this.predictor?.state;
      if (car) {
        this.scene?.effects.quakeTremor(car.x, car.y, this.drawnHeight(car.x, car.y));
      }
      return;
    }
    const mine = event.net === this.selfNet;
    this.animateRiders(event, mine);
    switch (event.kind) {
      case "joined":
        if (!mine && !event.player.bot) hud.toast(`${event.player.name} clocked in`);
        return;
      case "poach":
        this.onPoach(event);
        this.wordAtCab(event.victim, "poach", event.net);
        if (event.victim === this.selfNet) {
          this.show?.react(this.time, "poach", false, this.snapshot?.tick);
        }
        this.emitCrashImpact(event.net, event.victim, true);
        return;
      case "bashShove":
        this.wordAtCab(event.victim, "bash", event.net);
        this.emitCrashImpact(event.net, event.victim, false);
        if (mine) buzz(BUZZ_SHORT);
        else if (event.victim === this.selfNet) buzz(BUZZ_LONG);
        return;
      case "tourSpill":
        this.emitCrashImpact(event.net, event.victim, false);
        this.wordAtCab(event.victim, "bash", event.net);
        if (mine) {
          hud.tip({
            key: "tourSpill",
            title: "🚌 SHAKEDOWN · FULL NITRO!",
            value: `+${formatMoney(event.money)}`,
            combo: 0,
          });
          this.audio.sound.coin(0);
          buzz(BUZZ_SHORT);
        } else if (event.victim === this.selfNet) {
          hud.toast(`${this.roster.name(event.net)} knocked a Tourist off your bus!`, "bad");
          buzz(BUZZ_SHORT);
        }
        return;
      case "arrest":
        this.onArrest(event);
        this.wordAtCab(event.victim, "poach", event.net);
        this.emitCrashImpact(event.net, event.victim, true);
        return;
      case "sirenPicked":
        this.burstAtCab(event.net, ["#ef4444", "#2563eb", "#ffffff"], 28);
        if (mine) {
          hud.shout({
            main: "🚔 POLICE SIREN!",
            value: `${LIVE_EVENT_CONFIG.policeSirenSeconds}s`,
            tag: "BUST THE FUGITIVES",
            sub: "BOOST-RAM TO ARREST",
            tone: "item-rare",
            durationMs: 2400,
          });
          this.audio.sound.cue("horn");
          buzz(BUZZ_SHORT);
        }
        return;
      case "getawayGadget":
        if (mine) {
          hud.shout({
            main: "🚨 GETAWAY!",
            value: "FULL NITRO",
            tag: `FREE ${itemName(event.item).toUpperCase()}`,
            sub: isTouchMode() ? "TAP ITEM TO ESCAPE" : "PRESS Q TO ESCAPE",
            icon: itemIcon(event.item, "hud-shout-icon"),
            tone: "item-rare",
            durationMs: 2600,
          });
          hud.flashItem();
          this.touch?.flashItem();
          this.audio.sound.cheer();
          buzz(BUZZ_LONG);
        }
        return;
      case "busPortalEntered":
        this.burstAtCab(event.net, ["#ef4444", "#ffffff", "#ffd60a"], 28);
        if (mine) {
          const converted = event.converted ?? 0;
          hud.shout({
            main: "🚌 DOUBLE-DECKER!",
            value:
              converted > 0
                ? `${converted} ${converted === 1 ? "RIDER" : "RIDERS"} → TOUR!`
                : `${LIVE_EVENT_CONFIG.tourBusSeconds}s`,
            tag: "HOP-ON · HOP-OFF",
            sub:
              converted > 0
                ? "YOUR FARE JOINED THE TOUR · SWEEP THEIR STOPS & SCOOP MORE!"
                : "DRIVE BY CYAN TOURISTS · SWEEP THEIR STOPS!",
            tone: "item-rare",
            durationMs: 2500,
          });
          this.audio.sound.cue("horn");
          buzz(BUZZ_SHORT);
        }
        return;
      case "tourScoop":
        if (mine) {
          const destName = this.landmarkName(event.destination);
          this.audio.sound.blip(1 + event.count * 0.08);
          hud.tip({
            key: "tourScoop",
            title: `🚌 HOP-ON ${event.count}/${event.capacity}`,
            value:
              event.count >= event.capacity
                ? "FULL BUS!"
                : destName
                  ? `→ ${destName.toUpperCase()}`
                  : "+1 TOURIST",
            combo: 0,
          });
        }
        return;
      case "tourSight":
        if (mine) {
          const sightName = this.landmarkName(event.landmark) ?? "LANDMARK";
          this.audio.sound.coin(0);
          hud.tip({
            key: "tourSight",
            title: `📸 ${sightName.toUpperCase()}!`,
            value: `+${formatMoney(event.amount)}`,
            combo: 0,
          });
        }
        return;
      case "tourUnload":
        this.burstAtCab(event.net, ["#06b6d4", "#ffd60a", "#ef4444"], 32);
        if (mine) {
          const hubName =
            event.landmark !== undefined ? this.landmarkName(event.landmark) : undefined;
          const mult = event.crowdMult ?? 1;
          const remaining = event.remaining ?? 0;
          const crowdTag =
            mult > 1.01 ? `${mult.toFixed(2).replace(/0$/, "")}× CROWD BONUS` : "HOP-OFF!";
          hud.shout({
            main: `+${formatMoney(event.earned)}!`,
            value: `🚌 ×${event.riders}`,
            tag: event.auto ? "TOUR ENDED" : crowdTag,
            sub: event.auto
              ? "REMAINING TOURISTS CASHED OUT"
              : `${(hubName ?? "TOUR STOP").toUpperCase()} · ${
                  remaining > 0 ? `${remaining} STILL ABOARD` : "BUS EMPTY!"
                }`,
            tone: "dropoff",
            durationMs: 2400,
          });
          this.audio.sound.cheer();
          this.effectAtCab((x, y, z) => {
            this.scene?.effects.dropoffBurst(x, y, z);
            this.scene?.effects.confetti(
              x,
              y,
              z,
              event.auto ? 0.5 : Math.min(1.2, 0.5 + event.riders * 0.2),
            );
          });
          buzz(BUZZ_LONG);
        }
        return;
      case "tourSteal":
        this.emitCrashImpact(event.net, event.victim, true);
        this.wordAtCab(event.victim, "poach", event.net);
        if (mine) {
          hud.shout({
            main: `🚌 STOLE ${event.stolen} TOURIST${event.stolen === 1 ? "" : "S"}!`,
            value: `${event.total}/${LIVE_EVENT_CONFIG.tourBusCapacity}`,
            tag: "BUS POACH",
            sub: `+${formatMoney(event.tip)} TIP`,
            tone: "item-rare",
            durationMs: 2100,
          });
          this.audio.sound.cheer();
          buzz(BUZZ_SHORT);
        } else if (event.victim === this.selfNet) {
          hud.toast(
            `${this.roster.name(event.net)} stole ${event.stolen} Tourist${event.stolen === 1 ? "" : "s"}!`,
            "bad",
          );
          buzz(BUZZ_SHORT);
        }
        return;
      case "bash": {
        if (!mine) {
          const z = this.drawnHeight(event.x, event.y);
          const bashPose = { x: event.x, y: event.y, z, heading: Math.atan2(event.dy, event.dx) };
          this.scene?.effects.bashLunge(bashPose, event.dx, event.dy);
          if (event.slingshot) this.scene?.effects.slingshotBurst(bashPose);
          const listener = this.predictor?.state;
          if (listener) {
            const cue = spatialCue(
              event.x - listener.x,
              event.y - listener.y,
              Math.cos(listener.heading),
              Math.sin(listener.heading),
            );
            if (cue && cue.gain > 0.08) this.audio.sound.cue("whoosh");
          }
        }
        if (event.target === this.selfNet) {
          this.incomingBashThreat = {
            net: event.net,
            until: this.time + BASH.durationSeconds + 0.25,
          };
          this.audio.sound.blip(1.8);
          hud.toast("INCOMING BASH!", "bad");
        }
        return;
      }
      case "slingshot": {
        const z = this.drawnHeight(event.x, event.y);
        const heading = mine ? (this.predictor?.state.heading ?? 0) : 0;
        this.scene?.effects.slingshotBurst({ x: event.x, y: event.y, z, heading });
        this.scene?.words.hit(
          {
            kind: "slingshot",
            seed: event.net * 17 + event.leader,
            source: event.net,
            own: mine,
            x: event.x,
            y: event.y,
            z: z + 1.5,
          },
          this.time,
        );
        if (mine) {
          this.localBashCooldownUntil = -Infinity;
          this.localDraftCharge = 0;
          this.localDraftLeaderNet = null;
          this.localSlingshotUntil = this.time + SLIPSTREAM.slingshotSeconds;
          this.audio.sound.slingshot();
          this.scene?.camera.kick(0.85, 0.3);
          this.feel?.punch("boost", 1);
          if (!this.snapshot?.self.fare) {
            hud.toast("SLINGSHOT! +20% SPEED", "good");
          }
        } else {
          const listener = this.predictor?.state;
          if (listener) {
            const cue = spatialCue(
              event.x - listener.x,
              event.y - listener.y,
              Math.cos(listener.heading),
              Math.sin(listener.heading),
            );
            if (cue && cue.gain > 0.08) this.audio.sound.cue("whoosh");
          }
        }
        return;
      }
      case "bashClash": {
        const z = this.drawnHeight(event.x, event.y);
        this.scene?.effects.bashClash({ x: event.x, y: event.y, z });
        this.scene?.words.hit(
          {
            kind: "clash",
            seed: event.net * 31 + event.other,
            source: event.net,
            own: mine || event.other === this.selfNet,
            x: event.x,
            y: event.y,
            z: z + 1.8,
          },
          this.time,
        );
        if (mine || event.other === this.selfNet) {
          hud.burst(["CLASH!", "Both cabs bounced clear!"], "good");
          this.feel?.triggerHitstop(0.045, this.time);
          this.feel?.punch("impact", 1);
          this.scene?.camera.kick(0.65, 0.7);
          this.scene?.camera.jolt(0.65, 0.45);
          this.audio.sound.impact("bump", 1);
          this.audio.sound.cue("slam");
          buzz(BUZZ_LONG);
        }
        return;
      }
      case "shockwave": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.shockwave(event.x, z, -event.y, event.radius);
        if (event.cause === "vault") {
          this.wordAtCab(event.net, "vaultSlam", event.net);
          if (mine) {
            this.scene?.camera.kick(0.35, 0.7);
            this.audio.sound.cue("slam");
          }
        } else if (mine) {
          this.scene?.camera.kick(0.4, 0.8);
          this.audio.sound.impact("bump", 1);
        }
        return;
      }
      case "pinballBounce": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.shockwave(event.x, z, -event.y, 5);
        this.wordAtCab(event.net, "pinball", event.net);
        if (mine) {
          this.scene?.camera.kick(0.2, 0.3);
          this.audio.sound.pinball();
        }
        return;
      }
      case "midasCash": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.moneyBurst(event.x, z + 0.6, -event.y);
        if (mine) {
          this.audio.sound.coin(1);
          hud.tip({
            key: "smash",
            title: "MIDAS SMASH",
            value: `+${formatMoney(event.money)}`,
            combo: 0,
          });
        }
        return;
      }
      case "tubeExpress": {
        const fromZ = this.groundHeight2d(event.fromX, event.fromY);
        const toZ = this.groundHeight2d(event.toX, event.toY);
        this.scene?.effects.shockwave(event.fromX, fromZ, -event.fromY, 10);
        this.scene?.effects.shockwave(event.toX, toZ, -event.toY, 12);
        this.scene?.effects.confetti(event.toX, toZ + 1.5, -event.toY, 0.8);
        this.wordAtCab(event.net, "tubeExpress", event.net);
        if (mine) {
          this.scene?.camera.kick(0.4, 0.6);
          this.audio.sound.cue("whoosh");
        }
        return;
      }
      case "escortBurst": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.shockwave(event.x, z, -event.y, 8);
        this.scene?.effects.confetti(event.x, z + 1.6, -event.y, 0.7);
        this.wordAtCab(event.attacker, "royalEscort", event.net);
        if (mine || event.attacker === this.selfNet) {
          this.scene?.camera.kick(0.3, 0.5);
          this.audio.sound.blip(1.3);
        }
        return;
      }
      case "trapPlaced": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.shockwave(event.x, z, -event.y, 4);
        if (mine) this.audio.sound.blip(0.9);
        return;
      }
      case "bumperPunt": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.shockwave(event.x, z, -event.y, 6);
        this.wordAtCab(event.victim, "superBumper", event.net);
        if (mine) {
          if (event.bonus > 0) {
            hud.tip({
              key: "smash",
              title: "SUPER BUMPER",
              value: `+${formatMoney(event.bonus)}`,
              combo: 0,
            });
          }
          this.scene?.camera.kick(0.28, 0.45);
          this.audio.sound.pinball();
        } else if (event.victim === this.selfNet) {
          hud.toast("Super Bumped! Bouncy for 2s!", "bad");
          this.scene?.camera.kick(0.4, 0.65);
          this.audio.sound.pinball();
        }
        return;
      }
      case "ankleBite": {
        this.wordAtCab(event.victim, "ankleBite", event.net);
        if (mine) {
          hud.tip({
            key: "smash",
            title: "ANKLE-BITE!",
            value:
              event.coins > 0
                ? `+${formatMoney(event.money)} · +${event.coins}c`
                : `+${formatMoney(event.money)}`,
            combo: 0,
          });
          this.scene?.camera.kick(0.22, 0.35);
          this.audio.sound.coin(2);
        }
        return;
      }
      case "trapHit": {
        const z = this.groundHeight2d(event.x, event.y);
        this.scene?.effects.shockwave(event.x, z, -event.y, 7);
        this.wordAtCab(event.net, event.trap, event.owner);
        if (event.owner === this.selfNet) {
          hud.tip({
            key: "trap",
            title: event.trap === "oilSlick" ? "OIL SLICK PRANK" : "ROCKET SPRING PRANK",
            value: `+${formatMoney(event.bonus)}`,
            combo: 0,
          });
          this.audio.sound.coin(2);
        }
        if (mine) {
          hud.toast(
            event.trap === "oilSlick"
              ? "Oiled tyres! Super slippery!"
              : "Rocket Spring! Launched forward!",
            "bad",
          );
          this.scene?.camera.kick(0.35, 0.55);
          if (event.trap === "rocketSpring") this.audio.sound.cue("whoosh");
          else this.audio.sound.impact("bump", 0.7);
        }
        return;
      }
      case "driftArc": {
        const z = this.groundHeight2d(event.toX, event.toY);
        this.scene?.effects.shockwave(event.toX, z, -event.toY, 5);
        this.wordAtCab(event.net, "driftStorm", event.net);
        if (mine) this.audio.sound.electricZap();
        return;
      }
      case "spun":
        this.wordAtCab(event.net, event.cause, event.net);
        if (mine) {
          const message =
            event.cause === "ankleBite"
              ? "Ankle-Biter! Tripped by a Micro Cab!"
              : "Royal Escort! Spun out.";
          hud.toast(message, "bad");
          this.shatterCombo(hud);
          hud.impulseSpeedo(-65);
          this.audio.sound.impact("spin", 1);
          music.spin();
          this.show?.react(
            this.time,
            "spun",
            Boolean(this.snapshot?.self.fare),
            this.snapshot?.tick,
          );
        }
        return;
      case "coin":
      case "coinTrail":
        this.coinRun?.event(event, mine, this.time);
        return;
      case "parcel":
        this.burstAtCab(event.net, POP, 30);
        if (mine) {
          const tier = ITEMS[event.item].tier;
          hud.shout({
            main: itemName(event.item).toUpperCase(),
            value: "GOT IT!",
            tag: tier.toUpperCase(),
            sub: isTouchMode() ? "TAP ITEM" : "PRESS E TO USE",
            icon: itemIcon(event.item, "hud-shout-icon"),
            tone: `item-${tier}`,
            durationMs: 2100,
          });
          hud.flashItem();
          this.touch?.flashItem();
          this.audio.sound.blip(1.5);
        }
        return;
      case "chaosOrbClaimed": {
        const spec = CHAOS_ORBS[event.orb];
        this.show?.chaosClaimed(
          this.time,
          mine,
          Boolean(this.snapshot?.self.fare),
          this.snapshot?.tick,
        );
        if (mine) {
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
      case "itemUsed": {
        if (event.item === "vault") {
          const at = this.cabPosition(event.net);
          if (at) {
            const z = this.groundHeight2d(at[0], at[1]);
            this.scene?.effects.shockwave(at[0], z, -at[1], 8);
          }
          this.wordAtCab(event.net, "vault", event.net);
        }
        if (!mine) return;
        hud.flashItem();
        this.touch?.flashItem();
        const tier = ITEMS[event.item].tier;
        hud.shout({
          main: itemName(event.item).toUpperCase(),
          value: "ACTIVE!",
          tag:
            event.item === "magnet"
              ? "DRIVE-BY PICKUPS"
              : event.item === "superBumper"
                ? "FRONT 180° PUNT"
                : event.item === "rc"
                  ? "ANKLE-BITER"
                  : tier.toUpperCase(),
          icon: itemIcon(event.item, "hud-shout-icon"),
          tone: `item-${tier}`,
          durationMs: 1800,
        });
        this.show?.power(
          this.time,
          event.item,
          Boolean(this.snapshot?.self.fare),
          this.snapshot?.tick,
        );
        if (event.item === "vault") {
          this.predictor?.applyVault();
          this.scene?.camera.kick(0.35, 0.5);
          this.audio.sound.cue("whoosh");
        } else if (event.item === "superBumper") {
          this.audio.sound.pinball();
        } else if (event.item === "royalEscort") {
          this.audio.sound.cue("horn");
        } else if (event.item === "tubeExpress") {
          this.audio.sound.cue("whoosh");
        } else if (event.item === "midas") {
          this.wordAtCab(event.net, "midas", event.net);
          this.audio.sound.blip(1.4);
        } else if (event.item === "driftStorm") {
          this.audio.sound.electricZap();
        } else if (event.item === "magnet") {
          this.audio.sound.blip(1.3);
        } else if (event.item === "oilSlick" || event.item === "rocketSpring") {
          this.audio.sound.blip(0.9);
        } else {
          this.audio.sound.blip(0.6);
        }
        return;
      }
      case "emote": {
        if (this.podium) {
          if (!this.podium.hasWinner(event.net)) return;
          if (mine && this.consumeLocalEmoteEcho(event.emote)) return;
          this.emotes.show(event.net, event.emote, this.time);
          this.podium.reactEmote(event.net);
          if (!mine) {
            this.audio.sound.emote(event.emote, {
              gain: 0.85,
              pan: this.podium.winnerPan(event.net),
              cutoff: NEAR_CUTOFF,
            });
          }
          return;
        }
        if (mine && this.consumeLocalEmoteEcho(event.emote)) return;
        if (!mine || !this.emotes.hasRecent(event.net, event.emote, this.time)) {
          this.emotes.show(event.net, event.emote, this.time);
          if (!mine) {
            const at = this.cabPosition(event.net);
            const ownAt = this.predictor?.state;
            if (at && ownAt) {
              const spatial = spatialCue(
                at[0] - ownAt.x,
                at[1] - ownAt.y,
                Math.cos(ownAt.heading),
                Math.sin(ownAt.heading),
                65,
              );
              if (spatial) this.audio.sound.emote(event.emote, spatial);
            }
          }
        }
        return;
      }
    }
    if (!mine) return;
    switch (event.kind) {
      case "pickup": {
        this.predictor?.setPassenger(event.passenger);
        const picked = this.snapshot?.customers.find((c) => c.id === event.customerId);
        this.passengerColor =
          picked?.role === "hotPotato"
            ? "#ff5722"
            : picked?.role === "robber"
              ? "#ef4444"
              : PASSENGER_HEX[event.passenger];
        this.passengerName = nameFromSeed(event.customerId);
        this.announcePickup(event);
        this.effectAtCab((x, y, z) => this.scene?.effects.pickupBurst(x, y, z));
        this.feel?.punch("pickup", 0.85);
        if (this.lastInput.throttle < 0 || this.lastInput.handbrake) this.predictor?.holdBrake();
        buzz(BUZZ_SHORT);
        return;
      }
      case "dropoff": {
        if (this.lastInput.throttle < 0 || this.lastInput.handbrake) this.predictor?.holdBrake();
        const landmark = this.city?.landmarks[event.landmark];
        this.show?.dropoff(this.time, event, landmark?.id);
        this.audio.sound.cheer();
        if (event.rating === "speedy") {
          this.audio.sound.speedyBonus();
          const dropLandmarkName = landmark?.name ?? "London";
          if (
            this.shiftPhotos?.queue(
              postcardPhotoRequest(
                dropLandmarkName,
                landmark?.id,
                formatMoney(event.earned),
                event.earned,
                {
                  driverName: this.ownDriverName,
                  cabName: this.spec?.name,
                },
              ),
            )
          ) {
            this.audio.sound.cameraShutter(0.55);
          }
        }
        const ratingSub =
          event.rating === "speedy"
            ? "NAILED IT!"
            : event.rating === "normal"
              ? "CLEAN RUN"
              : "JUST IN TIME";
        const dropName = (landmark?.name ?? "DROP-OFF").toUpperCase();
        const tags = [dropName, ratingSub];
        if (event.rushHour) tags.push("RUSH HOUR +50%");
        if (event.role === "arrested") tags.push("🚔 BOOKING BOUNTY");
        else if (event.role === "hotPotato") {
          tags.push(
            event.reunionBonus && event.reunionBonus > 0
              ? `🔥🔥 REUNION +${formatMoney(event.reunionBonus)}`
              : "🔥 HOT POTATO JACKPOT",
          );
        } else if (event.role === "robber") tags.push("🚨 3.5× GETAWAY");
        else if (event.event)
          tags.push(`${LIVE_EVENTS[event.event].icon} 3× ${LIVE_EVENTS[event.event].short}`);
        const speedPct = event.speedBonus ? Math.round(event.speedBonus * 100) : 0;
        const value =
          event.timeBonus > 0
            ? `+${Math.round(event.timeBonus)}s`
            : speedPct > 0
              ? `+${speedPct}% SPEED`
              : "";
        hud.shout({
          main: `+${formatMoney(event.earned)}!`,
          value,
          tag: ratingLabel(event.rating),
          sub: tags.join(" · "),
          tone: "dropoff",
          durationMs: 2600,
        });
        const followUp = dropoffFollowUp(event, (index) => this.landmarkName(index));
        if (event.stopsLeft === 0) this.predictor?.setPassenger(null);
        if (followUp.resetCombo) {
          this.comboAudio.reset();
          hud.resetCombo(false);
        }
        if (followUp.toast) hud.toast(followUp.toast);
        hud.flyDropoffRewards(
          event.rating,
          event.timeBonus,
          (step) => this.audio.sound.coin(step),
          () => hud.gainTime(event.timeBonus),
        );
        this.effectAtCab((x, y, z) => {
          this.scene?.effects.dropoffBurst(x, y, z);
          this.scene?.effects.confetti(x, y, z, event.rating === "speedy" ? 1 : 0.6);
        });
        this.feel?.punch("pickup", 0.85);
        buzz(BUZZ_LONG);
        return;
      }
      case "wreck":
        hud.tip({
          key: "wreck",
          title: "BOWLED!",
          value: `+${formatMoney(event.amount)}`,
          combo: event.combo,
        });
        this.recordCombo(event.combo);
        this.show?.react(this.time, "wreck", true, this.snapshot?.tick);
        return;
      case "driftStack":
        hud.tip({
          key: "driftStack",
          title: `DRIFT ×${event.stacks}!`,
          value: `+${formatMoney(event.bonus)}`,
          combo: 0,
        });
        this.show?.react(this.time, "driftStack", true, this.snapshot?.tick);
        return;
      case "fareFailed":
        this.predictor?.setPassenger(null);
        hud.toast("Too slow! Your customer bailed.", "bad");
        this.shatterCombo(hud);
        this.show?.cue("fail");
        this.stingFareLost();
        return;
      case "tip":
        this.ownCab?.rig.celebrate();
        this.scene?.worldView.cheer(this.time);
        if (event.tip === "nearMiss") {
          const car = this.predictor?.state;
          if (car) {
            const grazedTraffic = nearestGrazedVehicle(car, this.lastTraffic.values(), []);
            const grazed = grazedTraffic ?? nearestGrazedVehicle(car, [], this.remotes.values());
            this.feel?.closeShave(this.ownCab?.drawnPose(car) ?? car, grazed, this.time);
            if (grazedTraffic) {
              const spatial = spatialCue(
                grazedTraffic.x - car.x,
                grazedTraffic.y - car.y,
                Math.cos(car.heading),
                Math.sin(car.heading),
              );
              this.audio.sound.trafficHonk(spatial);
            }
          }
        } else {
          this.feel?.punch("pickup", 0.45);
        }
        hud.tip(
          tipPanel(event.tip, event.amount, event.combo, {
            airTime: this.feel?.lastAirTime ?? 0,
            shortcutName: this.city?.shortcuts?.find((shortcut) => shortcut.id === event.shortcut)
              ?.name,
            stunts: event.stunts,
          }),
        );
        this.recordCombo(event.combo);
        buzz(BUZZ_SHORT);
        if (
          event.tip === "air" ||
          event.tip === "stunt" ||
          event.tip === "nearMiss" ||
          event.tip === "drift" ||
          event.tip === "shortcut" ||
          event.tip === "pinball"
        ) {
          this.show?.react(
            this.time,
            event.tip,
            Boolean(this.snapshot?.self.fare),
            this.snapshot?.tick,
          );
        }
        return;
      case "splash":
        this.localDraftCharge = 0;
        this.localDraftLeaderNet = null;
        this.localSlingshotUntil = -Infinity;
        this.slipstreamActive = false;
        this.slipstreamRemaining = 0;
        this.predictor?.setDraft(false, 0);
        hud.toast("SPLASH! Taxis don't swim.", "bad");
        this.shatterCombo(hud);
        hud.impulseSpeedo(-65);
        this.show?.react(
          this.time,
          "splash",
          Boolean(this.snapshot?.self.fare),
          this.snapshot?.tick,
        );
        return;
      case "missionDone": {
        hud.celebrateMission();
        const missionText = this.snapshot?.self.mission?.text ?? "Mission";
        hud.shout({
          main: "MISSION CLEAR!",
          value: `+${event.reward} ◉`,
          tag: "MISSION",
          sub: missionText.toUpperCase(),
          tone: "dropoff",
          durationMs: 2400,
        });
        this.show?.mission(this.time, missionText, event.reward);
        buzz(BUZZ_LONG);
        return;
      }
      case "shiftOver": {
        if (import.meta.env.VITE_PLATFORM === "poki" && !this.setup.party) {
          const updated = pokiProfile.applyShift(event);
          if (this.shop) {
            this.shop.balance = updated.balance;
            this.shop.owned = new Set(updated.owned);
            this.shop.progress = { ...updated.progress };
          }
        }
        this.setMusicScene("results");
        music.sting("timeUp");
        hud.showTimeUp(this.time);
        if (this.setup.party) {
          this.scene?.stage.resetSpeedFeel();
          this.boostTint?.set(0);
          hud.clearSpeedLines();
          return;
        }
        this.watchedPodiumAd = false;
        this.resultsDue = true;
        const results = () =>
          midgameThen("shiftEnd", () => {
            const due = this.resultsDue;
            this.resultsDue = false;
            if (!this.disposed && due) this.showResults(hud, event);
          });
        if (event.podium && event.podium.length > 0 && this.scene && this.city && this.world) {
          const stage = this.scene.stage;
          const cam = stage.camera;
          const dir = cam.getWorldDirection(this.projected);
          const start = {
            position: [cam.position.x, cam.position.y, cam.position.z] as [number, number, number],
            target: [
              cam.position.x + dir.x * 18,
              cam.position.y + dir.y * 18,
              cam.position.z + dir.z * 18,
            ] as [number, number, number],
            fov: cam.fov,
          };
          const anchor = resolvePodiumAnchor(this.city, this.drawnHeight);
          const dest = podiumWorldCameraPose(anchor, podiumCameraFrame(stage.width, stage.height));
          const pose = this.ownPose(this.city, this.world);
          const speed = this.predictor ? speedOf(this.predictor.state) : 0;
          const roadPath = this.roadGraph?.path([pose.x, pose.y], [anchor.x, anchor.y]) ?? null;
          const streetFlight = createPodiumStreetFlight({
            start,
            car: { ...pose, speed },
            dest,
            anchor,
            roadPath,
            groundAt: this.drawnHeight,
            reducedMotion: this.scene.reducedMotion,
          });
          this.audio.sound.cue("whoosh");
          this.mountPodium(event.podium, { start, streetFlight, onArrive: results });
          if (streetFlight.duration > 0) {
            hud.setFlightPill(
              event.rank > 0 ? `WESTMINSTER PODIUM · #${event.rank}` : "WESTMINSTER PODIUM",
            );
          }
        } else {
          this.scene?.stage.resetSpeedFeel();
          this.boostTint?.set(0);
          hud.clearSpeedLines();
          results();
        }
        return;
      }
    }
  }

  private showResults(hud: Hud, event: Extract<GameEvent, { kind: "shiftOver" }>): void {
    const shop = this.shop;
    if (!shop) return;
    this.quickChat?.close();
    if (import.meta.env.VITE_PLATFORM !== "poki") {
      shop.balance = resultsBalance(shop.balance, event) + (event.hotShift?.medalCoins ?? 0);
      if (shop.progress) {
        shop.progress = {
          ...shop.progress,
          rep: shop.progress.rep + (event.repEarned ?? 0),
          shifts: shop.progress.shifts + 1,
        };
      }
    }
    this.presentResultsCard(hud, event, shop);
  }

  private presentResultsCard(
    hud: Hud,
    event: Extract<GameEvent, { kind: "shiftOver" }>,
    shop: NonNullable<Match["shop"]>,
  ): void {
    const podium = !this.setup.party ? event.podium : undefined;
    if (podium && podium.length > 0 && !this.podium) {
      this.mountPodium(podium);
    }
    hud.showResults(
      {
        money: event.money,
        fares: event.fares,
        poaches: event.poaches,
        rank: event.rank,
        ranked: event.ranked,
        grade: event.grade,
        payout: event.payout,
        walletEarned: event.walletEarned,
        repEarned: event.repEarned,
        tierBefore: event.tierBefore,
        tierAfter: event.tierAfter,
        firstShiftBonus: event.firstShiftBonus,
        coinBoostBonus: event.coinBoostBonus,
        testDrive: event.testDrive ?? this.setup.testDrive,
        hotShift: event.hotShift,
        podium,
        selfNet: this.selfNet,
        guest: this.session.user.guest,
        driverName: this.ownDriverName,
        cabName: this.spec?.name,
        photos: this.shiftPhotos?.list(),
        shop,
      },
      {
        resume: () =>
          this.setup.testDrive && this.callbacks.nextOwnedShift
            ? this.callbacks.nextOwnedShift()
            : this.startShift(),
        exit: () => this.callbacks.exit(),
      },
      {
        tick: () => this.audio.sound.cue("tick"),
        slam: () => {
          this.audio.sound.cue("slam");
          const good = GOOD_GRADES.has(event.grade);
          music.sting(good ? "goodResult" : "badResult");
          if (good) this.audio.sound.cheer();
        },
      },
      this.resultsExtras(event),
    );
  }

  private resultsExtras(event: Extract<GameEvent, { kind: "shiftOver" }>): ResultsExtras {
    const token = this.session.token;
    const challenges = this.setup.party ? undefined : fetchChallenges(token).catch(() => undefined);
    const podiumEmotes: PodiumEmoteControls | undefined =
      !this.setup.party &&
      event.podium &&
      event.podium.slice(0, 3).some((entry) => entry.net === this.selfNet)
        ? {
            slots: this.emoteWheelSlots,
            onPick: (emote) => this.sendEmote(emote),
            isWheelOpen: () => Boolean(this.quickChat?.open),
          }
        : undefined;
    const portalBuild = import.meta.env.VITE_PLATFORM === "poki";
    if (!portalBuild) return { challenges, podiumEmotes };
    const claim = claimableBonus(event.bonus, platform.adsAvailable);
    const podiumBoostClaim =
      claim && !this.setup.party
        ? () =>
            podiumBoost(
              () => adBreak(() => platform.rewarded()),
              () =>
                claimPodiumBoost(token, claim).then((response) => {
                  if (this.shop) this.shop.balance = response.wallet;
                  this.watchedPodiumAd = true;
                  return response;
                }),
            )
        : undefined;
    const nextUnowned =
      platform.adsAvailable &&
      !event.testDrive &&
      !this.setup.testDrive &&
      this.callbacks.testDrive &&
      this.shop
        ? nextCab(this.shop.balance, this.shop.owned, this.shop.progress)
        : null;
    const testDrive =
      nextUnowned && this.callbacks.testDrive
        ? {
            car: nextUnowned.car,
            name: nextUnowned.name,
            perkName: CARS[nextUnowned.car].perk?.name,
            run: async (): Promise<"started" | "unavailable" | "failed"> => {
              if (!(await adBreak(() => platform.rewarded()))) return "unavailable";
              try {
                await claimAdTestDrive(token, nextUnowned.car);
                this.watchedPodiumAd = true;
                this.callbacks.testDrive?.(nextUnowned.car);
                return "started";
              } catch {
                return "failed";
              }
            },
          }
        : undefined;
    return { challenges, podiumBoost: podiumBoostClaim, testDrive, podiumEmotes };
  }

  private setMusicScene(scene: MusicScene): void {
    this.musicScene = scene;
    music.setScene(scene);
  }

  private joinShiftMusic(now: number, tick: number): void {
    if (this.musicScene === "shift" || this.musicScene === "results") return;
    const beforeGo = this.setup.party ? !this.pastGo(now, tick) : this.show?.ceremonyRunning;
    if (!beforeGo) this.setMusicScene("shift");
  }

  private stingFareLost(): void {
    if ((this.snapshot?.self.timeLeft ?? 0) > 0) music.sting("fareLost");
  }

  private musicTimeLeft(self: Snapshot["self"] | undefined): number | undefined {
    if (!this.setup.party || !self?.onShift) return self?.timeLeft;
    if (self.timeLeft <= PANIC_ENTER_SECONDS) this.partyClockLow = true;
    return this.partyClockLow ? Math.min(self.timeLeft, PANIC_ENTER_SECONDS) : self.timeLeft;
  }

  private onPoach(event: Extract<GameEvent, { kind: "poach" }>): void {
    const notice = poachNotice(event, this.selfNet, (net) => this.roster.name(net));
    if (notice) {
      this.hud?.burst(notice.lines, notice.tone);
      if (event.net === this.selfNet) {
        const poachTotal = event.tip + event.bounty + (event.revenge ?? 0);
        this.hud?.tip({
          key: "poach",
          title: event.queued ? "YOINKED +1" : event.instant ? "YOINKED" : "POACH",
          value: `+${formatMoney(poachTotal)}`,
          combo: 0,
        });
      }
      if (event.victim === this.selfNet) {
        this.shatterCombo(this.hud);
        this.hud?.impulseSpeedo(-65);
        this.stingFareLost();
      }
      this.audio.sound.poach(notice.tone === "good");
      buzz(BUZZ_LONG);
    }
    if (event.victim === this.selfNet && !event.instant) {
      this.poachHolds.set(event.customerId, this.time + POACH.prioritySeconds);
    }
    this.boarding?.poach(
      event.victim,
      event.net,
      event.customerId,
      this.time,
      Boolean(event.instant),
    );
  }

  private onArrest(event: Extract<GameEvent, { kind: "arrest" }>): void {
    const precinctName = this.landmarkName(event.precinct) ?? "the precinct";
    const notice = arrestNotice(event, this.selfNet, (net) => this.roster.name(net), precinctName);
    if (notice) {
      this.hud?.burst(notice.lines, notice.tone);
      if (event.net === this.selfNet) {
        this.passengerColor = "#3b82f6";
        this.hud?.tip({
          key: "poach",
          title: "BUSTED!",
          value: `+${formatMoney(event.tip)}`,
          combo: 0,
        });
      }
      if (event.victim === this.selfNet) {
        this.hud?.resetCombo(true);
        this.hud?.impulseSpeedo(-65);
        this.stingFareLost();
      }
      this.audio.sound.blip(notice.tone === "good" ? 1.8 : 0.5);
      buzz(BUZZ_LONG);
    }
    this.boarding?.poach(event.victim, event.net, event.customerId, this.time, true);
  }

  private emitCrashImpact(attackerNet: number, victimNet: number, isPoach: boolean): void {
    const attackerPose = this.cabPose(attackerNet);
    const victimPose = this.cabPose(victimNet);
    const anchor =
      attackerPose && victimPose
        ? { x: (attackerPose.x + victimPose.x) / 2, y: (attackerPose.y + victimPose.y) / 2 }
        : (victimPose ?? attackerPose ?? this.predictor?.state);
    if (anchor) {
      this.scene?.effects.bashImpact(
        { x: anchor.x, y: anchor.y, z: this.drawnHeight(anchor.x, anchor.y) },
        28,
        isPoach,
      );
    }
    if (attackerNet === this.selfNet) {
      this.feel?.triggerHitstop(0.035, this.time);
      this.feel?.punch("impact", 0.9);
      this.scene?.camera.kick(0.75, 0.45);
      this.scene?.camera.jolt(0.45, 0.3);
      this.audio.sound.impact("bump", 0.95);
      this.audio.sound.cue("slam");
    } else if (victimNet === this.selfNet) {
      this.feel?.triggerHitstop(0.045, this.time);
      this.feel?.punch("impact", 1);
      this.scene?.camera.kick(0.55, 0.65);
      this.scene?.camera.jolt(0.75, 0.45);
      this.audio.sound.impact("bump", 1);
      this.audio.sound.cue("slam");
    }
  }

  private animateRiders(event: GameEvent, mine: boolean): void {
    if (event.kind === "fareFailed") this.boarding?.riders.leaveActive(event.net);
    if (event.kind === "busPortalEntered") this.boarding?.riders.leave(event.net);
    if (event.kind === "pickup") {
      const customer = this.snapshot?.customers.find((c) => c.id === event.customerId);
      this.boarding?.board(event.net, event.customerId, event.stops, customer, this.time);
    }
    if (event.kind === "dropoff") this.boarding?.alight(event.net, this.time, event.stopsLeft);
    if (event.kind === "tourScoop" && event.x !== undefined && event.y !== undefined) {
      this.boarding?.tourHopOn(event.net, [event.x, event.y], this.time);
    }
    if (event.kind === "tourUnload" && !event.auto) {
      this.boarding?.tourHopOff(event.net, event.riders, this.time);
    }
    if (mine && (event.kind === "dropoff" || (event.kind === "tourUnload" && !event.auto))) {
      this.scene?.worldView.cheer(this.time);
    }
  }

  private cabPose(net: number): { x: number; y: number; heading: number } | undefined {
    if (net === this.selfNet && this.predictor) return this.predictor.state;
    return this.remotes.get(net);
  }

  private cabPosition(net: number): Vec2 | undefined {
    const cab = this.cabPose(net);
    return cab && [cab.x, cab.y];
  }

  private landmarkName(index: number): string | undefined {
    return this.city?.landmarks[index]?.name;
  }

  private announcePickup(event: Extract<GameEvent, { kind: "pickup" }>): void {
    const customer = this.snapshot?.customers.find(
      (candidate) => candidate.id === event.customerId,
    );
    const destIndex = event.destination;
    const landmark = this.city?.landmarks[destIndex];
    const from: Vec2 = customer ? [customer.x, customer.y] : [0, 0];
    const dest = this.dropoffs[destIndex] ?? from;
    const roleMult =
      customer?.role === "hotPotato"
        ? LIVE_EVENT_CONFIG.hotPotatoFareMultiplier
        : customer?.role === "robber"
          ? LIVE_EVENT_CONFIG.robberFareMultiplier
          : customer?.role === "eventVip"
            ? LIVE_EVENT_CONFIG.vipFareMultiplier
            : 1;
    const quote = fareQuote(from, dest, event.passenger) * roleMult;
    const destName = landmark?.name ?? "the destination";
    const freshUnlock = claimFirstPassengerPickup(event.passenger);
    const label = passengerLabel(event.passenger, customer?.role, customer?.hotPotatoItem);
    const tag = freshUnlock ? (label ? `NEW! ${label}` : "NEW!") : label;
    const pitch = freshUnlock ? PASSENGERS[event.passenger].pitch : "";
    const sub = pitch
      ? `${pitch.toUpperCase()} · TO ${destName.toUpperCase()}`
      : `TO ${destName.toUpperCase()}`;
    this.hud?.shout({
      main:
        customer?.role === "hotPotato"
          ? customer.hotPotatoItem === "briefcase"
            ? "💼 RED BRIEFCASE!"
            : "🎩 THE MINISTER!"
          : customer?.role === "robber"
            ? "GETAWAY!"
            : "PICK UP!",
      value: `+${formatMoney(quote)}`,
      tag,
      sub,
      tone: "pickup",
      durationMs: 2200,
    });
    this.show?.pickup(
      this.time,
      event.customerId,
      from,
      dest,
      destName,
      event.passenger,
      landmark?.id,
    );
  }

  private drawnRemotes(cabs: Iterable<RemoteCab>, scene: LevelScene): RemoteCab[] {
    const { drawn } = scene.cityView;
    return Array.from(cabs, (cab) => ({ ...cab, z: cab.z - drawn.drop(cab.x, cab.y, cab.z) }));
  }

  private effectAtCab(effect: (x: number, y: number, z: number) => void): void {
    if (!this.predictor) return;
    const { x, y, z } = this.predictor.state;
    effect(x, z, -y);
  }

  private burstAtCab(net: number, colors: readonly string[], count: number): void {
    const at = this.cabPosition(net);
    if (!at || !this.world || !this.scene) return;
    const z = this.drawnHeight(at[0], at[1]) + 1.2;
    this.scene.worldView.particles.burst(at[0], z, -at[1], count, colors, 7, 0.9);
  }

  private startShift(): void {
    this.hud?.modal.close();
    this.hud?.dispose();
    if (
      this.setup.party ||
      this.setup.testDrive ||
      this.snapshot?.self.onShift ||
      adBreakActive() ||
      this.resultsDue
    )
      return;
    this.releaseShiftShot();
    this.lastLowSecond = undefined;
    this.speedCameras?.reset();
    this.shiftPhotos?.clear();
    this.rushAnnounced = false;
    this.lastStreakTier = "plain";
    this.lockedBashTarget = null;
    this.localBashCooldownUntil = -Infinity;
    this.incomingBashThreat = null;
    this.ownMorph?.reset(false);
    const sendStart = () => {
      if (!this.disposed && !this.snapshot?.self.onShift) {
        this.link?.send({
          t: "startShift",
          ...(import.meta.env.VITE_PLATFORM === "poki"
            ? { profile: pokiProfile.shiftUpdate(this.loadout.car) }
            : {}),
        });
      }
    };
    if (this.watchedPodiumAd) {
      this.watchedPodiumAd = false;
      sendStart();
      return;
    }
    midgameThen("nextShift", sendStart);
  }

  private mountPodium(entries: readonly PodiumEntry[], flight?: PodiumCameraFlight): void {
    if (!this.scene || !this.city) return;
    this.disposePodium();
    const anchor = resolvePodiumAnchor(this.city, this.drawnHeight);
    const winnerNets = new Set(entries.slice(0, 3).map((entry) => entry.net));
    const spectators: PodiumSpectator[] = [];
    if (!winnerNets.has(this.selfNet) && (this.selfNet > 0 || this.roster.get(this.selfNet))) {
      spectators.push({
        net: this.selfNet,
        name: this.roster.name(this.selfNet),
        persona: this.roster.get(this.selfNet)?.persona ?? this.loadout.persona,
        bot: false,
      });
    }
    const others = this.roster.all();
    for (const entry of others) {
      if (entry.net !== this.selfNet && !winnerNets.has(entry.net) && !entry.bot) {
        spectators.push({
          net: entry.net,
          name: entry.name,
          persona: entry.persona,
          bot: false,
        });
      }
    }
    for (const entry of others) {
      if (entry.net !== this.selfNet && !winnerNets.has(entry.net) && entry.bot) {
        spectators.push({
          net: entry.net,
          name: entry.name,
          persona: entry.persona,
          bot: true,
        });
      }
    }

    this.podium = new PodiumStage(
      entries,
      anchor,
      this.kit,
      this.scene.reducedMotion,
      this.scene.stage.scene,
      {
        onDriftStart: () => this.audio.sound.cue("whoosh"),
        onCarSettle: (rank, horn) => {
          if (rank === 1) {
            this.audio.sound.driftTurbo(2);
            this.audio.sound.cheer();
          } else {
            this.audio.sound.thud(0.45);
          }
          this.audio.sound.playHorn(horn);
        },
        onFirework: () => this.audio.sound.thud(0.22),
      },
      flight,
      undefined,
      { spectators, groundAt: this.drawnHeight },
    );
    this.scene.stage.scene.add(this.podium.root);
    this.savedCameraNear = this.scene.stage.camera.near;
    const flying = Boolean(
      flight &&
      (flight.streetFlight ? flight.streetFlight.duration > 0 : !this.scene.reducedMotion),
    );
    this.setPodiumSceneHidden(true, flying);
    this.tags.update([]);
  }

  private setPodiumWorldVisible(visible: boolean): void {
    this.podiumWorldHidden = !visible;
    if (this.ownCab) this.ownCab.rig.root.visible = visible && Boolean(this.predictor);
    if (this.scene) {
      this.scene.worldView.root.visible = visible;
      this.scene.effects.root.visible = visible;
      this.scene.words.root.visible = visible;
    }
    if (this.coinRun) this.coinRun.view.root.visible = visible;
  }

  private setPodiumSceneHidden(hidden: boolean, keepWorldDuringFlight = false): void {
    this.hud?.setPodiumMode(hidden, hidden && keepWorldDuringFlight);
    this.setPodiumWorldVisible(!hidden || keepWorldDuringFlight);
    if (this.podiumSceneHidden === hidden) return;
    this.podiumSceneHidden = hidden;
    const visible = !hidden;
    if (this.touch) {
      this.touch.root.style.visibility = hidden ? "hidden" : "";
      this.touch.root.style.pointerEvents = hidden ? "none" : "";
    }
    this.popups.root.hidden = hidden;
    this.arrow.root.visible = visible;
    if (this.routeRibbon) this.routeRibbon.mesh.visible = visible;
    if (hidden) {
      this.quickChat?.close();
      this.beacon?.hide();
      this.eventBeacon?.hide();
      this.chaosBeacon?.hide();
      this.pickupRing?.hide();
    }
  }

  private disposePodium(): void {
    this.podium?.dispose();
    this.podium = undefined;
    this.emotes.clear();
    this.localEmoteEchoes.length = 0;
    this.quickChat?.close();
    if (this.savedCameraNear !== undefined && this.scene) {
      this.scene.stage.camera.near = this.savedCameraNear;
      this.scene.stage.camera.updateProjectionMatrix();
      this.savedCameraNear = undefined;
    }
    this.scene?.stage.resetSpeedFeel();
    this.boostTint?.set(0);
    this.hud?.clearSpeedLines();
    this.hud?.clearEndCountdown();
    this.hud?.setFlightPill(undefined);
    this.setPodiumSceneHidden(false);
  }

  private renderPodiumFrame(scene: LevelScene, stage: Stage, dt: number): void {
    const podium = this.podium;
    if (!podium) return;
    this.hud?.tickPodium(this.time);
    if (
      podium.isFlying &&
      !this.podiumWorldHidden &&
      this.ownCab &&
      this.predictor &&
      this.city &&
      this.world
    ) {
      const pose = this.ownPose(this.city, this.world);
      const forward = forwardSpeedOf({
        vx: this.predictor.state.vx,
        vy: this.predictor.state.vy,
        heading: pose.heading,
      });
      this.ownCab.place(
        pose,
        dt,
        {
          forward,
          steer: 0,
          braking: true,
          reversing: false,
          airborne: this.predictor.state.airborne,
          drifting: false,
        },
        0,
        1,
        1,
      );
    }
    podium.update(dt, stage.camera, stage.width, stage.height);
    if (podium.isFlying) {
      if (!this.podiumWorldHidden && podium.shouldHideWorld) {
        this.setPodiumWorldVisible(false);
      }
      const fx = podium.flightFx;
      stage.applyFlightSpeedFeel(fx.blur, fx.grade, scene.reducedMotion);
      this.boostTint?.set(fx.grade);
      this.hud?.setFlightSpeedLines(fx.speedLines, fx.boost);
    } else {
      if (!this.podiumWorldHidden) this.setPodiumWorldVisible(false);
      stage.resetSpeedFeel();
      this.boostTint?.set(0);
      this.hud?.clearSpeedLines();
      this.hud?.setFlightPill(undefined);
      this.hud?.setPodiumMode(true, false);
    }
    scene.cityView.animate(this.time, stage.camera.position);
    if (podium.isFlying && !podium.shouldHideWorld) {
      stage.focus(stage.camera.position, 40);
    } else {
      stage.focus(podium.worldOrigin, 0);
    }
    stage.render();
    if (!podium.isFlying) {
      const emoteTargets = this.emoteTargetScratch;
      emoteTargets.length = 0;
      podium.collectEmoteTargets(emoteTargets);
      this.emotes.update(
        this.time,
        { camera: stage.camera, width: stage.width, height: stage.height },
        emoteTargets,
      );
    }
    if (!this.loading && !adBreakActive() && dt < 0.1) stage.adaptDpr(dt * 1000);
    const slip = podium.driftSlip;
    this.audio.sound.drive({
      speedRatio: 0,
      throttle: 0,
      drifting: slip > 0.05,
      airborne: false,
      boosting: false,
      slip,
    });
    music.drive({
      speedRatio: 0,
      throttle: 0,
      airborne: false,
      boosting: false,
    });
  }

  private releaseShiftShot(): void {
    this.disposePodium();
    this.scene?.camera.releaseCar();
    this.scene?.worldView.holdCheer(false);
    this.resultsDue = false;
  }

  private runCommand(command: Action): void {
    const hud = this.hud;
    if (!hud) return;
    if (command === "menu" && this.quickChat?.open) {
      this.quickChat.close();
      return;
    }
    if (command === "minimap") {
      if (hud.modal.open || !this.minimap || isTouchMode()) return;
      this.minimapStyle = nextMinimapMode(this.minimapStyle);
      saveMinimapMode(this.minimapStyle);
      hud.setMapMode(this.minimapStyle);
      this.minimap.setMode(this.minimapStyle);
      hud.flashNotice(`Map: ${MINIMAP_LABELS[this.minimapStyle]}`);
    } else if (command === "fullMap") {
      if (hud.modal.open || !this.minimap || isTouchMode()) return;
      const mode: MinimapMode = this.minimap.mode === "full" ? this.minimapStyle : "full";
      hud.setMapMode(mode);
      this.minimap.setMode(mode);
      hud.flashNotice(`Map: ${MINIMAP_LABELS[mode]}`);
    } else if (command === "camera") {
      if (this.scene) this.setView(nextView(this.scene.camera.view));
    } else if (command === "guideArrow") {
      if (this.gps()) this.setGuideArrow(!this.arrow.shown);
      else this.hud?.flashNotice("GPS is off");
    } else if (command === "menu") {
      if (hud.modal.open) hud.modal.close();
      else
        hud.modal.showMenu({
          resume: () => hud.modal.close(),
          exit: () => this.callbacks.exit(),
          settings: () => this.settings(),
          setView: (view) => this.setView(view),
          setGps: (on) => this.setGps(on),
          setGuideArrow: (shown) => this.setGuideArrow(shown),
          setColorblind: (on) => this.setColorblind(on),
          audio: audioEngine,
          setTouchLayout: (layout) => this.setTouchLayout(layout),
          tier: this.setup.party
            ? 5
            : this.shop?.progress
              ? tierForRep(this.shop.progress.rep).tier
              : 1,
        });
    } else if (command === "startShift") {
      if (!this.snapshot?.self.onShift) this.startShift();
    } else if (command === "useItem") {
      if (this.snapshot?.self.item && !hud.modal.open) this.link?.send({ t: "useItem" });
    } else if (command === "bash") {
      this.triggerBash(hud);
    }
  }

  private bashCooldownRemaining(self: SelfState | undefined): number {
    return Math.max(0, self?.bashCooldown ?? 0, this.localBashCooldownUntil - this.time);
  }

  private isSlingshotActive(): boolean {
    return (
      Boolean(this.predictor && hasEffect(this.predictor.activeEffects, "slingshot")) ||
      this.time < this.localSlingshotUntil
    );
  }

  private triggerBash(hud: Hud): void {
    const self = this.snapshot?.self;
    if (
      hud.modal.open ||
      !self?.onShift ||
      !this.predictor ||
      !canStartBash(this.predictor.state)
    ) {
      return;
    }
    if (this.bashCooldownRemaining(self) > 0) return;
    const slingshot = this.isSlingshotActive();
    const [dx, dy] = bashLungeDirection(
      { ...this.predictor.state, steer: this.lastInput.steer },
      this.lockedBashTarget,
    );
    this.predictor.applyBash(dx, dy, slingshot);
    this.localBashCooldownUntil = this.time + BASH.cooldownSeconds;
    const rawViewTick = this.cabBuffer.tickAt(performance.now() - INTERPOLATION_DELAY_MS);
    const viewTick = rawViewTick !== undefined ? Math.round(rawViewTick * 100) / 100 : undefined;
    this.link?.send({ t: "bash", ...(viewTick !== undefined && { viewTick }) });
    const lungePose = {
      ...this.predictor.state,
      z: this.drawnHeight(this.predictor.state.x, this.predictor.state.y, this.predictor.state.z),
    };
    this.scene?.effects.bashLunge(lungePose, dx, dy);
    if (slingshot) this.scene?.effects.slingshotBurst(lungePose);
    this.scene?.camera.kick(0.35, 0.2);
    this.feel?.punch("boost", 0.7);
    this.audio.sound.cue("whoosh");
  }

  private recordCombo(combo: number): void {
    const entered = this.comboAudio.record(combo, this.time);
    if (entered && isComboAudioTier(entered)) {
      this.audio.sound.comboTier(entered);
    }
  }

  private shatterCombo(hud: Hud | undefined): void {
    const broke = this.comboAudio.shown(this.time) > 1;
    this.comboAudio.reset();
    hud?.resetCombo(true);
    if (broke) this.audio.sound.comboBreak();
  }

  private canPodiumEmote(): boolean {
    return Boolean(
      this.podium &&
      !this.podium.isFlying &&
      this.podium.hasWinner(this.selfNet) &&
      this.hud?.modal.isPodium &&
      !this.hud.modal.root.querySelector(".results-lightbox:not([hidden])"),
    );
  }

  private consumeLocalEmoteEcho(emote: QuickChatId): boolean {
    while (this.localEmoteEchoes.length > 0 && this.time - this.localEmoteEchoes[0]!.at > 1.5) {
      this.localEmoteEchoes.shift();
    }
    const idx = this.localEmoteEchoes.findIndex((entry) => entry.emote === emote);
    if (idx < 0) return false;
    this.localEmoteEchoes.splice(idx, 1);
    return true;
  }

  private sendEmote(emote: QuickChatId): void {
    if (!this.predictor || this.disposed) return;
    const onPodium = Boolean(this.podium);
    if (onPodium && !this.canPodiumEmote()) return;
    const cooldown = onPodium ? PODIUM_EMOTE_COOLDOWN_SECONDS : QUICK_CHAT_COOLDOWN_SECONDS;
    if (this.time - this.lastEmoteAt < cooldown) return;
    this.lastEmoteAt = this.time;
    this.localEmoteEchoes.push({ emote, at: this.time });
    this.link?.send({ t: "emote", emote });
    this.emotes.show(this.selfNet, emote, this.time);
    if (onPodium) this.podium?.reactEmote(this.selfNet);
    this.audio.sound.emote(emote);
  }

  private settings(): MenuSettings {
    return {
      view: this.scene?.camera.view ?? loadView(),
      gps: this.gps(),
      partyGpsOff: this.partyGpsOff(),
      guideArrow: this.arrow.shown,
      colorblind: this.colorblind,
      touchLayout: this.touchPad.layout,
    };
  }

  private setView(view: CameraView): void {
    if (!this.scene) return;
    this.scene.camera.view = view;
    saveView(view);
    this.hud?.flashNotice(`Camera: ${VIEW_LABELS[view]}`);
    this.hud?.modal.syncMenu(this.settings());
  }

  private gps(): boolean {
    return gpsOn(this.personalGps, this.setup.party?.settings());
  }

  private partyGpsOff(): boolean {
    return this.setup.party?.settings()?.gps === false;
  }

  private setGps(on: boolean): void {
    this.personalGps = on;
    saveGps(on);
    this.hud?.flashNotice(`GPS: ${on ? "on" : "off"}`);
    this.hud?.modal.syncMenu(this.settings());
  }

  private setGuideArrow(shown: boolean): void {
    this.arrow.shown = shown;
    saveGuideArrow(shown);
    this.hud?.flashNotice(`Guide arrow: ${shown ? "on" : "off"}`);
    this.hud?.modal.syncMenu(this.settings());
  }

  private setColorblind(on: boolean): void {
    this.colorblind = on;
    saveColorblind(on);
    this.arrow.setColorblind(on);
    this.beacon?.setColorblind(on);
    this.pickupRing?.setColorblind(on);
    this.minimap?.setColorblind(on);
    this.hud?.setColorblind(on);
    this.hud?.flashNotice(`Colorblind mode: ${on ? "on" : "off"}`);
    this.hud?.modal.syncMenu(this.settings());
  }

  private setTouchLayout(layout: TouchLayout): void {
    saveTouchLayout(layout);
    this.touchPad.setLayout(layout);
    this.touch?.setLayout(layout);
    this.hud?.flashNotice(`Touch controls: ${layout === "arcade" ? "Arcade" : "Floating stick"}`);
    this.hud?.modal.syncMenu(this.settings());
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    if (import.meta.env.DEV && this.devBridge) {
      const t0 = performance.now();
      try {
        this.stepAndRender(now, t0);
      } catch (error) {
        this.devBridge.recordError("tick", error);
        throw error;
      }
      return;
    }
    this.stepAndRender(now, 0);
  };

  private stepAndRender(now: number, devTickStart: number): void {
    const realDt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    this.showLoadingStatus();
    const devFrozen = import.meta.env.DEV && Boolean(this.scene?.devFrozen);
    const stepping = devFrozen && (this.scene?.devStepFrames ?? 0) > 0;
    const devOwnsInput =
      devFrozen || (import.meta.env.DEV && Boolean(this.scene?.devCameraOwnsInput));

    if (devOwnsInput) {
      this.sampler.update(NEUTRAL_CONTROLS);
      this.controls.takeCommands();
    } else {
      this.sampler.update(this.controls.poll());
      const commands = this.controls.takeCommands();
      if (!adBreakActive()) for (const command of commands) this.runCommand(command);
    }

    if (devFrozen && !stepping) {
      music.setPaused(true);
      this.audio.sound.drive({
        speedRatio: 0,
        throttle: 0,
        drifting: false,
        airborne: false,
        boosting: false,
        slip: 0,
      });
      music.drive(undefined);
      this.renderFrozen(realDt);
      return;
    }

    const dt = stepping ? TICK_DT : realDt;
    if (stepping && this.scene) {
      this.scene.devStepFrames -= 1;
      this.scene.stage.advanceFrozenTime(TICK_DT);
    }
    this.time += dt;

    this.syncGameplay();
    music.setPaused((this.hud?.modal.open ?? false) || devFrozen);
    this.runCountdown(now);
    const predStart = import.meta.env.DEV && this.devBridge ? performance.now() : 0;
    this.stepPrediction(now, dt, this.countingDown(now));
    if (import.meta.env.DEV && this.devBridge) {
      const predMs = performance.now() - predStart;
      this.devBridge.recordTickPhases({ predMs, bakeMs: 0, cullMs: 0 }, now);
      if (this.predictor && this.snapshotAt > 0) {
        this.devBridge.recordNetSample(
          this.status.kind,
          now - this.snapshotAt,
          this.predictor.pendingCount,
          now,
        );
      }
    }
    this.render(now, dt, devTickStart, realDt);
  }

  private applyDevHistoryFrame(frame: DevVisualFrame): void {
    const { scene, ownCab } = this;
    if (!scene || !ownCab) return;
    const { stage, worldView } = scene;
    this.devScrubFrame = frame;
    stage.setFrozenTimeAt(frame.skyTime);
    let ownPose: CabPose | undefined;
    if (frame.own) {
      const own = frame.own;
      ownCab.rig.root.visible = own.cabVisible;
      ownCab.rig.seat(own.seated);
      ownCab.place(own.pose, 0, own.motion, own.spin, own.scaleXZ, own.scaleY);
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
        frame: ownCab.rig.body.matrixWorld,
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
    const history = this.devHistory;
    if (!history || history.count === 0) return false;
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
      if (!this.world || !this.spec) return false;
      let current = history.current();
      if (!current) return false;
      for (let i = 0; i < steps; i += 1) {
        const prev = history.previous();
        const next = extrapolateVisualFrame(
          current,
          prev,
          TICK_DT,
          this.world,
          this.spec,
          this.mood,
          this.lastLiveInput,
        );
        history.push(next);
        current = next;
      }
      this.applyDevHistoryFrame(current);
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

  private renderFrozen(realDt: number): void {
    const { scene, ownCab } = this;
    if (!scene) return;
    const { stage } = scene;
    const visualTime = this.devScrubFrame?.time ?? this.time;
    scene.applyDevCamera(realDt);
    scene.cityView.animate(visualTime, stage.camera.position);
    this.beacon?.animate(visualTime, stage.camera.position);
    this.eventBeacon?.animate(visualTime, stage.camera.position);
    this.chaosBeacon?.animate(visualTime, stage.camera.position);
    scene.words.update(visualTime, stage.camera);
    scene.focusDevShadow(ownCab?.rig.root.position);
    stage.render();
  }

  private syncGameplay(): void {
    const playing =
      !this.loading &&
      inGameplay({
        connection: this.status.kind,
        drivable: Boolean(this.predictor),
        onShift: this.snapshot?.self.onShift ?? false,
        paused: this.hud?.modal.open ?? false,
        covered: this.setup.party?.covered() ?? false,
        adBreak: adBreakActive(),
      });
    if (playing) platform.gameplayStart();
    else platform.gameplayStop();
  }

  private secondsToGo(now: number, tick = this.snapshot?.tick): number | undefined {
    const startTick = this.setup.party?.startTick;
    if (startTick === undefined || startTick === null || tick === undefined || !this.tickRate) {
      return undefined;
    }
    return secondsToGo(startTick, tick, now - this.snapshotAt, this.tickRate);
  }

  private pastGo(now: number, tick?: number): boolean {
    const seconds = this.secondsToGo(now, tick);
    return seconds === undefined || seconds <= 0;
  }

  private countingDown(now: number): boolean {
    return !this.pastGo(now);
  }

  private runCountdown(now: number): void {
    if (this.countdownDone) return;
    const seconds = this.secondsToGo(now);
    if (seconds === undefined) return;
    const beat = countdownBeat(seconds, PARTY.countdownSeconds);
    this.show?.countdown(beat);
    if (!beat) this.countdownDone = true;
  }

  private stepPrediction(now: number, dt: number, locked: boolean): void {
    const predictor = this.predictor;
    if (!predictor || this.status.kind !== "open") {
      this.accumulator = 0;
      return;
    }
    this.accumulator = Math.min(this.accumulator + dt, TICK_DT * MAX_STEPS_PER_FRAME);
    while (this.accumulator >= TICK_DT) {
      this.accumulator -= TICK_DT;
      const held =
        locked ||
        Boolean(this.podium) ||
        this.hud?.modal.open ||
        adBreakActive() ||
        this.show?.inputLocked(this.time);
      const input = held ? lockedInput(this.sampler.sample()) : this.sampler.sample();
      this.seq += 1;
      const before = speedOf(predictor.state);
      const step = predictor.applyInput(this.seq, input);
      for (const contact of predictor.contacts)
        if (contact.knocked) this.trafficLead.knock(contact);
      this.feel?.step(step, before, predictor.state, this.time, this.selfNet);
      for (const bump of this.trafficHits.update(
        predictor.contacts,
        this.selfNet,
        predictor.state,
        [],
      )) {
        this.showTrafficHit(bump, predictor.state);
      }
      const rawViewTick = this.cabBuffer.tickAt(now - INTERPOLATION_DELAY_MS);
      const viewTick = rawViewTick !== undefined ? Math.round(rawViewTick * 100) / 100 : undefined;
      this.link?.send({
        t: "input",
        seq: this.seq,
        ...input,
        ...(viewTick !== undefined && { viewTick }),
      });
      this.lastInput = input;
      if (!this.setup.party) this.reportFirstDrive(input.throttle);
    }
    predictor.decayOffset(dt);
  }

  private reportFirstDrive(throttle: number): void {
    const onShift = this.snapshot?.self.onShift ?? false;
    const ms = firstDrive.observe(throttle, onShift, performance.now());
    if (ms !== undefined) {
      postFirstDrive(this.session.token, ms, {
        quality: this.scene?.stage.quality.name,
        fromRookie: this.setup.fromRookie,
      }).catch(() => undefined);
    }
  }

  private render(now: number, dt: number, devTickStart = 0, realDt = dt): void {
    const devWorldStart = import.meta.env.DEV && this.devBridge ? performance.now() : 0;
    const { scene, feel, hud, minimap, city, ownCab, world, boarding } = this;
    if (!scene || !feel || !hud || !minimap || !city || !ownCab || !world || !boarding) return;
    const { stage, camera, worldView } = scene;
    if (this.podium) {
      this.renderPodiumFrame(scene, stage, dt);
      return;
    }
    const self = this.snapshot?.self;
    const snapshot = this.snapshot;

    const renderTime = now - INTERPOLATION_DELAY_MS;
    const remotes = this.cabBuffer.sample(renderTime);
    const traffic = this.trafficLead.update({
      delayed: this.trafficBuffer.sample(renderTime),
      bodies: this.predictor?.trafficBodies ?? [],
      knocked: this.predictor?.knockedCars ?? new Set(),
      own: this.predictor?.state,
      lead: (this.predictor?.pendingCount ?? 0) * TICK_DT + this.accumulator,
      dt,
    });
    this.lastTraffic = traffic;
    const pose = this.ownPose(city, world);
    const ownEffects = this.predictor?.activeEffects.map((effect) => effect.kind) ?? [];
    const forward = this.predictor
      ? forwardSpeedOf({
          vx: this.predictor.state.vx,
          vy: this.predictor.state.vy,
          heading: pose.heading,
        })
      : 0;

    const ownRig = ownCab.rig;
    const isTourBus = ownEffects.includes("tourBus");
    const juggernaut = ownEffects.includes("juggernaut") || isTourBus;
    const scaleMode: ScaleMode = ownEffects.includes("kaiju")
      ? "kaiju"
      : ownEffects.includes("rc")
        ? "rc"
        : "normal";
    const morph = this.ownMorph?.update(juggernaut, dt, scaleMode);
    if (scaleMode !== this.lastScaleMode) {
      this.lastScaleMode = scaleMode;
      this.scene?.camera.kick(0.18, 0.28);
      this.audio.sound.blip(scaleMode === "kaiju" ? 0.52 : scaleMode === "rc" ? 1.75 : 1.0);
    }
    const bodyScale = morph?.scaleXZ ?? 1;
    ownRig.root.visible = Boolean(this.predictor) && (morph?.cabVisible ?? true);
    const state = this.predictor?.state;
    const braking = this.lastInput.handbrake || (this.lastInput.throttle < 0 && forward > 0.5);
    const reversing = this.lastInput.throttle < 0 && forward < -0.5;
    const placed = feel.placePose(pose, dt);
    const motion = {
      forward,
      steer: this.lastInput.steer,
      braking,
      reversing,
      airborne: state?.airborne ?? false,
      drifting: state?.drifting ?? false,
      boosting: state?.boosting ?? false,
      stunt: state?.stunt,
      stuntProgress: state?.stuntProgress,
    };
    const spin = worldView.spinAngle(ownEffects, this.time);
    const scaleXZ = morph?.cabVisible ? morph.scaleXZ : 1;
    const scaleY = morph?.cabVisible ? morph.scaleY : 1;
    ownCab.place(placed.pose, placed.dt, motion, spin, scaleXZ, scaleY);
    if (morph?.swapped) {
      this.burstAtCab(this.selfNet, POP, 24);
      this.scene?.camera.kick(0.22, 0.35);
      this.audio.sound.blip(morph.form === "bus" ? 0.55 : 1.35);
    }
    const own: CabPose | undefined = this.predictor
      ? {
          ...pose,
          net: this.selfNet,
          vx: this.predictor.state.vx,
          vy: this.predictor.state.vy,
          tier: ownCab.tier,
          effects: ownEffects,
          car: this.loadout.car,
          persona: this.loadout.persona,
          look: ownCab.look,
          braking,
          reversing,
          immune: snapshot?.cars.find((car) => car.net === this.selfNet)?.immune ?? false,
          frame: ownRig.body.matrixWorld,
          morph,
        }
      : undefined;
    const jumping = boarding.animate(this.time);
    const seated = boarding.riders.seated(
      this.selfNet,
      Boolean(snapshot?.self.fare),
      jumping.hidden,
    );
    ownRig.seat(seated);
    this.remotePoses.length = 0;
    for (const cab of remotes.values()) {
      this.remotePoses.push({
        ...cab,
        vip: cab.vip,
        passengers: boarding.riders.seated(cab.net, cab.hasFare, jumping.hidden),
      });
    }
    const usedSeats = self?.fare
      ? 1 + self.fare.stopsLeft + (self.queued?.reduce((sum, q) => sum + q.stops, 0) ?? 0)
      : 0;
    const isPolice = ownEffects.includes("policeSiren");
    const hasRobber =
      self?.fare?.role === "robber" ||
      Boolean(self?.queued?.some((queued) => queued.role === "robber"));
    const canBoardEvent = Boolean(
      !isTourBus &&
      self?.onShift &&
      (!self.fare || (self.fare.role !== "arrested" && usedSeats < CAB_SEATS)),
    );
    const customers = snapshot?.customers ?? [];
    const parcels = snapshot?.parcels ?? [];
    const traps = snapshot?.traps ?? [];
    const liveTourHubPositions: Vec2[] | undefined =
      isTourBus && self?.tourStops && self.tourStops.length > 0
        ? self.tourStops.flatMap((stop) => {
            const pt = this.dropoffs[stop.landmark];
            return pt ? [pt] : [];
          })
        : undefined;
    worldView.update({
      eye: stage.camera.position,
      lens: { fov: stage.camera.fov, height: stage.height },
      time: this.time,
      dt,
      own,
      remotes: this.remotePoses,
      traffic,
      customers,
      carrying: Boolean(snapshot?.self.fare),
      canBoardEvent,
      hiddenCustomers: jumping.hidden,
      jumpers: jumping.figures,
      parcels,
      traps,
      sirens: snapshot?.liveEvent?.sirens,
      fugitives: snapshot?.liveEvent?.fugitives,
      hotPotatoes: snapshot?.liveEvent?.hotPotatoes,
      busPortals: snapshot?.liveEvent?.busPortals,
      tourHubs: liveTourHubPositions,
      isTourBus,
    });

    if (import.meta.env.DEV && this.devHistory) {
      if (!scene.devFrozen) this.lastLiveInput = { ...this.lastInput };
      this.devScrubFrame = undefined;
      this.devHistory.push({
        time: this.time,
        skyTime: stage.getVisualTime(),
        own:
          own && state
            ? {
                pose: { ...placed.pose },
                motion: { ...motion },
                spin,
                scaleXZ,
                scaleY,
                cabVisible: ownRig.root.visible,
                seated,
                net: this.selfNet,
                vx: state.vx,
                vy: state.vy,
                tier: ownCab.tier,
                effects: [...ownEffects],
                car: this.loadout.car,
                persona: this.loadout.persona,
                look: ownCab.look,
                immune: own.immune ?? false,
                morph: morph ? { ...morph } : undefined,
                speedMps: speedOf(state),
                carState: { ...state },
              }
            : undefined,
        remotes: cloneCabPoses(this.remotePoses),
        traffic: cloneTrafficMap(traffic),
        customers: customers.map((c) => ({ ...c })),
        parcels: parcels.map((p) => ({ ...p })),
        traps: traps.map((t) => ({ ...t })),
        carrying: Boolean(snapshot?.self.fare),
      });
    }
    const smasherRemotes = [...remotes.values()].map((cab) =>
      cab.effects.includes("midas") ? { ...cab, midas: true } : cab,
    );
    const smashers = smashersFrom(
      own && { ...own, z: this.predictor?.state.z ?? pose.z, midas: ownEffects.includes("midas") },
      smasherRemotes,
      traffic,
      this.groundHeight2d,
      this.predictor?.knockedCars,
    );
    this.scene?.words.focus(pose.x, pose.y);
    this.props?.sync(smashers, this.time, stage.camera.position);
    this.showBumps(smashers, pose);
    const ownCar = this.predictor && self?.onShift ? this.predictor.state : undefined;
    const magnetized = ownEffects.includes("magnet");
    this.coinRun?.predict(
      ownCar &&
        this.spec && {
          ...ownCar,
          radius: magnetized ? ITEMS.magnet.coinRadius : this.spec.radius,
          magnet: magnetized,
        },
      this.time,
    );
    if (magnetized && ownCar && this.time - this.lastMagnetAuraAt >= 0.16) {
      this.lastMagnetAuraAt = this.time;
      this.scene?.effects.magnetAura(ownCar.x, this.drawnHeight(ownCar.x, ownCar.y), -ownCar.y);
    }
    this.coinRun?.draw(this.time, stage.camera.position);
    this.smash?.update(this.time, dt, smashers, stage.camera.position);

    const speed = this.predictor ? speedOf(this.predictor.state) : 0;
    const position: Vec2 = [pose.x, pose.y];
    const overdrive = ownEffects.includes("overdrive");
    const allUnheld = unheldCustomers(snapshot?.customers ?? [], this.poachHolds, this.time);
    const waiting = isTourBus
      ? allUnheld.filter((c) => c.role === "tourist")
      : self?.fare
        ? canBoardEvent
          ? allUnheld.filter(
              (c) =>
                c.role !== undefined &&
                c.role !== "tourist" &&
                !(c.role === "robber" && (isPolice || hasRobber)),
            )
          : []
        : allUnheld.filter((c) => c.role !== "tourist" && !(c.role === "robber" && isPolice));
    const hailing = nearestCustomer(position, waiting);
    const gps = this.gps();
    const chaosOrb = snapshot?.chaosOrb;
    const nearestTourStop = isTourBus ? this.nearestTourStop(self, position) : undefined;
    const guidance =
      self &&
      this.navigator.update(
        this.time,
        position,
        self,
        city.landmarks,
        this.dropoffs,
        gps,
        !self.fare ? nearestTourStop?.landmark : undefined,
      );
    const destination = guidance?.target;
    const metres =
      (self?.fare || nearestTourStop) && guidance ? metresLeft(guidance, position) : undefined;
    const mode = this.hudMode(self);
    const aim =
      guidance && gps && this.predictor && mode.guides ? guidance.target.position : undefined;
    const drawnPose = ownCab.drawnPose(pose);
    this.showRoute(guidance?.route && gps && aim ? guidance.along : undefined, drawnPose.z, 1);
    const slipstream = this.updateSlipstreamState(self, remotes, dt);
    const fx = feel.update(
      pose,
      {
        speed,
        topSpeed: this.spec?.maxSpeed ?? 0,
        drifting: state?.drifting ?? false,
        driftCharge: state?.driftCharge ?? 0,
        handbrake: this.lastInput.handbrake,
        throttle: this.lastInput.throttle,
        forwardSpeed: forward,
        lateralSpeed: state ? lateralSpeedOf(state) : 0,
        airborne: state?.airborne ?? false,
        airTime: state?.airTime ?? 0,
        boosting: state?.boosting ?? false,
        boostHeld: this.lastInput.nitro,
        overdrive,
        slingshot: slipstream.slingshotActive,
        braking,
        electric: isElectricCar(this.loadout.car),
      },
      dt,
      this.time,
      this.selfNet,
    );
    this.drive.speed = speed;
    this.drive.forward = forward;
    this.drive.lateral = ownRig.lateral;
    if (!scene.applyDevCamera(realDt)) {
      camera.update(ownRig, pose, this.drive, dt, this.predictor?.state.airborne ?? false, {
        height: MathUtils.lerp(
          ownRig.height,
          Math.max(ownRig.height, JUGGERNAUT_CAMERA_HEIGHT),
          morph?.lift ?? 0,
        ),
        bus: Boolean(morph?.busVisible),
      });
      if (this.predictor && !camera.framingCar) this.show?.camera(stage.camera, pose, this.time);
      camera.settle();
    }
    ownCab.detailDriver(stage);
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
        busLift: morph?.lift ?? 0,
        groundAt: this.drawnHeight,
      },
    );
    if (destination) {
      const [x, y] = destination.position;
      const label = self?.fare
        ? dropoffLabel(destination.landmark.name, metres)
        : nearestTourStop
          ? tourHopOffLabel(destination.landmark.name, nearestTourStop.count, metres)
          : dropoffLabel(destination.landmark.name, metres);
      this.beacon?.show(x, y, this.drawnHeight(x, y), label);
    } else {
      this.beacon?.hide();
    }
    this.beacon?.animate(this.time, stage.camera.position);
    const liveEvent = snapshot?.liveEvent;
    const eventLandmark = liveEvent ? city.landmarks[liveEvent.landmark] : undefined;
    if (liveEvent && eventLandmark) {
      const spec = LIVE_EVENTS[liveEvent.kind];
      const ownPos: Vec2 = [pose.x, pose.y];
      if (spec.category === "touristFlood" && isTourBus) {
        if (!self?.fare && nearestTourStop) {
          this.eventBeacon?.hide();
        } else if (self?.fare && nearestTourStop) {
          const stopLm = city.landmarks[nearestTourStop.landmark] ?? eventLandmark;
          const [ex, ey] = this.dropoffs[nearestTourStop.landmark] ?? stopLm.position;
          this.eventBeacon?.show(ex, ey, this.drawnHeight(ex, ey), {
            kicker: `🚌 HOP-OFF ×${nearestTourStop.count}`,
            title: stopLm.name.toUpperCase(),
          });
        } else if (liveEvent.phase === "active" && liveEvent.remaining > 0) {
          const siteIndices =
            liveEvent.sites && liveEvent.sites.length > 0 ? liveEvent.sites : [liveEvent.landmark];
          let bestIdx = siteIndices[0]!;
          let bestDist = Infinity;
          for (const idx of siteIndices) {
            const lm = city.landmarks[idx];
            if (!lm) continue;
            const d = Math.hypot(lm.position[0] - ownPos[0], lm.position[1] - ownPos[1]);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = idx;
            }
          }
          const targetLm = city.landmarks[bestIdx] ?? eventLandmark;
          const [ex, ey] = this.dropoffs[bestIdx] ?? targetLm.position;
          this.eventBeacon?.show(ex, ey, this.drawnHeight(ex, ey), {
            kicker: "🚌 PICK UP TOURISTS",
            title: targetLm.name.toUpperCase(),
          });
        } else {
          this.eventBeacon?.hide();
        }
      } else if (
        spec.category === "touristFlood" &&
        !isTourBus &&
        liveEvent.phase === "active" &&
        liveEvent.busPortals &&
        liveEvent.busPortals.length > 0
      ) {
        let bestPortal = liveEvent.busPortals[0]!;
        let bestDist = Math.hypot(bestPortal.x - ownPos[0], bestPortal.y - ownPos[1]);
        for (const portal of liveEvent.busPortals) {
          const d = Math.hypot(portal.x - ownPos[0], portal.y - ownPos[1]);
          if (d < bestDist) {
            bestDist = d;
            bestPortal = portal;
          }
        }
        this.eventBeacon?.show(
          bestPortal.x,
          bestPortal.y,
          this.drawnHeight(bestPortal.x, bestPortal.y),
          {
            kicker: "🚌 RED BUS PORTAL",
            title: "DRIVE THROUGH!",
          },
        );
      } else if (
        spec.category === "touristFlood" &&
        !isTourBus &&
        liveEvent.phase !== "telegraph"
      ) {
        this.eventBeacon?.hide();
      } else if (liveEvent.phase === "telegraph" || liveEvent.remaining > 0) {
        const siteIndices =
          liveEvent.sites && liveEvent.sites.length > 0 ? liveEvent.sites : [liveEvent.landmark];
        let bestIdx = siteIndices[0]!;
        let bestDist = Infinity;
        for (const idx of siteIndices) {
          const lm = city.landmarks[idx];
          if (!lm) continue;
          const d = Math.hypot(lm.position[0] - ownPos[0], lm.position[1] - ownPos[1]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = idx;
          }
        }
        const targetLm = city.landmarks[bestIdx] ?? eventLandmark;
        const [ex, ey] = targetLm.position;
        this.eventBeacon?.show(ex, ey, this.drawnHeight(ex, ey), {
          kicker:
            liveEvent.phase === "telegraph"
              ? `${spec.icon} ${spec.short} IN ${Math.max(1, Math.ceil(liveEvent.remaining))}s`
              : `${spec.icon} ${spec.short}`,
          title: targetLm.name.toUpperCase(),
        });
      } else {
        this.eventBeacon?.hide();
      }
    } else {
      this.eventBeacon?.hide();
    }
    this.eventBeacon?.animate(this.time, stage.camera.position);
    const chaosPedestal = chaosOrb
      ? resolveChaosPedestal({ id: this.setup.city, data: city }, chaosOrb.landmark)
      : null;
    if (
      chaosOrb &&
      chaosPedestal &&
      (chaosOrb.phase === "telegraph" || chaosOrb.phase === "active")
    ) {
      const [cx, cy] = chaosPedestal.position;
      const cz = chaosPedestal.height ?? this.drawnHeight(cx, cy);
      const spec = CHAOS_ORBS[chaosOrb.kind];
      const live = chaosOrb.phase === "active";
      this.chaosBeacon?.show(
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
      this.chaosBeacon?.hide();
    }
    this.chaosBeacon?.animate(this.time, stage.camera.position);

    const soapActive =
      chaosOrb?.kind === "soapStorm" &&
      (chaosOrb.phase === "windup" || chaosOrb.phase === "running");
    const targetSoap = soapActive ? 1 : 0;
    const soapRate = targetSoap > this.soapIntensity ? dt / 1.5 : dt / 1.2;
    this.soapIntensity =
      this.soapIntensity < targetSoap
        ? Math.min(targetSoap, this.soapIntensity + soapRate)
        : Math.max(targetSoap, this.soapIntensity - soapRate);
    this.scene?.cityView.setSoapRoads(this.soapIntensity, this.time);
    if (this.soapIntensity > 0.05 && this.predictor) {
      this.scene?.effects.soapBubbles(
        pose.x,
        pose.y,
        this.drawnHeight(pose.x, pose.y),
        this.predictor.state.vx,
        this.predictor.state.vy,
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
    this.scene?.cityView.setEarthquake(
      Math.min(1.4, this.quakeIntensity * 0.55 + this.quakePulse * 0.85),
      this.time,
    );
    this.showPickupRing(position, isTourBus ? undefined : hailing);
    this.scene?.cityView.animate(this.time, stage.camera.position);
    this.fauna?.update(this.time, own, stage.camera.position, worldView.carThreats);
    scene.streetParticles.update(
      this.time,
      dt,
      own ?? { x: pose.x, y: pose.y, z: pose.z, vx: 0, vy: 0 },
      worldView.carThreats,
      stage.camera.position,
    );
    scene.effects.watchRemotes(this.drawnRemotes(remotes.values(), scene), this.drawnHeight);
    scene.effects.doubleDecker = Boolean(morph?.busVisible);
    scene.effects.bodyScale = bodyScale;
    scene.effects.setSlipstream(
      slipstream.drafting ? slipstream.charge : 0,
      slipstream.leader
        ? {
            x: slipstream.leader.x,
            y: slipstream.leader.y,
            z: this.drawnHeight(slipstream.leader.x, slipstream.leader.y, slipstream.leader.z),
            heading: slipstream.leader.heading,
          }
        : undefined,
      slipstream.slingshotRemaining,
    );
    scene.effects.update(drawnPose, fx, dt, stage.camera, stage.height);
    this.scene?.words.update(this.time, stage.camera);

    const rawCues = feel.boostCues(fx, Math.abs(speed) / (this.spec?.maxSpeed || Infinity), dt);
    const detachedCam = import.meta.env.DEV && scene.devCameraDetached;
    const cues =
      mode.onShift && !detachedCam ? rawCues : { grade: 0, speedLines: 0, hudBoost: false };
    if (!mode.onShift || detachedCam) stage.resetSpeedFeel();
    this.boostTint?.set(cues.grade);
    if (mode.onShift && this.speedCameras) {
      const flash = this.speedCameras.update(pose.x, pose.y, pose.z, toMph(speed), this.time);
      if (flash) {
        this.speedCameraView?.triggerFlash(flash.site.id, this.time);
        this.audio.sound.cameraShutter();
        hud.cameraFlash();
        hud.tip({
          key: "speedcam",
          title: `CAUGHT! ${flash.mph} MPH`,
          value: flash.label,
          combo: 0,
        });
        this.shiftPhotos?.queue(
          speedCamPhotoRequest(flash.mph, flash.label, {
            cameraId: flash.site.id + 1,
            driverName: this.ownDriverName,
            cabName: this.spec?.name,
          }),
        );
      }
    }
    this.speedCameraView?.update(this.time);
    scene.focusDevShadow(ownRig.root.position);
    if (import.meta.env.DEV && this.devBridge) {
      const devRenderStart = performance.now();
      this.devBridge.recordTickPhases({ worldMs: devRenderStart - devWorldStart }, now);
      this.capturePendingPhoto(stage, scene);
      stage.render();
      if (this.skipAdaptDprFrames > 0) {
        this.skipAdaptDprFrames -= 1;
      } else if (!this.loading && !adBreakActive() && dt < 0.1) {
        stage.adaptDpr(dt * 1000);
      }
      const devHudStart = performance.now();
      this.afterRenderFrame(
        stage,
        hud,
        minimap,
        remotes,
        pose,
        dt,
        speed,
        destination,
        self,
        cues,
        waiting,
        position,
        guidance,
        gps,
        liveEvent,
        eventLandmark,
        snapshot,
        state,
        hailing,
        worldView,
      );
      const end = performance.now();
      this.devBridge.recordTickPhases(
        {
          renderMs: devHudStart - devRenderStart,
          hudMs: end - devHudStart,
          tickMs: devTickStart > 0 ? end - devTickStart : undefined,
        },
        now,
      );
      return;
    }
    this.capturePendingPhoto(stage, scene);
    stage.render();
    if (this.skipAdaptDprFrames > 0) {
      this.skipAdaptDprFrames -= 1;
    } else if (!this.loading && !adBreakActive() && dt < 0.1) {
      stage.adaptDpr(dt * 1000);
    }
    this.afterRenderFrame(
      stage,
      hud,
      minimap,
      remotes,
      pose,
      dt,
      speed,
      destination,
      self,
      cues,
      waiting,
      position,
      guidance,
      gps,
      liveEvent,
      eventLandmark,
      snapshot,
      state,
      hailing,
      worldView,
    );
  }

  private get ownDriverName(): string {
    return this.roster.get(this.selfNet)?.name ?? this.session.user.username;
  }

  private capturePendingPhoto(stage: Stage, scene: LevelScene): void {
    if (!this.shiftPhotos?.hasPending()) return;
    const { width, height } = this.shiftPhotos.captureSize;
    stage.renderCleanSnapshot({
      width,
      height,
      hideObjects: this.photoHideObjects,
      beforeCapture: () => scene.worldView.hideUiForCapture(),
      onFrame: (canvas) => this.shiftPhotos?.captureFromCanvas(canvas),
    });
    this.skipAdaptDprFrames = 2;
  }

  private afterRenderFrame(
    stage: Stage,
    hud: Hud,
    minimap: Minimap,
    remotes: Map<number, RemoteCab>,
    pose: Pose,
    dt: number,
    speed: number,
    destination: { position: Vec2; landmark: Landmark } | undefined,
    self: SelfState | undefined,
    cues: BoostCues,
    waiting: CustomerView[],
    position: Vec2,
    guidance: ReturnType<Navigator["update"]>,
    gps: boolean,
    liveEvent: Snapshot["liveEvent"],
    eventLandmark: Landmark | undefined,
    snapshot: Snapshot | undefined,
    state: CarPredictor["state"] | undefined,
    hailing: CustomerView | undefined,
    worldView: WorldView,
  ): void {
    const { speedRatio, throttle, handbrake } = {
      speedRatio: this.spec ? speed / this.spec.maxSpeed : 0,
      throttle: this.predictor ? this.lastInput.throttle : 0,
      handbrake: this.predictor ? this.lastInput.handbrake : false,
    };
    this.updateLockedBashTarget(remotes, self);
    this.tags.update(this.tagStates(remotes, stage));
    this.popups.update(this.time, {
      camera: stage.camera,
      width: stage.width,
      height: stage.height,
    });
    this.anchorBursts(stage, hud, pose);
    this.show?.overlay(
      this.time,
      { camera: stage.camera, width: stage.width, height: stage.height },
      this.predictor ? { ...pose, size: this.ownCab!.rig } : undefined,
      hailTarget(
        hailing,
        (customer) => worldView.kerbPoint(customer),
        (x, y) => this.drawnHeight(x, y),
      ),
    );
    const emoteTargets = this.emoteTargetScratch;
    emoteTargets.length = 0;
    if (this.predictor && this.ownCab) {
      const ownTagLift = worldView.juggernautTagLift(this.selfNet);
      const ownLabels = cabLabels(this.ownCab.rig);
      emoteTargets.push({
        net: this.selfNet,
        x: pose.x,
        y: pose.y,
        z: pose.z + ownLabels.bubbleHeight + ownTagLift,
        side: "left",
        sideOffset: ownLabels.bubbleSide * 1.35,
      });
    }
    for (const cab of remotes.values()) {
      const tagLift = worldView.juggernautTagLift(cab.net);
      const labels = cabLabels(cabSize(cab.car));
      emoteTargets.push({
        net: cab.net,
        x: cab.x,
        y: cab.y,
        z: cab.z + labels.bubbleHeight + tagLift,
        side: "right",
        sideOffset: labels.bubbleSide * 1.25,
      });
    }
    this.emotes.update(
      this.time,
      { camera: stage.camera, width: stage.width, height: stage.height },
      emoteTargets,
    );
    this.audio.sound.drive({
      speedRatio,
      throttle,
      drifting: state?.drifting ?? false,
      airborne: state?.airborne ?? false,
      boosting: state?.boosting ?? false,
      wetness: this.scene?.wetness ?? 0,
      draftCharge: this.localDraftLeaderNet !== null ? this.localDraftCharge : 0,
      slingshot: this.slipstreamActive,
      slip: state
        ? screechIntensity(
            state.vx,
            state.vy,
            state.heading,
            speedRatio,
            state.airborne,
            handbrake,
            throttle,
          )
        : 0,
    });
    music.drive({
      speedRatio: this.spec ? speed / this.spec.maxSpeed : 0,
      throttle: this.predictor ? this.lastInput.throttle : 0,
      airborne: state?.airborne ?? false,
      boosting: state?.boosting ?? false,
    });
    const timeLeft = this.musicTimeLeft(self);
    music.setTimeLeft(timeLeft);
    if (
      self?.onShift &&
      timeLeft !== undefined &&
      timeLeft > 0 &&
      timeLeft <= PANIC_ENTER_SECONDS
    ) {
      const second = Math.ceil(timeLeft);
      if (this.lastLowSecond === undefined || second < this.lastLowSecond) {
        this.lastLowSecond = second;
        this.audio.sound.cue(second <= FINAL_COUNTDOWN_SECONDS ? "beep" : "tick");
      }
    } else {
      this.lastLowSecond = undefined;
    }
    this.updateHud(hud, dt, speed, destination?.landmark, self, cues, waiting.length, position);
    if (this.time - this.lastMinimapAt >= 1 / 30 || minimap.mode !== this.lastMinimapMode) {
      this.lastMinimapAt = this.time;
      this.lastMinimapMode = minimap.mode;
      const ownIsTourBus = Boolean(self?.effects.some((e) => e.kind === "tourBus"));
      minimap.draw({
        position,
        heading: pose.heading,
        customers: waiting,
        parcels: snapshot?.parcels ?? [],
        destination: destination?.position,
        route: guidance?.route && gps ? remainingRoute(guidance.route, guidance.along) : [],
        routed: gps,
        cabs: [...remotes.values()],
        landmarks: this.landmarks,
        routeOpacity: 1,
        liveEvent:
          liveEvent && eventLandmark
            ? (() => {
                const spec = LIVE_EVENTS[liveEvent.kind];
                const isTouristFlood = spec.category === "touristFlood";
                const sites: Vec2[] | undefined = liveEvent.sites?.flatMap((idx) => {
                  const lm = this.city?.landmarks[idx];
                  return lm ? [lm.position] : [];
                });
                const tourStops =
                  ownIsTourBus && self?.tourStops && self.tourStops.length > 0
                    ? self.tourStops.flatMap((stop) => {
                        const pt =
                          this.dropoffs[stop.landmark] ??
                          this.city?.landmarks[stop.landmark]?.position;
                        return pt ? [{ position: pt, count: stop.count }] : [];
                      })
                    : undefined;
                const hideSiteZones =
                  isTouristFlood && (!ownIsTourBus || Boolean(tourStops && tourStops.length > 0));
                return {
                  position: eventLandmark.position,
                  ...(sites && sites.length > 0 && { sites }),
                  radius:
                    spec.category === "heist"
                      ? LIVE_EVENT_CONFIG.robberRadius
                      : isTouristFlood
                        ? LIVE_EVENT_CONFIG.touristRadius
                        : LIVE_EVENT_CONFIG.vipRadius,
                  color: spec.color,
                  sirens: liveEvent.sirens,
                  fugitives: liveEvent.fugitives,
                  hotPotatoes: liveEvent.hotPotatoes,
                  busPortals: ownIsTourBus ? undefined : liveEvent.busPortals,
                  ...(tourStops && tourStops.length > 0 && { tourStops }),
                  ...(hideSiteZones && { hideSiteZones: true }),
                };
              })()
            : undefined,
        chaosOrb: (() => {
          const orb = snapshot?.chaosOrb;
          const orbPedestal =
            orb && this.city
              ? resolveChaosPedestal({ id: this.setup.city, data: this.city }, orb.landmark)
              : null;
          if (!orb || !orbPedestal || (orb.phase !== "telegraph" && orb.phase !== "active")) {
            return undefined;
          }
          return {
            position: orbPedestal.position,
            color: CHAOS_ORBS[orb.kind].color,
            live: orb.phase === "active",
          };
        })(),
        revengeNet: self?.revengeTarget ?? undefined,
        time: this.time,
      });
    }
  }

  private showBumps(smashers: readonly SmashingCab[], own: Pose): void {
    for (const bump of this.bumps.update(smashers, this.bumpHits)) {
      this.scene?.words.hit({ ...bump, kind: "bump" }, this.time);
      if (bump.own) this.feel?.bump(bump, own, this.time);
      else this.remoteBump(bump, own);
    }
  }

  private remoteBump(bump: Bump, own: Pose): void {
    const spatial = spatialCue(
      bump.x - own.x,
      bump.y - own.y,
      Math.cos(own.heading),
      Math.sin(own.heading),
      REMOTE_BUMP_RANGE,
    );
    if (!spatial) return;
    this.scene?.effects.clash(bump, bump.closing);
    if (this.time - this.lastRemoteBump < REMOTE_BUMP_COOLDOWN) return;
    this.lastRemoteBump = this.time;
    const strength = impactStrength("bump", bump.closing) * REMOTE_BUMP_GAIN;
    this.audio.sound.impact("bump", strength, spatial);
  }

  private showTrafficHit(bump: Bump, own: Pick<Pose, "x" | "y">): void {
    this.scene?.words.hit({ ...bump, kind: "bump" }, this.time);
    this.feel?.bump(bump, own, this.time);
    const heading = this.predictor?.state.heading ?? 0;
    const spatial = spatialCue(
      bump.x - own.x,
      bump.y - own.y,
      Math.cos(heading),
      Math.sin(heading),
    );
    this.audio.sound.trafficHonk(spatial);
  }

  private wordAtCab(net: number, kind: HitKind, source: number): void {
    const cab = net === this.selfNet ? this.predictor?.state : this.remotes.get(net);
    if (!cab) return;
    this.scene?.words.hit(
      { kind, seed: net, source, own: net === this.selfNet, x: cab.x, y: cab.y, z: cab.z },
      this.time,
    );
  }

  private updateLockedBashTarget(
    remotes: ReadonlyMap<number, RemoteCab>,
    self: SelfState | undefined,
  ): void {
    if (!self?.onShift || !this.predictor || !this.spec || !this.world) {
      this.lockedBashTarget = null;
      return;
    }
    const crownNet = this.snapshot?.crown?.net;
    const revengeNet = self.revengeTarget;
    const candidates: BashCandidate[] = [];
    for (const cab of remotes.values()) {
      if (!cab.onShift || cab.parked) continue;
      const crown = cab.net === crownNet;
      const revenge = revengeNet !== undefined && cab.net === revengeNet;
      const canPoach = (cab.vip || crown) && !cab.immune;
      const canShove =
        !cab.immune &&
        !cab.effects.includes("juggernaut") &&
        !cab.effects.includes("kaiju") &&
        !cab.effects.includes("tubeExpress");
      candidates.push({
        net: cab.net,
        x: cab.x,
        y: cab.y,
        z: cab.z,
        vx: cab.vx,
        vy: cab.vy,
        vip: cab.vip,
        crown,
        revenge,
        immune: cab.immune,
        canPoach,
        canShove,
      });
    }
    this.lockedBashTarget = selectBashTarget(
      this.predictor.state,
      candidates,
      bashLockRange(this.spec, this.isSlingshotActive()),
      (ax, ay, bx, by) => this.world!.sightBlocked(ax, ay, bx, by),
    );
  }

  private updateSlipstreamState(
    self: SelfState | undefined,
    remotes: ReadonlyMap<number, RemoteCab>,
    dt: number,
  ): {
    drafting: boolean;
    charge: number;
    leader: RemoteCab | undefined;
    slingshotActive: boolean;
    slingshotRemaining: number;
  } {
    if (!self?.onShift || !this.predictor || !this.world || this.predictor.state.airborne) {
      this.localDraftCharge = 0;
      this.localDraftLeaderNet = null;
      this.slipstreamActive = false;
      this.slipstreamRemaining = 0;
      this.predictor?.setDraft(false, 0);
      return {
        drafting: false,
        charge: 0,
        leader: undefined,
        slingshotActive: false,
        slingshotRemaining: 0,
      };
    }

    const slingshotEffect = this.predictor.activeEffects.find((e) => e.kind === "slingshot");
    const slingshotRemaining = Math.max(
      slingshotEffect?.remaining ?? 0,
      this.localSlingshotUntil - this.time,
    );
    const slingshotActive = slingshotRemaining > 0;
    this.slipstreamActive = slingshotActive;
    this.slipstreamRemaining = Math.max(0, slingshotRemaining);

    if (slingshotActive || hasEffect(this.predictor.activeEffects, "spin")) {
      this.localDraftCharge = 0;
      this.localDraftLeaderNet = null;
      this.predictor.setDraft(false, 0);
      return {
        drafting: false,
        charge: 0,
        leader: undefined,
        slingshotActive,
        slingshotRemaining: this.slipstreamRemaining,
      };
    }

    const state = this.predictor.state;
    const fwd = forwardSpeedOf(state);
    let lock = null;
    if (this.lastInput.throttle > 0 && fwd >= SLIPSTREAM.minSpeed) {
      const maxDistSq = SLIPSTREAM.maxDistance * SLIPSTREAM.maxDistance;
      const candidates: DraftCandidate[] = [];
      for (const cab of remotes.values()) {
        if (!cab.onShift || cab.parked || cab.airborne) continue;
        const dx = cab.x - state.x;
        const dy = cab.y - state.y;
        if (dx * dx + dy * dy > maxDistSq) continue;
        candidates.push({
          net: cab.net,
          x: cab.x,
          y: cab.y,
          z: cab.z,
          heading: cab.heading,
          vx: cab.vx,
          vy: cab.vy,
          airborne: cab.airborne,
          parked: cab.parked,
          onShift: cab.onShift,
        });
      }
      if (candidates.length > 0) {
        lock = findDraftLeader(state, candidates, (ax, ay, bx, by) =>
          this.world!.sightBlocked(ax, ay, bx, by),
        );
      }
    }

    const leaderNet = lock?.net ?? self.draftLeader ?? null;
    const drafting = leaderNet !== null && this.lastInput.throttle > 0;
    const step = stepDraftCharge(
      this.localDraftCharge,
      drafting,
      dt,
      fwd < SLIPSTREAM.minSpeed * 0.7,
    );
    this.localDraftCharge = drafting ? Math.min(0.99, step.charge) : step.charge;
    this.localDraftLeaderNet = leaderNet;
    this.predictor.setDraft(drafting, this.localDraftCharge);
    const leader = leaderNet !== null ? remotes.get(leaderNet) : undefined;
    return {
      drafting,
      charge: this.localDraftCharge,
      leader,
      slingshotActive: false,
      slingshotRemaining: 0,
    };
  }

  private tagStates(remotes: ReadonlyMap<number, RemoteCab>, stage: Stage): TagState[] {
    const camera = stage.camera;
    const width = stage.width;
    const height = stage.height;
    const crownNet = this.snapshot?.crown?.net;
    const revengeNet = this.snapshot?.self.revengeTarget;
    const hotPotatoes = this.snapshot?.liveEvent?.hotPotatoes ?? [];
    const tourBuses = this.snapshot?.liveEvent?.tourBuses ?? [];
    const bashReady =
      this.bashCooldownRemaining(this.snapshot?.self) <= 0 &&
      Boolean(this.predictor && canStartBash(this.predictor.state));
    const touch = isTouchMode();
    const threatNet =
      this.incomingBashThreat && this.time < this.incomingBashThreat.until
        ? this.incomingBashThreat.net
        : undefined;
    const states = this.tagStateScratch;
    states.length = 0;
    for (const cab of remotes.values()) {
      const tagLift = this.scene?.worldView.juggernautTagLift(cab.net) ?? 0;
      toScene(cab.x, cab.y, cab.z + cabLabels(cabSize(cab.car)).tag + tagLift, this.projected);
      const distance = this.projected.distanceTo(camera.position);
      const opacity = tagOpacity(distance);
      if (opacity <= 0) continue;
      this.projected.project(camera);
      if (
        this.projected.z > 1 ||
        Math.abs(this.projected.x) > 1.1 ||
        Math.abs(this.projected.y) > 1.1
      ) {
        continue;
      }
      const locked = bashReady && this.lockedBashTarget?.net === cab.net;
      const slingshot = this.isSlingshotActive();
      const bashPrompt = locked
        ? touch
          ? this.lockedBashTarget!.canPoach
            ? slingshot
              ? "SLINGSHOT YOINK!"
              : "YOINK!"
            : slingshot
              ? "SLINGSHOT BASH!"
              : "BASH!"
          : this.lockedBashTarget!.canPoach
            ? slingshot
              ? "[F] SLINGSHOT YOINK!"
              : "[F] YOINK!"
            : slingshot
              ? "[F] SLINGSHOT BASH!"
              : "[F] BASH!"
        : undefined;
      const hotOwned = hotPotatoes.filter((hp) => hp.net === cab.net);
      const hotTotal = hotOwned.reduce((sum, hp) => sum + hp.jackpot, 0);
      const hotPotatoBadge =
        hotOwned.length >= 2
          ? `🔥🔥 £${hotTotal}`
          : hotOwned.length === 1
            ? `${hotOwned[0]!.item === "briefcase" ? "💼🔥" : "🎩🔥"} £${hotOwned[0]!.jackpot}`
            : undefined;
      const tourBusCount = tourBuses.find((b) => b.net === cab.net)?.count;
      states.push({
        net: cab.net,
        name: cab.name,
        bot: cab.bot,
        crown: cab.net === crownNet,
        revenge: revengeNet !== undefined && cab.net === revengeNet,
        hotPotatoJackpot: hotOwned.length > 0 ? hotTotal : undefined,
        ...(hotPotatoBadge !== undefined && { hotPotatoBadge }),
        ...(tourBusCount !== undefined && tourBusCount > 0 && { tourBusCount }),
        ...(bashPrompt !== undefined && { bashPrompt }),
        ...(threatNet === cab.net && { bashWarning: true }),
        tier: cab.tier,
        x: ((this.projected.x + 1) / 2) * width,
        y: ((1 - this.projected.y) / 2) * height,
        opacity,
        scale: tagScale(distance),
      });
    }
    return states;
  }

  private showPickupRing([cx, cy]: Vec2, customer: CustomerView | undefined): void {
    if (!customer || Math.hypot(customer.x - cx, customer.y - cy) > CLOSE_RANGE) {
      this.pickupRing?.hide();
      return;
    }
    this.pickupRing?.show(
      customer.x,
      customer.y,
      this.drawnHeight(customer.x, customer.y),
      this.time,
    );
  }

  private anchorBursts(stage: Stage, hud: Hud, pose: Pose): void {
    toScene(pose.x, pose.y, pose.z + BURST_HEIGHT, this.projected);
    this.projected.project(stage.camera);
    hud.anchor(
      ((this.projected.x + 1) / 2) * stage.width,
      ((1 - this.projected.y) / 2) * stage.height,
    );
  }

  private showRoute(along: number | undefined, z: number, opacity = 1): void {
    const ribbon = this.routeRibbon;
    if (!ribbon) return;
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

  private ownPose(city: CityData, world: CollisionWorld): Pose {
    if (!this.predictor) {
      const [x, y] = city.spawnPoints[0] ?? [0, 0];
      return { x, y, z: world.groundHeight(x, y), heading: 0 };
    }
    const { state, offset } = this.predictor;
    return {
      x: state.x + offset.x,
      y: state.y + offset.y,
      z: state.z + offset.z,
      heading: state.heading + offset.heading,
    };
  }

  private nearestTourStop(self: SelfState | undefined, position: Vec2): TourStopLoad | undefined {
    const stops = self?.tourStops;
    if (!stops || stops.length === 0) return undefined;
    let best: TourStopLoad | undefined;
    let bestDist = Infinity;
    for (const stop of stops) {
      const pt = this.dropoffs[stop.landmark] ?? this.city?.landmarks[stop.landmark]?.position;
      if (!pt) continue;
      const d = Math.hypot(pt[0] - position[0], pt[1] - position[1]);
      if (d < bestDist) {
        bestDist = d;
        best = stop;
      }
    }
    return best;
  }

  private updateHud(
    hud: Hud,
    dt: number,
    speed: number,
    destination: Landmark | undefined,
    self: SelfState | undefined,
    cues: BoostCues,
    waiting: number,
    position: Vec2,
  ): void {
    const fare = self?.fare;
    if (fare) {
      this.passengerColor = PASSENGER_HEX[fare.passenger];
      this.passengerName = nameFromSeed(fare.customerId);
    } else {
      this.passengerColor = undefined;
      this.passengerName = undefined;
    }
    const nitro = this.predictor
      ? this.nitroGauge.update(this.predictor.state.nitro, this.predictor.state.boosting, dt)
      : undefined;
    if (nitro?.becameReady) this.audio.sound.nitroReady();
    const party = this.setup.party;
    const partyRows = party?.board();
    const standing = partyRows && partyRank(partyRows);
    const mode = this.hudMode(self);
    const rushHour = mode.onShift && (self?.timeLeft ?? Infinity) <= RUSH_HOUR.seconds;
    const rushTarget = this.devRushOverride ?? (rushHour ? 1 : 0);
    if (this.rushMoodBlend !== rushTarget) {
      const step = 0.15 * dt;
      this.rushMoodBlend =
        this.rushMoodBlend < rushTarget
          ? Math.min(rushTarget, this.rushMoodBlend + step)
          : Math.max(rushTarget, this.rushMoodBlend - step);
      this.scene?.setMood(this.mood, this.rushMoodBlend);
    }
    if (rushHour && !this.rushAnnounced && (self?.timeLeft ?? 0) > 0) {
      this.rushAnnounced = true;
      hud.shout({
        main: "RUSH HOUR!",
        value: "+50%",
        tag: `FINAL ${RUSH_HOUR.seconds}s`,
        sub: "FARES & TIPS BOOSTED",
        tone: "dropoff",
        durationMs: 2600,
      });
    } else if (!mode.onShift) {
      this.rushAnnounced = false;
    }
    const streakTier = self?.tier ?? "plain";
    if (mode.onShift && streakTier !== this.lastStreakTier) {
      const bonus = cabTierBonus(streakTier);
      if (bonus > cabTierBonus(this.lastStreakTier)) {
        hud.toast(
          `${streakTier.toUpperCase()} STREAK · +${Math.round(bonus * 100)}% FARES`,
          "info",
        );
      }
    }
    this.lastStreakTier = mode.onShift ? streakTier : "plain";
    const ownIsTourBus = Boolean(self?.effects.some((e) => e.kind === "tourBus"));
    const nextStop = ownIsTourBus ? this.nearestTourStop(self, position) : undefined;
    const tourObjective =
      mode.onShift && ownIsTourBus && !fare
        ? nextStop
          ? {
              kind: "deliver" as const,
              title: `Hop-Off: ${this.landmarkName(nextStop.landmark) ?? "Tour Stop"} (×${nextStop.count})`,
              detail: `${self?.tourists ?? nextStop.count}/${LIVE_EVENT_CONFIG.tourBusCapacity} aboard${
                (self?.tourStops?.length ?? 1) > 1
                  ? ` · +${(self?.tourStops?.length ?? 1) - 1} more stop${
                      (self?.tourStops?.length ?? 1) === 2 ? "" : "s"
                    }`
                  : " · Drive through!"
              }`,
            }
          : {
              kind: "find" as const,
              title: "Sweep past cyan Tourists",
              detail: `0/${LIVE_EVENT_CONFIG.tourBusCapacity} aboard · Drive by to hop on!`,
            }
        : undefined;
    hud.update({
      time: this.time,
      onShift: mode.onShift,
      timeLeft: self?.timeLeft ?? 0,
      money: self?.money ?? 0,
      wallet: self?.wallet ?? 0,
      fares: self?.fares ?? 0,
      poaches: self?.poaches ?? 0,
      mph: toMph(speed),
      nitro,
      slipstream: {
        charge: this.localDraftCharge,
        active: this.slipstreamActive,
        remaining: this.slipstreamRemaining,
      },
      mission: missionCard(self?.mission),
      rank: standing?.rank ?? self?.rank ?? 0,
      ranked: standing?.ranked ?? self?.ranked ?? 0,
      fare: fare
        ? {
            timeLeft: fare.timeLeft,
            timeLimit: fare.timeLimit,
            rating: ratingLabel(ratingWindow(fare.timeLeft, fare.timeLimit)),
            passenger: fare.passenger,
            label: passengerLabel(fare.passenger, fare.role, fare.hotPotatoItem),
            readout: fareReadout(fare, formatMoney, self?.queued, (index) =>
              this.landmarkName(index),
            ),
          }
        : undefined,
      objective:
        mode.objective ??
        tourObjective ??
        objective({
          onShift: mode.onShift,
          destination: fare ? (destination?.name ?? "the destination") : undefined,
          waiting,
        }),
      passengerColor:
        !fare && tourObjective?.kind === "deliver"
          ? "#06b6d4"
          : fare?.role === "hotPotato"
            ? "#ff5722"
            : fare?.role === "robber"
              ? "#ef4444"
              : fare?.role === "arrested"
                ? "#3b82f6"
                : this.passengerColor,
      passengerName: this.passengerName,
      item: self?.item ?? null,
      board:
        partyRows ??
        boardRows(this.snapshot?.board ?? [], this.roster, this.selfNet, this.snapshot?.crown?.net),
      boardShown: mode.guides,
      boost: cues.hudBoost,
      speedLines: cues.speedLines,
      tier: streakTier,
      rushHour,
      liveEvent: this.snapshot?.liveEvent
        ? (() => {
            const ev = this.snapshot.liveEvent;
            const spec = LIVE_EVENTS[ev.kind];
            return {
              icon: spec.icon,
              title: spec.title,
              phase: ev.phase,
              landmark: this.landmarkName(ev.landmark) ?? "London",
              siteCount: ev.sites?.length ?? 1,
              timeLeft: ev.remaining,
              isHeist: spec.category === "heist",
              isHotPotato: spec.category === "hotPotato",
              hotPotatoJackpot: ev.hotPotatoes?.[0]?.jackpot,
              hotPotatoes: ev.hotPotatoes?.map(({ item, jackpot }) => ({ item, jackpot })),
              isTouristFlood: spec.category === "touristFlood",
              isTourBus: ownIsTourBus,
              tourists: self?.tourists,
              ...(nextStop && {
                nextTourStop: {
                  name: this.landmarkName(nextStop.landmark) ?? "Tour Stop",
                  count: nextStop.count,
                  stopCount: self?.tourStops?.length ?? 1,
                },
              }),
              fugitiveCount: ev.fugitives?.length ?? 0,
              color: spec.color,
            };
          })()
        : undefined,
      chaosOrb: this.snapshot?.chaosOrb
        ? (() => {
            const orb = this.snapshot.chaosOrb;
            const spec = CHAOS_ORBS[orb.kind];
            const orbPedestal = this.city
              ? resolveChaosPedestal({ id: this.setup.city, data: this.city }, orb.landmark)
              : null;
            return {
              icon: spec.icon,
              name: spec.name,
              phase: orb.phase,
              landmark: orbPedestal?.name ?? this.landmarkName(orb.landmark) ?? "London",
              timeLeft: orb.remaining,
              claimerName: orb.claimerName,
              isClaimer: orb.claimerNet === this.selfNet,
              claimerPerk: spec.claimerPerk,
              color: spec.color,
            };
          })()
        : undefined,
      coinBoost: self?.coinBoost,
    });
    hud.setPrompt(
      !this.setup.party &&
        !this.setup.testDrive &&
        this.predictor &&
        self &&
        !self.onShift &&
        !hud.modal.open &&
        !this.resultsDue
        ? isTouchMode()
          ? "Tap to start your next shift"
          : "Press Enter to start your next shift"
        : undefined,
    );
    hud.setBanner(this.bannerText());
    this.touch?.setItem(self?.item ?? null);
    this.touch?.setNitroReady(nitro ? nitro.ready : true);
    this.touch?.setAirborne(Boolean(this.predictor?.state.airborne));
    const bashCooldown = this.bashCooldownRemaining(self);
    const bashFastEnough = Boolean(this.predictor && canStartBash(this.predictor.state));
    const bashTarget = this.lockedBashTarget;
    this.touch?.setBashState({
      visible: Boolean(self?.onShift && (bashTarget !== null || bashCooldown > 0)),
      ready: bashCooldown <= 0 && bashFastEnough && bashTarget !== null,
      yoink: Boolean(bashTarget?.canPoach),
      cooldown: bashCooldown,
    });
  }

  private hudMode(self: SelfState | undefined): HudMode {
    return hudMode({
      party: this.setup.party !== undefined,
      covered: this.setup.party?.covered() ?? false,
      onShift: self?.onShift ?? false,
      pastGo: this.pastGo(performance.now()),
    });
  }

  private bannerText(): string | undefined {
    switch (this.status.kind) {
      case "reconnecting": {
        const seconds = Math.max(0, Math.ceil((this.status.retryAt - performance.now()) / 1000));
        return `Connection lost. Reconnecting in ${seconds}s…`;
      }
      case "connecting":
        return `Connecting to ${this.place}…`;
      case "open":
        return this.predictor ? undefined : "Waiting for the dispatcher…";
      case "closed":
        return "Disconnected.";
    }
  }
}
