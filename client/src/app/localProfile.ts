import {
  CARS,
  CAR_IDS,
  COSMETICS,
  COSMETIC_IDS,
  EMPTY_PROGRESS,
  GUEST_NAME_PATTERN,
  HOT_SHIFT_CITY,
  HOT_SHIFT_MEDALS,
  HOT_SHIFT_MEDAL_IDS,
  LESSONS,
  LESSON_IDS,
  OFFENSIVE_NAME_ERROR,
  PASSPORT,
  PODIUM_BOOST,
  QUICK_CHAT_WHEEL_SIZE,
  RUSH_PASS_CHALLENGE_XP,
  RUSH_PASS_HOT_SHIFT_MEDAL_XP,
  RUSH_PASS_MAX_TIER,
  RUSH_PASS_TIERS,
  SCHOOL,
  SCHOOL_STAR_REP,
  STREAK_REWARDS,
  WALLET,
  WHEEL_MAX_AD_SPINS,
  WHEEL_SLICES,
  activeChallenges,
  advanceGoal,
  currentRushSeason,
  dayKey,
  defaultPersona,
  encodePersona,
  fitsCar,
  formatUnlockError,
  hotShiftMedalCoins,
  hotShiftNewlyEarnedMedals,
  hotShiftNextMedal,
  isCar,
  isCosmeticId,
  isLessonId,
  isOffensiveName,
  isPartSlot,
  isPossibleScore,
  isQuickChatId,
  isShopItemId,
  maxGrade,
  periodEnd,
  periodKey,
  personaSchema,
  pickWheelSlice,
  plateError,
  quickChatWheelSchema,
  randomName,
  resolveStreakState,
  rushPassProgress,
  sanitisePersona,
  sanitiseQuickChatWheel,
  shopPrice,
  starsFor,
  unlockStatus,
  type AdBonusResponse,
  type AdCoinBoostResponse,
  type AdPerksState,
  type AdTestDriveResponse,
  type AuthResponse,
  type CarId,
  type ChallengeBoard,
  type ChallengePeriod,
  type ChallengesResponse,
  type CityId,
  type CosmeticId,
  type GameEvent,
  type HotShiftMedalId,
  type HotShiftStatus,
  type ItemId,
  type LessonResultResponse,
  type LessonStars,
  type LicenceGrade,
  type OwnerProgress,
  type PartLoadout,
  type PartSlot,
  type PassportResponse,
  type PodiumBoostResponse,
  type PokiHelloProfile,
  type PokiShiftUpdate,
  type QuickChatId,
  type RushPassClaimResponse,
  type RushPassRewardResult,
  type RushPassState,
  type RushPassTrack,
  type SchoolState,
  type ShopItemId,
  type ShopState,
  type StampView,
  type StreakClaimResponse,
  type StreakRecord,
  type StreakRewardResult,
  type StreakState,
  type StyleKind,
  type StyleLoadout,
  type WheelReward,
  type WheelSpinMode,
  type WheelSpinResponse,
  type WheelState,
} from "@taxiworld/shared";
import { ApiError } from "./apiError.ts";

export const LOCAL_PROFILE_KEY = "taxiworld.profile.v1";

const MAX_REFS = 24;
const TEST_DRIVE_TTL_MS = PODIUM_BOOST.ttlSeconds * 1000;
const TEST_DRIVE_TTL_SECONDS = 600;
const EXCLUDED_WHEEL_COSMETICS = new Set<CosmeticId>(["bandOff", "spoilerDelete"]);
const PERIODS: readonly ChallengePeriod[] = ["day", "week"];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LocalRushPassSeason {
  xp: number;
  premiumUnlocked: boolean;
  claimedFree: number[];
  claimedPremium: number[];
}

export interface LocalHotShiftState {
  day: string;
  bestMoney: number;
  bestGrade: LicenceGrade | null;
  attempts: number;
  medals: HotShiftMedalId[];
}

export interface LocalProfileV1 {
  v: 1;
  id: string;
  name: string;
  wallet: number;
  owned: ShopItemId[];
  cosmetics: Record<CarId, StyleLoadout>;
  parts: Record<CarId, PartLoadout>;
  plate: string | null;
  persona: string;
  emoteWheel?: QuickChatId[] | null;
  progress: OwnerProgress;
  firstShiftClaimed: boolean;
  passport: Partial<Record<CityId, Record<string, boolean>>>;
  schoolStars: LessonStars;
  challenges: Record<string, Record<string, { progress: number; done: boolean }>>;
  wheel: { day: string; freeUsed: boolean; adSpins: number };
  streak: StreakRecord | null;
  rushPass: Record<string, LocalRushPassSeason>;
  hotShift: LocalHotShiftState | null;
  perks: {
    coinBoostShifts: number;
    testDrive: { car: CarId; expiresAt: number } | null;
    startItem: ItemId | null;
  };
  appliedShifts: string[];
  claimedBonuses: string[];
  pendingBonus: { ref: string; amount: number } | null;
}

export type UnequipTarget = { car: CarId; part: PartSlot } | { car: CarId; kind: StyleKind };

export interface LocalProfileDeps {
  storage?: StorageLike | null;
  now?: () => number;
  random?: () => number;
  uuid?: () => string;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function defaultUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

function perCar<T>(): Record<CarId, T> {
  return Object.fromEntries(CAR_IDS.map((car) => [car, {}])) as Record<CarId, T>;
}

function emptySchoolStars(): LessonStars {
  return Object.fromEntries(LESSON_IDS.map((id) => [id, 0])) as LessonStars;
}

function pushBounded(list: string[], entry: string): void {
  if (!list.includes(entry)) list.push(entry);
  if (list.length > MAX_REFS) list.splice(0, list.length - MAX_REFS);
}

/**
 * Client-side progression, garage, and economy store for Poki builds.
 * Persists a single compact JSON document under `taxiworld.profile.v1` so Poki Cloud Save syncs it.
 */
export class LocalProfileStore {
  private readonly storage: StorageLike | null;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly uuid: () => string;
  private cached: LocalProfileV1 | null = null;

  constructor(deps: LocalProfileDeps = {}) {
    this.storage = deps.storage !== undefined ? deps.storage : defaultStorage();
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? Math.random;
    this.uuid = deps.uuid ?? defaultUuid;
  }

  get id(): string {
    return this.profile().id;
  }

  get name(): string {
    return this.profile().name;
  }

  createGuest(requestedName: string): AuthResponse {
    const trimmed = requestedName.trim();
    if (!GUEST_NAME_PATTERN.test(trimmed)) {
      throw new ApiError(400, "Name must be 3-16 letters, digits or underscores");
    }
    if (isOffensiveName(trimmed)) {
      throw new ApiError(400, OFFENSIVE_NAME_ERROR);
    }
    const data = this.profile();
    data.name = trimmed;
    this.save(data);
    return {
      token: data.id,
      user: { id: data.id, username: data.name, guest: true },
    };
  }

  shopState(): ShopState {
    const data = this.profile();
    return {
      balance: data.wallet,
      owned: [...data.owned],
      cosmetics: structuredClone(data.cosmetics),
      parts: structuredClone(data.parts),
      plate: data.plate,
      persona: data.persona,
      emoteWheel: data.emoteWheel ? [...data.emoteWheel] : null,
      progress: this.computedProgress(data),
    };
  }

  buy(rawItem: string): ShopState {
    if (!isShopItemId(rawItem)) throw new ApiError(400, "Unknown item");
    if (shopPrice(rawItem) === 0) {
      throw new ApiError(400, isCar(rawItem) ? "That cab is free." : "That item is free.");
    }
    const data = this.profile();
    const owned = new Set(data.owned);
    if (owned.has(rawItem)) throw new ApiError(409, "You already own that");
    const progress = this.computedProgress(data);
    const status = unlockStatus(rawItem, progress, owned);
    if (!status.unlocked) throw new ApiError(403, formatUnlockError(status));
    const price = shopPrice(rawItem);
    if (data.wallet < price) throw new ApiError(402, "Not enough Cab Coins");
    data.wallet -= price;
    data.owned.push(rawItem);
    this.save(data);
    return this.shopState();
  }

  equip(rawItem: string, car: CarId | undefined): ShopState {
    if (!isCosmeticId(rawItem)) {
      throw new ApiError(400, "Unknown item");
    }
    if (!car) throw new ApiError(400, "Choose a car for this item");
    const part = isPartSlot(COSMETICS[rawItem].kind);
    if (part && !fitsCar(rawItem as CosmeticId, car)) {
      throw new ApiError(400, "That part doesn't fit this car");
    }
    const data = this.profile();
    if (shopPrice(rawItem) > 0 && !data.owned.includes(rawItem)) {
      throw new ApiError(403, "You don't own that");
    }
    if (part) {
      data.parts[car][COSMETICS[rawItem].kind as PartSlot] = rawItem;
    } else {
      data.cosmetics[car][COSMETICS[rawItem].kind as StyleKind] = rawItem;
    }
    this.save(data);
    return this.shopState();
  }

  unequip(target: UnequipTarget): ShopState {
    const data = this.profile();
    if ("kind" in target) delete data.cosmetics[target.car][target.kind];
    else delete data.parts[target.car][target.part];
    this.save(data);
    return this.shopState();
  }

  setPlate(plate: string): ShopState {
    const reason = plateError(plate);
    if (reason) throw new ApiError(400, reason);
    const data = this.profile();
    data.plate = plate;
    this.save(data);
    return this.shopState();
  }

  setPersona(personaText: string): ShopState {
    const parsed = personaSchema.safeParse(personaText);
    if (!parsed.success) throw new ApiError(400, "Send a persona");
    const data = this.profile();
    data.persona = encodePersona(sanitisePersona(parsed.data, new Set(data.owned)));
    this.save(data);
    return this.shopState();
  }

  setEmoteWheel(slots: readonly QuickChatId[]): ShopState {
    const parsed = quickChatWheelSchema.safeParse(slots);
    if (!parsed.success) throw new ApiError(400, "Send 8 emotes");
    const data = this.profile();
    data.emoteWheel = sanitiseQuickChatWheel(parsed.data, new Set(data.owned));
    this.save(data);
    return this.shopState();
  }

  challenges(): ChallengesResponse {
    const data = this.profile();
    const at = new Date(this.now());
    const board = (period: ChallengePeriod): ChallengeBoard => {
      const key = periodKey(period, at);
      const saved = data.challenges[key] ?? {};
      return {
        period,
        key,
        endsAt: periodEnd(period, at).toISOString(),
        goals: activeChallenges(period, at).map((goal) => ({
          ...goal,
          ...(saved[goal.id] ?? { progress: 0, done: false }),
        })),
      };
    };
    return { daily: board("day"), weekly: board("week") };
  }

  passport(
    city: CityId,
    landmarks: readonly { id: string; name: string }[],
    pageIds?: readonly string[],
  ): PassportResponse {
    const data = this.profile();
    const held = data.passport[city] ?? {};
    const pageSet = pageIds ? new Set(pageIds) : null;
    const eligible = pageSet ? landmarks.filter((l) => pageSet.has(l.id)) : landmarks;
    return {
      city,
      total: eligible.length,
      stamps: eligible.map((landmark) => ({
        landmark: landmark.id,
        name: landmark.name,
        gold: held[landmark.id] ?? null,
      })),
    };
  }

  school(): SchoolState {
    return { stars: { ...this.profile().schoolStars } };
  }

  recordSchoolResult(lessonId: string, score: number): LessonResultResponse {
    if (!isLessonId(lessonId)) throw new ApiError(400, "Unknown lesson");
    const lesson = LESSONS[lessonId];
    if (!isPossibleScore(lesson, score)) throw new ApiError(400, "Impossible score");
    const stars = starsFor(lesson, score);
    const data = this.profile();
    const previous = data.schoolStars[lesson.id] ?? 0;
    const newlyEarned = Math.max(0, stars - previous);
    let paid = 0;
    if (newlyEarned > 0) {
      data.schoolStars[lesson.id] = stars;
      paid = newlyEarned * SCHOOL.coinsPerStar;
      data.wallet += paid;
      data.progress.rep += newlyEarned * SCHOOL_STAR_REP;
      this.save(data);
    }
    return { stars: { ...data.schoolStars }, paid, coins: data.wallet };
  }

  wheel(): WheelState {
    const data = this.syncWheelDay(this.profile());
    return {
      freeAvailable: !data.wheel.freeUsed,
      adSpinsLeft: Math.max(0, WHEEL_MAX_AD_SPINS - data.wheel.adSpins),
      maxAdSpins: WHEEL_MAX_AD_SPINS,
      slices: WHEEL_SLICES,
    };
  }

  spinWheel(mode: WheelSpinMode): WheelSpinResponse {
    const data = this.syncWheelDay(this.profile());
    if (mode === "free") {
      if (data.wheel.freeUsed) throw new ApiError(409, "No spins left today");
      data.wheel.freeUsed = true;
    } else {
      if (data.wheel.adSpins >= WHEEL_MAX_AD_SPINS) throw new ApiError(409, "No spins left today");
      data.wheel.adSpins += 1;
    }

    const { index: sliceIndex, slice } = pickWheelSlice(this.random());
    let reward: WheelReward;
    if (slice.kind === "coins") {
      data.wallet += slice.amount;
      reward = { kind: "coins", amount: slice.amount, label: slice.label };
    } else if (slice.kind === "boost") {
      data.perks.coinBoostShifts += slice.shifts;
      reward = { kind: "boost", shifts: slice.shifts, label: slice.label };
    } else {
      const owned = new Set<string>(data.owned);
      const candidates = COSMETIC_IDS.filter(
        (id) => !EXCLUDED_WHEEL_COSMETICS.has(id) && !owned.has(id),
      );
      if (candidates.length > 0) {
        const item = candidates[Math.floor(this.random() * candidates.length)]!;
        data.owned.push(item);
        reward = { kind: "cosmetic", item, name: COSMETICS[item].name };
      } else {
        data.wallet += slice.fallbackCoins;
        reward = {
          kind: "coins",
          amount: slice.fallbackCoins,
          label: `${slice.fallbackCoins} Coins`,
        };
      }
    }
    this.save(data);
    return {
      sliceIndex,
      reward,
      shop: this.shopState(),
      freeAvailable: !data.wheel.freeUsed,
      adSpinsLeft: Math.max(0, WHEEL_MAX_AD_SPINS - data.wheel.adSpins),
    };
  }

  streak(): StreakState {
    const data = this.profile();
    return resolveStreakState(data.streak, dayKey(new Date(this.now())));
  }

  claimStreak(): StreakClaimResponse {
    const data = this.profile();
    const today = dayKey(new Date(this.now()));
    const current = resolveStreakState(data.streak, today);
    if (!current.canClaim) throw new ApiError(409, "Daily streak already claimed today");
    const dayIndex = current.activeDayIndex;
    const rewardDef = STREAK_REWARDS[dayIndex]!;
    data.streak = { dayIndex, lastClaimedDate: today };
    let reward: StreakRewardResult;
    if (rewardDef.kind === "coins") {
      data.wallet += rewardDef.amount;
      reward = { kind: "coins", amount: rewardDef.amount, label: rewardDef.label };
    } else if (rewardDef.kind === "boost") {
      data.perks.coinBoostShifts += rewardDef.shifts;
      reward = { kind: "boost", shifts: rewardDef.shifts, label: rewardDef.label };
    } else if (!data.owned.includes(rewardDef.item)) {
      data.owned.push(rewardDef.item);
      reward = { kind: "cosmetic", item: rewardDef.item, name: COSMETICS[rewardDef.item].name };
    } else {
      data.wallet += rewardDef.fallbackCoins;
      reward = {
        kind: "coins",
        amount: rewardDef.fallbackCoins,
        label: `${rewardDef.fallbackCoins} Coins`,
      };
    }
    this.save(data);
    return {
      claimedDayIndex: dayIndex,
      reward,
      state: resolveStreakState(data.streak, today),
      shop: this.shopState(),
      ...(rewardDef.kind === "boost" ? { coinBoostShifts: data.perks.coinBoostShifts } : {}),
    };
  }

  rushPass(): RushPassState {
    const data = this.profile();
    return this.buildRushPassState(data);
  }

  claimRushPass(tier: number, track: RushPassTrack): RushPassClaimResponse {
    if (!Number.isInteger(tier) || tier < 1 || tier > RUSH_PASS_MAX_TIER) {
      throw new ApiError(400, "Invalid Rush Pass tier");
    }
    const data = this.profile();
    const at = new Date(this.now());
    const season = currentRushSeason(at);
    const entry = this.seasonEntry(data, season.seasonId);
    const progress = rushPassProgress(entry.xp);
    if (tier > progress.tier) throw new ApiError(403, "Tier not unlocked yet");
    if (track === "premium" && !entry.premiumUnlocked) {
      throw new ApiError(403, "Premium Rush Pass required");
    }
    const claimed = track === "free" ? entry.claimedFree : entry.claimedPremium;
    if (claimed.includes(tier)) throw new ApiError(409, "Reward already claimed");
    claimed.push(tier);
    claimed.sort((a, b) => a - b);

    const rewardDef = RUSH_PASS_TIERS[tier - 1]![track];
    let reward: RushPassRewardResult;
    if (rewardDef.kind === "coins") {
      data.wallet += rewardDef.amount;
      reward = { kind: "coins", amount: rewardDef.amount, label: rewardDef.label };
    } else if (rewardDef.kind === "boost") {
      data.perks.coinBoostShifts += rewardDef.shifts;
      reward = { kind: "boost", shifts: rewardDef.shifts, label: rewardDef.label };
    } else {
      const itemId = rewardDef.kind === "cosmetic" ? rewardDef.item : rewardDef.car;
      const itemName =
        rewardDef.kind === "cosmetic" ? COSMETICS[rewardDef.item].name : CARS[rewardDef.car].name;
      if (!data.owned.includes(itemId)) {
        data.owned.push(itemId);
        reward = { kind: "item", item: itemId, name: itemName };
      } else {
        data.wallet += rewardDef.fallbackCoins;
        reward = {
          kind: "coins",
          amount: rewardDef.fallbackCoins,
          label: `${rewardDef.fallbackCoins} Coins`,
        };
      }
    }
    this.save(data);
    return {
      tier,
      track,
      reward,
      state: this.buildRushPassState(data),
      shop: this.shopState(),
      ...(rewardDef.kind === "boost" ? { coinBoostShifts: data.perks.coinBoostShifts } : {}),
    };
  }

  hotShift(): HotShiftStatus {
    const data = this.profile();
    const today = dayKey(new Date(this.now()));
    const current = data.hotShift?.day === today ? data.hotShift : null;
    const bestMoney = current?.bestMoney ?? 0;
    return {
      day: today,
      city: HOT_SHIFT_CITY,
      bestMoney,
      bestGrade: current?.bestGrade ?? null,
      attempts: current?.attempts ?? 0,
      medals: current ? [...current.medals] : [],
      nextMedal: hotShiftNextMedal(bestMoney),
      allMedals: HOT_SHIFT_MEDALS,
    };
  }

  perks(): AdPerksState {
    const data = this.pruneExpiredPerks(this.profile());
    return {
      coinBoostShifts: data.perks.coinBoostShifts,
      testDriveCar: data.perks.testDrive?.car ?? null,
      ...(data.perks.startItem ? { startItem: data.perks.startItem } : {}),
    };
  }

  claimAdTestDrive(car: CarId): AdTestDriveResponse {
    if (CARS[car].price === 0) throw new ApiError(400, "That cab is already free.");
    const data = this.profile();
    if (data.owned.includes(car)) throw new ApiError(409, "You already own that cab");
    data.perks.testDrive = { car, expiresAt: this.now() + TEST_DRIVE_TTL_SECONDS * 1000 };
    this.save(data);
    return { car, expiresInSeconds: TEST_DRIVE_TTL_SECONDS };
  }

  claimAdCoinBoost(): AdCoinBoostResponse {
    const data = this.profile();
    data.perks.coinBoostShifts += WALLET.coinBoostShifts;
    this.save(data);
    return { shiftsLeft: data.perks.coinBoostShifts };
  }

  claimAdBonus(bonusRef: string, amount?: number): AdBonusResponse {
    const data = this.claimBonusCore(bonusRef, amount);
    this.save(data);
    return { wallet: data.wallet };
  }

  claimPodiumBoost(bonusRef: string, amount?: number): PodiumBoostResponse {
    const data = this.claimBonusCore(bonusRef, amount);
    const items = PODIUM_BOOST.startingItems;
    const startItem = items[Math.floor(this.random() * items.length)] ?? items[0];
    data.perks.coinBoostShifts += PODIUM_BOOST.coinBoostShifts;
    data.perks.startItem = startItem;
    this.save(data);
    return {
      wallet: data.wallet,
      shiftsLeft: data.perks.coinBoostShifts,
      startItem,
    };
  }

  applyShift(
    event: Extract<GameEvent, { kind: "shiftOver" }>,
    city: CityId,
    pageIds: readonly string[],
  ): ShopState {
    const data = this.pruneExpiredPerks(this.profile());
    const ref = event.shiftRef ?? `anon:${this.now()}:${event.money}:${event.fares}`;
    if (data.appliedShifts.includes(ref)) return this.shopState();
    pushBounded(data.appliedShifts, ref);

    const baseCoins = event.walletEarned + event.payout;
    data.wallet += baseCoins + (event.firstShiftBonus ?? 0) + (event.coinBoostBonus ?? 0);
    if ((event.firstShiftBonus ?? 0) > 0) data.firstShiftClaimed = true;
    if ((event.coinBoostBonus ?? 0) > 0) {
      data.perks.coinBoostShifts = Math.max(0, data.perks.coinBoostShifts - 1);
    }
    data.perks.startItem = null;
    if (event.testDrive) data.perks.testDrive = null;

    if (event.bonus && baseCoins > 0) {
      data.pendingBonus = { ref: event.bonus, amount: baseCoins };
    }

    if (event.stamps && event.stamps.length > 0) {
      data.wallet += this.applyStamps(data, city, event.stamps, pageIds);
    }

    data.progress.rep += event.repEarned ?? 0;
    const season = this.seasonEntry(data, currentRushSeason(new Date(this.now())).seasonId);
    season.xp += event.repEarned ?? 0;
    data.progress.shifts += 1;
    data.progress.bestGrade = maxGrade(data.progress.bestGrade, event.grade);
    if (event.stats) {
      data.progress.fares += event.stats.fares;
      data.progress.money += Math.max(0, Math.floor(event.stats.money));
      data.progress.drifts += event.stats.drifts;
      data.progress.shaves += event.stats.closeShaves;
      data.progress.airTimes += event.stats.airTimes;
      data.progress.poaches += event.stats.poaches;
      data.progress.smashes += event.stats.smashes;
      data.progress.speedy += event.stats.speedy;
      const challengeOutcome = this.advanceChallenges(data, event.stats);
      data.wallet += challengeOutcome.reward;
      season.xp += challengeOutcome.xp;
    } else {
      data.progress.fares += event.fares;
      data.progress.poaches += event.poaches;
      data.progress.money += Math.max(0, Math.floor(event.money));
    }
    if (event.hotShift) {
      const hsDay = event.hotShift.day;
      const existing =
        data.hotShift?.day === hsDay
          ? data.hotShift
          : { day: hsDay, bestMoney: 0, bestGrade: null, attempts: 0, medals: [] };
      const newMedals = hotShiftNewlyEarnedMedals(event.money, existing.medals);
      if (newMedals.length > 0) {
        data.wallet += hotShiftMedalCoins(newMedals);
        season.xp += newMedals.length * RUSH_PASS_HOT_SHIFT_MEDAL_XP;
      }
      data.hotShift = {
        day: hsDay,
        attempts: existing.attempts + 1,
        bestMoney: Math.max(existing.bestMoney, event.money),
        bestGrade: existing.bestGrade ? maxGrade(existing.bestGrade, event.grade) : event.grade,
        medals: HOT_SHIFT_MEDAL_IDS.filter(
          (id) => existing.medals.includes(id) || newMedals.includes(id),
        ),
      };
    }

    this.save(data);
    return this.shopState();
  }

  helloProfile(city: CityId, car: CarId, preferredName?: string): PokiHelloProfile {
    const data = this.pruneExpiredPerks(this.profile());
    if (
      preferredName &&
      GUEST_NAME_PATTERN.test(preferredName) &&
      !isOffensiveName(preferredName)
    ) {
      data.name = preferredName;
    }
    const update = this.buildShiftUpdate(data, city, car);
    this.save(data);
    return { id: data.id, name: data.name, ...update };
  }

  shiftUpdate(city: CityId, car: CarId): PokiShiftUpdate {
    const data = this.pruneExpiredPerks(this.profile());
    return this.buildShiftUpdate(data, city, car);
  }

  private buildShiftUpdate(data: LocalProfileV1, city: CityId, car: CarId): PokiShiftUpdate {
    const stampsObj = data.passport[city] ?? {};
    const passport: StampView[] = Object.entries(stampsObj).map(([landmark, gold]) => ({
      landmark,
      gold,
    }));
    const testDrive = data.perks.testDrive?.car === car;
    const today = dayKey(new Date(this.now()));
    const hotShiftMedals =
      data.hotShift?.day === today && data.hotShift.medals.length > 0
        ? [...data.hotShift.medals]
        : undefined;
    return {
      rep: data.progress.rep,
      loadout: {
        cosmetics: { ...data.cosmetics[car], ...data.parts[car] },
        ...(data.plate ? { plate: data.plate } : {}),
      },
      passport,
      firstShiftEligible: !data.firstShiftClaimed,
      coinBoostShifts: data.perks.coinBoostShifts,
      ...(data.perks.startItem ? { startItem: data.perks.startItem } : {}),
      ...(testDrive ? { testDrive: true } : {}),
      ...(hotShiftMedals ? { hotShiftMedals } : {}),
    };
  }

  private claimBonusCore(bonusRef: string, explicitAmount?: number): LocalProfileV1 {
    const data = this.profile();
    if (data.claimedBonuses.includes(bonusRef)) throw new ApiError(404, "No bonus to claim");
    const amount =
      explicitAmount ??
      (data.pendingBonus?.ref === bonusRef ? data.pendingBonus.amount : undefined);
    if (amount === undefined || amount <= 0) throw new ApiError(404, "No bonus to claim");
    pushBounded(data.claimedBonuses, bonusRef);
    if (data.pendingBonus?.ref === bonusRef) data.pendingBonus = null;
    data.wallet += amount;
    return data;
  }

  private applyStamps(
    data: LocalProfileV1,
    city: CityId,
    stamps: readonly StampView[],
    pageIds: readonly string[],
  ): number {
    const map = (data.passport[city] ??= {});
    let coins = 0;
    let newlyStamped = false;
    let becameGold = false;
    for (const { landmark, gold } of stamps) {
      const prev = map[landmark];
      if (prev === undefined) {
        map[landmark] = gold;
        coins += PASSPORT.stampCoins + (gold ? PASSPORT.goldCoins : 0);
        newlyStamped = true;
        if (gold) becameGold = true;
      } else if (!prev && gold) {
        map[landmark] = true;
        coins += PASSPORT.goldCoins;
        becameGold = true;
      }
    }
    if (pageIds.length > 0) {
      if (newlyStamped && pageIds.every((id) => map[id] !== undefined)) {
        coins += PASSPORT.pageCoins;
      }
      if (becameGold && pageIds.every((id) => map[id] === true)) {
        coins += PASSPORT.goldPageCoins;
      }
    }
    return coins;
  }

  private advanceChallenges(
    data: LocalProfileV1,
    stats: NonNullable<Extract<GameEvent, { kind: "shiftOver" }>["stats"]>,
  ): { reward: number; xp: number } {
    const at = new Date(this.now());
    const activeKeys = new Set<string>();
    let reward = 0;
    let xp = 0;
    for (const period of PERIODS) {
      const key = periodKey(period, at);
      activeKeys.add(key);
      const saved = (data.challenges[key] ??= {});
      for (const goal of activeChallenges(period, at)) {
        const entry = saved[goal.id] ?? { progress: 0, done: false };
        const progress = advanceGoal(goal, entry.progress, stats);
        const newlyDone = !entry.done && progress >= goal.target;
        saved[goal.id] = { progress, done: entry.done || newlyDone };
        if (newlyDone) {
          reward += goal.reward;
          xp += RUSH_PASS_CHALLENGE_XP[period];
        }
      }
    }
    for (const key of Object.keys(data.challenges)) {
      if (!activeKeys.has(key)) delete data.challenges[key];
    }
    return { reward, xp };
  }

  private seasonEntry(data: LocalProfileV1, seasonId: string): LocalRushPassSeason {
    return (data.rushPass[seasonId] ??= {
      xp: 0,
      premiumUnlocked: false,
      claimedFree: [],
      claimedPremium: [],
    });
  }

  private buildRushPassState(data: LocalProfileV1): RushPassState {
    const season = currentRushSeason(new Date(this.now()));
    const entry = this.seasonEntry(data, season.seasonId);
    return {
      ...season,
      xp: entry.xp,
      ...rushPassProgress(entry.xp),
      premiumUnlocked: entry.premiumUnlocked,
      claimedFree: [...entry.claimedFree],
      claimedPremium: [...entry.claimedPremium],
      tiers: RUSH_PASS_TIERS,
    };
  }

  private computedProgress(data: LocalProfileV1): OwnerProgress {
    let stamps = 0;
    for (const cityStamps of Object.values(data.passport)) {
      if (cityStamps) stamps += Object.keys(cityStamps).length;
    }
    const schoolStars = Object.values(data.schoolStars).reduce((sum, count) => sum + count, 0);
    return { ...data.progress, stamps, schoolStars };
  }

  private syncWheelDay(data: LocalProfileV1): LocalProfileV1 {
    const today = dayKey(new Date(this.now()));
    if (data.wheel.day !== today) {
      data.wheel = { day: today, freeUsed: false, adSpins: 0 };
      this.save(data);
    }
    return data;
  }

  private pruneExpiredPerks(data: LocalProfileV1): LocalProfileV1 {
    if (data.perks.testDrive && data.perks.testDrive.expiresAt <= this.now()) {
      data.perks.testDrive = null;
      this.save(data);
    }
    return data;
  }

  private profile(): LocalProfileV1 {
    if (this.cached) return this.cached;
    const loaded = this.readFromStorage();
    if (loaded) {
      this.cached = loaded;
      return loaded;
    }
    const created: LocalProfileV1 = {
      v: 1,
      id: `poki-${this.uuid()}`,
      name: randomName(this.random).replace(/\s+/g, "_").slice(0, 16),
      wallet: 0,
      owned: [],
      cosmetics: perCar<StyleLoadout>(),
      parts: perCar<PartLoadout>(),
      plate: null,
      persona: encodePersona(defaultPersona("male")),
      emoteWheel: null,
      progress: { ...EMPTY_PROGRESS },
      firstShiftClaimed: false,
      passport: {},
      schoolStars: emptySchoolStars(),
      challenges: {},
      wheel: { day: dayKey(new Date(this.now())), freeUsed: false, adSpins: 0 },
      streak: null,
      rushPass: {},
      hotShift: null,
      perks: {
        coinBoostShifts: 0,
        testDrive: null,
        startItem: null,
      },
      appliedShifts: [],
      claimedBonuses: [],
      pendingBonus: null,
    };
    this.save(created);
    return created;
  }

  private readFromStorage(): LocalProfileV1 | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(LOCAL_PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<LocalProfileV1> | null;
      if (!parsed || parsed.v !== 1 || typeof parsed.id !== "string") return null;
      return {
        v: 1,
        id: parsed.id,
        name: typeof parsed.name === "string" && parsed.name ? parsed.name : "Cabby",
        wallet: typeof parsed.wallet === "number" ? parsed.wallet : 0,
        owned: Array.isArray(parsed.owned) ? parsed.owned.filter(isShopItemId) : [],
        cosmetics: parsed.cosmetics ?? perCar<StyleLoadout>(),
        parts: parsed.parts ?? perCar<PartLoadout>(),
        plate: typeof parsed.plate === "string" ? parsed.plate : null,
        persona:
          typeof parsed.persona === "string"
            ? parsed.persona
            : encodePersona(defaultPersona("male")),
        emoteWheel:
          Array.isArray(parsed.emoteWheel) &&
          parsed.emoteWheel.length === QUICK_CHAT_WHEEL_SIZE &&
          parsed.emoteWheel.every(
            (item): item is QuickChatId => typeof item === "string" && isQuickChatId(item),
          )
            ? parsed.emoteWheel
            : null,
        progress: { ...EMPTY_PROGRESS, ...(parsed.progress ?? {}) },
        firstShiftClaimed: parsed.firstShiftClaimed === true,
        passport: parsed.passport ?? {},
        schoolStars: { ...emptySchoolStars(), ...(parsed.schoolStars ?? {}) },
        challenges: parsed.challenges ?? {},
        wheel: parsed.wheel ?? { day: dayKey(new Date(this.now())), freeUsed: false, adSpins: 0 },
        streak: parsed.streak ?? null,
        rushPass: parsed.rushPass ?? {},
        hotShift: parsed.hotShift ?? null,
        perks: {
          coinBoostShifts: parsed.perks?.coinBoostShifts ?? 0,
          testDrive: parsed.perks?.testDrive ?? null,
          startItem: parsed.perks?.startItem ?? null,
        },
        appliedShifts: Array.isArray(parsed.appliedShifts) ? parsed.appliedShifts : [],
        claimedBonuses: Array.isArray(parsed.claimedBonuses) ? parsed.claimedBonuses : [],
        pendingBonus: parsed.pendingBonus ?? null,
      };
    } catch {
      return null;
    }
  }

  private save(data: LocalProfileV1): void {
    this.cached = data;
    if (!this.storage) return;
    try {
      this.storage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota/incognito errors; in-memory cache keeps working.
    }
  }
}

export { TEST_DRIVE_TTL_MS };
