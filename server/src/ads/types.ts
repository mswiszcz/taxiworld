import type { AdSlotKind, CityId, PublicCityId } from "@taxiworld/shared";

export interface ServableCampaign {
  id: string;
  advertiserId: string;
  cpmPence: number;
  markets: readonly PublicCityId[];
  creatives: Readonly<Record<AdSlotKind, readonly string[]>>;
}

export interface AdCatalogView {
  readonly version: number;
  campaigns(): readonly ServableCampaign[];
}

export interface AdCatalog extends AdCatalogView {
  refresh(): Promise<void>;
}

export interface ImpressionRecorder {
  record(playerId: string, map: CityId, slotId: number, campaignId: string): Promise<void>;
}

export interface AdServing {
  catalog: AdCatalogView;
  impressions: ImpressionRecorder;
}

export type PaymentEvent =
  | {
      type: "paid";
      sessionId: string;
      paymentIntent: string;
      amountPence: number;
      currency: string;
    }
  | { type: "expired"; sessionId: string };

export interface Payments {
  createCheckout(input: {
    advertiserId: string;
    email: string;
    amountPence: number;
  }): Promise<{ sessionId: string; url: string }>;
  parseWebhook(rawBody: Buffer, signature: string): PaymentEvent | null;
  refund(input: {
    paymentIntent: string;
    amountPence: number;
    idempotencyKey: string;
  }): Promise<void>;
}
