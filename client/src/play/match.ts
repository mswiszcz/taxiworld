import { Vector3 } from "three";
import {
  CollisionWorld,
  DRIVERS,
  IDLE_INPUT,
  PARTY,
  PARTY_MAPS,
  POACH,
  RoadGraph,
  TICK_DT,
  adsLoadedMessages,
  coinSites,
  dropoffPoints,
  nameFromSeed,
  passportPage,
  propAdSlot,
  forwardSpeedOf,
  speedOf,
  type CarSpec,
  type CityData,
  type CityEventsResponse,
  type AdAssignment,
  type AdSlot,
  type CityId,
  type CustomerView,
  type DriveInput,
  type GameEvent,
  type Landmark,
  type SelfState,
  type ServerMessage,
  type Snapshot,
  type StampView,
  type Vec2,
  type RosterEntry,
  type WelcomeMessage,
} from "@taxiworld/shared";
import { claimAdBonus, fetchCityEvents, postFirstDrive } from "../app/api.ts";
import { loadGuideArrow, saveGuideArrow, type Loadout, type Session } from "../app/storage.ts";
import { bark } from "../audio/bark.ts";
import { boardRows, type BoardRow } from "../game/board.ts";
import { cityEventsLine } from "../game/cityEventsLine.ts";
import type { CabLook } from "../game/cabLook.ts";
import { loadView, nextView, saveView, VIEW_LABELS, type CameraView } from "../game/cameraView.ts";
import { ratingWindow } from "../game/fare.ts";
import { dialMaxMph, toMph } from "../game/dial.ts";
import { claimableBonus, doubleCoins } from "../game/doubleCoins.ts";
import { FirstDrive } from "../game/firstDrive.ts";
import { formatMoney, itemName, poachNotice, ratingLabel, tipPanel } from "../game/format.ts";
import { inGameplay } from "../game/gameplay.ts";
import {
  dropoffFollowUp,
  fareReadout,
  passengerLabel,
  scareToast,
  sightToast,
} from "../game/passengerCopy.ts";
import { stampLine } from "../game/passportCopy.ts";
import {
  CLOSE_RANGE,
  Navigator,
  bearingTo,
  nearestCustomer,
  remainingRoute,
  unheldCustomers,
} from "../game/navigation.ts";
import { NitroGauge } from "../game/nitro.ts";
import { objective } from "../game/objective.ts";
import { partyRank } from "../game/partyBoard.ts";
import { hudMode, type HudMode } from "../game/partyHud.ts";
import { countdownBeat, isBenched, secondsToGo } from "../game/partyCountdown.ts";
import { PropMirror } from "../game/propMirror.ts";
import { Passport } from "../game/passport.ts";
import { stampCustomers } from "../game/passportMarks.ts";
import { edgePointer, tagOpacity, tagScale, type EdgePointer } from "../game/screenSpace.ts";
import { missionCard } from "../game/wallet.ts";
import { Controls } from "../input/controls.ts";
import { DriveInputSampler, type Action } from "../input/mapping.ts";
import { buzz, isTouchMode } from "../input/touchMode.ts";
import { TouchPad } from "../input/touchPad.ts";
import { INTERPOLATION_DELAY_MS, InterpolationBuffer, type Pose } from "../net/interpolation.ts";
import { CarPredictor, TrafficTrack } from "../net/prediction.ts";
import type { ConnectionStatus } from "../net/socket.ts";
import { Roster, readSnapshot, type RemoteCab } from "../net/worldModel.ts";
import { platform } from "../platform/index.ts";
import type { CameraDrive } from "../render/chaseCamera.ts";
import { toScene } from "../render/coords.ts";
import { Fauna } from "../render/fauna/fauna.ts";
import { DestinationBeacon, GuideArrow, PickupRing } from "../render/markers.ts";
import { CUSTOMER_HEX } from "../render/models/people.ts";
import { RouteRibbon } from "../render/routeRibbon.ts";
import { Stage } from "../render/stage.ts";
import type { CabFx } from "../render/vfx/cabFx.ts";
import { BumpWatch, propHitKind, type Bump, type HitKind } from "../render/vfx/comicWords.ts";
import { Riders } from "../render/passengers.ts";
import type { TrafficPose } from "../render/trafficPoses.ts";
import type { CabPose, Jumper as JumperPose } from "../render/worldView.ts";
import { riderArc, riderDoor, riderSide, type RiderTransfer } from "../game/riderMotion.ts";
import { adBreak, adBreakActive, midgameThen } from "../ui/adBreak.ts";
import { bannerSlot } from "../ui/bannerSlot.ts";
import { el } from "../ui/dom.ts";
import { Hud, type MenuSettings } from "../ui/hud.ts";
import { LoadingScreen } from "../ui/loadingScreen.ts";
import { Minimap } from "../ui/minimap.ts";
import { NameTags, type TagState } from "../ui/nameTags.ts";
import { WorldPopups } from "../ui/popups.ts";
import type { ResultsExtras } from "../ui/resultsCard.ts";
import { TouchControls } from "../ui/touchControls.ts";
import { CabFeel } from "./cabFeel.ts";
import { CoinRun } from "./coinRun.ts";
import { GameAudio } from "./gameAudio.ts";
import { LevelScene, loadLevel, nextPaint, type LoadedLevel } from "./levelScene.ts";
import { MAX_STEPS_PER_FRAME } from "./lessonSession.ts";
import { OwnCab } from "./ownCab.ts";
import type { MatchConnector, MatchLink } from "./partyRounds.ts";
import { Presentation } from "./presentation.ts";
import {
  DEBRIS,
  StreetSmash,
  nearestSmasher,
  smashersFrom,
  type SmashingCab,
} from "./streetSmash.ts";

const TAG_HEIGHT = 3.4;
const BURST_HEIGHT = 2.2;
const JUMP_SECONDS = 0.6;
const JUMP_HEIGHT = 3;
const POACH_JUMP_DISTANCE = 4;
const BOARD_SECONDS = 0.55;
const BOARD_HEIGHT = 0.9;
const ALIGHT_SECONDS = 0.45;
const ALIGHT_HEIGHT = 0.75;
const ALIGHT_DISTANCE = 2.3;
const ALIGHT_CHEER = 1.5;
const STAYING_JUMPER_ID_OFFSET = 1_000_000;
const RIDER_TINT = "#ffd23f";
const DOUBLE_DECKER_SCALE = 1.2;
const POP = ["#ff5a3c", "#ffd23f", "#ffffff", "#3dff7a"];
const TOP_SPEED_FACTOR = 1.25;
const SMASH_SHAKE = 0.25;
const PROP_CULPRIT_RANGE = 8;
const BUZZ_SHORT = 25;
const BUZZ_LONG = 60;

export interface MatchCallbacks {
  exit: () => void;
  unauthorized: () => void;
}

export interface MatchSetup {
  city: CityId;
  day?: string;
  connect: MatchConnector;
  party?: { startTick: number | null; board: () => BoardRow[]; covered: () => boolean };
}

interface Jumper {
  customerId: number;
  from: Vec2;
  to: () => Vec2 | undefined;
  started: number;
  seconds: number;
  height: number;
  linger: number;
  tint: string;
  transfer?: RiderTransfer;
}

const firstDrive = new FirstDrive();
const PUBLIC_PLACE = "London";

export class Match {
  private readonly touchPad = new TouchPad();
  private readonly controls = new Controls([this.touchPad]);
  private readonly sampler = new DriveInputSampler();
  private readonly audio = new GameAudio();
  private readonly roster = new Roster();
  private readonly cabBuffer = new InterpolationBuffer<number, RemoteCab>();
  private readonly trafficBuffer = new InterpolationBuffer<number, TrafficPose>();
  private readonly tags = new NameTags();
  private readonly projected = new Vector3();
  private readonly popups = new WorldPopups();
  private coinRun: CoinRun | undefined;
  private smash: StreetSmash | undefined;
  private adSlots = new Map<number, AdSlot>();
  private passport: Passport | null = null;
  private readonly marked = new Set<number>();
  private shiftFresh = 0;
  private shiftGold = 0;
  private shiftCoins = 0;
  private page: string[] | null = null;
  private stamps: StampView[] | null = null;
  private readonly bumps = new BumpWatch();
  private readonly bumpHits: Bump[] = [];
  private scene: LevelScene | undefined;
  private feel: CabFeel | undefined;
  private fauna: Fauna | undefined;
  private world: CollisionWorld | undefined;
  private props: PropMirror | undefined;
  private city: CityData | undefined;
  private loaded: CityEventsResponse | undefined;
  private eventsAnnounced = false;
  private dropoffs: Vec2[] = [];
  private hud: Hud | undefined;
  private show: Presentation | undefined;
  private loading: LoadingScreen | undefined;
  private touch: TouchControls | undefined;
  private minimap: Minimap | undefined;
  private link: MatchLink | undefined;
  private ownCab: OwnCab | undefined;
  private readonly drive: CameraDrive = { speed: 0, forward: 0, lateral: 0 };
  private spec: CarSpec | undefined;
  private readonly nitroGauge = new NitroGauge();
  private readonly arrow = new GuideArrow(loadGuideArrow());
  private beacon = new DestinationBeacon();
  private pickupRing = new PickupRing();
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
  private jumpers: Jumper[] = [];
  private readonly poachHolds = new Map<number, number>();
  private readonly riders = new Riders();
  private seq = 0;
  private tickRate = 0;
  private snapshotAt = 0;
  private countdownDone = false;
  private lastInput: DriveInput = IDLE_INPUT;
  private accumulator = 0;
  private lastFrame = 0;
  private frame = 0;
  private time = 0;
  private quietProps = true;
  private status: ConnectionStatus = { kind: "connecting" };
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly session: Session,
    private readonly loadout: Loadout,
    private readonly callbacks: MatchCallbacks,
    private readonly setup: MatchSetup,
  ) {}

  private get place(): string {
    return this.setup.party ? PARTY_MAPS[this.setup.city].name : PUBLIC_PLACE;
  }

  async start(): Promise<void> {
    const loading = new LoadingScreen(
      this.setup.party ? { kicker: "Party map", name: this.place } : undefined,
    );
    this.loading = loading;
    this.container.replaceChildren(loading.root);
    platform.loadingStart();
    this.audio.start();
    let level: LoadedLevel;
    let loaded: CityEventsResponse;
    const dayEvents = fetchCityEvents(this.setup.city, this.setup.day);
    try {
      level = await loadLevel(this.setup.city, loading, this.place, dayEvents);
      loaded = await dayEvents;
    } catch (error) {
      console.error(error);
      platform.loadingStop();
      loading.fail("Couldn't load the city. Is the server running?", this.backButton());
      return;
    }
    if (this.disposed) return;
    const { city, quality } = level;
    this.city = city;
    this.loaded = loaded;
    const world = new CollisionWorld(city);
    this.world = world;
    this.trafficTrack = new TrafficTrack(world);
    this.props = new PropMirror(world);
    this.adSlots = new Map(city.adSlots.map((slot) => [slot.id, slot]));

    const scene = new LevelScene(level, world);
    this.scene = scene;
    this.feel = new CabFeel(scene, this.audio.sound);
    this.minimap = new Minimap(city, level.events);
    this.hud = new Hud({
      minimap: this.minimap.canvas,
      tags: this.tags.root,
      attribution: city.attribution,
      driver: DRIVERS[this.loadout.driver],
      onPrompt: () => this.startShift(),
    });
    this.show = new Presentation(this.hud, this.audio.sound, Boolean(this.setup.party));
    this.touch = new TouchControls(this.touchPad);
    this.container.replaceChildren(
      el(
        "div",
        { class: "game" },
        scene.canvas,
        el("div", { class: "game-vignette" }),
        this.touch.root,
        this.hud.root,
        this.touch.rotateOverlay,
      ),
    );

    scene.cityView.ads.onShown = (ads) => this.sendAdsLoaded(ads);
    this.fauna = new Fauna({
      city,
      world,
      waterLevel: scene.cityView.surface.waterLevel,
      trees: scene.cityView.trees,
      quality: quality.name,
      bark: (volume) => this.audio.sound.play((context, out) => bark(context, out, volume)),
    });
    this.hud.layer(this.popups.root);
    this.coinRun = new CoinRun({
      sites: coinSites(city, world),
      sound: this.audio.sound,
      hud: this.hud,
      popups: this.popups,
      particles: scene.worldView.particles,
      effects: () => this.scene?.effects,
    });
    this.smash = new StreetSmash({
      streetLife: scene.cityView.streetLife,
      groundAt: scene.cityView.surface.surfaceHeight,
      sound: this.audio.sound,
      words: scene.words,
      effects: () => this.scene?.effects,
      particles: scene.worldView.particles,
      shake: (amount) => this.scene?.camera.kick(0, amount),
      vfx: quality.vfx,
      shadows: quality.shadowMapSize > 0,
    });
    this.routeRibbon = new RouteRibbon(
      quality.name,
      (x, y, fromZ) => world.groundHeight(x, y, fromZ),
      scene.reducedMotion,
    );
    scene.stage.scene.add(
      this.fauna.root,
      this.arrow.root,
      this.routeRibbon.mesh,
      this.beacon.root,
      this.pickupRing.root,
      scene.effects.root,
      this.coinRun.view.root,
      this.smash.chunks.mesh,
      this.smash.shards.mesh,
      scene.words.root,
    );
    this.ownCab = new OwnCab(scene, this.loadout);
    try {
      await scene.warm();
    } finally {
      platform.loadingStop();
      loading.dispose();
      this.loading = undefined;
    }
    if (this.disposed) return;

    this.audio.listen(this.container);
    this.link = this.setup.connect(
      {
        message: (message) => this.onMessage(message),
        status: (status) => (this.status = status),
      },
      loaded.day,
    );
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    await nextPaint();
    if (this.disposed) return;
    const graph = new RoadGraph(
      city.roads,
      (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
    );
    this.navigator.useGraph(graph);
    const rawDropoffs = dropoffPoints(city, world, graph);
    this.page = passportPage(city.landmarks, rawDropoffs);
    this.dropoffs = rawDropoffs.map((point, i) => point ?? city.landmarks[i]!.position);
    this.rebuildPassport();
  }

  private rebuildPassport(): void {
    this.passport = this.page && this.stamps ? new Passport(this.page, this.stamps) : null;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    platform.loadingStop();
    platform.gameplayStop();
    this.hud?.closeModal();
    this.loading?.dispose();
    this.link?.close();
    this.controls.dispose();
    this.touch?.dispose();
    this.audio.dispose();
    this.ownCab?.dispose();
    this.coinRun?.dispose();
    this.smash?.dispose();
    this.routeRibbon?.dispose();
    this.beacon.dispose();
    this.arrow.dispose();
    this.pickupRing.dispose();
    this.fauna?.dispose();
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
    this.stamps = message.passport;
    this.rebuildPassport();
    this.hud?.setMaxMph(dialMaxMph(message.spec.maxSpeed * TOP_SPEED_FACTOR));
    this.dressOwnCab({ ...this.roster.look(message.net), plate: message.plate });
    this.predictor = undefined;
    this.seq = 0;
    this.cabBuffer.clear();
    this.trafficBuffer.clear();
    this.props?.reset(message.brokenProps);
    this.scene?.cityView.ads.resetReports();
    this.scene?.cityView.ads.apply(message.ads);
    this.coinRun?.reset();
    this.quietProps = true;
    this.show?.welcome(message.resumed);
    if (message.resumed) return;
    this.hud?.closeModal();
    this.shiftFresh = 0;
    this.shiftGold = 0;
    this.shiftCoins = 0;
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
      const server = { ...own, nitro: snapshot.self.nitro };
      if (this.predictor) {
        this.predictor.setTraffic(traffic);
        this.predictor.reconcile(server, snapshot.self.lastInputSeq, snapshot.self.effects);
      } else {
        this.predictor = new CarPredictor(this.spec, this.world, server, snapshot.self.effects);
        this.scene?.camera.reset();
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
    this.coinRun?.snapshot(snapshot.coins, this.time);
    const began = this.show?.shift(snapshot.self.onShift, this.time);
    if (began === "first") this.announceEvents();
    if (this.ownCab && snapshot.self.tier !== this.ownCab.tier) {
      this.ownCab.rebuild(snapshot.self.tier);
    }
  }

  private prepareCab(entry: RosterEntry): void {
    this.scene?.worldView.prepareCab(entry.car, entry.driver, this.roster.look(entry.net));
  }

  private onEvent(event: GameEvent): void {
    this.roster.apply(event);
    if (event.kind === "joined") this.prepareCab(event.player);
    if (event.kind === "propRestored") {
      this.props?.restored(event.prop);
      return;
    }
    if (event.kind === "propBroken") {
      this.props?.broke(event.prop);
      return;
    }
    const hud = this.hud;
    if (!hud) return;
    const mine = event.net === this.selfNet;
    this.animateRiders(event, mine);
    switch (event.kind) {
      case "joined":
        if (!mine && !event.player.bot) hud.toast(`${event.player.name} clocked in`);
        return;
      case "poach":
        this.onPoach(event);
        this.wordAtCab(event.victim, "poach", event.net);
        return;
      case "spun":
        this.wordAtCab(event.net, event.cause, event.net);
        if (mine)
          hud.toast(event.cause === "slick" ? "Oil slick! Spun out." : "Pigeon strike!", "bad");
        return;
      case "coin":
      case "coinTrail":
        this.coinRun?.event(event, mine, this.time);
        return;
      case "parcel":
        this.burstAtCab(event.net, POP, 30);
        if (mine) {
          hud.tip({
            key: "item",
            title: itemName(event.item).toUpperCase(),
            value: "GOT IT!",
            combo: 0,
          });
          hud.flashItem();
          this.touch?.flashItem();
          this.audio.sound.blip(1.5);
        }
        return;
    }
    if (!mine) return;
    switch (event.kind) {
      case "pickup":
        this.passengerColor = this.customerColor(event.customerId);
        this.passengerName = nameFromSeed(event.customerId);
        this.announcePickup(event);
        this.effectAtCab((x, y, z) => this.scene?.effects.pickupBurst(x, y, z));
        buzz(BUZZ_SHORT);
        return;
      case "dropoff": {
        const passport = this.passport;
        const landmark = this.city?.landmarks[event.landmark];
        let stampText: string | undefined;
        if (event.stamp && passport && landmark) {
          const before = { stamped: passport.stamped, gold: passport.gold };
          passport.apply(landmark.id, event.stamp);
          const after = { stamped: passport.stamped, gold: passport.gold };
          stampText = stampLine(
            event.stamp,
            landmark.name,
            event.stampCoins,
            before,
            after,
            passport.total,
          );
          if (after.stamped > before.stamped) this.shiftFresh += 1;
          if (after.gold > before.gold) this.shiftGold += 1;
          this.shiftCoins += event.stampCoins;
        }
        this.show?.dropoff(this.time, event, stampText);
        const followUp = dropoffFollowUp(event, (index) => this.landmarkName(index));
        if (followUp.resetCombo) hud.resetCombo();
        if (followUp.toast) hud.toast(followUp.toast);
        this.effectAtCab((x, y, z) => {
          this.scene?.effects.dropoffBurst(x, y, z);
          this.scene?.effects.confetti(x, y, z, event.rating === "speedy" ? 1 : 0.6);
        });
        buzz(BUZZ_LONG);
        return;
      }
      case "scare":
        hud.toast(scareToast(event.bonus, formatMoney), "bad");
        return;
      case "sight":
        hud.toast(
          sightToast(event.amount, this.landmarkName(event.landmark) ?? "a landmark", formatMoney),
          "good",
        );
        return;
      case "fareFailed":
        hud.toast("Too slow! Your customer bailed.", "bad");
        hud.resetCombo();
        this.show?.cue("fail");
        return;
      case "tip":
        this.ownCab?.rig.celebrate();
        this.scene?.worldView.cheer(this.time);
        hud.tip(tipPanel(event.tip, event.amount, event.combo, this.feel?.lastAirTime ?? 0));
        this.audio.sound.blip(1 + Math.min(event.combo, 5) * 0.1);
        buzz(BUZZ_SHORT);
        return;
      case "splash":
        hud.toast("SPLASH! Taxis don't swim.", "bad");
        hud.resetCombo();
        return;
      case "itemUsed":
        hud.flashItem();
        this.touch?.flashItem();
        hud.tip({
          key: "item",
          title: itemName(event.item).toUpperCase(),
          value: "USED!",
          combo: 0,
        });
        this.audio.sound.blip(0.6);
        return;
      case "missionDone":
        hud.celebrateMission();
        this.show?.mission(this.time, this.snapshot?.self.mission?.text ?? "Mission", event.reward);
        buzz(BUZZ_LONG);
        return;
      case "shiftOver":
        if (this.setup.party) return;
        midgameThen("shiftEnd", () => {
          if (!this.disposed) this.showResults(hud, event);
        });
        return;
    }
  }

  private showResults(hud: Hud, event: Extract<GameEvent, { kind: "shiftOver" }>): void {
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
        guest: this.session.user.guest,
        passport: this.passport
          ? {
              stamped: this.passport.stamped,
              total: this.passport.total,
              fresh: this.shiftFresh,
              gold: this.shiftGold,
              coins: this.shiftCoins,
            }
          : undefined,
      },
      { resume: () => this.startShift(), exit: () => this.callbacks.exit() },
      { tick: () => this.audio.sound.cue("tick"), slam: () => this.audio.sound.cue("slam") },
      this.resultsExtras(event.bonus),
    );
  }

  private resultsExtras(bonus: string | undefined): ResultsExtras {
    const banner = bannerSlot("results-banner");
    const portalBuild =
      import.meta.env.VITE_PLATFORM === "crazygames" || import.meta.env.VITE_PLATFORM === "poki";
    if (!portalBuild) return { banner };
    const claim = claimableBonus(bonus, platform.adsAvailable);
    if (!claim) return { banner };
    const token = this.session.token;
    return {
      banner,
      doubleCoins: () =>
        doubleCoins(
          () => adBreak(() => platform.rewarded()),
          () => claimAdBonus(token, claim).then((response) => response.wallet),
        ),
    };
  }

  private onPoach(event: Extract<GameEvent, { kind: "poach" }>): void {
    const notice = poachNotice(event, this.selfNet, (net) => this.roster.name(net));
    if (notice) {
      this.hud?.burst(notice.lines, notice.tone);
      if (event.victim === this.selfNet) this.hud?.resetCombo();
      this.audio.sound.blip(notice.tone === "good" ? 1.8 : 0.5);
      buzz(BUZZ_LONG);
    }
    if (event.victim === this.selfNet) {
      this.poachHolds.set(event.customerId, this.time + POACH.prioritySeconds);
    }
    const rider = this.riders.poach(event.victim, event.net, {
      customerId: event.customerId,
      tint: RIDER_TINT,
    });
    const victim = this.cabPosition(event.victim);
    const attacker = this.cabPosition(event.net);
    if (!victim) return;
    const dx = (attacker?.[0] ?? victim[0] + 1) - victim[0];
    const dy = (attacker?.[1] ?? victim[1]) - victim[1];
    const length = Math.hypot(dx, dy) || 1;
    const landing: Vec2 = [
      victim[0] + (dx / length) * POACH_JUMP_DISTANCE,
      victim[1] + (dy / length) * POACH_JUMP_DISTANCE,
    ];
    this.jumpers.push({
      customerId: event.customerId,
      from: victim,
      to: () => landing,
      started: this.time,
      seconds: JUMP_SECONDS,
      height: JUMP_HEIGHT,
      linger: 0,
      tint: rider.tint,
    });
  }

  private animateRiders(event: GameEvent, mine: boolean): void {
    if (event.kind === "fareFailed") this.riders.leave(event.net);
    if (event.kind === "pickup") this.board(event.net, event.customerId);
    if (event.kind === "dropoff") this.alight(event.net, event.stopsLeft > 0);
    if (mine && event.kind === "dropoff") this.scene?.worldView.cheer(this.time);
  }

  private board(net: number, customerId: number): void {
    const customer = this.snapshot?.customers.find((c) => c.id === customerId);
    const tint = customer ? CUSTOMER_HEX[customer.color] : RIDER_TINT;
    this.riders.board(net, { customerId, tint });
    const cab = this.cabPose(net);
    if (!customer || !cab) return;
    const kerb = this.scene?.worldView.kerbPoint(customer) ?? [customer.x, customer.y];
    const side = riderSide(cab, kerb);
    if (net === this.selfNet && side === 1) this.ownCab?.rig.swingDoor();
    this.jumpers.push({
      customerId,
      from: kerb,
      to: () => {
        const moving = this.cabPose(net);
        return moving && riderDoor(moving, side);
      },
      started: this.time,
      seconds: BOARD_SECONDS,
      height: BOARD_HEIGHT,
      linger: 0,
      tint,
      transfer: "board",
    });
  }

  private alight(net: number, stays: boolean): void {
    const rider = (stays ? this.riders.peek(net) : this.riders.leave(net)) ?? {
      customerId: net,
      tint: RIDER_TINT,
    };
    const cab = this.cabPose(net);
    if (!cab) return;
    const clear = ([x, y]: Vec2) =>
      !this.world?.isInWater(x, y) &&
      !this.world?.insideBuilding(x, y) &&
      !this.world?.isBlocked(x, y, 0.35);
    const port = riderDoor(cab, 1, ALIGHT_DISTANCE);
    const side = clear(port) ? 1 : -1;
    const landing = side === 1 ? port : riderDoor(cab, side, ALIGHT_DISTANCE);
    if (side === -1 && !clear(landing)) return;
    if (net === this.selfNet && side === 1) this.ownCab?.rig.swingDoor();
    this.jumpers.push({
      customerId: stays ? rider.customerId + STAYING_JUMPER_ID_OFFSET : rider.customerId,
      from: riderDoor(cab, side),
      to: () => landing,
      started: this.time,
      seconds: ALIGHT_SECONDS,
      height: ALIGHT_HEIGHT,
      linger: ALIGHT_CHEER,
      tint: rider.tint,
      transfer: "alight",
    });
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
    const landmark = customer && this.city?.landmarks[customer.destination];
    const from: Vec2 = customer ? [customer.x, customer.y] : [0, 0];
    this.show?.pickup(
      this.time,
      event.customerId,
      from,
      (customer && this.dropoffs[customer.destination]) ?? from,
      landmark?.name ?? "the destination",
      event.passenger,
      event.stops,
    );
  }

  private customerColor(id: number): string | undefined {
    const customer = this.snapshot?.customers.find((candidate) => candidate.id === id);
    return customer && CUSTOMER_HEX[customer.color];
  }

  private effectAtCab(effect: (x: number, y: number, z: number) => void): void {
    if (!this.predictor) return;
    const { x, y, z } = this.predictor.state;
    effect(x, z, -y);
  }

  private burstAtCab(net: number, colors: readonly string[], count: number): void {
    const at = this.cabPosition(net);
    if (!at || !this.world || !this.scene) return;
    const z = this.world.groundHeight(at[0], at[1]) + 1.2;
    this.scene.worldView.particles.burst(at[0], z, -at[1], count, colors, 7, 0.9);
  }

  private startShift(): void {
    this.hud?.closeModal();
    if (this.setup.party || this.snapshot?.self.onShift || adBreakActive()) return;
    this.shiftFresh = 0;
    this.shiftGold = 0;
    this.shiftCoins = 0;
    midgameThen("nextShift", () => {
      if (!this.disposed && !this.snapshot?.self.onShift) this.link?.send({ t: "startShift" });
    });
  }

  private runCommand(command: Action): void {
    const hud = this.hud;
    if (!hud) return;
    if (command === "mute") {
      this.setMuted(!this.audio.playerMuted);
    } else if (command === "camera") {
      if (this.scene) this.setView(nextView(this.scene.camera.view));
    } else if (command === "guideArrow") {
      this.setGuideArrow(!this.arrow.shown);
    } else if (command === "menu") {
      if (hud.modalOpen) hud.closeModal();
      else
        hud.showMenu({
          resume: () => hud.closeModal(),
          exit: () => this.callbacks.exit(),
          settings: () => this.settings(),
          setView: (view) => this.setView(view),
          setGuideArrow: (shown) => this.setGuideArrow(shown),
          setMuted: (muted) => this.setMuted(muted),
        });
    } else if (command === "startShift") {
      if (!this.snapshot?.self.onShift) this.startShift();
    } else if (command === "useItem") {
      if (this.snapshot?.self.item && !hud.modalOpen) this.link?.send({ t: "useItem" });
    }
  }

  private settings(): MenuSettings {
    return {
      view: this.scene?.camera.view ?? loadView(),
      guideArrow: this.arrow.shown,
      muted: this.audio.playerMuted,
    };
  }

  private setView(view: CameraView): void {
    if (!this.scene) return;
    this.scene.camera.view = view;
    saveView(view);
    this.hud?.flashNotice(`Camera: ${VIEW_LABELS[view]}`);
    this.hud?.syncMenu(this.settings());
  }

  private setGuideArrow(shown: boolean): void {
    this.arrow.shown = shown;
    saveGuideArrow(shown);
    this.hud?.flashNotice(`Guide arrow: ${shown ? "on" : "off"}`);
    this.hud?.syncMenu(this.settings());
  }

  private setMuted(muted: boolean): void {
    this.hud?.toast(this.audio.setPlayerMuted(muted));
    this.hud?.syncMenu(this.settings());
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.time += dt;

    this.sampler.update(this.controls.poll());
    const commands = this.controls.takeCommands();
    if (!adBreakActive()) for (const command of commands) this.runCommand(command);
    this.syncGameplay();
    this.runCountdown(now);
    this.stepPrediction(dt, this.countingDown(now));
    this.render(now, dt);
  };

  private syncGameplay(): void {
    const playing = inGameplay({
      connection: this.status.kind,
      drivable: Boolean(this.predictor),
      onShift: this.snapshot?.self.onShift ?? false,
      paused: this.hud?.modalOpen ?? false,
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

  private stepPrediction(dt: number, locked: boolean): void {
    const predictor = this.predictor;
    if (!predictor || this.status.kind !== "open") {
      this.accumulator = 0;
      return;
    }
    this.accumulator = Math.min(this.accumulator + dt, TICK_DT * MAX_STEPS_PER_FRAME);
    while (this.accumulator >= TICK_DT) {
      this.accumulator -= TICK_DT;
      const held =
        locked || this.hud?.modalOpen || adBreakActive() || this.show?.inputLocked(this.time);
      const input = held
        ? { ...this.sampler.sample(), throttle: 0, steer: 0 }
        : this.sampler.sample();
      this.seq += 1;
      const before = speedOf(predictor.state);
      const step = predictor.applyInput(this.seq, input);
      this.feel?.wall(step.hitWall, before, predictor.state, this.time, this.selfNet);
      this.link?.send({ t: "input", seq: this.seq, ...input });
      this.lastInput = input;
      if (!this.setup.party) this.reportFirstDrive(input.throttle);
    }
    predictor.decayOffset(dt);
  }

  private reportFirstDrive(throttle: number): void {
    const onShift = this.snapshot?.self.onShift ?? false;
    const ms = firstDrive.observe(throttle, onShift, performance.now());
    if (ms !== undefined) postFirstDrive(this.session.token, ms).catch(() => undefined);
  }

  private render(now: number, dt: number): void {
    const { scene, feel, hud, minimap, city, ownCab, world } = this;
    if (!scene || !feel || !hud || !minimap || !city || !ownCab || !world) return;
    const { stage, camera, worldView } = scene;
    const self = this.snapshot?.self;
    const snapshot = this.snapshot;

    const renderTime = now - INTERPOLATION_DELAY_MS;
    const remotes = this.cabBuffer.sample(renderTime);
    const traffic = this.trafficBuffer.sample(renderTime);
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
    ownRig.root.visible = Boolean(this.predictor);
    const state = this.predictor?.state;
    const braking = this.lastInput.handbrake || (this.lastInput.throttle < 0 && forward > 0.5);
    ownCab.place(
      pose,
      dt,
      {
        forward,
        steer: this.lastInput.steer,
        braking,
        reversing: this.lastInput.throttle < 0 && forward < -0.5,
        airborne: state?.airborne ?? false,
        drifting: state?.drifting ?? false,
      },
      worldView.spinAngle(ownEffects, this.time),
      ownEffects.includes("doubleDecker") ? DOUBLE_DECKER_SCALE : 1,
    );
    const own: CabPose | undefined = this.predictor
      ? {
          ...pose,
          net: this.selfNet,
          vx: this.predictor.state.vx,
          vy: this.predictor.state.vy,
          tier: ownCab.tier,
          effects: ownEffects,
          car: this.loadout.car,
          driver: this.loadout.driver,
          look: ownCab.look,
          braking,
          frame: ownRig.body.matrixWorld,
        }
      : undefined;
    const jumping = this.animateJumpers();
    ownRig.seat(this.riders.seated(this.selfNet, Boolean(snapshot?.self.fare), jumping.hidden));
    stampCustomers(this.marked, snapshot?.customers ?? [], city.landmarks, this.passport);
    worldView.update({
      eye: stage.camera.position,
      time: this.time,
      dt,
      own,
      remotes: [...remotes.values()].map((cab) => ({
        ...cab,
        vip: cab.vip,
        passenger: this.riders.seated(cab.net, cab.hasFare, jumping.hidden),
      })),
      traffic,
      customers: snapshot?.customers ?? [],
      stampCustomers: this.marked,
      carrying: Boolean(snapshot?.self.fare),
      hiddenCustomers: jumping.hidden,
      jumpers: jumping.figures,
      parcels: snapshot?.parcels ?? [],
      slicks: snapshot?.slicks ?? [],
      pigeons: snapshot?.pigeons ?? [],
    });
    const smashers = smashersFrom(
      own && { ...own, z: this.predictor?.state.z ?? pose.z },
      remotes.values(),
      traffic,
      world.groundHeight.bind(world),
    );
    this.scene?.words.focus(pose.x, pose.y);
    this.syncProps(smashers, stage.camera.position);
    this.wordBumps(smashers);
    const ownCar = this.predictor && self?.onShift ? this.predictor.state : undefined;
    this.coinRun?.predict(
      ownCar && this.spec && { ...ownCar, radius: this.spec.radius },
      this.time,
    );
    this.coinRun?.draw(this.time);
    this.smash?.update(this.time, dt, smashers, stage.camera.position);

    const speed = this.predictor ? speedOf(this.predictor.state) : 0;
    const position: Vec2 = [pose.x, pose.y];
    const fogged = ownEffects.includes("fog");
    const turbo = ownEffects.includes("turbo");
    const waiting = self?.fare
      ? []
      : unheldCustomers(snapshot?.customers ?? [], this.poachHolds, this.time);
    const hailing = nearestCustomer(position, waiting);
    const guidance =
      self && this.navigator.update(this.time, position, self, city.landmarks, this.dropoffs);
    const destination = guidance?.target;
    const mode = this.hudMode(self);
    const aim = guidance && this.predictor && !fogged && mode.guides ? guidance.aim : undefined;
    this.showRoute(
      guidance?.route && aim ? guidance.along : undefined,
      pose.z,
      Boolean(self?.fare),
    );
    const fx = feel.update(
      pose,
      {
        speed,
        topSpeed: this.spec?.maxSpeed ?? 0,
        drifting: state?.drifting ?? false,
        handbrake: this.lastInput.handbrake,
        airborne: state?.airborne ?? false,
        airTime: state?.airTime ?? 0,
        dashCooldown: state?.dashCooldown ?? 0,
        turbo,
      },
      dt,
      this.time,
      this.selfNet,
    );
    this.drive.speed = speed;
    this.drive.forward = forward;
    this.drive.lateral = ownRig.lateral;
    camera.update(ownRig.root, pose, this.drive, dt, this.predictor?.state.airborne ?? false);
    if (this.predictor) this.show?.camera(stage.camera, pose, this.time);
    camera.settle();
    worldView.particles.update(dt, stage.camera.position);
    this.arrow.update(
      pose.x,
      pose.y,
      pose.z,
      aim && bearingTo(position, aim),
      this.time,
      dt,
      stage.camera.position,
      camera.seated ? pose.heading : undefined,
    );
    if (destination) {
      const [x, y] = destination.position;
      this.beacon.show(x, y, world.groundHeight(x, y), destination.landmark.name);
    } else {
      this.beacon.hide();
    }
    this.beacon.animate(this.time);
    this.showPickupRing(position, hailing, world);
    this.scene?.cityView.animate(this.time, stage.camera.position);
    this.fauna?.update(this.time, own, stage.camera.position, worldView.carThreats);
    scene.effects.update(pose, fx, dt, stage.camera, stage.canvas.clientHeight);
    this.scene?.words.update(this.time, stage.camera);

    stage.focus(ownRig.root.position);
    stage.render();

    this.tags.update(this.tagStates(remotes, stage));
    this.popups.update(this.time, {
      camera: stage.camera,
      width: stage.canvas.clientWidth,
      height: stage.canvas.clientHeight,
    });
    this.pointCrown(stage, hud, pose, mode.guides);
    this.anchorBursts(stage, hud, pose);
    this.show?.overlay(
      this.time,
      { camera: stage.camera, width: stage.canvas.clientWidth, height: stage.canvas.clientHeight },
      this.predictor ? pose : undefined,
      hailing && {
        id: hailing.id,
        x: hailing.x,
        y: hailing.y,
        z: world.groundHeight(hailing.x, hailing.y),
      },
    );
    this.audio.sound.drive({
      speedRatio: this.spec ? speed / this.spec.maxSpeed : 0,
      throttle: this.predictor ? this.lastInput.throttle : 0,
      drifting: state?.drifting ?? false,
      airborne: state?.airborne ?? false,
    });
    this.audio.sound.tick();
    this.updateHud(hud, dt, speed, destination?.landmark, self, fogged, fx, waiting.length);
    minimap.draw({
      position,
      heading: pose.heading,
      customers: waiting,
      stampCustomers: this.marked,
      parcels: snapshot?.parcels ?? [],
      destination: destination?.position,
      route: guidance?.route && aim ? remainingRoute(guidance.route, guidance.along) : [],
      cabs: [...remotes.values()],
      crown:
        snapshot?.crown && snapshot.crown.net !== this.selfNet
          ? [snapshot.crown.x, snapshot.crown.y]
          : undefined,
    });
  }

  private syncProps(smashers: readonly SmashingCab[], listener: Vector3): void {
    const { props, scene } = this;
    if (!props || !scene) return;
    const { cityView, worldView } = scene;
    const { hidden, shown } = props.changes();
    for (const index of shown) cityView.setPropBroken(index, false);
    for (const index of hidden) {
      cityView.setPropBroken(index, true);
      const slot = this.adSlotOf(index);
      if (slot) {
        if (!this.quietProps) this.smash?.shatterSlot(slot, smashers, this.time, listener);
        continue;
      }
      const at = cityView.propPositions.get(index);
      if (at && !this.quietProps) {
        worldView.particles.burst(at.x, at.y + 0.6, at.z, 26, DEBRIS, 7, 1.1);
        scene.effects.debrisPuff(at.x, at.y + 0.3, at.z);
        scene.camera.kick(0, SMASH_SHAKE);
        this.wordAtProp(index, at.x, -at.z, at.y, smashers);
      }
    }
    this.quietProps = false;
  }

  private adSlotOf(index: number): AdSlot | undefined {
    const slotId = propAdSlot(index);
    return slotId === undefined ? undefined : this.adSlots.get(slotId);
  }

  private wordAtProp(
    index: number,
    x: number,
    y: number,
    z: number,
    smashers: readonly SmashingCab[],
  ): void {
    const culprit = nearestSmasher(smashers, x, y, PROP_CULPRIT_RANGE);
    const kind = this.city?.props[index]?.kind;
    if (!culprit || !kind) return;
    this.scene?.words.hit(
      { kind: propHitKind(kind), seed: index, source: culprit.source, own: culprit.own, x, y, z },
      this.time,
    );
  }

  private wordBumps(smashers: readonly SmashingCab[]): void {
    for (const bump of this.bumps.update(smashers, this.bumpHits)) {
      this.scene?.words.hit({ ...bump, kind: "bump" }, this.time);
    }
  }

  private wordAtCab(net: number, kind: HitKind, source: number): void {
    const cab = net === this.selfNet ? this.predictor?.state : this.remotes.get(net);
    if (!cab) return;
    this.scene?.words.hit(
      { kind, seed: net, source, own: net === this.selfNet, x: cab.x, y: cab.y, z: cab.z },
      this.time,
    );
  }

  private animateJumpers(): { figures: JumperPose[]; hidden: Set<number> } {
    this.jumpers = this.jumpers.filter(
      (jumper) => this.time - jumper.started < jumper.seconds + jumper.linger,
    );
    const hidden = new Set(this.jumpers.map((jumper) => jumper.customerId));
    const figures = this.jumpers.flatMap((jumper): JumperPose[] => {
      const target = jumper.to();
      if (!target) return [];
      const t = Math.min(1, (this.time - jumper.started) / jumper.seconds);
      const [fromX, fromY] = jumper.from;
      return [
        {
          id: jumper.customerId,
          ...riderArc(jumper.from, target, t, jumper.height, jumper.transfer),
          yaw: Math.atan2(target[1] - fromY, target[0] - fromX),
          mood: t < 1 ? "leap" : "cheer",
          tint: jumper.tint,
        },
      ];
    });
    return { figures, hidden };
  }

  private tagStates(remotes: ReadonlyMap<number, RemoteCab>, stage: Stage): TagState[] {
    const camera = stage.camera;
    const width = stage.canvas.clientWidth;
    const height = stage.canvas.clientHeight;
    const crownNet = this.snapshot?.crown?.net;
    const states: TagState[] = [];
    for (const cab of remotes.values()) {
      toScene(cab.x, cab.y, cab.z + TAG_HEIGHT, this.projected);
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
      states.push({
        net: cab.net,
        name: cab.name,
        bot: cab.bot,
        crown: cab.net === crownNet,
        tier: cab.tier,
        x: ((this.projected.x + 1) / 2) * width,
        y: ((1 - this.projected.y) / 2) * height,
        opacity,
        scale: tagScale(distance),
      });
    }
    return states;
  }

  private pointCrown(stage: Stage, hud: Hud, pose: Pose, shown: boolean): void {
    const crown = this.snapshot?.crown;
    if (!shown || !crown || crown.net === this.selfNet || !this.world) {
      hud.pointCrown(undefined, 0, 0, 0);
      return;
    }
    const cab = this.remotes.get(crown.net);
    const x = cab?.x ?? crown.x;
    const y = cab?.y ?? crown.y;
    const z = cab?.z ?? this.world.groundHeight(x, y);
    toScene(x, y, z + TAG_HEIGHT, this.projected);
    this.projected.applyMatrix4(stage.camera.matrixWorldInverse);
    const behind = this.projected.z > 0;
    this.projected.applyMatrix4(stage.camera.projectionMatrix);
    const pointer: EdgePointer = edgePointer(this.projected.x, this.projected.y, behind);
    hud.pointCrown(
      pointer,
      Math.hypot(x - pose.x, y - pose.y),
      stage.canvas.clientWidth,
      stage.canvas.clientHeight,
    );
  }

  private showPickupRing(
    [cx, cy]: Vec2,
    customer: CustomerView | undefined,
    world: CollisionWorld,
  ): void {
    if (!customer || Math.hypot(customer.x - cx, customer.y - cy) > CLOSE_RANGE) {
      this.pickupRing.hide();
      return;
    }
    this.pickupRing.show(
      customer.x,
      customer.y,
      world.groundHeight(customer.x, customer.y),
      this.time,
    );
  }

  private anchorBursts(stage: Stage, hud: Hud, pose: Pose): void {
    toScene(pose.x, pose.y, pose.z + BURST_HEIGHT, this.projected);
    this.projected.project(stage.camera);
    hud.anchor(
      ((this.projected.x + 1) / 2) * stage.canvas.clientWidth,
      ((1 - this.projected.y) / 2) * stage.canvas.clientHeight,
    );
  }

  private showRoute(along: number | undefined, z: number, carrying: boolean): void {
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
    ribbon.update(this.time, along, carrying);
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

  private updateHud(
    hud: Hud,
    dt: number,
    speed: number,
    destination: Landmark | undefined,
    self: SelfState | undefined,
    fogged: boolean,
    fx: CabFx,
    waiting: number,
  ): void {
    const fare = self?.fare;
    if (!fare) {
      this.passengerColor = undefined;
      this.passengerName = undefined;
    }
    const nitro = this.predictor
      ? this.nitroGauge.update(this.predictor.state.nitro, dt)
      : undefined;
    const party = this.setup.party;
    const partyRows = party?.board();
    const standing = partyRows && partyRank(partyRows);
    const mode = this.hudMode(self);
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
      mission: missionCard(self?.mission),
      rank: standing?.rank ?? self?.rank ?? 0,
      ranked: standing?.ranked ?? self?.ranked ?? 0,
      fare: fare
        ? {
            timeLeft: fare.timeLeft,
            timeLimit: fare.timeLimit,
            rating: ratingLabel(ratingWindow(fare.timeLeft, fare.timeLimit)),
            passenger: fare.passenger,
            label: passengerLabel(fare.passenger),
            readout: fareReadout(fare, formatMoney),
          }
        : undefined,
      objective:
        mode.objective ??
        objective({
          onShift: mode.onShift,
          destination: fare ? (destination?.name ?? "the destination") : undefined,
          waiting,
        }),
      passengerColor: this.passengerColor,
      passengerName: this.passengerName,
      item: self?.item ?? null,
      board:
        partyRows ??
        boardRows(this.snapshot?.board ?? [], this.roster, this.selfNet, this.snapshot?.crown?.net),
      boardShown: mode.guides,
      fogged,
      boost: fx.boost,
      speedLines: fx.speedLines,
    });
    hud.setPrompt(
      !this.setup.party && this.predictor && self && !self.onShift && !hud.modalOpen
        ? isTouchMode()
          ? "Tap to start your next shift"
          : "Press Enter to start your next shift"
        : undefined,
    );
    hud.setBanner(this.bannerText());
    this.touch?.setItem(self?.item ?? null);
    this.touch?.setDashReady(nitro ? nitro.ready : true);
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
