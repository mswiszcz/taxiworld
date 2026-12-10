import {
  CAB_TIERS,
  DEEP_WATER_M2,
  FARE_BASE,
  FARE_PER_METER,
  ITEMS,
  LICENCE_GRADES,
  PASSENGERS,
  PASSENGER_KINDS,
  PASSENGER_UNLOCK_TIER,
  PICKUP_RADIUS,
  POACH,
  PUBLIC_ROUND,
  RUSH_HOUR,
  SPEED_BONUS,
  SPLASH_PENALTY_SECONDS,
  TIPS,
  WALLET,
  isPassengerUnlocked,
  tierSpec,
  type GarageTier,
} from "@taxiworld/shared";
import { NORMAL_FRACTION, SPEEDY_FRACTION } from "../game/fare.ts";
import { formatMoney } from "../game/format.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { el } from "./dom.ts";

function section(title: string, ...lines: string[]): HTMLElement {
  return el(
    "section",
    { class: "howto-section" },
    el("h3", { class: "howto-title ink" }, title),
    el("ul", {}, ...lines.map((line) => el("li", {}, line))),
  );
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)} %`;
}

export function howToPlay(tier?: GarageTier): HTMLElement {
  const touch = isTouchMode();
  const key = (desktop: string, tap: string) => (touch ? tap : desktop);
  const stuntTips = Object.entries(TIPS)
    .filter(([kind]) => kind !== "poach")
    .map(([, tip]) => tip.label)
    .join(", ");
  const items = Object.values(ITEMS)
    .map((item) => item.name)
    .join(", ");
  const looks = CAB_TIERS.slice(1)
    .map((tier) => tier.tier)
    .join(", ");
  return el(
    "div",
    { class: "howto" },
    section(
      "The goal",
      `Earn the most fare money in each synchronized ${PUBLIC_ROUND.seconds / 60}-minute round before the clock hits zero. The final ${RUSH_HOUR.seconds} s triggers Rush Hour (+${Math.round(RUSH_HOUR.fareBonus * 100)}% fares & tips)!`,
      `Your money sets your licence grade, from ${LICENCE_GRADES.at(-1)!.grade} up to ${LICENCE_GRADES[0].grade}.`,
    ),
    section(
      "Find a fare",
      "Customers wait at the kerb. Their colour and badge show their passenger type.",
      "Chevrons on the road and the minimap lead you to the nearest one.",
      key(
        "Want an arrow above your cab too? Press G or switch it on in Settings.",
        "Want an arrow above your cab too? Switch it on in Settings.",
      ),
    ),
    section(
      "Passengers",
      "A badge above a customer shows what kind of passenger they are, and their colour matches that kind.",
      ...PASSENGER_KINDS.filter((kind) => kind !== "regular").map((kind) => {
        const { label, pitch } = PASSENGERS[kind];
        const unlockTier = PASSENGER_UNLOCK_TIER[kind];
        const badge =
          tier !== undefined && !isPassengerUnlocked(kind, tier)
            ? ` (Unlocks at ${tierSpec(unlockTier).badge} · ${tierSpec(unlockTier).name})`
            : unlockTier > 1
              ? ` (${tierSpec(unlockTier).badge} · ${tierSpec(unlockTier).name})`
              : "";
        return `${label}: ${pitch.replace(/\.$/, "")}.${badge}`;
      }),
    ),
    section(
      "Passport",
      "Deliver to a landmark to stamp it in your passport. A Speedy drop-off makes the stamp gold.",
      "A white postmark badge above a customer means they are going somewhere you have not stamped yet.",
      "Stamps pay Cab Coins once. See your passport on the main menu.",
    ),
    section(
      "Pick up",
      `Come to a stop within ${PICKUP_RADIUS} m of the customer, wheels on the ground, and they hop in.`,
    ),
    section(
      "Deliver",
      "Follow the route to the destination beacon (green, or yellow in colorblind mode) and stop inside its rings.",
      "The fare timer by your driver counts down. If it runs out, the passenger leaves.",
      `Arrive with over ${percent(SPEEDY_FRACTION)} of the fare time left for Speedy: +${Math.round(SPEED_BONUS.speedy * 100)}% Speed Bonus and an instant Nitro refill! Over ${percent(NORMAL_FRACTION)} is Normal (+${Math.round(SPEED_BONUS.normal * 100)}%).`,
      `A fare pays ${formatMoney(FARE_BASE)} plus ${formatMoney(FARE_PER_METER * 1000)} per km, plus tips.`,
      `Good drop-offs in a row upgrade your cab and pay Streak Bonuses: ${looks}.`,
    ),
    section(
      "Tips and stunts",
      `With a passenger aboard, stunts earn tips: ${stuntTips}. Tips close together build a combo.`,
      "Tips are paid at drop-off and lost if the fare fails or is poached.",
      `Nitro (${key("Shift", "NITRO")}): hold to burn for extra speed. Drifts, close shaves, air time and smashes refill it.`,
      `Hitting a traffic car ends your combo. Driving into the river or a lake (water over ${DEEP_WATER_M2} m²) puts you back on a road, ends your combo and costs ${SPLASH_PENALTY_SECONDS} s. Fountains and ponds only slow you down.`,
    ),
    section(
      "Poaching and Takedowns",
      `Takedowns are boost-only: ram while boosting (Nitro, a drift boost, Juggernaut Bus, or Overdrive), hard enough. A plain unboosted bump never takes a passenger or shakes a cab down.`,
      `Boost-ram a regular cab and you Shakedown it: +${formatMoney(POACH.shakedownMoney)} and +${POACH.shakedownCoins} Cab Coins, and a nitro refill — but its passenger, tips, combo and streak stay put.`,
      `Boost-ram a cab carrying a Gold VIP, or the crown holder (the richest cab on shift), and you steal the passenger outright: a Poach tip, plus ${formatMoney(POACH.crownBounty)} bounty for the crown.`,
      `A glowing blue immunity shield ring around a cab means it cannot be taken right now: fresh pickups, cabs within ${POACH.dropoffShieldRadius} m of their drop-off (${POACH.dropoffShieldSeconds} s shield), recently poached cabs, and Juggernaut Bus cabs are immune. Wait for the ring to fade.`,
    ),
    section(
      "Items",
      `Drive through a glowing holographic parcel to get that superpower. You hold one at a time; use it with ${key("Q", "ITEM")}. Cabs lower on the board are more likely to get rare ones.`,
      `Items: ${items}.`,
      ...(touch
        ? []
        : ["Quick chat (T): hold or tap T to flash a big-glyph bubble above your cab."]),
    ),
    section(
      "Cab Coins and missions",
      `Coins float along streets and in rings over ramps and bridges: ${WALLET.coin} Cab Coin each, +${WALLET.trailBonus} for a whole trail in one run.`,
      "Each shift has a mission that pays bonus coins.",
      "When the shift ends, your grade and place pay more coins. Spend them in the garage shop.",
    ),
  );
}
