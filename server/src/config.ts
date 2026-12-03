import { z } from "zod";
import { isOriginPattern } from "./http/origins.ts";

const STRIPE_NEEDS_PUBLIC_URL = "PUBLIC_URL is required when Stripe is configured";
const ADMIN_ID_RULE = "AD_ADMIN_IDS must list advertiser ids (UUIDs), comma-separated";
const ORIGIN_RULE =
  "CORS_ORIGINS must list origins like https://play.example.com or https://*.crazygames.com, comma-separated";

function commaList(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

const envSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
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
    CRAZYGAMES_GAME_ID: z
      .string()
      .trim()
      .transform((value) => value || undefined)
      .optional(),
    STRIPE_SECRET_KEY: z.string().min(1).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  })
  .superRefine((env, context) => {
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
