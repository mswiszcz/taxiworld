import type { ChallengeRepository } from "../db/challenges.ts";
import type { SchoolRepository } from "../db/school.ts";
import { lockOwner, type Queryable } from "../db/transaction.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";

export interface GuestHandoverRepositories {
  users: UserRepository;
  wallet: WalletRepository;
  challenges: ChallengeRepository;
  school: SchoolRepository;
}

export async function handOverGuest(
  client: Queryable,
  { users, wallet, challenges, school }: GuestHandoverRepositories,
  guestId: string,
  userId: string,
): Promise<void> {
  await lockOwner(client, guestId);
  await wallet.transferOwner(client, guestId, userId);
  await challenges.transferOwner(client, guestId, userId);
  await school.transferOwner(client, guestId, userId);
  await users.alias(client, guestId, userId);
}
