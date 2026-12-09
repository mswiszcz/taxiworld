import {
  LESSONS,
  SCHOOL,
  SCHOOL_STAR_REP,
  isLessonId,
  isPossibleScore,
  starsFor,
  type LessonResultResponse,
  type SchoolState,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { ProgressionRepository } from "../db/progression.ts";
import type { SchoolRepository } from "../db/school.ts";
import { inTransaction, lockOwner } from "../db/transaction.ts";
import type { WalletRepository } from "../db/wallet.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

const SCHOOL_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;

const resultSchema = z.object({ lesson: z.string(), score: z.number() });

export interface SchoolDeps {
  pool: Pool;
  sessions: SessionStore;
  school: SchoolRepository;
  wallet: WalletRepository;
  progression?: ProgressionRepository;
}

export function registerSchoolRoutes(
  app: FastifyInstance,
  { pool, sessions, school, wallet, progression }: SchoolDeps,
): void {
  const preHandler = authenticate(sessions);

  app.get("/api/school", { preHandler }, async (request) => {
    const { identity } = sessionOf(request);
    const response: SchoolState = { stars: await school.stars(identity.id) };
    return response;
  });

  app.post(
    "/api/school/results",
    { preHandler, config: { rateLimit: SCHOOL_RATE_LIMIT } },
    async (request, reply) => {
      const ownerId = sessionOf(request).identity.id;
      const parsed = resultSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid result" });
      if (!isLessonId(parsed.data.lesson)) {
        return reply.code(400).send({ error: "Unknown lesson" });
      }
      const lesson = LESSONS[parsed.data.lesson];
      const { score } = parsed.data;
      if (!isPossibleScore(lesson, score)) {
        return reply.code(400).send({ error: "Impossible score" });
      }
      const stars = starsFor(lesson, score);
      let credited = 0;
      if (stars > 0) {
        await inTransaction(pool, async (client) => {
          await lockOwner(client, ownerId);
          await school.record(client, ownerId, lesson.id, stars);
          for (let star = 1; star <= stars; star++) {
            const paid = await wallet.credit(
              client,
              ownerId,
              SCHOOL.coinsPerStar,
              SCHOOL.walletReason,
              `${lesson.id}:${star}`,
            );
            if (paid) credited++;
          }
          if (credited > 0 && progression) {
            await progression.addRep(client, ownerId, credited * SCHOOL_STAR_REP);
          }
        });
      }
      const response: LessonResultResponse = {
        stars: await school.stars(ownerId),
        paid: credited * SCHOOL.coinsPerStar,
        coins: await wallet.balance(ownerId),
      };
      return response;
    },
  );
}
