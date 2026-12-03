import { partyPath } from "../game/partyRoute.ts";
import { isTouchMode } from "../input/touchMode.ts";
import type { Billboards, Platform } from "./platform.ts";

const noop = () => undefined;
const unsubscribed = () => noop;

type WebFlags =
  "allowsOwnAccounts" | "inviteLink" | "touchDevice" | "ownsFullscreen" | "billboards";

export const withoutSdk: Omit<Platform, WebFlags> = {
  id: "web",
  loadingStart: noop,
  loadingStop: noop,
  gameplayStart: noop,
  gameplayStop: noop,

  muted: false,
  onMutedChange: unsubscribed,

  adsAvailable: false,
  midgameAt: "shiftEnd",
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
  inviteLink: async (code) => new URL(partyPath(code), window.location.origin).toString(),
  get touchDevice() {
    return isTouchMode();
  },
  ownsFullscreen: false,
  billboards: "parody",
};

export function offlinePortal(billboards: Billboards): Platform {
  return {
    ...withoutSdk,
    allowsOwnAccounts: false,
    inviteLink: async () => null,
    get touchDevice() {
      return isTouchMode();
    },
    ownsFullscreen: true,
    billboards,
  };
}

export const offlinePortalPlatform = offlinePortal("house");
