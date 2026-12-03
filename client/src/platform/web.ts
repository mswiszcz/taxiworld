import { partyPath } from "../game/partyRoute.ts";
import { isTouchMode } from "../input/touchMode.ts";
import type { Platform } from "./platform.ts";

const noop = () => undefined;
const unsubscribed = () => noop;

export const webPlatform: Platform = {
  id: "web",
  loadingStart: noop,
  loadingStop: noop,
  gameplayStart: noop,
  gameplayStop: noop,

  muted: false,
  onMutedChange: unsubscribed,

  midgame: () => Promise.resolve(),
  rewarded: () => Promise.resolve(false),
  onAdPlaying: unsubscribed,

  showBanner: noop,
  clearBanner: noop,

  accountsAvailable: false,
  allowsOwnAccounts: true,
  accountToken: () => Promise.resolve(null),
  promptLogin: () => Promise.resolve(),
  onLogin: unsubscribed,

  inviteLink: (code) => new URL(partyPath(code), window.location.origin).toString(),
  inviteParty: null,
  onJoinRoom: unsubscribed,
  instantMultiplayer: false,
  updateRoom: noop,
  leftRoom: noop,

  get touchDevice() {
    return isTouchMode();
  },
  ownsFullscreen: false,
  houseAdsOnly: false,
};
