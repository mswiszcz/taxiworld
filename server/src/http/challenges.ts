import {
  activeChallenges,
  periodEnd,
  periodKey,
  type ChallengeBoard,
  type ChallengePeriod,
  type ChallengesResponse,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { SessionStore } from "../auth/sessions.ts";
import type { ChallengeRepository } from "../db/challenges.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export interface ChallengeDeps {
  sessions: SessionStore;
  challenges: ChallengeRepository;
}

export function registerChallengeRoutes(
  app: FastifyInstance,
  { sessions, challenges }: ChallengeDeps,
): void {
  async function board(
    ownerId: string,
    period: ChallengePeriod,
    at: Date,
  ): Promise<ChallengeBoard> {
    const key = periodKey(period, at);
    const progress = await challenges.progress(ownerId, key);
    return {
      period,
      key,
      endsAt: periodEnd(period, at).toISOString(),
      goals: activeChallenges(period, at).map((goal) => ({
        ...goal,
        ...(progress.get(goal.id) ?? { progress: 0, done: false }),
      })),
    };
  }

  app.get("/api/challenges", { preHandler: authenticate(sessions) }, async (request) => {
    const { identity } = sessionOf(request);
    const now = new Date();
    const response: ChallengesResponse = {
      daily: await board(identity.id, "day", now),
      weekly: await board(identity.id, "week", now),
    };
    return response;
  });
}
