import {
  LIVE_EVENTS,
  LIVE_EVENT_CONFIG,
  pickLiveEventKind,
  pickTourSiteRoutes,
  resolveEventSites,
  resolvePolicePrecinct,
  resolveTourHubs,
  scaleLiveEvent,
  type BusPortalView,
  type CityData,
  type EventSite,
  type FugitiveView,
  type HotPotatoCarrierView,
  type LiveEventKind,
  type LiveEventPhase,
  type LiveEventScalePlan,
  type LiveEventView,
  type SirenPickupView,
  type TourBusLoadView,
  type Vec2,
} from "@taxiworld/shared";

interface SirenSlot {
  id: number;
  x: number;
  y: number;
  respawnAt: number;
}

export interface LiveEventState {
  kind: LiveEventKind;
  phase: LiveEventPhase;
  landmark: number;
  position: Vec2;
  sites: EventSite[];
  precinct: number | null;
  tourHubs: EventSite[];
  tourRoutesBySite: Map<number, number[]>;
  plan: LiveEventScalePlan;
  startedAt: number;
  phaseEndsAt: number;
  refilled: boolean;
  nextTouristRefillAt: number;
  sirenSlots: SirenSlot[];
  busPortals: BusPortalView[];
}

export type LiveEventStepOutcome =
  | {
      kind: "started";
      event: LiveEventKind;
      landmark: number;
      position: Vec2;
      sites: EventSite[];
      precinct: number | null;
      tourHubs: EventSite[];
      plan: LiveEventScalePlan;
    }
  | {
      kind: "refill";
      event: LiveEventKind;
      sites: EventSite[];
      plan: LiveEventScalePlan;
    }
  | { kind: "ended"; event: LiveEventKind };

export interface LiveEventViewExtras {
  fugitives?: FugitiveView[];
  hotPotatoes?: HotPotatoCarrierView[];
  tourBuses?: TourBusLoadView[];
  activePoliceCount?: number;
}

export class LiveEventDirector {
  private state: LiveEventState | null = null;
  private nextAt: number;
  private firedThisWave = false;
  private lastKind: LiveEventKind | null = null;
  private nextSirenId = 1;
  private nextPortalId = 1;

  constructor(
    private readonly city: {
      data: Pick<CityData, "landmarks" | "busStops">;
      dropoffs: readonly (Vec2 | null)[];
      hotspots: readonly string[];
      stops?: readonly Vec2[];
    },
    private readonly enabled: boolean,
    private readonly random: () => number,
    private readonly startAtSeconds: number = LIVE_EVENT_CONFIG.startAtSeconds,
  ) {
    this.nextAt = this.startAtSeconds;
  }

  reset(now: number): void {
    this.state = null;
    this.firedThisWave = false;
    this.nextAt = now + this.startAtSeconds;
  }

  isBusy(): boolean {
    return this.state !== null;
  }

  activeState(): Readonly<LiveEventState> | null {
    return this.state;
  }

  precinctLandmark(): number | null {
    return this.state?.precinct ?? null;
  }

  sites(): readonly EventSite[] {
    return this.state ? this.state.sites : [];
  }

  tourHubs(): readonly EventSite[] {
    return this.state?.phase === "active" ? this.state.tourHubs : [];
  }

  tourDestinationsForSite(siteLandmark: number): readonly number[] {
    return this.state?.tourRoutesBySite.get(siteLandmark) ?? [];
  }

  botTourBusCap(botCount: number): number {
    if (botCount <= 0) return 0;
    return Math.max(
      1,
      Math.min(
        LIVE_EVENT_CONFIG.botTourBusMax,
        Math.ceil(botCount * LIVE_EVENT_CONFIG.botTourBusCapShare),
      ),
    );
  }

  maxPoliceCabs(): number {
    return this.state?.plan.maxPoliceCabs ?? 0;
  }

  botRobberCap(): number {
    if (!this.state) return 0;
    const total = this.state.sites.length * this.state.plan.countPerSite;
    return Math.max(1, Math.ceil(total * LIVE_EVENT_CONFIG.botRoleCapShare));
  }

  botPoliceCap(): number {
    if (!this.state) return 0;
    return Math.max(
      1,
      Math.ceil(this.state.plan.maxPoliceCabs * LIVE_EVENT_CONFIG.botRoleCapShare),
    );
  }

  sirens(now = Infinity, activePoliceCount = 0): SirenPickupView[] {
    if (!this.state || this.state.phase !== "active" || this.state.sirenSlots.length === 0) {
      return [];
    }
    if (now >= this.state.phaseEndsAt) return [];
    if (this.state.plan.maxPoliceCabs > 0 && activePoliceCount >= this.state.plan.maxPoliceCabs) {
      return [];
    }
    return this.state.sirenSlots
      .filter((slot) => now >= slot.respawnAt)
      .map(({ id, x, y }) => ({ id, x, y }));
  }

  busPortals(now = 0): readonly BusPortalView[] {
    if (!this.state || this.state.phase !== "active" || now >= this.state.phaseEndsAt) {
      return [];
    }
    return this.state.busPortals;
  }

  busPortalNear(
    x: number,
    y: number,
    now: number,
    radius = LIVE_EVENT_CONFIG.tourBusPortalRadius,
  ): BusPortalView | null {
    const portals = this.busPortals(now);
    for (const portal of portals) {
      if (Math.hypot(portal.x - x, portal.y - y) <= radius) return portal;
    }
    return null;
  }

  botsCanGrabEventVips(now: number): boolean {
    if (
      !this.state ||
      LIVE_EVENTS[this.state.kind].category !== "vipGathering" ||
      this.state.phase !== "active"
    ) {
      return false;
    }
    return now - this.state.startedAt >= LIVE_EVENT_CONFIG.botEventVipDelaySeconds;
  }

  botsCanGrabRobbers(now: number): boolean {
    if (!this.state || this.state.kind !== "museumHeist" || this.state.phase !== "active") {
      return false;
    }
    return now - this.state.startedAt >= LIVE_EVENT_CONFIG.botRobberDelaySeconds;
  }

  botsCanGrabHotPotato(now: number): boolean {
    if (!this.state || this.state.kind !== "hotPotato" || this.state.phase !== "active") {
      return false;
    }
    return now - this.state.startedAt >= LIVE_EVENT_CONFIG.botHotPotatoDelaySeconds;
  }

  botsCanGrabTourists(now: number): boolean {
    if (!this.state || this.state.kind !== "touristFlood" || this.state.phase !== "active") {
      return false;
    }
    return now - this.state.startedAt >= LIVE_EVENT_CONFIG.botTouristDelaySeconds;
  }

  private durationFor(category: (typeof LIVE_EVENTS)[LiveEventKind]["category"]): number {
    if (category === "heist") return LIVE_EVENT_CONFIG.heistDurationSeconds;
    if (category === "hotPotato") return LIVE_EVENT_CONFIG.hotPotatoDurationSeconds;
    if (category === "touristFlood") return LIVE_EVENT_CONFIG.touristFloodDurationSeconds;
    return LIVE_EVENT_CONFIG.vipDurationSeconds;
  }

  private desiredSiteCount(kind: LiveEventKind, planned: number): number {
    if (LIVE_EVENTS[kind].category !== "hotPotato") return planned;
    const validLandmarks = this.city.dropoffs.filter((point) => point !== null).length;
    return Math.max(1, Math.min(planned, validLandmarks - 1));
  }

  forceStart(
    kind: LiveEventKind,
    now: number,
    stops: readonly Vec2[] = [],
    cabCount = 1,
  ): LiveEventStepOutcome | null {
    const plan = scaleLiveEvent(kind, cabCount);
    const spec = LIVE_EVENTS[kind];
    const tourHubs =
      spec.category === "touristFlood"
        ? resolveTourHubs(this.city, plan.tourHubCount, this.random)
        : [];
    const sites =
      spec.category === "touristFlood"
        ? tourHubs
        : resolveEventSites(
            this.city,
            kind,
            this.desiredSiteCount(kind, plan.siteCount),
            this.random,
          );
    const primary = sites[0];
    if (!primary) return null;
    const precinct =
      spec.category === "heist"
        ? (resolvePolicePrecinct(this.city, primary.landmark)?.landmark ?? null)
        : null;
    const tourRoutesBySite =
      spec.category === "touristFlood"
        ? pickTourSiteRoutes(tourHubs, this.random)
        : new Map<number, number[]>();
    const duration = this.durationFor(spec.category);
    const sirenSlots =
      spec.category === "heist" ? this.placeSirens(sites, plan.sirenCount, stops) : [];
    const busPortals =
      spec.category === "touristFlood"
        ? this.placeBusPortals(plan.busPortalCount, stops, sites)
        : [];
    this.lastKind = kind;
    this.firedThisWave = true;
    this.state = {
      kind,
      phase: "active",
      landmark: primary.landmark,
      position: primary.position,
      sites,
      precinct,
      tourHubs,
      tourRoutesBySite,
      plan,
      startedAt: now,
      phaseEndsAt: now + duration,
      refilled: false,
      nextTouristRefillAt:
        spec.category === "touristFlood"
          ? now + LIVE_EVENT_CONFIG.touristRefillIntervalSeconds
          : Infinity,
      sirenSlots,
      busPortals,
    };
    return {
      kind: "started",
      event: kind,
      landmark: primary.landmark,
      position: primary.position,
      sites,
      precinct,
      tourHubs,
      plan,
    };
  }

  step(
    now: number,
    orbBusy: boolean,
    stops: readonly Vec2[],
    hasActiveChase = false,
    cabCount = 1,
  ): LiveEventStepOutcome | null {
    if (!this.enabled) return null;
    if (!this.state) {
      if (this.firedThisWave || now < this.nextAt) return null;
      if (orbBusy) {
        this.nextAt = Math.max(this.nextAt, now + LIVE_EVENT_CONFIG.orbStaggerGapSeconds);
        return null;
      }
      const kind = pickLiveEventKind(this.random(), this.lastKind);
      const plan = scaleLiveEvent(kind, cabCount);
      const spec = LIVE_EVENTS[kind];
      const tourHubs =
        spec.category === "touristFlood"
          ? resolveTourHubs(this.city, plan.tourHubCount, this.random)
          : [];
      const sites =
        spec.category === "touristFlood"
          ? tourHubs
          : resolveEventSites(
              this.city,
              kind,
              this.desiredSiteCount(kind, plan.siteCount),
              this.random,
            );
      const primary = sites[0];
      if (!primary) {
        this.firedThisWave = true;
        return null;
      }
      const precinct =
        spec.category === "heist"
          ? (resolvePolicePrecinct(this.city, primary.landmark)?.landmark ?? null)
          : null;
      const tourRoutesBySite =
        spec.category === "touristFlood"
          ? pickTourSiteRoutes(tourHubs, this.random)
          : new Map<number, number[]>();
      this.lastKind = kind;
      this.firedThisWave = true;
      this.state = {
        kind,
        phase: "telegraph",
        landmark: primary.landmark,
        position: primary.position,
        sites,
        precinct,
        tourHubs,
        tourRoutesBySite,
        plan,
        startedAt: now,
        phaseEndsAt: now + LIVE_EVENT_CONFIG.telegraphSeconds,
        refilled: false,
        nextTouristRefillAt: Infinity,
        sirenSlots: [],
        busPortals: [],
      };
      return null;
    }

    if (this.state.phase === "active" && now < this.state.phaseEndsAt) {
      const category = LIVE_EVENTS[this.state.kind].category;
      if (category === "touristFlood") {
        if (now >= this.state.nextTouristRefillAt) {
          this.state.nextTouristRefillAt = now + LIVE_EVENT_CONFIG.touristRefillIntervalSeconds;
          return {
            kind: "refill",
            event: this.state.kind,
            sites: this.state.sites,
            plan: this.state.plan,
          };
        }
        return null;
      }
      if (!this.state.refilled) {
        const elapsed = now - this.state.startedAt;
        if (category === "vipGathering" && elapsed >= LIVE_EVENT_CONFIG.vipRefillAfterSeconds) {
          this.state.refilled = true;
          return {
            kind: "refill",
            event: this.state.kind,
            sites: this.state.sites,
            plan: this.state.plan,
          };
        }
      }
      return null;
    }

    if (now < this.state.phaseEndsAt) return null;

    if (this.state.phase === "telegraph") {
      const spec = LIVE_EVENTS[this.state.kind];
      const duration = this.durationFor(spec.category);
      this.state.phase = "active";
      this.state.startedAt = now;
      this.state.phaseEndsAt = now + duration;
      if (spec.category === "heist") {
        this.state.sirenSlots = this.placeSirens(
          this.state.sites,
          this.state.plan.sirenCount,
          stops,
        );
      } else if (spec.category === "touristFlood") {
        this.state.nextTouristRefillAt = now + LIVE_EVENT_CONFIG.touristRefillIntervalSeconds;
        this.state.busPortals = this.placeBusPortals(
          this.state.plan.busPortalCount,
          stops,
          this.state.sites,
        );
      }
      return {
        kind: "started",
        event: this.state.kind,
        landmark: this.state.landmark,
        position: this.state.position,
        sites: this.state.sites,
        precinct: this.state.precinct,
        tourHubs: this.state.tourHubs,
        plan: this.state.plan,
      };
    }

    // Active pickup window elapsed: drop remaining street sirens & bus portals; keep state alive while chase/tour runs.
    if (
      (this.state.kind === "museumHeist" ||
        this.state.kind === "hotPotato" ||
        this.state.kind === "touristFlood") &&
      hasActiveChase
    ) {
      if (this.state.sirenSlots.length > 0) this.state.sirenSlots = [];
      if (this.state.busPortals.length > 0) this.state.busPortals = [];
      return null;
    }

    const ended = this.state.kind;
    this.state = null;
    return { kind: "ended", event: ended };
  }

  relocateSirens(stops: readonly Vec2[], avoid: readonly Vec2[]): void {
    if (
      !this.state ||
      this.state.phase !== "active" ||
      LIVE_EVENTS[this.state.kind].category !== "heist"
    ) {
      return;
    }
    this.state.sirenSlots = this.placeSirens(
      this.state.sites,
      this.state.plan.sirenCount,
      stops,
      avoid,
    );
  }

  takeSirenNear(
    x: number,
    y: number,
    now = 0,
    radius = LIVE_EVENT_CONFIG.sirenPickupRadius,
  ): SirenPickupView | null {
    if (!this.state || this.state.phase !== "active" || this.state.sirenSlots.length === 0) {
      return null;
    }
    if (now >= this.state.phaseEndsAt) return null;
    const slot = this.state.sirenSlots.find(
      (candidate) =>
        now >= candidate.respawnAt && Math.hypot(candidate.x - x, candidate.y - y) <= radius,
    );
    if (!slot) return null;
    const picked: SirenPickupView = { id: slot.id, x: slot.x, y: slot.y };
    slot.id = this.nextSirenId++;
    slot.respawnAt = now + LIVE_EVENT_CONFIG.sirenRespawnSeconds;
    return picked;
  }

  view(now: number, extras: LiveEventViewExtras = {}): LiveEventView | null {
    if (!this.state) return null;
    const remaining = Math.max(0, this.state.phaseEndsAt - now);
    const sirens = this.sirens(now, extras.activePoliceCount ?? 0);
    const fugitives = extras.fugitives ?? [];
    const hotPotatoes = extras.hotPotatoes ?? [];
    const sites = this.state.sites.length > 1 ? this.state.sites.map((s) => s.landmark) : [];
    const busPortals = this.busPortals(now);
    const tourHubs = this.state.tourHubs.map((h) => h.landmark);
    const tourBuses = extras.tourBuses ?? [];
    return {
      kind: this.state.kind,
      phase: this.state.phase,
      landmark: this.state.landmark,
      remaining,
      ...(sites.length > 0 && { sites }),
      ...(sirens.length > 0 && { sirens }),
      ...(fugitives.length > 0 && { fugitives }),
      ...(hotPotatoes.length > 0 && { hotPotatoes }),
      ...(busPortals.length > 0 && { busPortals: busPortals.map((p) => ({ ...p })) }),
      ...(tourHubs.length > 0 && { tourHubs }),
      ...(tourBuses.length > 0 && { tourBuses }),
    };
  }

  private placeSirens(
    sites: readonly EventSite[],
    totalCount: number,
    stops: readonly Vec2[],
    avoid: readonly Vec2[] = [],
  ): SirenSlot[] {
    if (sites.length === 0 || totalCount <= 0) return [];
    const clearOfAvoid = (point: Vec2) =>
      avoid.every((spot) => Math.hypot(spot[0] - point[0], spot[1] - point[1]) >= 20);

    const chosen: Vec2[] = [];
    for (let sIdx = 0; sIdx < sites.length; sIdx++) {
      const center = sites[sIdx]!.position;
      const sitesLeft = sites.length - sIdx;
      const targetForSite = Math.ceil((totalCount - chosen.length) / sitesLeft);
      if (targetForSite <= 0) break;

      const band = stops.filter((point) => {
        if (!clearOfAvoid(point)) return false;
        const d = Math.hypot(point[0] - center[0], point[1] - center[1]);
        return d >= LIVE_EVENT_CONFIG.sirenMinDistance && d <= LIVE_EVENT_CONFIG.sirenMaxDistance;
      });
      const bandSet = new Set(band);
      const nearestExtra = stops
        .filter((point) => clearOfAvoid(point) && !bandSet.has(point))
        .map((point) => ({
          point,
          dist: Math.hypot(point[0] - center[0], point[1] - center[1]),
        }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, targetForSite * 3)
        .map((entry) => entry.point);

      const sitePicked: Vec2[] = [];
      const pickFrom = (source: Vec2[]) => {
        const pool = [...source];
        while (sitePicked.length < targetForSite && pool.length > 0) {
          const idx = Math.floor(this.random() * pool.length);
          const candidate = pool.splice(idx, 1)[0]!;
          if (
            chosen.every(
              (other) => Math.hypot(other[0] - candidate[0], other[1] - candidate[1]) >= 18,
            ) &&
            sitePicked.every(
              (other) => Math.hypot(other[0] - candidate[0], other[1] - candidate[1]) >= 18,
            )
          ) {
            sitePicked.push(candidate);
          }
        }
      };
      pickFrom(band);
      if (sitePicked.length < targetForSite) pickFrom(nearestExtra);
      if (sitePicked.length === 0) {
        const offsets: Vec2[] = [
          [center[0] + 35, center[1]],
          [center[0] - 35, center[1]],
          [center[0], center[1] + 35],
          [center[0], center[1] - 35],
        ];
        sitePicked.push(...offsets.slice(0, targetForSite));
      }
      chosen.push(...sitePicked);
    }

    return chosen.map(([x, y]) => ({
      id: this.nextSirenId++,
      x,
      y,
      respawnAt: -Infinity,
    }));
  }

  private placeBusPortals(
    count: number,
    stops: readonly Vec2[],
    sites: readonly EventSite[],
  ): BusPortalView[] {
    if (count <= 0) return [];
    const busStops: Vec2[] = (this.city.data.busStops ?? []).map((stop) => stop.position);
    const primaryPool = busStops.length > 0 ? busStops : stops;
    const fallbackPool = primaryPool.length > 0 ? stops : sites.map((site) => site.position);

    const chosen: Vec2[] = [];
    const fillFrom = (source: readonly Vec2[], spacing: number) => {
      const pool = [...source];
      while (chosen.length < count && pool.length > 0) {
        const idx = Math.floor(this.random() * pool.length);
        const candidate = pool.splice(idx, 1)[0]!;
        if (
          chosen.every(
            (other) => Math.hypot(other[0] - candidate[0], other[1] - candidate[1]) >= spacing,
          )
        ) {
          chosen.push(candidate);
        }
      }
    };

    const fullSpacing = LIVE_EVENT_CONFIG.tourBusPortalMinSpacing;
    fillFrom(primaryPool, fullSpacing);
    if (chosen.length < count && fallbackPool !== primaryPool) {
      fillFrom(fallbackPool, fullSpacing);
    }
    if (chosen.length < count) {
      fillFrom(primaryPool, fullSpacing * 0.5);
      if (fallbackPool !== primaryPool) fillFrom(fallbackPool, fullSpacing * 0.5);
    }
    if (chosen.length < count) {
      fillFrom(primaryPool, 40);
      if (fallbackPool !== primaryPool) fillFrom(fallbackPool, 40);
    }
    if (chosen.length === 0 && sites.length > 0) {
      chosen.push([sites[0]!.position[0] + 20, sites[0]!.position[1]]);
    }

    return chosen.map(([x, y]) => ({
      id: this.nextPortalId++,
      x,
      y,
    }));
  }
}
