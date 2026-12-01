# T1 — advertiser accounts, sessions, guards (opus)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t1`, branch `ads-t1`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first.

Also read: `server/src/http/auth.ts` (decoy hash, rate limits), `server/src/auth/sessions.ts`, `server/src/http/authenticate.ts`, `server/src/db/users.ts`, `server/src/app.ts`, `server/src/main.ts`, `server/src/test/app.ts`.

## Build

1. `server/src/ads/advertisers.ts`
   ```ts
   export interface AdvertiserRecord {
     id: string;
     email: string;
     company: string;
     passwordHash: string;
     balanceMicros: number;
     createdAt: Date;
   }
   export class AdvertiserRepository {
     constructor(pool: Pool);
     create(input: {
       email: string;
       passwordHash: string;
       company: string;
     }): Promise<AdvertiserRecord | null>; // null on unique email (pg 23505); sets terms_accepted_at = now()
     findByEmail(email: string): Promise<AdvertiserRecord | null>;
     findById(id: string): Promise<AdvertiserRecord | null>; // non-UUID id → null without querying
     list(): Promise<AdvertiserRecord[]>; // newest first (used by admin routes later)
   }
   ```
   Email is already lowercased by the schemas; store as given.
2. `server/src/ads/advertiserSessions.ts`: `AdvertiserSessionStore` with `create(advertiserId): Promise<string>`, `resolve(token): Promise<string | null>` (advertiser id), `destroy(token)`. Key `adsession:<sha256 hex of token>`, value JSON `{ advertiserId }` validated with zod, TTL 7 days, token `randomBytes(32).toString("base64url")`. Redis type `Pick<Redis, "set" | "get" | "del">`.
3. `server/src/http/adAuth.ts`
   ```ts
   export interface AdvertiserSession {
     advertiserId: string;
     email: string;
     admin: boolean;
     token: string;
   }
   declare module "fastify" {
     interface FastifyRequest {
       advertiser: AdvertiserSession | null;
     }
   }
   export interface AdGuards {
     advertiser: preHandlerAsyncHookHandler;
     admin: preHandlerAsyncHookHandler;
   }
   export function adGuards(deps: {
     sessions: AdvertiserSessionStore;
     advertisers: AdvertiserRepository;
     admins: readonly string[];
   }): AdGuards;
   export function advertiserOf(request: FastifyRequest): AdvertiserSession; // throws like sessionOf if guard missing
   export function advertiserView(
     record: AdvertiserRecord,
     admins: readonly string[],
   ): AdvertiserView;
   export function registerAdAuthRoutes(
     app: FastifyInstance,
     deps: {
       advertisers: AdvertiserRepository;
       sessions: AdvertiserSessionStore;
       guards: AdGuards;
       admins: readonly string[];
     },
   ): void;
   ```
   - Guard `advertiser`: Bearer token via `bearerToken()` from `authenticate.ts`; resolve session; load advertiser by id (deleted → 401); set `request.advertiser` with `admin = admins.includes(email)`. Failure: 401 `{ error: AD_ERRORS.authRequired }`.
   - Guard `admin`: runs the advertiser guard logic, then 403 `{ error: AD_ERRORS.adminOnly }` when not admin. Usable alone as a preHandler.
   - Routes exactly as the API table in the spec: signup (201, 409 `emailTaken`, 400 first zod issue message), login (401 `invalidCredentials`, decoy argon2 verify for unknown email like `auth.ts`), logout (204, destroys only that token), GET `/api/ads/me`. Signup and login get `config: { rateLimit: AUTH_RATE_LIMIT }` (import from `auth.ts`).
   - A player session token must get 401 on `/api/ads/me` (different key prefix). Test it.
4. `server/src/app.ts`: `AppOptions.adAdmins?: readonly string[]` (default `[]`); build repository, session store, guards; call `registerAdAuthRoutes`; `app.decorateRequest("advertiser", null)`. Export nothing new from app. Keep the guards object reachable for later tasks by constructing it in `buildApp` next to the other repositories (later tasks add their `register…` calls next to yours).
5. `server/src/main.ts`: pass `adAdmins: config.AD_ADMIN_EMAILS`.
6. `server/src/test/advertisers.ts` (test factory, used by later tasks):
   ```ts
   export async function signUpAdvertiser(
     app: FastifyInstance,
     overrides?: { email?: string; company?: string },
   ): Promise<{ token: string; id: string; email: string }>;
   export const TEST_ADMIN_EMAIL = "admin@example.com";
   ```
   Default email `advertiser-<n>@example.com` with an incrementing counter, password `correct-horse-1`.

## Tests (`server/src/http/adAuth.test.ts`, `server/src/ads/advertiserSessions.test.ts` if useful)

Signup happy path (balance 0, admin false); email case-insensitive duplicate → 409; missing terms → 400 with `AD_ERRORS.termsRequired`; short password → 400; login ok; wrong password and unknown email → same 401 text; logout then `/me` → 401; player token → 401; admin flag true when email listed in `adAdmins` (pass via `buildTestApp(db, { adAdmins: [TEST_ADMIN_EMAIL] })`); admin guard → 403 for a normal advertiser (register a tiny route on the test app before `ready()` or test `adGuards` directly with a fake request/reply).

## Fence

The files above plus their tests. No other files.

## Done check

`timeout 600 npx vitest run --project server server/src/http/adAuth.test.ts server/src/ads server/src/http/auth.test.ts`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`, `timeout 600 npx eslint server` — all exit 0.
