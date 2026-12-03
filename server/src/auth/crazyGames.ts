import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

export const CRAZYGAMES_JWKS_URL = new URL(
  "https://userportal.crazygames.com/.well-known/jwks.json",
);

export interface CrazyGamesAuth {
  gameId: string;
  keys: JWTVerifyGetKey;
}

export interface CrazyGamesPlayer {
  userId: string;
  username: string;
}

const payloadSchema = z.object({
  userId: z.string().min(1).max(200),
  gameId: z.union([z.string(), z.number()]).transform(String),
  username: z.string().max(100),
});

export function crazyGamesKeys(): JWTVerifyGetKey {
  return createRemoteJWKSet(CRAZYGAMES_JWKS_URL);
}

export async function verifyCrazyGamesToken(
  token: string,
  { gameId, keys }: CrazyGamesAuth,
): Promise<CrazyGamesPlayer | null> {
  try {
    const { payload } = await jwtVerify(token, keys, { algorithms: ["RS256"] });
    const parsed = payloadSchema.safeParse(payload);
    if (!parsed.success || parsed.data.gameId !== gameId) return null;
    return { userId: parsed.data.userId, username: parsed.data.username };
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}
