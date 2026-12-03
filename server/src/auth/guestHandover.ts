import type { ChallengeRepository } from "../db/challenges.ts";
import { lockOwner, type Queryable } from "../db/transaction.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";

export interface GuestHandoverRepositories {
  users: UserRepository;
  wallet: WalletRepository;
  challenges: ChallengeRepository;
}

export async function handOverGuest(
  client: Queryable,
  { users, wallet, challenges }: GuestHandoverRepositories,
  guestId: string,
  userId: string,
): Promise<void> {
  await lockOwner(client, guestId);
  await wallet.transferOwner(client, guestId, userId);
  await challenges.transferOwner(client, guestId, userId);
  await users.alias(client, guestId, userId);
}
