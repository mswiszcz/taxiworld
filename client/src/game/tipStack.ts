export const TIP_LIFETIME = 2.4;
export const TIP_LIMIT = 4;
export const COMBO_WINDOW = 3;

export type ComboTier = "none" | "warm" | "fire" | "overdrive" | "unstoppable";
export type ComboAudioTier = "fire" | "overdrive" | "unstoppable";

export const COMBO_TIERS = {
  warm: 2,
  fire: 5,
  overdrive: 8,
  unstoppable: 11,
} as const;

const COMBO_TIER_RANK: Record<ComboTier, number> = {
  none: 0,
  warm: 1,
  fire: 2,
  overdrive: 3,
  unstoppable: 4,
};

export function comboTierOf(combo: number): ComboTier {
  if (combo >= COMBO_TIERS.unstoppable) return "unstoppable";
  if (combo >= COMBO_TIERS.overdrive) return "overdrive";
  if (combo >= COMBO_TIERS.fire) return "fire";
  if (combo >= COMBO_TIERS.warm) return "warm";
  return "none";
}

export function comboTierRank(tier: ComboTier): number {
  return COMBO_TIER_RANK[tier];
}

export function isComboAudioTier(tier: ComboTier): tier is ComboAudioTier {
  return tier === "fire" || tier === "overdrive" || tier === "unstoppable";
}

export interface TipPanel {
  key: string;
  title: string;
  value: string;
  combo: number;
}

export interface TipEntry extends TipPanel {
  id: number;
  born: number;
}

export class TipStack {
  private items: TipEntry[] = [];
  private nextId = 1;

  constructor(
    private readonly limit = TIP_LIMIT,
    private readonly lifetime = TIP_LIFETIME,
  ) {}

  get entries(): readonly TipEntry[] {
    return this.items;
  }

  push(panel: TipPanel, now: number): TipEntry {
    this.prune(now);
    const newest = this.items[this.items.length - 1];
    if (newest && newest.key === panel.key) {
      Object.assign(newest, panel, { born: now });
      return newest;
    }
    const entry = { ...panel, id: this.nextId++, born: now };
    this.items.push(entry);
    if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit);
    return entry;
  }

  prune(now: number): boolean {
    const before = this.items.length;
    this.items = this.items.filter((entry) => now - entry.born < this.lifetime);
    return this.items.length !== before;
  }
}

export class ComboMeter {
  private combo = 0;
  private lastTip = -Infinity;

  record(combo: number, now: number): ComboTier | null {
    const prevCombo = this.shown(now) > 0 ? this.combo : combo > this.combo ? this.combo : 0;
    const prevTier = comboTierOf(prevCombo);
    this.combo = combo;
    this.lastTip = now;
    const nextTier = comboTierOf(this.shown(now));
    return comboTierRank(nextTier) > comboTierRank(prevTier) ? nextTier : null;
  }

  reset(): void {
    this.combo = 0;
  }

  shown(now: number): number {
    return this.combo > 1 && now - this.lastTip < COMBO_WINDOW ? this.combo : 0;
  }

  remaining(now: number): number {
    if (this.combo <= 1) return 0;
    return Math.max(0, Math.min(1, 1 - (now - this.lastTip) / COMBO_WINDOW));
  }
}
