import type { MidgameAt } from "../game/midgame.ts";

export type PlatformId = "web" | "crazygames" | "poki";
export type Billboards = "paid" | "house" | "parody";
export type Unsubscribe = () => void;

export interface Room {
  code: string;
  joinable: boolean;
}

export interface Platform {
  readonly id: PlatformId;

  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;

  readonly muted: boolean;
  onMutedChange(listener: (muted: boolean) => void): Unsubscribe;

  readonly adsAvailable: boolean;
  readonly midgameAt: MidgameAt;
  midgame(): Promise<void>;
  rewarded(): Promise<boolean>;
  onAdPlaying(listener: (playing: boolean) => void): Unsubscribe;

  showBanner(containerId: string): Promise<boolean>;
  clearBanner(containerId: string): void;

  readonly accountsAvailable: boolean;
  readonly allowsOwnAccounts: boolean;
  accountToken(): Promise<string | null>;
  promptLogin(): Promise<void>;
  onLogin(listener: () => void): Unsubscribe;

  inviteLink(code: string): Promise<string | null>;
  readonly inviteParty: string | null;
  onJoinRoom(listener: (party: string) => void): Unsubscribe;
  readonly instantMultiplayer: boolean;
  updateRoom(room: Room): void;
  leftRoom(): void;

  readonly touchDevice: boolean;
  readonly ownsFullscreen: boolean;
  readonly billboards: Billboards;
}
