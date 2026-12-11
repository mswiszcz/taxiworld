import { partyPath } from "../game/partyRoute.ts";
import { isTouchMode } from "../input/touchMode.ts";
import type { Platform } from "./platform.ts";

const noop = () => undefined;
const unsubscribed = () => noop;

type WebFlags =
  | "allowsOwnAccounts"
  | "supportsIap"
  | "inviteLink"
  | "touchDevice"
  | "ownsFullscreen"
  | "billboards";

export const withoutSdk: Omit<Platform, WebFlags> = {
  id: "web",
  loadingStop: noop,
  gameplayStart: noop,
  gameplayStop: noop,

  adsAvailable: false,
  midgameAt: "shiftEnd",
  midgame: () => Promise.resolve(),
  rewarded: () => Promise.resolve(false),
  onAdPlaying: unsubscribed,

  inviteParty: null,
};

export const webPlatform: Platform = {
  ...withoutSdk,
  allowsOwnAccounts: false,
  supportsIap: true,
  inviteLink: async (code) => new URL(partyPath(code), window.location.origin).toString(),
  get touchDevice() {
    return isTouchMode();
  },
  ownsFullscreen: false,
  billboards: "parody",
};

export const offlinePortalPlatform: Platform = {
  ...withoutSdk,
  allowsOwnAccounts: false,
  supportsIap: false,
  inviteLink: async () => null,
  get touchDevice() {
    return isTouchMode();
  },
  ownsFullscreen: true,
  billboards: "parody",
};
