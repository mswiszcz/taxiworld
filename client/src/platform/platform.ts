import type { MidgameAt } from "../game/midgame.ts";

export type PlatformId = "web" | "poki";
export type Billboards = "paid" | "parody";
export type Unsubscribe = () => void;

export interface Platform {
  readonly id: PlatformId;

  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;

  readonly adsAvailable: boolean;
  readonly supportsIap: boolean;
  readonly midgameAt: MidgameAt;
  midgame(): Promise<void>;
  rewarded(): Promise<boolean>;
  purchaseProduct?(sku: string): Promise<boolean>;
  onAdPlaying(listener: (playing: boolean) => void): Unsubscribe;

  readonly allowsOwnAccounts: boolean;

  inviteLink(code: string): Promise<string | null>;
  readonly inviteParty: string | null;

  readonly touchDevice: boolean;
  readonly ownsFullscreen: boolean;
  readonly billboards: Billboards;
}
