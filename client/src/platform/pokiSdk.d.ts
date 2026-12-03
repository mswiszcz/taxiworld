export interface PokiDeviceInfo {
  category: "mobile" | "tablet" | "desktop";
}

export interface PokiSDK {
  init(options?: { debug?: boolean; logging?: boolean }): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
  rewardedBreak(onStart?: () => void): Promise<boolean>;
  shareableURL(params?: Record<string, string>): Promise<string>;
  getURLParam(key: string): string;
  getDeviceInfo(): PokiDeviceInfo;
}

declare global {
  interface Window {
    PokiSDK?: PokiSDK;
  }
}
