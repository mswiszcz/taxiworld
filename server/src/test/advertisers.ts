import type { FastifyInstance } from "fastify";

export const TEST_ADMIN_EMAIL = "admin@example.com";
export const TEST_ADVERTISER_PASSWORD = "correct-horse-1";

let counter = 0;

export async function signUpAdvertiser(
  app: FastifyInstance,
  overrides: { email?: string; company?: string } = {},
): Promise<{ token: string; id: string; email: string }> {
  counter += 1;
  const response = await app.inject({
    method: "POST",
    url: "/api/ads/auth/signup",
    payload: {
      email: overrides.email ?? `advertiser-${counter}@example.com`,
      password: TEST_ADVERTISER_PASSWORD,
      company: overrides.company ?? `Company ${counter}`,
      acceptTerms: true,
    },
  });
  if (response.statusCode !== 201) throw new Error(`advertiser signup failed: ${response.body}`);
  const { token, advertiser } = response.json<{
    token: string;
    advertiser: { id: string; email: string };
  }>();
  return { token, id: advertiser.id, email: advertiser.email };
}
