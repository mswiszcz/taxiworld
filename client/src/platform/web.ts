import { partyPath } from "../game/partyRoute.ts";
import { isTouchMode } from "../input/touchMode.ts";
import type { Platform } from "./platform.ts";

const noop = () => undefined;
const unsubscribed = () => noop;

type WebFlags =
  "allowsOwnAccounts" | "inviteLink" | "touchDevice" | "ownsFullscreen" | "houseAdsOnly";

const withoutSdk: Omit<Platform, WebFlags> = {
  id: "web",
  loadingStart: noop,
  loadingStop: noop,
  gameplayStart: noop,
  gameplayStop: noop,

  muted: false,
  onMutedChange: unsubscribed,

  adsAvailable: false,
  midgame: () => Promise.resolve(),
  rewarded: () => Promise.resolve(false),
  onAdPlaying: unsubscribed,

  showBanner: () => Promise.resolve(false),
  clearBanner: noop,

  accountsAvailable: false,
  accountToken: () => Promise.resolve(null),
  promptLogin: () => Promise.resolve(),
  onLogin: unsubscribed,

  inviteParty: null,
  onJoinRoom: unsubscribed,
  instantMultiplayer: false,
  updateRoom: noop,
  leftRoom: noop,
};

export const webPlatform: Platform = {
  ...withoutSdk,
  allowsOwnAccounts: true,
  inviteLink: (code) => new URL(partyPath(code), window.location.origin).toString(),
  get touchDevice() {
    return isTouchMode();
  },
  ownsFullscreen: false,
  houseAdsOnly: false,
};

export const offlinePortalPlatform: Platform = {
  ...withoutSdk,
  allowsOwnAccounts: false,
  inviteLink: () => null,
  get touchDevice() {
    return isTouchMode();
  },
  ownsFullscreen: true,
  houseAdsOnly: true,
};
