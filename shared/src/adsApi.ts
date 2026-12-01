import { z } from "zod";
import { PUBLIC_CITIES, type PublicCityId } from "./constants.ts";
import type { AdSlotKind } from "./city.ts";

export const AD_SLOT_KINDS = ["billboard", "post", "wall"] as const satisfies readonly AdSlotKind[];

export const MICROS_PER_PENNY = 10_000;
export const AD_CURRENCY = "gbp";
export const AD_FLOOR_CPM_PENCE = 200;
export const AD_MAX_CPM_PENCE = 10_000;
export const AD_MIN_TOPUP_PENCE = 2_000;
export const AD_MAX_TOPUP_PENCE = 500_000;
export const AD_MIN_BUDGET_PENCE = 1_000;
export const AD_MAX_ADVERTISER_SHARE = 0.3;
export const AD_MAX_CREATIVE_BYTES = 3 * 1024 * 1024;
export const AD_PASSWORD_MIN_LENGTH = 10;
export const AD_PASSWORD_MAX_LENGTH = 128;

export const AD_ERRORS = {
  authRequired: "Authentication required",
  adminOnly: "Admin only",
  invalidCredentials: "Invalid email or password",
  emailTaken: "An account with this email already exists",
  termsRequired: "You must accept the advertiser terms",
  notFound: "Not found",
  notPng: "Creative must be a PNG image",
  tooLarge: "Creative is larger than 3 MB",
  wrongSize: "Creative must be exactly {width}×{height} pixels for a {kind}",
  creativeKindMismatch: "Creative {id} is not usable in this campaign",
  creativeNotOwned: "Creative {id} not found",
  budgetBelowSpent: "Budget cannot be lower than what is already spent",
  notState: "Creative is not {status}",
  paymentsOff: "Payments are not configured",
  refundTooLarge: "Refund is larger than the advertiser's balance",
  refundUnbacked: "Not enough paid top-ups to refund",
  paymentFailed: "Payment provider error",
} as const;

export const advertiserEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address"));

export const signupSchema = z.object({
  email: advertiserEmailSchema,
  password: z
    .string()
    .min(AD_PASSWORD_MIN_LENGTH, `Password must be at least ${AD_PASSWORD_MIN_LENGTH} characters`)
    .max(AD_PASSWORD_MAX_LENGTH, `Password must be at most ${AD_PASSWORD_MAX_LENGTH} characters`),
  company: z.string().trim().min(2, "Company name is required").max(100),
  acceptTerms: z.literal(true, AD_ERRORS.termsRequired),
});
export type SignupRequest = z.input<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254),
  password: z.string().max(AD_PASSWORD_MAX_LENGTH),
});
export type LoginRequest = z.input<typeof loginSchema>;

export interface AdvertiserView {
  id: string;
  email: string;
  company: string;
  balanceMicros: number;
  admin: boolean;
}

export interface AdvertiserAuthResponse {
  token: string;
  advertiser: AdvertiserView;
}

export const CREATIVE_STATUSES = ["pending", "approved", "rejected", "pulled"] as const;
export type CreativeStatus = (typeof CREATIVE_STATUSES)[number];

export const creativeUploadQuerySchema = z.object({
  kind: z.enum(AD_SLOT_KINDS),
  name: z.string().trim().min(1, "Name is required").max(80),
});

export interface CreativeView {
  id: string;
  kind: AdSlotKind;
  name: string;
  status: CreativeStatus;
  reviewNote: string | null;
  createdAt: string;
}

export interface AdminCreativeView extends CreativeView {
  advertiserId: string;
  company: string;
  email: string;
}

const isoDate = z.iso.date();

export const CAMPAIGN_STATUSES = ["active", "paused"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

const campaignFields = {
  name: z.string().trim().min(1, "Name is required").max(80),
  markets: z.array(z.enum(PUBLIC_CITIES)).max(PUBLIC_CITIES.length),
  startsOn: isoDate,
  endsOn: isoDate.nullable(),
  budgetPence: z.number().int().min(AD_MIN_BUDGET_PENCE).max(100_000_000),
  dailyBudgetPence: z.number().int().min(100).max(100_000_000).nullable(),
  cpmPence: z.number().int().min(AD_FLOOR_CPM_PENCE).max(AD_MAX_CPM_PENCE),
  creativeIds: z.array(z.string().max(64)).min(1, "Pick at least one creative").max(30),
  status: z.enum(CAMPAIGN_STATUSES),
};

export const campaignInputSchema = z
  .object(campaignFields)
  .refine((c) => c.endsOn === null || c.endsOn >= c.startsOn, {
    message: "End date must not be before start date",
  });
export type CampaignInput = z.input<typeof campaignInputSchema>;

export const campaignPatchSchema = z
  .object(campaignFields)
  .partial()
  .refine((c) => Object.keys(c).length > 0, { message: "Nothing to update" });
export type CampaignPatch = z.input<typeof campaignPatchSchema>;

export interface CampaignView {
  id: string;
  name: string;
  markets: PublicCityId[];
  startsOn: string;
  endsOn: string | null;
  budgetMicros: number;
  dailyBudgetMicros: number | null;
  cpmPence: number;
  spentMicros: number;
  status: CampaignStatus;
  creativeIds: string[];
  createdAt: string;
}

export interface ReportRow {
  day: string;
  market: string;
  impressions: number;
  costMicros: number;
}

export const checkoutSchema = z.object({
  amountPence: z.number().int().min(AD_MIN_TOPUP_PENCE).max(AD_MAX_TOPUP_PENCE),
});

export interface CheckoutResponse {
  url: string;
}

export const LEDGER_REASONS = ["topup", "impressions", "refund"] as const;
export type LedgerReason = (typeof LEDGER_REASONS)[number];

export interface LedgerEntryView {
  deltaMicros: number;
  reason: LedgerReason;
  ref: string;
  at: string;
}

export const reviewNoteSchema = z.object({
  note: z.string().trim().min(1, "A reason is required").max(500),
});

export interface AdminAdvertiserView {
  id: string;
  email: string;
  company: string;
  balanceMicros: number;
  createdAt: string;
}

export const refundSchema = z.object({
  amountPence: z
    .number()
    .int()
    .min(1)
    .max(AD_MAX_TOPUP_PENCE * 100),
  requestId: z.uuid(),
});

export interface RefundResponse {
  refundedPence: number;
  balanceMicros: number;
}

export interface UnsentRefundView {
  requestId: string;
  advertiserId: string;
  company: string;
  amountPence: number;
  unsentPence: number;
}
