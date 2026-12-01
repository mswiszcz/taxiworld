# cp-contact: one source for traffic contact numbers

Read `cp-common.md` first. Base SHA: see dispatch message. No servers or browser needed.

`client/src/net/prediction.ts:24` `TRAFFIC_CONTACT` copies server values from `server/src/game/traffic.ts` (`TRAFFIC_BODY` radius/mass 1000, `TRAFFIC_KNOCK.body` mass 0.8, `TRAFFIC_KNOCK.minKick` 1.5). If one side changes, client prediction drifts from the server.

Move exactly the numbers both sides use (traffic body radius and mass, knocked body mass, minKick) into `shared/src/constants.ts` as one exported object (name it `TRAFFIC_CONTACT_BODY` or similar, follow the file's naming style). Import it in both `server/src/game/traffic.ts` (TRAFFIC_BODY / TRAFFIC_KNOCK reference it instead of literals) and `client/src/net/prediction.ts` (TRAFFIC_CONTACT keeps only client-only values like `lead`, and takes the rest from shared). No behaviour change. No new tests (constants); all existing tests must stay green. Update `docs/architecture/Client.md` / `Server.md` only where they say the client copies the values.

Fence: `shared/src/constants.ts`, `server/src/game/traffic.ts` (constant definitions only), `client/src/net/prediction.ts` (constant definition only), those docs.

Done check: tsc shared/server/client, full vitest, eslint, prettier (gm-common commands).
