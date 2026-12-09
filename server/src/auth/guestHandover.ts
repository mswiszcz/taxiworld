import type { ChallengeRepository } from "../db/challenges.ts";
import type { LoadoutRepository } from "../db/loadouts.ts";
import type { PassportRepository } from "../db/passport.ts";
import type { ProgressionRepository } from "../db/progression.ts";
import type { SchoolRepository } from "../db/school.ts";
import { lockOwner, type Queryable } from "../db/transaction.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";
import type { WheelRepository } from "../db/wheel.ts";
import type { SessionStore } from "./sessions.ts";

export interface GuestHandoverRepositories {
  users: UserRepository;
  wallet: WalletRepository;
  challenges: ChallengeRepository;
  passport: PassportRepository;
  school: SchoolRepository;
  loadouts: LoadoutRepository;
  wheel?: WheelRepository;
  progression?: ProgressionRepository;
}

export async function handOverGuest(
  client: Queryable,
  {
    users,
    wallet,
    challenges,
    school,
    passport,
    loadouts,
    wheel,
    progression,
  }: GuestHandoverRepositories,
  guestId: string,
  userId: string,
): Promise<void> {
  await lockOwner(client, guestId);
  await lockOwner(client, userId);
  await wallet.transferOwner(client, guestId, userId);
  await challenges.transferOwner(client, guestId, userId);
  await passport.transferOwner(client, guestId, userId);
  await school.transferOwner(client, guestId, userId);
  await loadouts.transferOwner(client, guestId, userId);
  if (wheel) await wheel.transferOwner(client, guestId, userId);
  if (progression) await progression.transferOwner(client, guestId, userId);
  await users.alias(client, guestId, userId);
}

export async function revokeGuestSession(
  sessions: SessionStore,
  token: string,
  log: { error(details: object, message: string): void },
): Promise<void> {
  try {
    await sessions.destroy(token);
  } catch (error) {
    log.error({ err: error }, "Guest session not revoked after handover");
  }
}
