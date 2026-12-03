export type CGEnvironment = "local" | "crazygames" | "disabled";

export interface CGError {
  code: string;
  message: string;
  containerId?: string;
}

export interface CGSettings {
  muteAudio: boolean;
  disableChat: boolean;
}

export type CGInviteParams = Record<string, string>;

export interface CGUser {
  __dangerousUserId: string;
  username: string;
  profilePictureUrl: string;
}

export interface CGSystemInfo {
  countryCode: string;
  locale: string;
  device: { type: "desktop" | "tablet" | "mobile" };
  os: { name: string; version: string };
  browser: { name: string; version: string };
  applicationType: "google_play_store" | "apple_store" | "pwa" | "web";
}

export interface CGAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: CGError) => void;
}

export interface CGRoom {
  roomId?: string;
  isJoinable?: boolean;
  inviteParams?: Record<string, unknown>;
}

export interface CrazyGamesSDK {
  init(): Promise<void>;
  environment: CGEnvironment;
  game: {
    settings: CGSettings;
    addSettingsChangeListener(listener: (settings: CGSettings) => void): void;
    removeSettingsChangeListener(listener: (settings: CGSettings) => void): void;
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart(): void;
    loadingStop(): void;
    happytime(): void;
    reportGameCompletedPercentage(percent: number): void;
    isOfflineMode: boolean;
    setGameContext(context: Record<string, unknown>): void;
    clearGameContext(): void;
    isInstantMultiplayer: boolean;
    updateRoom(room: CGRoom): void;
    leftRoom(): void;
    addJoinRoomListener(listener: (params: CGInviteParams) => void): void;
    removeJoinRoomListener(listener: (params: CGInviteParams) => void): void;
    inviteLink(params: Record<string, string | number>): string;
    getInviteParam(key: string): string | null;
    inviteParams: CGInviteParams | null;
  };
  ad: {
    requestAd(type: "midgame" | "rewarded", callbacks: CGAdCallbacks): void;
    hasAdblock(): Promise<boolean>;
  };
  banner: {
    requestBanner(options: { id: string; width: number; height: number }): Promise<void>;
    requestResponsiveBanner(containerId: string): Promise<void>;
    clearBanner(containerId: string): void;
    clearAllBanners(): void;
  };
  user: {
    isUserAccountAvailable: boolean;
    systemInfo: CGSystemInfo;
    getUser(): Promise<CGUser | null>;
    getUserToken(options?: {
      signingKeyType: "IN_GAME_AUTH" | "IN_GAME_AUTH_LEGACY";
    }): Promise<string>;
    showAuthPrompt(): Promise<CGUser>;
    addAuthListener(listener: (user: CGUser | null) => void): void;
    removeAuthListener(listener: (user: CGUser | null) => void): void;
    showAccountLinkPrompt(): Promise<{ response: "yes" | "no" }>;
    listFriends(options: { page: number; size: number }): Promise<{
      friends: { id: string; username: string; profilePictureUrl: string }[];
      page: number;
      size: number;
      hasMore: boolean;
      total: number;
    }>;
  };
  data: {
    clear(): void;
    getItem(key: string): string | null;
    removeItem(key: string): void;
    setItem(key: string, value: string): void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazyGamesSDK };
  }
}
