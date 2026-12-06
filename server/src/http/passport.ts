import { PUBLIC_CITIES, type PassportResponse, type PassportStamp } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { CityStore } from "../cities/cityStore.ts";
import type { SessionStore } from "../auth/sessions.ts";
import type { PassportRepository } from "../db/passport.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

const passportQuery = z.object({ city: z.enum(PUBLIC_CITIES) });

export interface PassportDeps {
  sessions: SessionStore;
  passport: PassportRepository;
  cities: CityStore;
}

export function registerPassportRoutes(
  app: FastifyInstance,
  { sessions, passport, cities }: PassportDeps,
): void {
  app.get("/api/passport", { preHandler: authenticate(sessions) }, async (request, reply) => {
    const query = passportQuery.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Unknown city" });
    const runtime = await cities.runtime(query.data.city);
    const page = await cities.page(query.data.city);
    if (!runtime || !page) return reply.code(404).send({ error: "Unknown city" });

    const { identity } = sessionOf(request);
    const held = new Map(
      (await passport.load(identity.id, runtime.id)).map((stamp) => [stamp.landmark, stamp.gold]),
    );
    const names = new Map(runtime.data.landmarks.map((landmark) => [landmark.id, landmark.name]));
    const stamps: PassportStamp[] = page.map((id) => ({
      landmark: id,
      name: names.get(id)!,
      gold: held.get(id) ?? null,
    }));
    const response: PassportResponse = {
      city: runtime.id,
      total: stamps.length,
      stamps,
    };
    return response;
  });
}
