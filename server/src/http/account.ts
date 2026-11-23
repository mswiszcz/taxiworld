import type { AuthUser } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { SessionStore } from "../auth/sessions.ts";
import type { BestShift, ShiftRepository } from "../db/shifts.ts";
import type { UserRepository } from "../db/users.ts";
import type { WalletRepository } from "../db/wallet.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export interface MeResponse {
  user: AuthUser;
  best: BestShift[];
  wallet: number;
}

export interface AccountDeps {
  users: UserRepository;
  shifts: ShiftRepository;
  sessions: SessionStore;
  wallet: WalletRepository;
}

export function registerAccountRoutes(
  app: FastifyInstance,
  { users, shifts, sessions, wallet }: AccountDeps,
): void {
  app.get("/api/me", { preHandler: authenticate(sessions) }, async (request, reply) => {
    const { identity } = sessionOf(request);
    if (identity.guest) {
      const response: MeResponse = {
        user: { id: identity.id, username: identity.name, guest: true },
        best: [],
        wallet: await wallet.balance(identity.id),
      };
      return response;
    }
    const user = await users.findById(identity.id);
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const response: MeResponse = {
      user: { ...user, guest: false },
      best: await shifts.bestByUser(user.id),
      wallet: await wallet.balance(user.id),
    };
    return response;
  });
}
