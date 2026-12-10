import { isIP } from "node:net";
import { isDayKey } from "@taxiworld/shared";
import { z } from "zod";
import { isOriginPattern } from "./http/origins.ts";

const STRIPE_NEEDS_PUBLIC_URL = "PUBLIC_URL is required when Stripe is configured";
const ADMIN_ID_RULE = "AD_ADMIN_IDS must list advertiser ids (UUIDs), comma-separated";
const ORIGIN_RULE =
  "CORS_ORIGINS must list origins like https://play.example.com or https://*.poki-gdn.com, comma-separated";

const TRUST_PROXY_RULE =
  "TRUST_PROXY must be true, false, or comma-separated proxy IPs/CIDRs (Fastify ignores hop counts)";
const DAY_RULE = "CITY_EVENTS_DAY must be a UTC day like 2026-12-06";
const PREFIX_BITS = { 4: 32, 6: 128 } as const;

function isProxyAddress(entry: string): boolean {
  const [address = "", prefix, ...rest] = entry.split("/");
  const family = isIP(address);
  if (family === 0 || rest.length > 0) return false;
  if (prefix === undefined) return true;
  return /^\d{1,3}$/.test(prefix) && Number(prefix) <= PREFIX_BITS[family as 4 | 6];
}

function trustProxy(value: string): boolean | string[] | undefined {
  if (value === "") return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  return commaList(value);
}

function commaList(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function booleanFlag(name: string, defaultValue = false) {
  return z
    .string()
    .default("")
    .transform((value) => value.trim() || (defaultValue ? "true" : "false"))
    .pipe(z.enum(["true", "false"], `${name} must be true or false`))
    .transform((value) => value === "true");
}

const envSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z
      .string()
      .trim()
      .transform((value) => value || undefined)
      .pipe(z.url({ protocol: /^rediss?$/ }).optional())
      .optional(),
    STORAGE_MODE: z.enum(["postgres", "lean"]).default("postgres"),
    PG_POOL_MAX: z.coerce.number().int().min(1).max(200).default(30),
    METRICS_SAMPLE_RATE: z.coerce.number().min(0.01).max(1).default(1),
    MAX_CCU: z.coerce.number().int().min(0).max(100_000).default(0),
    METRICS_TOKEN: z
      .string()
      .trim()
      .transform((value) => value || undefined)
      .optional(),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PUBLIC_URL: z.url({ protocol: /^https?$/ }).optional(),
    AD_ADMIN_IDS: z
      .string()
      .default("")
      .transform((value) => commaList(value.toLowerCase()))
      .pipe(z.array(z.uuid(ADMIN_ID_RULE))),
    CORS_ORIGINS: z
      .string()
      .default("")
      .transform(commaList)
      .pipe(z.array(z.string().refine(isOriginPattern, ORIGIN_RULE))),
    TRUST_PROXY: z
      .string()
      .trim()
      .transform(trustProxy)
      .pipe(
        z
          .union([z.boolean(), z.array(z.string().refine(isProxyAddress, TRUST_PROXY_RULE))])
          .optional(),
      )
      .optional(),
    WORLD_WORKERS: z
      .string()
      .trim()
      .transform((value) => (value ? Number(value) : undefined))
      .pipe(z.number().int().min(0).max(32).optional())
      .optional(),
    CITY_EVENTS_DAY: z
      .string()
      .trim()
      .transform((value) => value || undefined)
      .pipe(z.string().refine(isDayKey, DAY_RULE).optional())
      .optional(),
    STRIPE_SECRET_KEY: z.string().min(1).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
    PAID_ADS_ENABLED: booleanFlag("PAID_ADS_ENABLED"),
    OWN_ACCOUNTS_ENABLED: booleanFlag("OWN_ACCOUNTS_ENABLED"),
    CHAOS_ORB_BOTS_ENABLED: booleanFlag("CHAOS_ORB_BOTS_ENABLED", true),
  })
  .superRefine((env, context) => {
    if (env.STORAGE_MODE === "postgres" && !env.REDIS_URL) {
      context.addIssue({
        code: "custom",
        path: ["REDIS_URL"],
        message: "REDIS_URL is required when STORAGE_MODE=postgres",
      });
    }
    if (env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && !env.PUBLIC_URL) {
      context.addIssue({ code: "custom", path: ["PUBLIC_URL"], message: STRIPE_NEEDS_PUBLIC_URL });
    }
  });

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map(
    (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
  );
  throw new Error(`Invalid environment configuration:\n${problems.join("\n")}`);
}
